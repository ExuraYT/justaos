/*
 * JUSTAOS boot animation: logo ring draws itself, word mark fades in, progress bar fills, then the
 * lock screen. A tap after 0.7 s skips the rest.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var BOOT_MS = 2300;
  var finished = false;

  function finish(bootEl) {
    if (finished) return;
    finished = true;
    bootEl.classList.add('done');
    JOS.state.booting = false;
    JOS.root.classList.remove('booting');
    setTimeout(function () {
      if (bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
    }, 550);
    JOS.emit('booted');
  }

  JOS.boot = {
    start: function () {
      var bootEl = JOS.$('boot');
      var started = Date.now();
      JOS.$('boot-logo').innerHTML = JOS.logo();
      setTimeout(function () { finish(bootEl); }, BOOT_MS);
      JOS.track(bootEl, {
        end: function () {
          if (Date.now() - started > 700) finish(bootEl);
        }
      });
    }
  };
})();
