/*
 * Small system features: notification badges on app icons (cleared when the app opens), music controls on the
 * lock screen, "Reduce motion" (class on .os, see os-extras in media.css).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
  var PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/>' +
    '<rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>';
  var NEXT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 6v12l8.5-6zM14 6v12l8.5-6z"/></svg>';

  /* ---------- badges ---------- */

  function badges() {
    var counts = {};
    JOS.notifications.list().forEach(function (n) { counts[n.app] = (counts[n.app] || 0) + 1; });
    var icons = document.querySelectorAll('.icon[data-app]');
    for (var i = 0; i < icons.length; i++) {
      var icon = icons[i];
      var n = counts[icon.getAttribute('data-app')] || 0;
      var b = icon.querySelector('.badge');
      if (!n) {
        if (b) b.parentNode.removeChild(b);
        continue;
      }
      if (!b) {
        b = JOS.el('span', 'badge');
        icon.appendChild(b);
      }
      b.textContent = n > 9 ? '9+' : String(n);
    }
  }

  function clearFor(id) {
    JOS.notifications.list().forEach(function (n) {
      if (n.app === id) JOS.notifications.remove(n.id);
    });
  }

  /* ---------- lock screen music ---------- */

  var card, art, text, playBtn;

  function buildMusic() {
    card = JOS.el('div', 'lock-music');
    art = JOS.el('div', 'lock-music-art');
    text = JOS.el('div', 'cc-music-text');
    playBtn = JOS.el('button', 'cc-music-btn');
    playBtn.type = 'button';
    var next = JOS.el('button', 'cc-music-btn');
    next.type = 'button';
    next.innerHTML = NEXT;
    card.appendChild(art);
    card.appendChild(text);
    card.appendChild(playBtn);
    card.appendChild(next);
    JOS.tap(playBtn, function () { JOS.music.toggle(); });
    JOS.tap(next, function () { JOS.music.next(false); });
    JOS.$('lock').appendChild(card);
  }

  function music() {
    var t = JOS.music && JOS.music.current();
    card.style.display = t ? '' : 'none';
    if (!t) return;
    art.innerHTML = '';
    art.appendChild(JOS.musicArt(t, 'mini'));
    text.innerHTML = '<b>' + JOS.escapeHtml(t.title) + '</b><small>' + JOS.escapeHtml(t.artist || 'Unknown artist') + '</small>';
    playBtn.innerHTML = JOS.music.playing() ? PAUSE : PLAY;
  }

  /* ---------- reduce motion ---------- */

  function motion() {
    JOS.root.classList.toggle('reduce-motion', !!JOS.settings.get('reduceMotion'));
  }

  JOS.on('ready', function () {
    buildMusic();
    music();
    badges();
    motion();
    JOS.on('notifications', badges);
    JOS.on('apps', function () { setTimeout(badges, 0); });
    JOS.on('settings', function (e) {
      if (e.key === 'reduceMotion') motion();
      if (e.key === 'widget') setTimeout(badges, 0);
    });
    JOS.on('app-open', clearFor);
    JOS.on('music', music);
  });
})();
