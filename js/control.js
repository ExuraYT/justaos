/*
 * JUSTAOS control centre: pull down from the top edge (status bar strip). Toggles (dark mode, do not
 * disturb, sounds, lock), brightness (a dark overlay - a web app cannot change the real screen brightness),
 * theme colours and app shortcuts. Close: tap the dimmed area or push the panel up.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  var layer, dim, panel, pullzone, statusLine, sliderFill, tiles = {}, swatches = {};
  var musicRow, musicArt, musicText, musicPlay;

  var PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
  var PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/>' +
    '<rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>';
  var NEXT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 6v12l8.5-6zM14 6v12l8.5-6z"/></svg>';

  function refreshMusic() {
    var t = JOS.music && JOS.music.current();
    musicRow.style.display = t ? '' : 'none';
    if (!t) return;
    musicArt.innerHTML = '';
    musicArt.appendChild(JOS.musicArt(t, 'mini'));
    musicText.innerHTML = '<b>' + JOS.escapeHtml(t.title) + '</b><small>' + JOS.escapeHtml(t.artist || 'Unknown artist') + '</small>';
    musicPlay.innerHTML = JOS.music.playing() ? PAUSE : PLAY;
  }
  var isOpen = false;
  var panelH = 460;

  var ICONS = {
    dark: '<path d="M14.5 3.5a8 8 0 1 0 6 11.8A7 7 0 0 1 14.5 3.5z"/>',
    dnd: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>',
    sounds: '<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.4"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'
  };

  function svg(path) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }

  function setPanel(y, animated) {
    panel.style.transition = animated ? 'transform 0.4s ' + EASE : 'none';
    panel.style.transform = 'translate3d(0,' + y + 'px,0)';
    dim.style.transition = animated ? 'opacity 0.35s ease' : 'none';
    dim.style.opacity = String(JOS.clamp(1 + y / panelH, 0, 1));
  }

  function refresh() {
    tiles.dark.classList.toggle('on', !!JOS.settings.get('dark'));
    tiles.dnd.classList.toggle('on', !!JOS.settings.get('dnd'));
    tiles.sounds.classList.toggle('on', !!JOS.settings.get('sounds'));
    tiles.lock.classList.toggle('on', !!JOS.state.locked);
    var theme = JOS.settings.get('theme');
    Object.keys(swatches).forEach(function (k) { swatches[k].classList.toggle('on', k === theme); });
    sliderFill.style.transform = 'scaleX(' + brightnessPos(JOS.settings.get('brightness')) + ')';
    var parts = [navigator.onLine === false ? 'Offline' : 'Online'];
    if (JOS.clockService) {
      var t = JOS.clockService.timerStatus();
      if (t) parts.push('Timer ' + t);
      var sw = JOS.clockService.stopwatchStatus();
      if (sw) parts.push('Stopwatch ' + sw);
    }
    if (JOS.settings.get('dnd')) parts.push('Do Not Disturb');
    refreshMusic();
    statusLine.textContent = parts.join('  ·  ');
  }

  // brightness 0.25..1 <-> slider 0..1
  function brightnessPos(b) {
    return (JOS.clamp(b, 0.25, 1) - 0.25) / 0.75;
  }

  function open() {
    if (JOS.state.booting) return;
    isOpen = true;
    layer.classList.add('open');
    refresh();
    setPanel(0, true);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    setPanel(-panelH - 20, true);
    setTimeout(function () { if (!isOpen) layer.classList.remove('open'); }, 400);
  }

  function tile(id, label, onTap) {
    var t = JOS.el('button', 'cc-tile');
    t.type = 'button';
    t.innerHTML = '<span class="cc-round">' + svg(ICONS[id]) + '</span>';
    t.appendChild(JOS.el('span', 'cc-label', label));
    JOS.tap(t, function () {
      onTap();
      refresh();
    });
    tiles[id] = t;
    return t;
  }

  function build() {
    layer.innerHTML = '';
    dim = JOS.el('div', 'cc-dim');
    panel = JOS.el('div', 'cc-panel');
    layer.appendChild(dim);
    layer.appendChild(panel);

    var row = JOS.el('div', 'cc-row cc-tiles');
    row.appendChild(tile('dark', 'Dark', function () { JOS.settings.set('dark', !JOS.settings.get('dark')); }));
    row.appendChild(tile('dnd', 'Silent', function () { JOS.settings.set('dnd', !JOS.settings.get('dnd')); }));
    row.appendChild(tile('sounds', 'Sounds', function () { JOS.settings.set('sounds', !JOS.settings.get('sounds')); }));
    row.appendChild(tile('lock', 'Lock', function () {
      close();
      if (!JOS.state.locked) setTimeout(function () { JOS.lock.lock(); }, 250);
    }));
    panel.appendChild(row);

    var slider = JOS.el('div', 'cc-slider');
    sliderFill = JOS.el('i');
    slider.appendChild(sliderFill);
    var sun = JOS.el('span', 'cc-sun');
    sun.innerHTML = svg(ICONS.sun);
    slider.appendChild(sun);
    panel.appendChild(slider);
    JOS.track(slider, {
      start: function (s) { setFromX(s.x); return true; },
      move: function (s) { setFromX(s.x); },
      end: function () { JOS.settings.set('brightness', currentBrightness); }
    });

    var currentBrightness = JOS.settings.get('brightness');
    function setFromX(x) {
      var r = JOS.rectIn(slider);
      var p = JOS.clamp((x - r.left) / r.width, 0, 1);
      currentBrightness = 0.25 + p * 0.75;
      sliderFill.style.transform = 'scaleX(' + p + ')';
      JOS.$('brightness').style.opacity = String((1 - currentBrightness) * 0.8);
    }

    var sw = JOS.el('div', 'cc-row cc-swatches');
    Object.keys(JOS.THEMES).forEach(function (id) {
      var t = JOS.THEMES[id];
      var b = JOS.el('button', 'cc-swatch');
      b.type = 'button';
      b.title = t.name;
      b.style.backgroundImage = 'linear-gradient(160deg, ' + t.stops[0] + ', ' + t.stops[3] + ')';
      JOS.tap(b, function () {
        JOS.settings.set('theme', id);
        refresh();
      });
      swatches[id] = b;
      sw.appendChild(b);
    });
    panel.appendChild(sw);

    var shortcuts = JOS.el('div', 'cc-row cc-shortcuts');
    [
      { app: 'clock', label: 'Timer', params: { tab: 'timer' } },
      { app: 'clock', label: 'Stopwatch', params: { tab: 'stopwatch' } },
      { app: 'calculator', label: 'Calculator' },
      { app: 'notes', label: 'New note', params: { newNote: true } }
    ].forEach(function (sc) {
      var b = JOS.el('button', 'cc-short');
      b.type = 'button';
      var art = JOS.iconArt(JOS.apps[sc.app]);
      art.className += ' mini';
      b.appendChild(art);
      b.appendChild(JOS.el('span', 'cc-label', sc.label));
      JOS.tap(b, function () {
        close();
        setTimeout(function () { JOS.launch(sc.app, sc.params); }, 200);
      });
      shortcuts.appendChild(b);
    });
    panel.appendChild(shortcuts);

    musicRow = JOS.el('div', 'cc-music');
    musicArt = JOS.el('div', 'cc-music-art');
    musicText = JOS.el('div', 'cc-music-text');
    musicPlay = JOS.el('button', 'cc-music-btn');
    musicPlay.type = 'button';
    var musicNext = JOS.el('button', 'cc-music-btn');
    musicNext.type = 'button';
    musicNext.innerHTML = NEXT;
    musicRow.appendChild(musicArt);
    musicRow.appendChild(musicText);
    musicRow.appendChild(musicPlay);
    musicRow.appendChild(musicNext);
    JOS.tap(musicPlay, function () { JOS.music.toggle(); });
    JOS.tap(musicNext, function () { JOS.music.next(false); });
    JOS.tap(musicText, function () {
      close();
      setTimeout(function () { JOS.launch('music'); }, 200);
    });
    musicRow.style.display = 'none';
    panel.appendChild(musicRow);

    statusLine = JOS.el('div', 'cc-status');
    panel.appendChild(statusLine);
    panel.appendChild(JOS.el('div', 'cc-grip'));

    JOS.tap(dim, close);
    JOS.track(panel, {
      start: function (s) {
        if (!isOpen) return false;
        return !(s.target.closest && s.target.closest('.cc-slider'));
      },
      move: function (s) {
        if (Math.abs(s.dy) > 6) setPanel(Math.min(0, s.dy), false);
      },
      end: function (s) {
        if (s.dy < -60 || s.vy < -0.4) close();
        else setPanel(0, true);
      }
    });
  }

  JOS.control = {
    init: function () {
      layer = JOS.$('control');
      pullzone = JOS.$('pullzone');
      build();
      panelH = 470;
      setPanel(-panelH - 20, false);
      JOS.track(pullzone, {
        start: function () {
          if (JOS.state.booting || isOpen) return false;
          layer.classList.add('open');
          refresh();
          panelH = panel.offsetHeight || panelH;
          return true;
        },
        move: function (s) {
          setPanel(Math.min(0, -panelH + Math.max(0, s.dy) * 1.1), false);
        },
        end: function (s) {
          var tap = Math.abs(s.dy) < 8 && Math.abs(s.dx) < 8;
          if (tap || s.dy > 90 || s.vy > 0.4) open();
          else {
            isOpen = true;
            close();
          }
        }
      });
      JOS.on('settings', function () { if (isOpen) refresh(); });
      JOS.on('music', function () { if (isOpen) refreshMusic(); });
      JOS.on('tick', function () { if (isOpen) refresh(); });
    },
    open: open,
    close: close,
    isOpen: function () { return isOpen; }
  };
})();
