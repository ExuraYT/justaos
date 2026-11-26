/*
 * About app: version and what this device/browser supports (handy for checking the real iPhone).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  function standalone() {
    if (window.navigator.standalone === true) return true;
    return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  function row(list, label, value) {
    list.appendChild(JOS.ui.row({ label: label, value: value }));
  }

  function storageUsed() {
    try {
      var bytes = 0;
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && k.indexOf('justaos.') === 0) bytes += (k.length + (window.localStorage.getItem(k) || '').length) * 2;
      }
      return bytes < 1024 * 1024 ? Math.round(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
    } catch (e) {
      return '?';
    }
  }

  JOS.registerApp({
    id: 'about',
    name: 'About',
    glyph: 'info',
    colors: ['#6995B1', '#FE9B9B'],
    render: function (body) {
      var logo = JOS.el('div', 'about-logo');
      logo.innerHTML = JOS.logo();
      body.appendChild(logo);
      var name = JOS.el('div', 'about-name');
      name.innerHTML = '<b>JUSTA</b>OS';
      body.appendChild(name);

      body.appendChild(JOS.ui.section('System'));
      var sys = JOS.ui.group();
      row(sys, 'Version', JOS.VERSION + ' (' + JOS.MILESTONE + ')');
      row(sys, 'Apps', String(Object.keys(JOS.apps).length));
      row(sys, 'Storage used', storageUsed());
      row(sys, 'Data', 'Stays on this device');
      body.appendChild(sys);

      body.appendChild(JOS.ui.section('This device'));
      var dev = JOS.ui.group();
      row(dev, 'Screen', screen.width + ' x ' + screen.height + ' @' + (window.devicePixelRatio || 1) + 'x');
      row(dev, 'Viewport', window.innerWidth + ' x ' + window.innerHeight);
      row(dev, 'Home screen app', standalone() ? 'Yes' : 'No');
      row(dev, 'Touch', ('ontouchstart' in window) ? 'Yes' : 'No');
      row(dev, 'Local storage', JOS.store.available() ? 'Yes' : 'No');
      row(dev, 'IndexedDB', window.indexedDB ? 'Yes' : 'No');
      row(dev, 'Offline mode', !('serviceWorker' in navigator) ? 'Not supported'
        : (navigator.serviceWorker.controller ? 'Ready' : 'Not active yet'));
      row(dev, 'Battery API', navigator.getBattery ? 'Yes' : 'No');
      row(dev, 'Web Share', navigator.share ? 'Yes' : 'No');
      row(dev, 'Sound', (window.AudioContext || window.webkitAudioContext) ? 'Yes' : 'No');
      body.appendChild(dev);

      body.appendChild(JOS.ui.section('Browser'));
      var ua = JOS.ui.group();
      row(ua, 'User agent', navigator.userAgent);
      body.appendChild(ua);
    }
  });
})();
