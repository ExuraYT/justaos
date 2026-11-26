/*
 * Store app: install / open / remove the optional apps (def.optional). Everything is already part of JUSTAOS,
 * "installing" puts the app on the home screen; removing also deletes its data (keys "justaos.app.<id>.*").
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" ' +
    'stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';

  function optionalApps() {
    return Object.keys(JOS.catalog).map(function (id) { return JOS.catalog[id]; })
      .filter(function (a) { return a.optional; });
  }

  function render(body) {
    var tab = 'discover';
    var root = JOS.el('div', 'st');
    body.appendChild(root);

    var listView = JOS.el('div', 'st-view');
    var head = JOS.el('div', 'app-head');
    var titles = JOS.el('div');
    titles.appendChild(JOS.el('div', 'app-title', 'Store'));
    var sub = JOS.el('div', 'app-sub');
    titles.appendChild(sub);
    head.appendChild(titles);
    listView.appendChild(head);
    var seg = JOS.ui.segmented([{ id: 'discover', label: 'Discover' }, { id: 'installed', label: 'Installed' }], tab, function (id) {
      tab = id;
      renderList();
    });
    seg.className += ' st-seg';
    listView.appendChild(seg);
    var list = JOS.el('div', 'st-list scroll');
    listView.appendChild(list);
    root.appendChild(listView);

    var detail = JOS.el('div', 'st-detail scroll');
    root.appendChild(detail);

    function actionButton(def, big) {
      var b = JOS.el('button', 'st-get' + (big ? ' big' : ''));
      b.type = 'button';
      b.textContent = JOS.isInstalled(def.id) ? 'Open' : 'Get';
      JOS.tap(b, function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        if (JOS.isInstalled(def.id)) {
          JOS.launch(def.id);
          return;
        }
        if (b.classList.contains('loading')) return;
        b.classList.add('loading');
        b.textContent = '';
        b.appendChild(JOS.el('i'));
        JOS.reflow(b);
        b.classList.add('go');
        setTimeout(function () {
          JOS.installApp(def.id);
          JOS.sound.click();
          JOS.ui.toast(def.name + ' is on your home screen');
          refresh();
        }, 750);
      });
      return b;
    }

    function card(def) {
      var c = JOS.el('div', 'st-card');
      c.appendChild(JOS.iconArt(def));
      var text = JOS.el('div', 'st-text');
      text.appendChild(JOS.el('b', null, def.name));
      text.appendChild(JOS.el('small', null, def.category + ' · ' + def.tagline));
      c.appendChild(text);
      c.appendChild(actionButton(def));
      JOS.tap(c, function () { openDetail(def); });
      return c;
    }

    function renderList() {
      var all = optionalApps();
      var installed = all.filter(function (a) { return JOS.isInstalled(a.id); });
      sub.textContent = all.length + ' apps · ' + installed.length + ' installed';
      list.innerHTML = '';
      if (tab === 'installed') {
        if (!installed.length) list.appendChild(JOS.el('div', 'empty', 'Nothing installed yet. Have a look in Discover.'));
        installed.forEach(function (a) { list.appendChild(card(a)); });
        return;
      }
      var featured = all[new Date().getDate() % all.length];
      var f = JOS.el('div', 'st-feature');
      f.style.backgroundImage = 'linear-gradient(150deg, ' + featured.colors[0] + ', ' + featured.colors[1] + ')';
      f.appendChild(JOS.el('small', null, 'App of the day'));
      f.appendChild(JOS.el('h2', null, featured.name));
      f.appendChild(JOS.el('p', null, featured.tagline));
      var art = JOS.iconArt(featured);
      art.className += ' st-feature-art';
      f.appendChild(art);
      JOS.tap(f, function () { openDetail(featured); });
      list.appendChild(f);
      list.appendChild(JOS.ui.section('All apps'));
      all.forEach(function (a) { list.appendChild(card(a)); });
    }

    function openDetail(def) {
      detail.innerHTML = '';
      var back = JOS.el('button', 'back-btn');
      back.type = 'button';
      back.innerHTML = BACK + '<span>Store</span>';
      JOS.tap(back, function () { root.classList.remove('detail-open'); });
      detail.appendChild(back);
      var top = JOS.el('div', 'st-top');
      var art = JOS.iconArt(def);
      art.className += ' st-big-art';
      top.appendChild(art);
      var t = JOS.el('div', 'st-top-text');
      t.appendChild(JOS.el('h2', null, def.name));
      t.appendChild(JOS.el('small', null, def.category));
      t.appendChild(actionButton(def, true));
      top.appendChild(t);
      detail.appendChild(top);
      detail.appendChild(JOS.el('p', 'st-desc', def.description));
      detail.appendChild(JOS.ui.section('Features'));
      var feats = JOS.ui.group();
      (def.features || []).forEach(function (x) { feats.appendChild(JOS.ui.row({ label: x })); });
      detail.appendChild(feats);
      detail.appendChild(JOS.ui.section('Privacy'));
      var priv = JOS.ui.group();
      priv.appendChild(JOS.ui.row({ label: 'Data stays on this device', sub: 'No account, no tracking' }));
      detail.appendChild(priv);
      if (JOS.isInstalled(def.id)) {
        detail.appendChild(JOS.ui.button('Remove app', 'danger', function () {
          JOS.ui.confirm('Remove ' + def.name + '?', 'The app and its data are deleted from this phone.', 'Remove', true)
            .then(function (ok) {
              if (!ok) return;
              JOS.uninstallApp(def.id);
              JOS.ui.toast(def.name + ' removed');
              refresh();
            });
        }));
      }
      detail.scrollTop = 0;
      root.classList.add('detail-open');
      detail.currentId = def.id;
    }

    function refresh() {
      renderList();
      if (root.classList.contains('detail-open') && detail.currentId) openDetail(JOS.catalog[detail.currentId]);
    }

    renderList();
    JOS.on('apps', refresh);
    body.cleanup = function () { JOS.off('apps', refresh); };
  }

  JOS.registerApp({
    id: 'store',
    name: 'Store',
    glyph: 'store',
    colors: ['#6995B1', '#FE9B9B'],
    header: false,
    fixed: true,
    render: render,
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });
})();
