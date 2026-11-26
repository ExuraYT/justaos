/*
 * JUSTAOS status bar: time, Wi-Fi (online/offline), battery (only where the Battery API exists - Safari has
 * none, so it is hidden there). In a home-screen web app on the iPhone, iOS draws its own status bar over the
 * top 20 px, so ours is hidden there (navigator.standalone).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var bar, timeEl, wifiEl, batteryEl, batteryFill, batteryText, lockEl;

  var WIFI = '<svg viewBox="0 0 20 14" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round">' +
    '<path d="M2 5.2a11.4 11.4 0 0 1 16 0"/><path d="M4.9 8.2a7.2 7.2 0 0 1 10.2 0"/></g>' +
    '<circle cx="10" cy="11.6" r="1.7" fill="#fff"/></svg>';
  var LOCK = '<svg viewBox="0 0 14 16" aria-hidden="true"><rect x="2" y="7" width="10" height="8" rx="2" fill="#fff"/>' +
    '<path d="M4.3 7V5a2.7 2.7 0 0 1 5.4 0v2" fill="none" stroke="#fff" stroke-width="1.6"/></svg>';

  function updateTime(d) {
    timeEl.textContent = JOS.formatTime(d || new Date(), { suffix: true });
  }

  function updateWifi() {
    wifiEl.classList.toggle('off', navigator.onLine === false);
  }

  function initBattery() {
    if (!navigator.getBattery) return;
    navigator.getBattery().then(function (b) {
      function show() {
        batteryEl.style.display = '';
        batteryFill.style.transform = 'scaleX(' + Math.max(0.05, b.level) + ')';
        batteryText.textContent = Math.round(b.level * 100) + '%';
        batteryEl.classList.toggle('low', b.level <= 0.2 && !b.charging);
        batteryEl.classList.toggle('charging', !!b.charging);
      }
      show();
      b.addEventListener('levelchange', show);
      b.addEventListener('chargingchange', show);
    }).catch(function () { /* stays hidden */ });
  }

  JOS.statusbar = {
    init: function () {
      bar = JOS.$('statusbar');
      if (window.navigator.standalone === true) {
        JOS.root.classList.add('ios-standalone');
      }
      bar.innerHTML =
        '<span class="sb-time" id="sb-time"></span>' +
        '<span class="sb-lock">' + LOCK + '</span>' +
        '<span class="sb-right">' +
        '<span class="sb-battery" id="sb-battery" style="display:none"><b></b><span class="sb-cell"><i></i></span></span>' +
        '<span class="sb-wifi" id="sb-wifi">' + WIFI + '</span>' +
        '</span>';
      timeEl = JOS.$('sb-time');
      wifiEl = JOS.$('sb-wifi');
      batteryEl = JOS.$('sb-battery');
      batteryText = batteryEl.querySelector('b');
      batteryFill = batteryEl.querySelector('i');
      lockEl = bar.querySelector('.sb-lock');
      updateTime();
      updateWifi();
      initBattery();
      JOS.on('tick', updateTime);
      JOS.on('settings', function (e) { if (e.key === 'clock24') updateTime(); });
      window.addEventListener('online', updateWifi);
      window.addEventListener('offline', updateWifi);
      return lockEl;
    }
  };
})();
