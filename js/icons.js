/*
 * JUSTAOS icons: own line glyphs (24x24, drawn here) on gradient tiles, plus the JUSTAOS logo.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var GLYPHS = {
    sliders: '<path d="M4 7h9M18 7h2M4 12h3M11 12h9M4 17h11M19 17h1"/>' +
      '<circle cx="15.5" cy="7" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
    notes: '<path d="M6 3.5h8.5L18.5 7.5V20.5H6z"/><path d="M14.5 3.5v4h4"/><path d="M9 11.5h6.5M9 15h6.5M9 18.2h3.5"/>',
    calculator: '<rect x="5" y="3" width="14" height="18" rx="3.2"/><path d="M8.2 7.2h7.6"/>' +
      '<path d="M8.4 12.4h2.6M9.7 11.1v2.6M13.4 12.4h2.4M8.6 16.2l2.2 2.2M10.8 16.2l-2.2 2.2M13.4 16.4h2.4M13.4 18.2h2.4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.4 2.1"/>',
    weather: '<circle cx="9" cy="9" r="3.2"/><path d="M9 3.2v1.2M3.2 9h1.2M4.9 4.9l.9.9M13.1 4.9l-.9.9"/>' +
      '<path d="M8.2 19.5h8.8a3.4 3.4 0 0 0 .3-6.8 4.6 4.6 0 0 0-8.7 1.4 2.7 2.7 0 0 0-.4 5.4z"/>',
    gallery: '<rect x="3.5" y="5" width="17" height="14" rx="2.6"/><path d="M3.8 16.2l5-5 4 4 2.4-2.4 5 5"/>' +
      '<circle cx="15.6" cy="9.2" r="1.6"/>',
    music: '<path d="M9 17.5V6.3l10-2.1v11.3"/><circle cx="6.6" cy="17.6" r="2.4"/><circle cx="16.6" cy="15.6" r="2.4"/>',
    browser: '<circle cx="12" cy="12" r="8.5"/><path d="M3.6 12h16.8"/>' +
      '<path d="M12 3.5c2.5 2.3 3.7 5.1 3.7 8.5s-1.2 6.2-3.7 8.5c-2.5-2.3-3.7-5.1-3.7-8.5s1.2-6.2 3.7-8.5z"/>',
    store: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M9.5 13.5l2 2 3.5-3.5"/>',
    tasks: '<rect x="4" y="4" width="5" height="5" rx="1.4"/><path d="M5.4 6.6l1 1 1.6-1.8"/><path d="M12 6.5h8M12 14.5h8"/><rect x="4" y="12" width="5" height="5" rx="1.4"/><path d="M4 21h0"/>',
    sketch: '<path d="M4 20l1.2-4.5L15.6 5.1a2.1 2.1 0 0 1 3 3L8.2 18.5z"/><path d="M13.8 7l3 3"/><path d="M14 20h6"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.5" cy="8.5" r="1" fill="#fff"/><circle cx="12" cy="12" r="1" fill="#fff"/><circle cx="15.5" cy="15.5" r="1" fill="#fff"/>',
    grid: '<path d="M9.5 4v16M14.5 4v16M4 9.5h16M4 14.5h16"/>',
    light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1.2.9 2V16h5.4v-.2c0-.8.3-1.5.9-2A6 6 0 0 0 12 3z"/>',
    convert: '<path d="M5 8h13l-3.5-3.5M19 16H6l3.5 3.5"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/><path d="M12 13v3l2 1"/>',
    snake: '<path d="M5 18c0-3 3-3 6-3s6 0 6-3-3-3-6-3-6 0-6-3 3-3 6-3"/><circle cx="17.5" cy="3.8" r="0.4" fill="#fff"/>',
    cards: '<rect x="3.5" y="6" width="10" height="14" rx="2.2"/><path d="M10 4.5l7.6-1 1.9 13.8-6 .8"/>',
    metronome: '<path d="M9 3.5h6l3.5 17h-13z"/><path d="M12 15.5l5-8"/><path d="M7 16h10"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="0.4" fill="#fff"/>'
  };

  JOS.glyph = function (name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (GLYPHS[name] || GLYPHS.info) + '</svg>';
  };

  /** Gradient tile with the app's glyph. */
  JOS.iconArt = function (app) {
    var art = JOS.el('div', 'icon-art');
    art.style.backgroundImage = 'linear-gradient(150deg, ' + app.colors[0] + ' 0%, ' + app.colors[1] + ' 100%)';
    art.innerHTML = JOS.glyph(app.glyph);
    return art;
  };

  var logoId = 0;

  /** JUSTAOS logo: gradient ring with a "J" inside. The ring has class "ring" for the boot animation. */
  JOS.logo = function () {
    logoId++;
    var g = 'jos-logo-' + logoId;
    return '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><linearGradient id="' + g + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#6995B1"/><stop offset="0.55" stop-color="#C5C2C3"/>' +
      '<stop offset="1" stop-color="#FE9B9B"/></linearGradient></defs>' +
      '<circle class="ring" cx="50" cy="50" r="42" fill="none" stroke="url(#' + g + ')" stroke-width="6" ' +
      'stroke-linecap="round" transform="rotate(-90 50 50)"/>' +
      '<path d="M60 28v28a12 12 0 0 1-24 0" fill="none" stroke="url(#' + g + ')" stroke-width="8" stroke-linecap="round"/>' +
      '</svg>';
  };
})();
