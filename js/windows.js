/*
 * JUSTAOS app windows: open from the icon, close back into it. Home gesture = drag the bar at the
 * bottom up (or tap it). One app is open at a time.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  var OPEN_MS = 400;
  var CLOSE_MS = 360;

  var layer, homeEl, homebar;
  var open = null; // { id, app, win }

  /** Transform that shrinks the full-screen window onto an icon tile (or a neutral spot). */
  function iconTransform(art) {
    var size = JOS.size();
    if (!art) return 'translate3d(0,' + Math.round(size.height * 0.08) + 'px,0) scale(0.6)';
    var r = JOS.rectIn(art);
    var cx = r.left + r.width / 2 - size.width / 2;
    var cy = r.top + r.height / 2 - size.height / 2;
    return 'translate3d(' + cx + 'px,' + cy + 'px,0) scale(' + (r.width / size.width) + ',' + (r.height / size.height) + ')';
  }

  function openApp(id, art, params) {
    var app = JOS.apps[id];
    if (!app || open || JOS.state.busy || JOS.state.locked) return;
    JOS.state.busy = true;

    var win = JOS.el('div', 'window anim' + (app.dark ? ' dark-app' : '') + (app.header === false ? ' no-head' : ''));
    win.setAttribute('data-app', id);
    if (app.header !== false) {
      var head = JOS.el('div', 'win-head');
      head.appendChild(JOS.el('div', 'win-title', app.name));
      win.appendChild(head);
    }
    var body = JOS.el('div', 'win-body' + (app.fixed ? ' fixed' : ' scroll'));
    win.appendChild(body);
    try {
      app.render(body, app, win, params || {});
    } catch (e) {
      body.appendChild(JOS.el('p', null, 'This app crashed: ' + e.message));
      if (window.console) console.error(e);
    }

    win.style.transition = 'none';
    win.style.transform = iconTransform(art);
    win.style.opacity = '0';
    layer.appendChild(win);
    JOS.reflow(win);

    open = { id: id, app: app, win: win };
    JOS.state.appOpen = true;
    JOS.root.classList.add('app-open');
    JOS.root.classList.toggle('app-dark', !!app.dark);
    homeEl.classList.add('behind');

    win.style.transition = 'transform ' + OPEN_MS + 'ms ' + EASE + ', opacity 180ms linear';
    win.style.transform = 'translate3d(0,0,0)';
    win.style.opacity = '1';
    setTimeout(function () {
      win.classList.remove('anim');
      win.style.transition = '';
      JOS.state.busy = false;
    }, OPEN_MS + 20);
    JOS.emit('app-open', id);
  }

  function closeApp(instant) {
    if (!open) return;
    var o = open;
    open = null;
    JOS.state.busy = true;
    homeEl.classList.remove('behind');
    JOS.root.classList.remove('app-open');
    JOS.root.classList.remove('app-dark');

    function done() {
      if (o.win.parentNode) o.win.parentNode.removeChild(o.win);
      if (o.app.onClose) {
        try { o.app.onClose(o.win); } catch (e) { if (window.console) console.error(e); }
      }
      JOS.state.appOpen = false;
      JOS.state.busy = false;
      JOS.emit('app-close', o.id);
    }

    if (instant) {
      done();
      return;
    }
    o.win.classList.add('anim');
    o.win.style.transition = 'transform ' + CLOSE_MS + 'ms ' + EASE + ', opacity 200ms linear 140ms';
    o.win.style.transform = iconTransform(JOS.home.iconArt(o.id));
    o.win.style.opacity = '0';
    setTimeout(done, CLOSE_MS + 20);
  }

  /* ---------- home gesture ---------- */

  function installHomeGesture() {
    JOS.track(homebar, {
      start: function () {
        return !!open && !JOS.state.busy;
      },
      move: function (s) {
        if (!open) return;
        var dy = Math.min(0, s.dy);
        var p = Math.min(1, -dy / 320);
        open.win.classList.add('anim');
        open.win.style.transition = 'none';
        open.win.style.transform = 'translate3d(' + (s.dx * 0.3) + 'px,' + (dy * 0.7) + 'px,0) scale(' + (1 - p * 0.3) + ')';
      },
      end: function (s) {
        if (!open) return;
        var tap = Math.abs(s.dx) < 8 && Math.abs(s.dy) < 8;
        if (tap || s.dy < -70 || s.vy < -0.45) {
          closeApp(false);
          return;
        }
        var win = open.win;
        win.style.transition = 'transform 0.3s ' + EASE;
        win.style.transform = 'translate3d(0,0,0)';
        setTimeout(function () { win.classList.remove('anim'); win.style.transition = ''; }, 320);
      }
    });
  }

  JOS.openApp = openApp;
  JOS.closeApp = closeApp;

  /** Opens an app from anywhere (search, notifications, control centre, other apps). */
  JOS.launch = function (id, params) {
    if (!JOS.apps[id] || JOS.state.booting) return;
    if (JOS.state.locked) {
      JOS.lock.requestUnlock(function () { JOS.launch(id, params); });
      return;
    }
    if (JOS.state.busy) {
      setTimeout(function () { JOS.launch(id, params); }, 450);
      return;
    }
    if (JOS.search && JOS.search.isOpen()) JOS.search.close();
    if (open && open.id === id) {
      if (open.app.onParams) open.app.onParams(params || {}, open.win);
      return;
    }
    if (open) closeApp(true);
    if (JOS.home.isEditing()) JOS.home.exitEdit();
    openApp(id, JOS.home.iconArt(id), params);
  };

  JOS.windows = {
    init: function () {
      layer = JOS.$('windows');
      homeEl = JOS.$('home');
      homebar = JOS.$('homebar');
      installHomeGesture();
    },
    isOpen: function () {
      return !!open;
    },
    openId: function () {
      return open ? open.id : null;
    }
  };
})();
