/*
 * JUSTAOS notifications: banner at the top (tap = open app, swipe up = dismiss), list on the lock screen,
 * chime sound. "Do Not Disturb" keeps them silent and banner-free (they still land in the list).
 * Saved: localStorage "justaos.notifications" (newest first, max 20).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var MAX = 20;
  var SHOW_MS = 5000;
  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  var list = JOS.store.get('notifications', []);
  if (!Array.isArray(list)) list = [];
  var bannerEl = null;
  var hideTimer = null;
  var shown = null;

  function save() {
    JOS.store.set('notifications', list);
    JOS.emit('notifications', list);
  }

  function timeAgo(t) {
    var s = Math.floor((Date.now() - t) / 1000);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }

  /** Builds a notification card (used by the banner and the lock screen). */
  function card(n) {
    var app = JOS.apps[n.app] || JOS.apps.about;
    var el = JOS.el('div', 'note-card');
    var head = JOS.el('div', 'note-head');
    var art = JOS.iconArt(app);
    art.className += ' mini';
    head.appendChild(art);
    head.appendChild(JOS.el('span', 'note-app', app.name));
    head.appendChild(JOS.el('span', 'note-time', timeAgo(n.time)));
    el.appendChild(head);
    el.appendChild(JOS.el('b', 'note-title', n.title));
    if (n.text) el.appendChild(JOS.el('div', 'note-text', n.text));
    return el;
  }

  function placeBanner(y, animated) {
    bannerEl.style.transition = animated ? 'transform 0.38s ' + EASE : 'none';
    bannerEl.style.transform = 'translate3d(0,' + y + 'px,0)';
  }

  function hideBanner() {
    clearTimeout(hideTimer);
    if (!shown) return;
    shown = null;
    placeBanner(-160, true);
  }

  function showBanner(n) {
    if (!bannerEl) {
      bannerEl = JOS.$('banner');
      JOS.track(bannerEl, {
        start: function () { return !!shown; },
        move: function (s) {
          clearTimeout(hideTimer);
          placeBanner(Math.min(0, s.dy), false);
        },
        end: function (s) {
          if (!shown) return;
          var n0 = shown;
          if (Math.abs(s.dy) < 8 && Math.abs(s.dx) < 8) {
            hideBanner();
            JOS.launch(n0.app, n0.params);
          } else if (s.dy < -30 || s.vy < -0.3) {
            hideBanner();
          } else {
            placeBanner(0, true);
            hideTimer = setTimeout(hideBanner, SHOW_MS);
          }
        }
      });
    }
    bannerEl.innerHTML = '';
    bannerEl.appendChild(card(n));
    shown = n;
    placeBanner(-160, false);
    JOS.reflow(bannerEl);
    placeBanner(0, true);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideBanner, SHOW_MS);
  }

  /** n: { app, title, text, params, sound (default true) } */
  JOS.notify = function (n) {
    var item = {
      id: Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      app: n.app,
      title: n.title,
      text: n.text || '',
      params: n.params || null,
      time: Date.now()
    };
    list.unshift(item);
    if (list.length > MAX) list.length = MAX;
    save();
    var dnd = JOS.settings.get('dnd');
    if (!dnd && n.sound !== false) JOS.sound.chime(2);
    if (!dnd && !JOS.state.locked && !JOS.state.booting) showBanner(item);
    return item;
  };

  JOS.notifications = {
    list: function () { return list.slice(); },
    card: card,
    remove: function (id) {
      list = list.filter(function (n) { return n.id !== id; });
      save();
    },
    clear: function () {
      list = [];
      save();
    }
  };
})();
