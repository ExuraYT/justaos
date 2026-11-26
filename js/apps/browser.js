/*
 * Browser tile: address/search field, bookmarks (own letter tiles, no favicons loaded from the web), recent links.
 * Pages open in the real browser (Safari on the iPhone) - most sites can't be shown inside an app frame.
 * Data: "justaos.bookmarks" [{id, name, url}], "justaos.recentLinks" [url].
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var DEFAULTS = [
    { name: 'Justasmp', url: 'https://justasmp.xyz' },
    { name: 'Wikipedia', url: 'https://en.wikipedia.org' },
    { name: 'YouTube', url: 'https://www.youtube.com' },
    { name: 'GitHub', url: 'https://github.com' },
    { name: 'Open-Meteo', url: 'https://open-meteo.com' },
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com' }
  ];

  var TILE_COLORS = [['#6995B1', '#8C84DC'], ['#E9AFAD', '#FE9B9B'], ['#55a88f', '#9fd8b5'], ['#f08a5d', '#f9d27b'],
    ['#5b4b8a', '#c6b6f0'], ['#3f8fb3', '#7cc6d6'], ['#c0567e', '#f08a5d'], ['#56606b', '#9aa3ad']];

  function bookmarks() {
    var b = JOS.store.get('bookmarks', null);
    if (!Array.isArray(b)) {
      b = DEFAULTS.map(function (d, i) { return { id: 'b' + i, name: d.name, url: d.url }; });
    }
    return b;
  }

  function saveBookmarks(list) {
    JOS.store.set('bookmarks', list);
  }

  function recent() {
    var r = JOS.store.get('recentLinks', []);
    return Array.isArray(r) ? r : [];
  }

  /** Text from the field -> URL. Words without a dot become a DuckDuckGo search. */
  function toUrl(text) {
    var t = text.trim();
    if (!t) return null;
    if (/^https?:\/\//i.test(t)) return t;
    if (!/\s/.test(t) && /^[^\s]+\.[a-z]{2,}([\/:?#].*)?$/i.test(t)) return 'https://' + t;
    return 'https://duckduckgo.com/?q=' + encodeURIComponent(t);
  }

  function host(url) {
    var m = /^https?:\/\/([^\/?#]+)/i.exec(url);
    return m ? m[1].replace(/^www\./, '') : url;
  }

  function hash(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  /** Must run inside the tap, or iOS blocks the new window. */
  function openUrl(url) {
    var list = recent().filter(function (u) { return u !== url; });
    list.unshift(url);
    JOS.store.set('recentLinks', list.slice(0, 8));
    var w = window.open(url, '_blank');
    if (!w) window.location.href = url;
  }

  function render(body) {
    var editing = false;

    var bar = JOS.el('div', 'br-bar');
    var input = JOS.el('input', 'field br-input');
    input.type = 'url';
    input.placeholder = 'Search or enter address';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('autocapitalize', 'off');
    bar.appendChild(input);
    var go = JOS.ui.button('Go', 'primary', function () { submit(); });
    go.className += ' br-go';
    bar.appendChild(go);
    body.appendChild(bar);
    body.appendChild(JOS.el('p', 'hint', 'Pages open in your browser (Safari). Come back with the app switcher.'));

    var favHead = JOS.el('div', 'br-head');
    favHead.appendChild(JOS.el('div', 'section', 'Bookmarks'));
    var editBtn = JOS.el('button', 'mu-edit', 'Edit');
    editBtn.type = 'button';
    favHead.appendChild(editBtn);
    body.appendChild(favHead);
    var grid = JOS.el('div', 'br-grid');
    body.appendChild(grid);

    var recentTitle = JOS.ui.section('Recently opened');
    body.appendChild(recentTitle);
    var recentList = JOS.ui.group();
    body.appendChild(recentList);

    function submit() {
      var url = toUrl(input.value);
      if (!url) return;
      input.blur();
      openUrl(url);
      input.value = '';
      renderRecent();
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit();
    });

    function renderGrid() {
      grid.innerHTML = '';
      bookmarks().forEach(function (b) {
        var cell = JOS.el('div', 'br-cell');
        var tile = JOS.el('div', 'br-tile');
        var c = TILE_COLORS[hash(host(b.url)) % TILE_COLORS.length];
        tile.style.backgroundImage = 'linear-gradient(150deg, ' + c[0] + ', ' + c[1] + ')';
        tile.textContent = (b.name || host(b.url)).charAt(0).toUpperCase();
        cell.appendChild(tile);
        cell.appendChild(JOS.el('span', null, b.name));
        if (editing) {
          var x = JOS.el('button', 'br-x', '×');
          x.type = 'button';
          JOS.tap(x, function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            saveBookmarks(bookmarks().filter(function (y) { return y.id !== b.id; }));
            renderGrid();
          });
          cell.appendChild(x);
          cell.className += ' editing';
        } else {
          JOS.tap(cell, function () { openUrl(b.url); renderRecent(); });
        }
        grid.appendChild(cell);
      });
      var addCell = JOS.el('div', 'br-cell');
      var addTile = JOS.el('div', 'br-tile add', '+');
      addCell.appendChild(addTile);
      addCell.appendChild(JOS.el('span', null, 'Add'));
      JOS.tap(addCell, addBookmark);
      grid.appendChild(addCell);
    }

    function addBookmark() {
      JOS.ui.prompt('New bookmark', 'Address of the page', { type: 'url', placeholder: 'example.com' }).then(function (u) {
        if (u === null) return;
        var url = toUrl(u);
        if (!url || url.indexOf('duckduckgo.com/?q=') >= 0) {
          JOS.ui.alert('Not an address', 'Please enter something like example.com.');
          return;
        }
        JOS.ui.prompt('Name', null, { value: host(url).split('.')[0].replace(/^./, function (c) { return c.toUpperCase(); }), maxLength: 20 })
          .then(function (name) {
            if (name === null) return;
            var list = bookmarks();
            list.push({ id: JOS.uid('b'), name: name.trim() || host(url), url: url });
            saveBookmarks(list);
            renderGrid();
          });
      });
    }

    function renderRecent() {
      var list = recent();
      recentTitle.style.display = list.length ? '' : 'none';
      recentList.style.display = list.length ? '' : 'none';
      recentList.innerHTML = '';
      list.forEach(function (u) {
        recentList.appendChild(JOS.ui.row({
          label: host(u),
          sub: u.length > 48 ? u.slice(0, 48) + '...' : u,
          onTap: function () { openUrl(u); renderRecent(); }
        }));
      });
      if (list.length) {
        recentList.appendChild(JOS.ui.row({
          label: 'Clear history',
          danger: true,
          onTap: function () {
            JOS.store.set('recentLinks', []);
            renderRecent();
          }
        }));
      }
    }

    JOS.tap(editBtn, function () {
      editing = !editing;
      editBtn.textContent = editing ? 'Done' : 'Edit';
      renderGrid();
    });

    renderGrid();
    renderRecent();
  }

  JOS.registerApp({
    id: 'browser',
    name: 'Browser',
    glyph: 'browser',
    colors: ['#6995B1', '#8C84DC'],
    render: render
  });

  JOS.browserUrl = toUrl;
})();
