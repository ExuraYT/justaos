/*
 * JUSTAOS search: pull down on the home screen. Finds apps, settings, notes and does quick maths ("12*7").
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var layer, input, results;
  var isOpen = false;

  var SETTINGS_ITEMS = [
    { label: 'Dark mode', words: 'dark mode night theme' },
    { label: 'Wallpaper', words: 'wallpaper background photo picture' },
    { label: 'Theme colour', words: 'theme colour color accent' },
    { label: 'Lock screen PIN', words: 'pin code lock password passcode' },
    { label: 'Your name', words: 'name profile greeting' },
    { label: 'Do Not Disturb', words: 'do not disturb silent dnd notifications' },
    { label: '24-hour time', words: '24 hour time clock format' },
    { label: 'Home screen widget', words: 'widget home screen' }
  ];

  function section(title) {
    results.appendChild(JOS.el('div', 'sr-section', title));
  }

  function item(art, title, sub, onTap) {
    var el = JOS.el('div', 'sr-item');
    if (art) {
      art.className += ' mini';
      el.appendChild(art);
    }
    var text = JOS.el('div', 'sr-text');
    text.appendChild(JOS.el('b', null, title));
    if (sub) text.appendChild(JOS.el('small', null, sub));
    el.appendChild(text);
    JOS.tap(el, onTap);
    results.appendChild(el);
  }

  function go(id, params) {
    close();
    setTimeout(function () { JOS.launch(id, params); }, 180);
  }

  function render() {
    var q = input.value.trim().toLowerCase();
    results.innerHTML = '';

    if (!q) {
      section('Apps');
      var grid = JOS.el('div', 'sr-grid');
      Object.keys(JOS.apps).forEach(function (id) {
        var cell = JOS.el('div', 'sr-app');
        cell.appendChild(JOS.iconArt(JOS.apps[id]));
        cell.appendChild(JOS.el('span', null, JOS.apps[id].name));
        JOS.tap(cell, function () { go(id); });
        grid.appendChild(cell);
      });
      results.appendChild(grid);
      return;
    }

    var any = false;

    if (JOS.calc && /[0-9]/.test(q) && /[-+*/x×÷%^()]/.test(q)) {
      var value = JOS.calc.evaluate(q);
      if (value !== null) {
        section('Calculator');
        item(JOS.iconArt(JOS.apps.calculator), '= ' + value, q, function () { go('calculator', { expression: q }); });
        any = true;
      }
    }

    var apps = Object.keys(JOS.apps).filter(function (id) {
      return JOS.apps[id].name.toLowerCase().indexOf(q) >= 0 || id.indexOf(q) >= 0;
    });
    if (apps.length) {
      section('Apps');
      apps.forEach(function (id) {
        item(JOS.iconArt(JOS.apps[id]), JOS.apps[id].name, null, function () { go(id); });
      });
      any = true;
    }

    var settings = SETTINGS_ITEMS.filter(function (s) {
      return s.label.toLowerCase().indexOf(q) >= 0 || s.words.indexOf(q) >= 0;
    });
    if (settings.length) {
      section('Settings');
      settings.forEach(function (s) {
        item(JOS.iconArt(JOS.apps.settings), s.label, 'Settings', function () { go('settings'); });
      });
      any = true;
    }

    if (JOS.music) {
      var songs = JOS.music.tracks().filter(function (t) {
        return (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().indexOf(q) >= 0;
      }).slice(0, 5);
      if (songs.length) {
        section('Music');
        songs.forEach(function (t) {
          item(JOS.musicArt(t), t.title, t.artist || 'Song', function () {
            JOS.music.play(t.id);
            close();
          });
        });
        any = true;
      }
    }

    if (JOS.notesStore) {
      var notes = JOS.notesStore.search(q).slice(0, 6);
      if (notes.length) {
        section('Notes');
        notes.forEach(function (n) {
          item(JOS.iconArt(JOS.apps.notes), JOS.notesStore.title(n), JOS.notesStore.snippet(n), function () {
            go('notes', { noteId: n.id });
          });
        });
        any = true;
      }
    }

    if (!any) results.appendChild(JOS.el('div', 'sr-empty', 'No results for "' + input.value.trim() + '"'));
  }

  function open() {
    if (isOpen || JOS.state.locked || JOS.state.appOpen) return;
    isOpen = true;
    input.value = '';
    render();
    layer.classList.add('open');
    JOS.$('home').classList.add('searching');
    input.focus();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    input.blur();
    layer.classList.remove('open');
    JOS.$('home').classList.remove('searching');
  }

  JOS.search = {
    init: function () {
      layer = JOS.$('search');
      layer.innerHTML =
        '<div class="search-bar"><div class="search-field">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
        '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>' +
        '<input id="search-input" type="search" placeholder="Search" autocomplete="off" autocorrect="off" autocapitalize="off">' +
        '</div><button type="button" class="search-cancel">Cancel</button></div>' +
        '<div class="search-results scroll" id="search-results"></div>';
      input = JOS.$('search-input');
      results = JOS.$('search-results');
      input.addEventListener('input', render);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') close();
        if (e.key === 'Enter') {
          var first = results.querySelector('.sr-item, .sr-app');
          if (first) {
            var ev = document.createEvent('Event');
            ev.initEvent('click', true, true);
            first.dispatchEvent(ev);
          }
        }
      });
      JOS.tap(layer.querySelector('.search-cancel'), close);
    },
    open: open,
    close: close,
    isOpen: function () { return isOpen; }
  };
})();
