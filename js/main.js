/*
 * JUSTAOS start-up and system buttons (home, lock) from the keyboard and from the phone frame
 * test page (frame.html talks to us with postMessage).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /** Home button / home gesture: close the app, else leave edit mode / go to page 1. */
  JOS.homeButton = function () {
    if (JOS.state.booting) return;
    if (JOS.control.isOpen()) {
      JOS.control.close();
      return;
    }
    if (JOS.state.locked || JOS.state.busy) return;
    if (JOS.search.isOpen()) JOS.search.close();
    else if (JOS.windows.isOpen()) JOS.closeApp(false);
    else JOS.home.homeButton();
  };

  /**
   * Offline mode (needs https or localhost; not on file://). A new version installs in the background;
   * JUSTAOS reloads itself the next time it is left (home button), so nothing is cut off mid-use.
   */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    var local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (location.protocol !== 'https:' && !local) return;
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').catch(function (e) {
      if (window.console) console.warn('Offline mode not available', e);
    });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) {
        hadController = true;
        return;
      }
      JOS.updateReady = true;
      JOS.notify({ app: 'about', title: 'JUSTAOS was updated', text: 'The new version starts the next time you open JUSTAOS.', sound: false });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && JOS.updateReady) window.location.reload();
    });
  }

  function start() {
    JOS.root = JOS.$('os');
    JOS.installGuards();

    var walls = document.querySelectorAll('.wallpaper');
    for (var i = 0; i < walls.length; i++) JOS.paintWallpaper(walls[i]);
    JOS.applyTheme();

    JOS.home.init();
    JOS.windows.init();
    JOS.lock.init();
    JOS.statusbar.init();
    JOS.control.init();
    JOS.search.init();
    JOS.emit('ready');
    JOS.startTicker();
    JOS.boot.start();

    registerServiceWorker();

    JOS.on('lock', function () {
      JOS.control.close();
      JOS.search.close();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' || e.key === 'Home') JOS.homeButton();
    });

    // lock when the app goes to the background (home button on the iPhone, other tab on the PC)
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && !JOS.state.booting && JOS.settings.get('autoLock')) JOS.lock.lock();
    });

    window.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
      if (d.type === 'justaos:home') JOS.homeButton();
      else if (d.type === 'justaos:lock') {
        if (JOS.state.locked) {
          // side button while locked: like waking the screen, nothing else to do
          return;
        }
        JOS.lock.lock();
      } else if (d.type === 'justaos:reset') {
        JOS.store.clearAll();
        window.location.reload();
      }
    });
  }

  start();
})();
