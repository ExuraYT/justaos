/*
 * Music app + JOS.music player service. Songs are picked from the device and stored in IndexedDB (ArrayBuffer),
 * title/artist from ID3v2 tags (else the file name). Playback keeps going when the app is closed; the control
 * centre shows play/pause/next. iOS only starts audio inside a tap, and the song data loads asynchronously,
 * so the first tap "unlocks" the <audio> element with a tiny silent sound.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var MAX_BYTES = 40 * 1024 * 1024;

  /* ---------- ID3v2 (title, artist, album) ---------- */

  function latin1(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  function utf16(bytes, bigEndian) {
    var s = '';
    for (var i = 0; i + 1 < bytes.length; i += 2) {
      var c = bigEndian ? (bytes[i] << 8) | bytes[i + 1] : bytes[i] | (bytes[i + 1] << 8);
      if (c === 0xFEFF) continue;
      s += String.fromCharCode(c);
    }
    return s;
  }

  function utf8(bytes) {
    try {
      if (window.TextDecoder) return new TextDecoder('utf-8').decode(bytes);
      return decodeURIComponent(escape(latin1(bytes)));
    } catch (e) {
      return latin1(bytes);
    }
  }

  function decodeText(frame) {
    var enc = frame[0];
    var b = frame.subarray(1);
    var s;
    if (enc === 1) {
      var be = b[0] === 0xFE && b[1] === 0xFF;
      s = utf16(b.subarray(2), be);
    } else if (enc === 2) {
      s = utf16(b, true);
    } else if (enc === 3) {
      s = utf8(b);
    } else {
      s = latin1(b);
    }
    return s.replace(/\u0000+$/g, '').split('\u0000')[0].trim();
  }

  function readId3(buf) {
    var out = {};
    try {
      var b = new Uint8Array(buf);
      if (b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return out; // "ID3"
      var v = b[3];
      var size = (b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9];
      var p = 10;
      var end = Math.min(b.length, 10 + size);
      if (b[5] & 0x40) p += v === 4 ? ((b[10] << 21) | (b[11] << 14) | (b[12] << 7) | b[13]) : (((b[10] << 24) | (b[11] << 16) | (b[12] << 8) | b[13]) + 4);
      while (p + 10 < end) {
        var id = latin1(b.subarray(p, p + 4));
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        var fs = v === 4 ? ((b[p + 4] << 21) | (b[p + 5] << 14) | (b[p + 6] << 7) | b[p + 7])
          : ((b[p + 4] << 24) | (b[p + 5] << 16) | (b[p + 6] << 8) | b[p + 7]);
        if (fs <= 0 || p + 10 + fs > end) break;
        var data = b.subarray(p + 10, p + 10 + fs);
        if (id === 'TIT2') out.title = decodeText(data);
        else if (id === 'TPE1') out.artist = decodeText(data);
        else if (id === 'TALB') out.album = decodeText(data);
        p += 10 + fs;
      }
    } catch (e) { /* no tags */ }
    return out;
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  function durationOf(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var a = document.createElement('audio');
      var done = false;
      function finish(d) {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        a.removeAttribute('src');
        resolve(isFinite(d) ? d : 0);
      }
      a.preload = 'metadata';
      a.addEventListener('loadedmetadata', function () { finish(a.duration); });
      a.addEventListener('error', function () { finish(0); });
      setTimeout(function () { finish(0); }, 6000);
      a.src = url;
    });
  }

  function silentWavUrl() {
    var buf = new ArrayBuffer(46);
    var v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 38, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    str(36, 'data'); v.setUint32(40, 2, true); v.setUint8(44, 128); v.setUint8(45, 128);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  }

  /* ---------- player service ---------- */

  var audio = document.createElement('audio');
  audio.preload = 'auto';
  var tracks = [];
  var queue = [];
  var pos = -1;
  var loadedId = null;
  var url = null;
  var unlocked = false;
  var token = 0;
  var shuffle = !!JOS.store.get('music.shuffle', false);
  var repeat = JOS.store.get('music.repeat', 'off');
  var ready = null;

  function emit() {
    JOS.emit('music');
  }

  function sortTracks() {
    tracks.sort(function (a, b) {
      var x = a.title.toLowerCase();
      var y = b.title.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }

  function buildQueue(firstId) {
    queue = tracks.map(function (t) { return t.id; });
    if (shuffle) {
      for (var i = queue.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = queue[i];
        queue[i] = queue[j];
        queue[j] = tmp;
      }
      if (firstId) {
        queue.splice(queue.indexOf(firstId), 1);
        queue.unshift(firstId);
      }
    }
    pos = firstId ? queue.indexOf(firstId) : 0;
  }

  function meta(id) {
    for (var i = 0; i < tracks.length; i++) if (tracks[i].id === id) return tracks[i];
    return null;
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    try {
      audio.src = silentWavUrl();
      var p = audio.play();
      if (p && p.catch) p.catch(function () { /* fine */ });
    } catch (e) { /* ignore */ }
  }

  function updateSession(t) {
    if (!('mediaSession' in navigator) || !window.MediaMetadata || !t) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({ title: t.title, artist: t.artist || '', album: t.album || '' });
    } catch (e) { /* ignore */ }
  }

  function loadAndPlay(id) {
    var t = ++token;
    loadedId = id;
    emit();
    return JOS.db.get('trackData', id).then(function (rec) {
      if (t !== token) return;
      if (!rec) throw new Error('This song is missing.');
      if (url) URL.revokeObjectURL(url);
      var m = meta(id);
      url = URL.createObjectURL(new Blob([rec.buf], { type: (m && m.type) || 'audio/mpeg' }));
      audio.src = url;
      updateSession(m);
      var p = audio.play();
      if (p && p.catch) {
        p.catch(function () {
          emit(); // autoplay blocked: shows as paused, the next tap plays
        });
      }
      emit();
    }).catch(function (e) {
      JOS.ui.toast(e.message || 'Could not play this song');
      emit();
    });
  }

  var music = {
    init: function () {
      if (!ready) {
        ready = JOS.db.all('tracks').then(function (list) {
          tracks = list;
          sortTracks();
          emit();
        }).catch(function () { tracks = []; });
      }
      return ready;
    },
    tracks: function () { return tracks.slice(); },
    current: function () { return loadedId ? meta(loadedId) : null; },
    playing: function () { return !!loadedId && !audio.paused; },
    time: function () { return audio.currentTime || 0; },
    duration: function () {
      var m = music.current();
      return (isFinite(audio.duration) && audio.duration) || (m && m.duration) || 0;
    },
    shuffle: function () { return shuffle; },
    repeat: function () { return repeat; },

    /** Must be called directly from a tap. */
    play: function (id) {
      unlock();
      if (!id) id = tracks.length ? tracks[0].id : null;
      if (!id) return;
      if (queue.indexOf(id) < 0 || queue.length !== tracks.length) buildQueue(id);
      else pos = queue.indexOf(id);
      loadAndPlay(id);
    },

    playAll: function (shuffled) {
      unlock();
      if (!tracks.length) return;
      music.setShuffle(!!shuffled);
      buildQueue(null);
      loadAndPlay(queue[0]);
    },

    toggle: function () {
      unlock();
      if (!loadedId) {
        music.play();
        return;
      }
      if (audio.paused) {
        var p = audio.play();
        if (p && p.catch) p.catch(function () { emit(); });
      } else {
        audio.pause();
      }
    },

    next: function (auto) {
      unlock();
      if (!queue.length) return;
      if (auto && repeat === 'one') {
        audio.currentTime = 0;
        audio.play();
        return;
      }
      var n = pos + 1;
      if (n >= queue.length) {
        if (repeat !== 'all' && auto) {
          audio.pause();
          audio.currentTime = 0;
          emit();
          return;
        }
        n = 0;
      }
      pos = n;
      loadAndPlay(queue[pos]);
    },

    prev: function () {
      unlock();
      if (!queue.length) return;
      if (audio.currentTime > 3) {
        audio.currentTime = 0;
        return;
      }
      pos = pos > 0 ? pos - 1 : (repeat === 'all' ? queue.length - 1 : 0);
      loadAndPlay(queue[pos]);
    },

    seek: function (fraction) {
      var d = music.duration();
      if (!d) return;
      try { audio.currentTime = JOS.clamp(fraction, 0, 1) * d; } catch (e) { /* not seekable yet */ }
      emit();
    },

    setShuffle: function (v) {
      shuffle = !!v;
      JOS.store.set('music.shuffle', shuffle);
      if (tracks.length) buildQueue(loadedId);
      emit();
    },

    cycleRepeat: function () {
      repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
      JOS.store.set('music.repeat', repeat);
      emit();
    },

    /** Adds picked files. onProgress(i, n) is called before each file. */
    add: function (files, onProgress) {
      var list = Array.prototype.slice.call(files);
      var added = 0;
      var skipped = [];
      function step(i) {
        if (i >= list.length) return Promise.resolve();
        var f = list[i];
        if (onProgress) onProgress(i, list.length);
        if (f.size > MAX_BYTES) {
          skipped.push(f.name + ' (too big)');
          return step(i + 1);
        }
        var buf;
        return readFile(f).then(function (b) {
          buf = b;
          return durationOf(f);
        }).then(function (dur) {
          var tags = readId3(buf);
          var id = JOS.uid('t');
          var m = {
            id: id,
            title: tags.title || f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' '),
            artist: tags.artist || '',
            album: tags.album || '',
            duration: dur,
            size: f.size,
            type: f.type || 'audio/mpeg',
            added: Date.now()
          };
          return JOS.db.putPair('tracks', m, 'trackData', { id: id, buf: buf }).then(function () {
            tracks.push(m);
            added++;
          });
        }).catch(function (e) {
          skipped.push(f.name + (e && /quota|storage/i.test(String(e.message || e.name)) ? ' (storage full)' : ''));
        }).then(function () {
          buf = null;
          return step(i + 1);
        });
      }
      return step(0).then(function () {
        sortTracks();
        if (shuffle || queue.length) buildQueue(loadedId);
        emit();
        return { added: added, skipped: skipped };
      });
    },

    remove: function (id) {
      if (loadedId === id) {
        token++;
        audio.pause();
        audio.removeAttribute('src');
        loadedId = null;
      }
      return JOS.db.removePair('tracks', 'trackData', id).then(function () {
        tracks = tracks.filter(function (t) { return t.id !== id; });
        queue = queue.filter(function (q) { return q !== id; });
        pos = loadedId ? queue.indexOf(loadedId) : -1;
        emit();
      });
    }
  };

  audio.addEventListener('play', emit);
  audio.addEventListener('pause', emit);
  audio.addEventListener('ended', function () {
    // the silent unlock sound also ends - only a real song moves on
    if (loadedId && url && audio.src === url) music.next(true);
  });
  audio.addEventListener('error', function () {
    if (!loadedId || !audio.src || audio.src.indexOf('blob:') !== 0) return;
    JOS.ui.toast('This file can not be played here');
    emit();
  });

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', function () { music.toggle(); });
      navigator.mediaSession.setActionHandler('pause', function () { music.toggle(); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { music.next(false); });
      navigator.mediaSession.setActionHandler('previoustrack', function () { music.prev(); });
    } catch (e) { /* ignore */ }
  }

  JOS.music = music;
  JOS.on('ready', function () { music.init(); });

  /* ---------- artwork (own: gradient from the title) ---------- */

  var ART_COLORS = ['#6995B1', '#8C84DC', '#FE9B9B', '#E9AFAD', '#55a88f', '#f08a5d', '#c0567e', '#3f8fb3', '#f5c66e', '#5b4b8a'];

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  JOS.musicArt = function (t, cls) {
    var el = JOS.el('div', 'mu-art' + (cls ? ' ' + cls : ''));
    var key = t ? (t.artist || '') + t.title : '';
    var h = hash(key);
    el.style.backgroundImage = 'linear-gradient(150deg, ' + ART_COLORS[h % ART_COLORS.length] + ', ' +
      ART_COLORS[(h >> 4) % ART_COLORS.length] + ')';
    el.innerHTML = JOS.glyph('music');
    return el;
  };

  /* ---------- app UI ---------- */

  var SVG = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 6v12l8.5-6zM14 6v12l8.5-6z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 6v12l-8.5-6zM10 6v12l-8.5-6z"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.6 3.8-3.5M14 10c1-1.8 2.1-3 3.5-3H21M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>',
    repeat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  function btn(cls, svg, label) {
    var b = JOS.el('button', cls);
    b.type = 'button';
    b.innerHTML = svg;
    b.setAttribute('aria-label', label);
    return b;
  }

  function render(body) {
    var editing = false;
    var root = JOS.el('div', 'mu');
    body.appendChild(root);

    var head = JOS.el('div', 'app-head');
    var titles = JOS.el('div');
    titles.appendChild(JOS.el('div', 'app-title', 'Music'));
    var count = JOS.el('div', 'app-sub');
    titles.appendChild(count);
    head.appendChild(titles);
    var tools = JOS.el('div', 'mu-tools');
    var editBtn = JOS.el('button', 'mu-edit', 'Edit');
    editBtn.type = 'button';
    tools.appendChild(editBtn);
    var add = JOS.el('div', 'icon-btn round-grad add-photo');
    add.innerHTML = SVG.plus;
    var file = JOS.el('input', 'file-cover');
    file.type = 'file';
    file.accept = 'audio/*';
    file.multiple = true;
    add.appendChild(file);
    tools.appendChild(add);
    head.appendChild(tools);
    root.appendChild(head);

    var playRow = JOS.el('div', 'btn-row mu-playrow');
    var playAll = JOS.ui.button('Play', 'plain', function () { music.playAll(false); });
    var shuffleAll = JOS.ui.button('Shuffle', 'plain', function () { music.playAll(true); });
    playRow.appendChild(playAll);
    playRow.appendChild(shuffleAll);
    root.appendChild(playRow);

    var list = JOS.el('div', 'mu-list scroll');
    root.appendChild(list);

    // mini player
    var mini = JOS.el('div', 'mu-mini');
    var miniProg = JOS.el('i', 'mu-mini-prog');
    mini.appendChild(miniProg);
    var miniArt = JOS.el('div', 'mu-mini-art');
    mini.appendChild(miniArt);
    var miniText = JOS.el('div', 'mu-mini-text');
    mini.appendChild(miniText);
    var miniPlay = btn('mu-mini-btn', SVG.play, 'Play');
    var miniNext = btn('mu-mini-btn', SVG.next, 'Next');
    mini.appendChild(miniPlay);
    mini.appendChild(miniNext);
    root.appendChild(mini);

    // now playing
    var now = JOS.el('div', 'mu-now');
    var close = btn('mu-close', SVG.down, 'Close');
    now.appendChild(close);
    var bigArtBox = JOS.el('div', 'mu-big-art');
    now.appendChild(bigArtBox);
    var nowTitle = JOS.el('div', 'mu-now-title');
    var nowArtist = JOS.el('div', 'mu-now-artist');
    now.appendChild(nowTitle);
    now.appendChild(nowArtist);
    var seek = JOS.el('div', 'mu-seek');
    var seekFill = JOS.el('i');
    var seekKnob = JOS.el('b');
    seek.appendChild(seekFill);
    seek.appendChild(seekKnob);
    now.appendChild(seek);
    var times = JOS.el('div', 'mu-times');
    var tCur = JOS.el('span');
    var tLeft = JOS.el('span');
    times.appendChild(tCur);
    times.appendChild(tLeft);
    now.appendChild(times);
    var controls = JOS.el('div', 'mu-controls');
    var prevB = btn('mu-ctl', SVG.prev, 'Previous');
    var playB = btn('mu-ctl big', SVG.play, 'Play');
    var nextB = btn('mu-ctl', SVG.next, 'Next');
    controls.appendChild(prevB);
    controls.appendChild(playB);
    controls.appendChild(nextB);
    now.appendChild(controls);
    var modes = JOS.el('div', 'mu-modes');
    var shufB = btn('mu-mode', SVG.shuffle, 'Shuffle');
    var repB = btn('mu-mode', SVG.repeat, 'Repeat');
    modes.appendChild(shufB);
    modes.appendChild(repB);
    now.appendChild(modes);
    root.appendChild(now);

    var dragging = false;

    function renderList() {
      var all = music.tracks();
      count.textContent = all.length === 1 ? '1 song' : all.length + ' songs';
      playRow.style.display = all.length ? '' : 'none';
      editBtn.style.display = all.length ? '' : 'none';
      list.innerHTML = '';
      if (!all.length) {
        list.appendChild(JOS.el('div', 'empty', 'No music yet. Tap + to add songs from this phone (MP3, M4A, AAC, WAV). They are stored on this device only.'));
        return;
      }
      var cur = music.current();
      all.forEach(function (t) {
        var row = JOS.el('div', 'mu-row' + (cur && cur.id === t.id ? ' current' : ''));
        row.appendChild(JOS.musicArt(t, 'small'));
        var text = JOS.el('div', 'mu-row-text');
        text.appendChild(JOS.el('b', null, t.title));
        text.appendChild(JOS.el('small', null, (t.artist ? t.artist + ' · ' : '') + (t.duration ? JOS.formatDuration(t.duration * 1000) : '')));
        row.appendChild(text);
        if (cur && cur.id === t.id) {
          var eq = JOS.el('span', 'mu-eq' + (music.playing() ? ' on' : ''));
          eq.innerHTML = '<i></i><i></i><i></i>';
          row.appendChild(eq);
        }
        if (editing) {
          var del = JOS.el('button', 'del-btn', 'Delete');
          del.type = 'button';
          JOS.tap(del, function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            JOS.ui.confirm('Delete song?', '"' + t.title + '" is removed from this phone.', 'Delete', true).then(function (ok) {
              if (ok) music.remove(t.id);
            });
          });
          row.appendChild(del);
        } else {
          JOS.tap(row, function () { music.play(t.id); });
        }
        list.appendChild(row);
      });
    }

    function renderPlayer() {
      var cur = music.current();
      root.classList.toggle('has-player', !!cur);
      var playing = music.playing();
      miniPlay.innerHTML = playing ? SVG.pause : SVG.play;
      playB.innerHTML = playing ? SVG.pause : SVG.play;
      shufB.classList.toggle('on', music.shuffle());
      var rep = music.repeat();
      repB.classList.toggle('on', rep !== 'off');
      repB.setAttribute('data-one', rep === 'one' ? '1' : '');
      if (!cur) {
        now.classList.remove('open');
        return;
      }
      miniArt.innerHTML = '';
      miniArt.appendChild(JOS.musicArt(cur, 'mini'));
      miniText.innerHTML = '<b>' + JOS.escapeHtml(cur.title) + '</b><small>' + JOS.escapeHtml(cur.artist || 'Unknown artist') + '</small>';
      bigArtBox.innerHTML = '';
      bigArtBox.appendChild(JOS.musicArt(cur, 'big'));
      bigArtBox.classList.toggle('playing', playing);
      nowTitle.textContent = cur.title;
      nowArtist.textContent = cur.artist || 'Unknown artist';
      progress();
    }

    function progress() {
      if (dragging) return;
      var d = music.duration();
      var t = music.time();
      var f = d ? t / d : 0;
      miniProg.style.transform = 'scaleX(' + f + ')';
      seekFill.style.transform = 'scaleX(' + f + ')';
      seekKnob.style.left = (f * 100) + '%';
      tCur.textContent = JOS.formatDuration(t * 1000);
      tLeft.textContent = '-' + JOS.formatDuration(Math.max(0, d - t) * 1000);
    }

    function onMusic() {
      renderList();
      renderPlayer();
    }

    JOS.tap(miniPlay, function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      music.toggle();
    });
    JOS.tap(miniNext, function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      music.next(false);
    });
    JOS.tap(mini, function () { now.classList.add('open'); });
    JOS.tap(close, function () { now.classList.remove('open'); });
    JOS.tap(playB, function () { music.toggle(); });
    JOS.tap(prevB, function () { music.prev(); });
    JOS.tap(nextB, function () { music.next(false); });
    JOS.tap(shufB, function () {
      music.setShuffle(!music.shuffle());
      JOS.ui.toast(music.shuffle() ? 'Shuffle on' : 'Shuffle off');
    });
    JOS.tap(repB, function () {
      music.cycleRepeat();
      var r = music.repeat();
      JOS.ui.toast(r === 'off' ? 'Repeat off' : r === 'all' ? 'Repeat all' : 'Repeat this song');
    });
    JOS.tap(editBtn, function () {
      editing = !editing;
      editBtn.textContent = editing ? 'Done' : 'Edit';
      renderList();
    });

    function seekTo(s) {
      var r = JOS.rectIn(seek);
      var f = JOS.clamp((s.x - r.left) / r.width, 0, 1);
      seekFill.style.transform = 'scaleX(' + f + ')';
      seekKnob.style.left = (f * 100) + '%';
      tCur.textContent = JOS.formatDuration(f * music.duration() * 1000);
      return f;
    }
    JOS.track(seek, {
      start: function (s) {
        if (!music.current()) return false;
        dragging = true;
        seekTo(s);
        return true;
      },
      move: seekTo,
      end: function (s) {
        dragging = false;
        music.seek(seekTo(s));
      }
    });
    // swipe the now-playing sheet down to close it
    JOS.track(now, {
      start: function (s) { return !(s.target.closest && s.target.closest('.mu-seek, button')); },
      end: function (s) {
        if (s.dy > 90 && s.dy > Math.abs(s.dx)) now.classList.remove('open');
      }
    });

    file.addEventListener('change', function () {
      var files = file.files;
      if (!files || !files.length) return;
      var picked = Array.prototype.slice.call(files);
      file.value = '';
      music.add(picked, function (i, n) {
        JOS.ui.toast('Adding song ' + (i + 1) + ' of ' + n + '...');
      }).then(function (r) {
        if (r.skipped.length) {
          JOS.ui.alert(r.added + ' added', 'Not added: ' + r.skipped.join(', ') + '. Files up to 40 MB work.');
        } else {
          JOS.ui.toast(r.added === 1 ? 'Song added' : r.added + ' songs added');
        }
      });
    });

    var timer = setInterval(progress, 500);
    JOS.on('music', onMusic);
    body.cleanup = function () {
      clearInterval(timer);
      JOS.off('music', onMusic);
    };

    music.init().then(onMusic);
    onMusic();
  }

  JOS.registerApp({
    id: 'music',
    name: 'Music',
    glyph: 'music',
    colors: ['#8C84DC', '#FE9B9B'],
    header: false,
    fixed: true,
    render: render,
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });
})();
