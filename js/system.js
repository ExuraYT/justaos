/*
 * JUSTAOS system services: settings, 1-second ticker, time formatting, sound, colour themes, wallpapers,
 * image loading (resize + EXIF orientation for iOS 12).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /* ---------- settings ---------- */

  var DEFAULTS = {
    name: '',
    dark: false,
    theme: 'justa',
    wallpaper: 'theme',
    brightness: 1,
    clock24: true,
    widget: true,
    autoLock: true,
    dnd: false,
    sounds: true,
    reduceMotion: false
  };

  var values = {};
  var saved = JOS.store.get('settings', {}) || {};
  Object.keys(DEFAULTS).forEach(function (k) {
    var v = saved[k];
    values[k] = (v !== undefined && typeof v === typeof DEFAULTS[k]) ? v : DEFAULTS[k];
  });

  JOS.settings = {
    get: function (key) {
      return values[key];
    },
    set: function (key, value) {
      if (values[key] === value) return;
      values[key] = value;
      JOS.store.set('settings', values);
      JOS.emit('settings', { key: key, value: value });
    },
    reset: function () {
      Object.keys(DEFAULTS).forEach(function (k) { values[k] = DEFAULTS[k]; });
      JOS.store.set('settings', values);
    }
  };

  /* ---------- ticker: emits "tick" with a Date at the start of every second ---------- */

  JOS.startTicker = function () {
    function tick() {
      JOS.emit('tick', new Date());
      setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    }
    tick();
  };

  /* ---------- formatting ---------- */

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }
  JOS.pad2 = pad2;

  /** Clock time in the user's 12/24 h choice. opts: { seconds, suffix } */
  JOS.formatTime = function (d, opts) {
    opts = opts || {};
    var h = d.getHours();
    var s;
    if (JOS.settings.get('clock24')) {
      s = pad2(h) + ':' + pad2(d.getMinutes());
    } else {
      s = (h % 12 || 12) + ':' + pad2(d.getMinutes());
    }
    if (opts.seconds) s += ':' + pad2(d.getSeconds());
    if (opts.suffix && !JOS.settings.get('clock24')) s += h < 12 ? ' AM' : ' PM';
    return s;
  };

  JOS.formatDate = function (d) {
    try {
      return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    } catch (e) {
      return d.toDateString();
    }
  };

  /** 75123 ms -> "01:15.12" (centis) or "1:15" / "1:02:03" */
  JOS.formatDuration = function (ms, centis) {
    if (ms < 0) ms = 0;
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (centis) {
      var c = Math.floor((ms % 1000) / 10);
      return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(s) + '.' + pad2(c);
    }
    return h ? h + ':' + pad2(m) + ':' + pad2(s) : m + ':' + pad2(s);
  };

  JOS.greeting = function (d) {
    var h = (d || new Date()).getHours();
    var g = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    var name = JOS.settings.get('name');
    return name ? g + ', ' + name : g;
  };

  JOS.escapeHtml = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- sound (Web Audio; Safari 12 only has webkitAudioContext and needs a tap first) ---------- */

  var audio = null;

  function unlockAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audio) audio = new Ctx();
      if (audio.state === 'suspended' && audio.resume) audio.resume();
      // a silent buffer "unlocks" audio on iOS
      var src = audio.createBufferSource();
      src.buffer = audio.createBuffer(1, 1, 22050);
      src.connect(audio.destination);
      src.start(0);
    } catch (e) { /* no sound then */ }
  }

  function firstGesture() {
    unlockAudio();
    if (audio && audio.state === 'running') {
      document.removeEventListener('touchend', firstGesture, true);
      document.removeEventListener('mousedown', firstGesture, true);
    }
  }
  document.addEventListener('touchend', firstGesture, true);
  document.addEventListener('mousedown', firstGesture, true);

  JOS.sound = {
    /** Short two-tone chime, repeated `times` times. */
    chime: function (times) {
      if (!JOS.settings.get('sounds') || !audio) return;
      try {
        var t = audio.currentTime + 0.02;
        for (var i = 0; i < (times || 1); i++) {
          [880, 1318.5].forEach(function (freq, j) {
            var osc = audio.createOscillator();
            var gain = audio.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            var start = t + i * 0.6 + j * 0.16;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4);
            osc.connect(gain);
            gain.connect(audio.destination);
            osc.start(start);
            osc.stop(start + 0.42);
          });
        }
      } catch (e) { /* ignore */ }
    },
    click: function () {
      if (!JOS.settings.get('sounds') || !audio) return;
      try {
        var osc = audio.createOscillator();
        var gain = audio.createGain();
        var t = audio.currentTime;
        osc.frequency.value = 1800;
        gain.gain.setValueAtTime(0.05, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.04);
      } catch (e) { /* ignore */ }
    }
  };

  /* ---------- themes + wallpapers ---------- */

  JOS.THEMES = {
    justa: { name: 'JUSTA', stops: ['#6995B1', '#A8BFC6', '#E9AFAD', '#FE9B9B'], streak: '#8C84DC' },
    ocean: { name: 'Ocean', stops: ['#1f5f8b', '#3f8fb3', '#7cc6d6', '#bfeee9'], streak: '#64d3e0' },
    sunset: { name: 'Sunset', stops: ['#6a3f8f', '#c0567e', '#f08a5d', '#f9d27b'], streak: '#ffb36b' },
    mint: { name: 'Mint', stops: ['#2f7a6b', '#55a88f', '#9fd8b5', '#e2f2c2'], streak: '#a5f0c5' },
    lavender: { name: 'Lavender', stops: ['#5b4b8a', '#8c84dc', '#c6b6f0', '#f3d9f4'], streak: '#e7c1ff' },
    ember: { name: 'Ember', stops: ['#3b1c2e', '#8a2f3b', '#d9574a', '#f5a25d'], streak: '#ff8a5b' },
    mono: { name: 'Mono', stops: ['#2b3138', '#56606b', '#9aa3ad', '#d7dce1'], streak: '#ffffff' }
  };

  JOS.WALLPAPERS = [
    { id: 'theme', name: 'Theme' },
    { id: 'aurora', name: 'Aurora' },
    { id: 'dusk', name: 'Dusk' },
    { id: 'night', name: 'Night' },
    { id: 'sand', name: 'Sand' },
    { id: 'photo', name: 'Photo' }
  ];

  var brightnessEl = null;

  JOS.theme = function () {
    return JOS.THEMES[JOS.settings.get('theme')] || JOS.THEMES.justa;
  };

  JOS.applyTheme = function () {
    var root = JOS.root;
    var t = JOS.theme();
    var names = ['--grad-top', '--grad-mid', '--grad-mid2', '--grad-bottom'];
    names.forEach(function (n, i) { root.style.setProperty(n, t.stops[i]); });
    root.style.setProperty('--streak', t.streak);
    var dark = !!JOS.settings.get('dark');
    // text/icon accent with enough contrast on the light or dark app background
    root.style.setProperty('--accent', dark ? t.stops[2] : t.stops[0]);
    root.classList.toggle('dark', dark);

    var wp = JOS.settings.get('wallpaper');
    var photo = wp === 'photo' ? JOS.store.get('wallpaper.image', '') : '';
    if (wp === 'photo' && !photo) wp = 'theme';
    root.setAttribute('data-wp', wp);
    var walls = document.querySelectorAll('.wallpaper');
    for (var i = 0; i < walls.length; i++) {
      walls[i].style.backgroundImage = photo ? 'url("' + photo + '")' : '';
    }

    if (!brightnessEl) brightnessEl = JOS.$('brightness');
    var b = JOS.clamp(JOS.settings.get('brightness'), 0.25, 1);
    brightnessEl.style.opacity = String((1 - b) * 0.8);

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.stops[0]);
  };

  JOS.on('settings', function (e) {
    if (['dark', 'theme', 'wallpaper', 'brightness'].indexOf(e.key) >= 0) JOS.applyTheme();
  });

  /* ---------- images: read a picked file, fix EXIF rotation, resize ---------- */

  function readArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsArrayBuffer(file.slice(0, 128 * 1024));
    });
  }

  /** EXIF orientation 1-8 of a JPEG (1 when unknown). */
  function exifOrientation(buf) {
    try {
      var view = new DataView(buf);
      if (view.getUint16(0) !== 0xFFD8) return 1;
      var offset = 2;
      while (offset + 4 < view.byteLength) {
        var marker = view.getUint16(offset);
        var size = view.getUint16(offset + 2);
        if (marker === 0xFFE1 && view.getUint32(offset + 4) === 0x45786966) {
          var tiff = offset + 10;
          var little = view.getUint16(tiff) === 0x4949;
          var ifd = tiff + view.getUint32(tiff + 4, little);
          var count = view.getUint16(ifd, little);
          for (var i = 0; i < count; i++) {
            var entry = ifd + 2 + i * 12;
            if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) || 1;
          }
          return 1;
        }
        if ((marker & 0xFF00) !== 0xFF00) return 1;
        offset += 2 + size;
      }
    } catch (e) { /* not a JPEG */ }
    return 1;
  }

  function loadImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Could not read this image.')); };
      img.src = url;
    });
  }

  // browsers that rotate images themselves (Chrome 81+, Safari 13.1+) support this CSS value; iOS 12 does not
  var AUTO_ORIENT = !!(window.CSS && CSS.supports && CSS.supports('image-orientation', 'from-image'));

  /** Draws an image (with EXIF orientation) scaled into w x h ("cover" crops, "contain" fits) -> JPEG data URL. */
  function renderImage(img, orientation, w, h, mode, quality) {
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    var swap = orientation >= 5;
    var ow = swap ? ih : iw;
    var oh = swap ? iw : ih;
    var k = mode === 'cover' ? Math.max(w / ow, h / oh) : Math.min(1, w / ow, h / oh);
    var rw = Math.max(1, Math.round(iw * k));
    var rh = Math.max(1, Math.round(ih * k));

    var c1 = document.createElement('canvas');
    c1.width = swap ? rh : rw;
    c1.height = swap ? rw : rh;
    var g = c1.getContext('2d');
    switch (orientation) {
      case 2: g.transform(-1, 0, 0, 1, rw, 0); break;
      case 3: g.transform(-1, 0, 0, -1, rw, rh); break;
      case 4: g.transform(1, 0, 0, -1, 0, rh); break;
      case 5: g.transform(0, 1, 1, 0, 0, 0); break;
      case 6: g.transform(0, 1, -1, 0, rh, 0); break;
      case 7: g.transform(0, -1, -1, 0, rh, rw); break;
      case 8: g.transform(0, -1, 1, 0, 0, rw); break;
      default: break;
    }
    g.drawImage(img, 0, 0, rw, rh);

    var out = c1;
    if (mode === 'cover') {
      out = document.createElement('canvas');
      out.width = Math.min(w, c1.width);
      out.height = Math.min(h, c1.height);
      out.getContext('2d').drawImage(c1, Math.max(0, (c1.width - out.width) / 2), Math.max(0, (c1.height - out.height) / 2),
        out.width, out.height, 0, 0, out.width, out.height);
    }
    var data = out.toDataURL('image/jpeg', quality || 0.82);
    // free the canvas memory right away (matters on a 1 GB iPhone)
    c1.width = c1.height = 0;
    return data;
  }

  /**
   * Picked image file -> JPEG data URL. mode "cover" crops to exactly w x h, "contain" fits inside w x h.
   */
  JOS.loadImageFile = function (file, w, h, mode, quality) {
    var orientation = 1;
    return readArrayBuffer(file).then(function (buf) {
      orientation = AUTO_ORIENT ? 1 : exifOrientation(buf);
      return loadImg(file);
    }).then(function (res) {
      var data = renderImage(res.img, orientation, w, h, mode, quality);
      URL.revokeObjectURL(res.url);
      return data;
    });
  };

  /** Image URL (e.g. a data URL that is already upright) -> resized JPEG data URL. */
  JOS.resizeImage = function (src, w, h, mode, quality) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(renderImage(img, 1, w, h, mode, quality)); };
      img.onerror = function () { reject(new Error('Could not read this image.')); };
      img.src = src;
    });
  };
})();
