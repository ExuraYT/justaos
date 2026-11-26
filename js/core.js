/*
 * JUSTAOS core: namespace, storage, DOM helpers, event bus, touch + mouse tracking.
 * ES2017 only (Safari 12): no ?. / ?? / class fields / object spread / optional catch binding.
 */
(function () {
  'use strict';

  var JOS = window.JOS = window.JOS || {};

  JOS.VERSION = '0.7.0';
  JOS.MILESTONE = 'M5';

  JOS.state = {
    booting: true,
    locked: true,
    appOpen: false,
    busy: false
  };

  /* ---------- storage (localStorage, prefixed; private mode may throw) ---------- */

  var PREFIX = 'justaos.';

  JOS.store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem(PREFIX + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },
    set: function (key, value) {
      try {
        window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    },
    remove: function (key) {
      try {
        window.localStorage.removeItem(PREFIX + key);
      } catch (e) { /* ignore */ }
    },
    clearAll: function () {
      JOS.store.clearPrefix('');
    },
    /** Removes every key that starts with "justaos." + prefix. */
    clearPrefix: function (prefix) {
      try {
        var keys = [];
        for (var i = 0; i < window.localStorage.length; i++) {
          var k = window.localStorage.key(i);
          if (k && k.indexOf(PREFIX + prefix) === 0) keys.push(k);
        }
        keys.forEach(function (k) { window.localStorage.removeItem(k); });
      } catch (e) { /* ignore */ }
    },
    available: function () {
      try {
        window.localStorage.setItem(PREFIX + '_probe', '1');
        window.localStorage.removeItem(PREFIX + '_probe');
        return true;
      } catch (e) {
        return false;
      }
    }
  };

  /* ---------- DOM helpers ---------- */

  JOS.$ = function (id) {
    return document.getElementById(id);
  };

  JOS.el = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };

  /** Rect of an element relative to the OS root (the phone screen). */
  JOS.rectIn = function (node) {
    var r = node.getBoundingClientRect();
    var o = JOS.root.getBoundingClientRect();
    return {
      left: r.left - o.left,
      top: r.top - o.top,
      width: r.width,
      height: r.height,
      right: r.right - o.left,
      bottom: r.bottom - o.top
    };
  };

  JOS.size = function () {
    return { width: JOS.root.clientWidth, height: JOS.root.clientHeight };
  };

  /** Forces a style flush so the next change animates. */
  JOS.reflow = function (node) {
    return node.offsetWidth;
  };

  JOS.clamp = function (v, min, max) {
    return v < min ? min : (v > max ? max : v);
  };

  /* ---------- event bus ---------- */

  var handlers = {};

  JOS.on = function (name, fn) {
    (handlers[name] = handlers[name] || []).push(fn);
  };

  JOS.off = function (name, fn) {
    var list = handlers[name];
    if (!list) return;
    var i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  };

  JOS.emit = function (name, data) {
    (handlers[name] || []).slice().forEach(function (fn) {
      try {
        fn(data);
      } catch (e) {
        if (window.console) console.error(e);
      }
    });
  };

  /* ---------- gestures ----------
   * JOS.track(el, { start(s, e) -> false to ignore, move(s, e), end(s, e) })
   * s = { startX, startY, x, y, dx, dy, vx, vy (px/ms), target, touch, cancelled, t0 }
   * Coordinates are relative to the OS root. Touch first; mouse for PC testing. Mouse events that
   * browsers synthesize right after a touch are ignored.
   */

  var lastTouchEnd = 0;

  function pointOf(e) {
    var t = (e.changedTouches && e.changedTouches.length) ? e.changedTouches[0] : e;
    var o = JOS.root.getBoundingClientRect();
    return { x: t.clientX - o.left, y: t.clientY - o.top };
  }

  JOS.track = function (el, opts) {
    var s = null;

    function begin(e, isTouch) {
      if (s) return false;
      var p = pointOf(e);
      var now = Date.now();
      s = {
        startX: p.x, startY: p.y, x: p.x, y: p.y, dx: 0, dy: 0,
        vx: 0, vy: 0, lastX: p.x, lastY: p.y, lastT: now, t0: now,
        target: e.target, touch: isTouch, cancelled: false
      };
      if (opts.start && opts.start(s, e) === false) {
        s = null;
        return false;
      }
      return true;
    }

    function update(e) {
      var p = pointOf(e);
      var now = Date.now();
      var dt = now - s.lastT;
      if (dt > 0) {
        s.vx = 0.6 * ((p.x - s.lastX) / dt) + 0.4 * s.vx;
        s.vy = 0.6 * ((p.y - s.lastY) / dt) + 0.4 * s.vy;
      }
      s.lastX = p.x;
      s.lastY = p.y;
      s.lastT = now;
      s.x = p.x;
      s.y = p.y;
      s.dx = p.x - s.startX;
      s.dy = p.y - s.startY;
    }

    function move(e) {
      if (!s) return;
      update(e);
      if (opts.move) opts.move(s, e);
    }

    function finish(e, cancelled) {
      if (!s) return;
      var done = s;
      s = null;
      if (Date.now() - done.lastT > 90) {
        done.vx = 0;
        done.vy = 0;
      }
      done.cancelled = !!cancelled;
      if (opts.end) opts.end(done, e);
    }

    el.addEventListener('touchstart', function (e) {
      if (e.touches.length > 1) return;
      begin(e, true);
    }, { passive: true });

    el.addEventListener('touchmove', function (e) {
      if (s && s.touch) move(e);
    }, { passive: true });

    el.addEventListener('touchend', function (e) {
      lastTouchEnd = Date.now();
      if (s && s.touch) finish(e, false);
    });

    el.addEventListener('touchcancel', function (e) {
      lastTouchEnd = Date.now();
      if (s && s.touch) finish(e, true);
    });

    function onMouseMove(e) {
      move(e);
    }

    function onMouseUp(e) {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      finish(e, false);
    }

    el.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || Date.now() - lastTouchEnd < 800) return;
      if (begin(e, false)) {
        e.preventDefault();
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      }
    });

    return {
      active: function () { return !!s; }
    };
  };

  /** Fast tap for buttons: fires on touchend / click without the iOS delay, once per tap. */
  JOS.tap = function (el, fn) {
    var touched = 0;
    var sx = 0;
    var sy = 0;
    el.addEventListener('touchstart', function (e) {
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      touched = Date.now();
      var t = e.changedTouches[0];
      if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) return; // was a scroll
      e.preventDefault();
      fn(e);
    });
    el.addEventListener('click', function (e) {
      if (Date.now() - touched < 800) return;
      fn(e);
    });
  };

  /* ---------- page-level guards (no rubber-banding, no pinch zoom) ---------- */

  JOS.installGuards = function () {
    document.addEventListener('touchmove', function (e) {
      var n = e.target;
      while (n && n !== document.body) {
        if (n.classList && n.classList.contains('scroll') && !JOS.gestureLock) return;
        n = n.parentNode;
      }
      e.preventDefault();
    }, { passive: false });

    document.addEventListener('gesturestart', function (e) {
      e.preventDefault();
    });

    document.addEventListener('contextmenu', function (e) {
      e.preventDefault();
    });

    /* iOS lets a scroll container hand the swipe on to the page when it is at its top/bottom.
       Keeping it 1 px away from the ends stops that. */
    document.addEventListener('touchstart', function (e) {
      var n = e.target;
      while (n && n !== document.body) {
        if (n.classList && n.classList.contains('scroll')) {
          if (n.scrollTop <= 0) n.scrollTop = 1;
          else if (n.scrollTop + n.clientHeight >= n.scrollHeight) n.scrollTop = n.scrollHeight - n.clientHeight - 1;
          return;
        }
        n = n.parentNode;
      }
    }, { passive: true });
  };

  /* ---------- wallpaper streaks (brand motif) ---------- */

  var wallpaperId = 0;

  JOS.paintWallpaper = function (node) {
    wallpaperId++;
    var g = 'jos-streak-' + wallpaperId;
    node.innerHTML =
      '<svg viewBox="0 0 375 667" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + g + '" x1="1" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fff" stop-opacity="0.55"/>' +
      '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
      '<g stroke="url(#' + g + ')" stroke-linecap="round" fill="none">' +
      '<path d="M300 -10 L40 440" stroke-width="1.6"/>' +
      '<path d="M342 -10 L118 380" stroke-width="1"/>' +
      '<path d="M372 40 L196 350" stroke-width="2.4"/>' +
      '</g></svg>';
  };
})();
