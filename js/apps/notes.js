/*
 * Notes app: list (search, pinned first) + editor (first line = title, saves while typing).
 * Data: localStorage "justaos.notes" = [{ id, text, pinned, created, updated }].
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /* ---------- data ---------- */

  var notes = JOS.store.get('notes', []);
  if (!Array.isArray(notes)) notes = [];

  var store = {
    all: function () {
      return notes.slice().sort(function (a, b) {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updated - a.updated;
      });
    },
    get: function (id) {
      for (var i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i];
      return null;
    },
    create: function () {
      var now = Date.now();
      var n = { id: 'n' + now.toString(36) + Math.floor(Math.random() * 1e4).toString(36), text: '', pinned: false, created: now, updated: now };
      notes.push(n);
      return n;
    },
    save: function () {
      if (!JOS.store.set('notes', notes)) JOS.ui.toast('Storage is full - note not saved');
    },
    remove: function (id) {
      notes = notes.filter(function (n) { return n.id !== id; });
      store.save();
    },
    title: function (n) {
      var line = n.text.split('\n')[0].trim();
      return line || 'New note';
    },
    snippet: function (n) {
      var rest = n.text.split('\n').slice(1).join(' ').trim();
      return rest ? rest.slice(0, 80) : 'No additional text';
    },
    search: function (q) {
      q = q.toLowerCase();
      return store.all().filter(function (n) { return n.text.toLowerCase().indexOf(q) >= 0; });
    }
  };

  JOS.notesStore = store;

  function when(t) {
    var d = new Date(t);
    var now = new Date();
    if (d.toDateString() === now.toDateString()) return JOS.formatTime(d, { suffix: true });
    var y = new Date(now.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    try {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch (e) {
      return d.toDateString();
    }
  }

  function words(text) {
    var m = text.trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  var ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M6 12v7h12v-7"/></svg>'
  };

  function iconButton(svg, cls, label) {
    var b = JOS.el('button', 'icon-btn ' + (cls || ''));
    b.type = 'button';
    b.innerHTML = svg;
    b.setAttribute('aria-label', label);
    return b;
  }

  /* ---------- UI ---------- */

  function render(body, app, win, params) {
    var view = JOS.el('div', 'notes');
    body.appendChild(view);

    // list
    var listView = JOS.el('div', 'notes-list');
    var head = JOS.el('div', 'app-head');
    var titleBox = JOS.el('div');
    titleBox.appendChild(JOS.el('div', 'app-title', 'Notes'));
    var count = JOS.el('div', 'app-sub');
    titleBox.appendChild(count);
    head.appendChild(titleBox);
    var addBtn = iconButton(ICON.plus, 'round-grad', 'New note');
    head.appendChild(addBtn);
    listView.appendChild(head);
    var search = JOS.el('input', 'field notes-search');
    search.type = 'search';
    search.placeholder = 'Search notes';
    search.setAttribute('autocomplete', 'off');
    listView.appendChild(search);
    var listEl = JOS.el('div', 'notes-items scroll');
    listView.appendChild(listEl);
    view.appendChild(listView);

    // editor
    var editor = JOS.el('div', 'notes-editor');
    var bar = JOS.el('div', 'notes-bar');
    var back = JOS.el('button', 'back-btn');
    back.type = 'button';
    back.innerHTML = ICON.back + '<span>Notes</span>';
    bar.appendChild(back);
    var tools = JOS.el('div', 'notes-tools');
    var pinBtn = iconButton(ICON.pin, '', 'Pin');
    var shareBtn = iconButton(ICON.share, '', 'Share');
    var delBtn = iconButton(ICON.trash, '', 'Delete');
    tools.appendChild(pinBtn);
    if (navigator.share) tools.appendChild(shareBtn);
    tools.appendChild(delBtn);
    bar.appendChild(tools);
    editor.appendChild(bar);
    var meta = JOS.el('div', 'notes-meta');
    editor.appendChild(meta);
    var area = JOS.el('textarea', 'notes-text scroll');
    area.placeholder = 'Start typing...\nThe first line becomes the title.';
    area.setAttribute('autocapitalize', 'sentences');
    editor.appendChild(area);
    view.appendChild(editor);

    var currentNote = null;
    var saveTimer = null;

    function renderList() {
      var q = search.value.trim().toLowerCase();
      var items = q ? store.search(q) : store.all();
      var total = notes.length;
      count.textContent = total === 1 ? '1 note' : total + ' notes';
      listEl.innerHTML = '';
      if (!items.length) {
        listEl.appendChild(JOS.el('div', 'empty', q ? 'No notes match "' + search.value.trim() + '".' : 'No notes yet. Tap + to write one.'));
        return;
      }
      items.forEach(function (n) {
        var card = JOS.el('div', 'note-item' + (n.pinned ? ' pinned' : ''));
        var t = JOS.el('b', null, store.title(n));
        card.appendChild(t);
        var line = JOS.el('div', 'note-line');
        line.appendChild(JOS.el('span', 'note-when', when(n.updated)));
        line.appendChild(JOS.el('span', null, store.snippet(n)));
        card.appendChild(line);
        JOS.tap(card, function () { openNote(n); });
        listEl.appendChild(card);
      });
    }

    function updateMeta() {
      if (!currentNote) return;
      var w = words(currentNote.text);
      meta.textContent = 'Edited ' + when(currentNote.updated) + '  ·  ' + w + (w === 1 ? ' word' : ' words');
      pinBtn.classList.toggle('on', !!currentNote.pinned);
    }

    function flush() {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (!currentNote) return;
      if (currentNote.text !== area.value) {
        currentNote.text = area.value;
        currentNote.updated = Date.now();
      }
      store.save();
    }

    function openNote(n, focus) {
      currentNote = n;
      area.value = n.text;
      updateMeta();
      view.classList.add('editing');
      area.scrollTop = 0;
      if (focus) area.focus();
    }

    function closeNote() {
      if (!currentNote) return;
      flush();
      if (!currentNote.text.trim()) store.remove(currentNote.id);
      currentNote = null;
      area.blur();
      view.classList.remove('editing');
      renderList();
    }

    function newNote() {
      openNote(store.create(), true);
    }

    area.addEventListener('input', function () {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        flush();
        updateMeta();
      }, 400);
    });
    JOS.tap(addBtn, newNote);
    JOS.tap(back, closeNote);
    JOS.tap(pinBtn, function () {
      if (!currentNote) return;
      currentNote.pinned = !currentNote.pinned;
      flush();
      updateMeta();
      JOS.ui.toast(currentNote.pinned ? 'Pinned to the top' : 'Unpinned');
    });
    JOS.tap(shareBtn, function () {
      if (!currentNote || !navigator.share) return;
      flush();
      navigator.share({ title: store.title(currentNote), text: currentNote.text }).catch(function () { /* cancelled */ });
    });
    JOS.tap(delBtn, function () {
      if (!currentNote) return;
      var n = currentNote;
      JOS.ui.confirm('Delete note?', '"' + store.title(n) + '" will be deleted.', 'Delete', true).then(function (ok) {
        if (!ok) return;
        store.remove(n.id);
        currentNote = null;
        area.blur();
        view.classList.remove('editing');
        renderList();
      });
    });
    search.addEventListener('input', renderList);

    body.notesApi = {
      flush: flush,
      params: function (p) {
        if (p.noteId) {
          var n = store.get(p.noteId);
          if (n) openNote(n);
        } else if (p.newNote) {
          if (currentNote) flush();
          newNote();
        }
      }
    };

    renderList();
    body.notesApi.params(params || {});
  }

  JOS.registerApp({
    id: 'notes',
    name: 'Notes',
    glyph: 'notes',
    colors: ['#f5c66e', '#f2946c'],
    header: false,
    fixed: true,
    render: render,
    onParams: function (params, win) {
      var body = win.querySelector('.win-body');
      if (body && body.notesApi) body.notesApi.params(params);
    },
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (!body || !body.notesApi) return;
      body.notesApi.flush();
      // drop empty notes
      store.all().forEach(function (n) { if (!n.text.trim()) store.remove(n.id); });
    }
  });
})();
