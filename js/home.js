/*
 * JUSTAOS home screen: icon pages (4 x 5), page swiping, dock (max 4), edit mode with drag & drop.
 * Layout is saved in localStorage "justaos.layout" = { pages: [[appId...]...], dock: [appId...] }.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var COLS = 4;
  var ROWS = 5;
  var PER_PAGE = COLS * ROWS;
  var DOCK_MAX = 4;
  var ROW_H = 92;
  var PAD_X = 10;
  var LONG_PRESS = 480;
  var EDGE = 22;
  var EDGE_DELAY = 600;
  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  var WIDGET_ROWS = 2;

  var DEFAULT_LAYOUT = {
    pages: [['weather', 'clock', 'calculator', 'gallery', 'store'], ['about']],
    dock: ['notes', 'browser', 'music', 'settings']
  };

  var home, pagesEl, track, dotsEl, dockEl, doneBtn;
  var layout = null;
  var iconEls = {};
  var pageEls = [];
  var current = 0;
  var editing = false;
  var width = 375;
  var ghost = null;
  var widgetEl = null;

  function widgetOn() {
    return !!JOS.settings.get('widget');
  }

  /** Icons that fit on page p (the first page loses two rows to the widget). */
  function capacity(p) {
    return (p === 0 && widgetOn()) ? PER_PAGE - WIDGET_ROWS * COLS : PER_PAGE;
  }

  /* ---------- layout data ---------- */

  function cleanLayout(saved) {
    var src = (saved && Array.isArray(saved.pages) && Array.isArray(saved.dock)) ? saved : DEFAULT_LAYOUT;
    var seen = {};
    var out = { pages: [], dock: [] };

    function accept(id) {
      if (!JOS.apps[id] || seen[id]) return false;
      seen[id] = true;
      return true;
    }

    src.dock.forEach(function (id) {
      if (out.dock.length < DOCK_MAX && accept(id)) out.dock.push(id);
    });
    src.pages.forEach(function (page) {
      if (!Array.isArray(page)) return;
      var list = [];
      var cap = capacity(out.pages.length);
      page.forEach(function (id) {
        if (list.length < cap && accept(id)) list.push(id);
      });
      if (list.length) out.pages.push(list);
    });
    // apps that are new (or got lost) go to the end
    Object.keys(JOS.apps).forEach(function (id) {
      if (seen[id]) return;
      seen[id] = true;
      var last = out.pages[out.pages.length - 1];
      if (!last || last.length >= capacity(out.pages.length - 1)) {
        last = [];
        out.pages.push(last);
      }
      last.push(id);
    });
    if (!out.pages.length) out.pages.push([]);
    return out;
  }

  function save() {
    JOS.store.set('layout', {
      pages: layout.pages.filter(function (p) { return p.length > 0; }),
      dock: layout.dock.slice()
    });
  }

  /** Where an app is: { zone: 'dock'|'page', page, index } */
  function locate(id) {
    var i = layout.dock.indexOf(id);
    if (i >= 0) return { zone: 'dock', page: -1, index: i };
    for (var p = 0; p < layout.pages.length; p++) {
      i = layout.pages[p].indexOf(id);
      if (i >= 0) return { zone: 'page', page: p, index: i };
    }
    return null;
  }

  function removeId(id) {
    var loc = locate(id);
    if (!loc) return;
    if (loc.zone === 'dock') layout.dock.splice(loc.index, 1);
    else layout.pages[loc.page].splice(loc.index, 1);
  }

  /** Moves an app to a target slot; full pages push their last icon onto the next page. */
  function moveId(id, target) {
    removeId(id);
    if (target.zone === 'dock') {
      layout.dock.splice(target.index, 0, id);
      return;
    }
    layout.pages[target.page].splice(target.index, 0, id);
    normalize(target.page);
  }

  /** Full pages push their last icons onto the next page. */
  function normalize(from) {
    for (var p = from || 0; p < layout.pages.length; p++) {
      while (layout.pages[p].length > capacity(p)) {
        if (p + 1 >= layout.pages.length) layout.pages.push([]);
        layout.pages[p + 1].unshift(layout.pages[p].pop());
      }
    }
  }

  function trailingEmptyPage() {
    var last = layout.pages[layout.pages.length - 1];
    if (last && last.length) layout.pages.push([]);
  }

  function dropEmptyPages() {
    layout.pages = layout.pages.filter(function (p) { return p.length > 0; });
    if (!layout.pages.length) layout.pages.push([]);
  }

  /* ---------- rendering ---------- */

  function makeIcon(id) {
    var app = JOS.apps[id];
    var icon = JOS.el('div', 'icon');
    icon.setAttribute('data-app', id);
    icon.appendChild(JOS.iconArt(app));
    icon.appendChild(JOS.el('div', 'icon-label', app.name));
    return icon;
  }

  function makeWidget() {
    var w = JOS.el('div', 'widget');
    w.innerHTML = '<div class="widget-time"></div><div class="widget-date"></div>' +
      '<div class="widget-greet"></div><div class="widget-extra"></div>';
    return w;
  }

  function updateWidget(d) {
    if (!widgetEl || !widgetOn()) return;
    d = d || new Date();
    widgetEl.children[0].textContent = JOS.formatTime(d, { suffix: true });
    widgetEl.children[1].textContent = JOS.formatDate(d);
    widgetEl.children[2].textContent = JOS.greeting(d);
    var extra = [];
    if (JOS.weatherService) {
      var w = JOS.weatherService.summary();
      if (w) extra.push(w);
    }
    if (JOS.clockService) {
      var t = JOS.clockService.timerStatus();
      if (t) extra.push('Timer ' + t);
      var a = JOS.clockService.nextAlarm();
      if (a) extra.push('Alarm ' + a);
    }
    widgetEl.children[3].textContent = extra.join('  ·  ');
  }

  function ensurePages(n) {
    while (pageEls.length < n) {
      var page = JOS.el('div', 'page');
      page.style.left = (pageEls.length * 100) + '%';
      track.appendChild(page);
      pageEls.push(page);
    }
    while (pageEls.length > n) {
      track.removeChild(pageEls.pop());
    }
  }

  function renderDots() {
    var n = layout.pages.length;
    if (dotsEl.children.length !== n) {
      dotsEl.innerHTML = '';
      for (var i = 0; i < n; i++) dotsEl.appendChild(JOS.el('i'));
    }
    for (var j = 0; j < n; j++) {
      dotsEl.children[j].className = j === current ? 'on' : '';
    }
    dotsEl.style.visibility = n > 1 ? 'visible' : 'hidden';
  }

  function measure() {
    var m = {};
    Object.keys(iconEls).forEach(function (id) {
      m[id] = iconEls[id].getBoundingClientRect();
    });
    return m;
  }

  /** FLIP: icons jump to their new place, then slide there from where they were. */
  function flip(before) {
    var moved = [];
    Object.keys(iconEls).forEach(function (id) {
      var a = before[id];
      if (!a) return;
      var icon = iconEls[id];
      var b = icon.getBoundingClientRect();
      var dx = a.left - b.left;
      var dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      if (Math.abs(dx) > width * 0.9) return; // came from another page: just appear
      icon.style.transition = 'none';
      icon.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      moved.push(icon);
    });
    if (!moved.length) return;
    JOS.reflow(home);
    moved.forEach(function (icon) {
      icon.style.transition = '';
      icon.style.transform = '';
    });
  }

  function render(animate) {
    var before = animate ? measure() : null;
    ensurePages(layout.pages.length);
    if (widgetOn()) {
      if (pageEls[0].firstChild !== widgetEl) pageEls[0].insertBefore(widgetEl, pageEls[0].firstChild);
      updateWidget();
    } else if (widgetEl.parentNode) {
      widgetEl.parentNode.removeChild(widgetEl);
    }
    layout.pages.forEach(function (ids, p) {
      ids.forEach(function (id) { pageEls[p].appendChild(iconEls[id]); });
    });
    layout.dock.forEach(function (id) { dockEl.appendChild(iconEls[id]); });
    if (current > layout.pages.length - 1) {
      current = layout.pages.length - 1;
      setTrack(-current * width, false);
    }
    renderDots();
    if (before) flip(before);
  }

  function setTrack(x, animated) {
    track.style.transition = animated ? 'transform 0.36s ' + EASE : 'none';
    track.style.transform = 'translate3d(' + x + 'px,0,0)';
  }

  function goPage(i, animated) {
    current = JOS.clamp(i, 0, layout.pages.length - 1);
    setTrack(-current * width, animated !== false);
    renderDots();
  }

  /* ---------- edit mode ---------- */

  function enterEdit() {
    if (editing) return;
    editing = true;
    home.classList.add('editing');
    trailingEmptyPage();
    render(false);
  }

  function exitEdit() {
    if (!editing) return;
    editing = false;
    home.classList.remove('editing');
    dropEmptyPages();
    render(false);
    goPage(current, true);
    save();
  }

  /* ---------- drag & drop ---------- */

  function placeGhost(s, scale) {
    ghost.style.transform = 'translate3d(' + (s.x - s.offX) + 'px,' + (s.y - s.offY) + 'px,0) scale(' + scale + ')';
  }

  function startDrag(s) {
    s.mode = 'drag';
    s.id = s.icon.getAttribute('data-app');
    var art = s.icon.querySelector('.icon-art');
    var r = JOS.rectIn(art);
    s.offX = s.x - r.left;
    s.offY = s.y - r.top;
    ghost = JOS.el('div', 'drag-ghost');
    ghost.appendChild(art.cloneNode(true));
    JOS.root.appendChild(ghost);
    ghost.style.transition = 'transform 0.18s ' + EASE;
    placeGhost(s, 1);
    JOS.reflow(ghost);
    placeGhost(s, 1.12);
    s.icon.classList.add('placeholder');
    JOS.gestureLock = true;
  }

  /** Target slot under the dragged icon's centre, or null. */
  function dropTarget(s) {
    var cx = s.x - s.offX + 30;
    var cy = s.y - s.offY + 30;
    var dock = JOS.rectIn(dockEl);
    var list;
    if (cy >= dock.top - 6) {
      list = layout.dock.filter(function (x) { return x !== s.id; });
      if (list.length >= DOCK_MAX) return null;
      var slot = dock.width / (list.length + 1);
      return { zone: 'dock', page: -1, index: JOS.clamp(Math.floor((cx - dock.left) / slot), 0, list.length) };
    }
    var area = JOS.rectIn(pagesEl);
    if (cy < area.top - 20 || cy > area.bottom) return null;
    var cellW = (area.width - 2 * PAD_X) / COLS;
    var col = JOS.clamp(Math.floor((cx - area.left - PAD_X) / cellW), 0, COLS - 1);
    var row = JOS.clamp(Math.floor((cy - area.top) / ROW_H), 0, ROWS - 1);
    if (current === 0 && widgetOn()) row = Math.max(0, row - WIDGET_ROWS);
    list = layout.pages[current].filter(function (x) { return x !== s.id; });
    var index = Math.min(row * COLS + col, list.length);
    if (index >= capacity(current)) index = capacity(current) - 1;
    return { zone: 'page', page: current, index: index };
  }

  function applyTarget(s) {
    var target = dropTarget(s);
    if (!target) return;
    var loc = locate(s.id);
    if (loc && loc.zone === target.zone && loc.page === target.page && loc.index === target.index) return;
    moveId(s.id, target);
    render(true);
  }

  function edgeCheck(s) {
    var size = JOS.size();
    var dir = 0;
    if (s.x < EDGE && current > 0) dir = -1;
    else if (s.x > size.width - EDGE && current < layout.pages.length - 1) dir = 1;
    if (dir === 0) {
      clearTimeout(s.edgeTimer);
      s.edgeTimer = null;
      return;
    }
    if (s.edgeTimer) return;
    s.edgeTimer = setTimeout(function () {
      s.edgeTimer = null;
      if (s.mode !== 'drag') return;
      goPage(current + dir, true);
      applyTarget(s);
      edgeCheck(s); // keep flipping while the finger stays at the edge
    }, EDGE_DELAY);
  }

  function dragMove(s) {
    placeGhost(s, 1.12);
    edgeCheck(s);
    applyTarget(s);
  }

  function dragEnd(s) {
    clearTimeout(s.edgeTimer);
    s.mode = 'done';
    JOS.gestureLock = false;
    var icon = iconEls[s.id];
    var g = ghost;
    ghost = null;
    trailingEmptyPage();
    render(true);
    var r = JOS.rectIn(icon.querySelector('.icon-art'));
    g.style.transition = 'transform 0.24s ' + EASE;
    g.style.transform = 'translate3d(' + r.left + 'px,' + r.top + 'px,0) scale(1)';
    setTimeout(function () {
      icon.classList.remove('placeholder');
      if (g.parentNode) g.parentNode.removeChild(g);
    }, 250);
    save();
  }

  /* ---------- gestures ---------- */

  function unpress(s) {
    if (s.icon) s.icon.classList.remove('pressed');
  }

  function swipeMove(s) {
    var x = s.base + s.dx;
    var min = -(layout.pages.length - 1) * width;
    if (x > 0) x = x / 3;
    if (x < min) x = min + (x - min) / 3;
    setTrack(x, false);
  }

  function swipeEnd(s) {
    var target = current;
    if (s.dx < -width / 3 || s.vx < -0.35) target = current + 1;
    else if (s.dx > width / 3 || s.vx > 0.35) target = current - 1;
    goPage(target, true);
  }

  function installGestures() {
    JOS.track(home, {
      start: function (s) {
        if (JOS.state.locked || JOS.state.appOpen || JOS.state.busy || JOS.state.booting) return false;
        if (s.target.closest && s.target.closest('.edit-done')) return false;
        s.icon = s.target.closest ? s.target.closest('.icon') : null;
        s.widget = !!(s.target.closest && s.target.closest('.widget'));
        s.inPages = !!(s.target.closest && s.target.closest('.pages'));
        s.mode = 'pending';
        if (s.icon) {
          s.icon.classList.add('pressed');
          s.timer = setTimeout(function () {
            if (s.mode !== 'pending') return;
            unpress(s);
            enterEdit();
            startDrag(s);
          }, editing ? 160 : LONG_PRESS);
        }
        return true;
      },
      move: function (s) {
        if (s.mode === 'drag') return dragMove(s);
        if (s.mode === 'swipe') return swipeMove(s);
        if (s.mode !== 'pending') return;
        if (Math.abs(s.dx) + Math.abs(s.dy) < 9) return;
        clearTimeout(s.timer);
        unpress(s);
        if (editing && s.icon) {
          startDrag(s);
          dragMove(s);
        } else if (Math.abs(s.dx) > Math.abs(s.dy) && (s.inPages || editing)) {
          s.mode = 'swipe';
          s.base = -current * width;
        } else if (s.dy > 0 && !editing) {
          s.mode = 'pull';
        } else {
          s.mode = 'none';
        }
      },
      end: function (s) {
        clearTimeout(s.timer);
        unpress(s);
        if (s.mode === 'drag') return dragEnd(s);
        if (s.mode === 'swipe') return swipeEnd(s);
        if (s.mode === 'pull') {
          if (s.dy > 50 || s.vy > 0.35) JOS.search.open();
          return;
        }
        if (s.mode !== 'pending' || s.cancelled) return;
        if (editing) {
          if (!s.icon) exitEdit();
          return;
        }
        if (s.icon) {
          JOS.openApp(s.icon.getAttribute('data-app'), s.icon.querySelector('.icon-art'));
        } else if (s.widget) {
          JOS.launch('clock');
        }
      }
    });

    JOS.tap(doneBtn, exitEdit);
  }

  /* ---------- public ---------- */

  JOS.home = {
    init: function () {
      home = JOS.$('home');
      pagesEl = JOS.$('pages');
      track = JOS.$('track');
      dotsEl = JOS.$('dots');
      dockEl = JOS.$('dock');
      doneBtn = JOS.$('edit-done');
      widgetEl = makeWidget();
      layout = cleanLayout(JOS.store.get('layout', null));
      Object.keys(JOS.apps).forEach(function (id) { iconEls[id] = makeIcon(id); });
      width = pagesEl.clientWidth || 375;
      render(false);
      goPage(0, false);
      installGestures();
      JOS.on('tick', function (d) { updateWidget(d); });
      // apps installed / removed through the Store
      JOS.on('apps', function (e) {
        if (e.installed) {
          if (!iconEls[e.id]) iconEls[e.id] = makeIcon(e.id);
          if (!locate(e.id)) {
            var placed = false;
            for (var p = 0; p < layout.pages.length && !placed; p++) {
              if (layout.pages[p].length < capacity(p)) {
                layout.pages[p].push(e.id);
                placed = true;
              }
            }
            if (!placed) layout.pages.push([e.id]);
          }
        } else {
          removeId(e.id);
          var icon = iconEls[e.id];
          if (icon && icon.parentNode) icon.parentNode.removeChild(icon);
          delete iconEls[e.id];
          if (!editing) dropEmptyPages();
        }
        render(false);
        save();
      });
      JOS.on('settings', function (e) {
        if (e.key === 'widget') {
          normalize(0);
          if (editing) trailingEmptyPage();
          render(false);
          save();
        } else if (e.key === 'clock24' || e.key === 'name') {
          updateWidget();
        }
      });
      window.addEventListener('resize', function () {
        width = pagesEl.clientWidth || width;
        setTrack(-current * width, false);
      });
    },

    /** Icon tile of an app if it is visible right now (current page or dock), for open/close animations. */
    iconArt: function (id) {
      var loc = locate(id);
      if (!loc) return null;
      if (loc.zone === 'page' && loc.page !== current) return null;
      return iconEls[id].querySelector('.icon-art');
    },

    isEditing: function () {
      return editing;
    },

    exitEdit: exitEdit,

    resetLayout: function () {
      layout = cleanLayout(null);
      JOS.store.remove('layout');
      render(false);
      goPage(0, false);
    },

    /** Home button on the home screen: leave edit mode, else go back to the first page. */
    homeButton: function () {
      if (editing) exitEdit();
      else if (current !== 0) goPage(0, true);
    }
  };
})();
