/*
 * Gallery app: own pictures, stored on this device (IndexedDB). Import (several at once, resized to max 1600 px,
 * EXIF rotation fixed), grid with All / Favourites, viewer with swipe left/right, swipe down to close,
 * favourite, set as wallpaper, delete.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var FULL = 1600;
  var THUMB = 240;

  var ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>',
    wall: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M6 15l3.5-3.5 3 3 2-2L18 16"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/></svg>'
  };

  function dateLabel(t) {
    var d = new Date(t);
    try {
      return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ', ' + JOS.formatTime(d, { suffix: true });
    } catch (e) {
      return d.toDateString();
    }
  }

  function render(body) {
    var photos = [];
    var filter = 'all';

    var root = JOS.el('div', 'gal');
    body.appendChild(root);

    var head = JOS.el('div', 'app-head');
    var titles = JOS.el('div');
    titles.appendChild(JOS.el('div', 'app-title', 'Gallery'));
    var count = JOS.el('div', 'app-sub', 'Loading...');
    titles.appendChild(count);
    head.appendChild(titles);
    var add = JOS.el('div', 'icon-btn round-grad add-photo');
    add.innerHTML = ICON.plus;
    var file = JOS.el('input', 'file-cover');
    file.type = 'file';
    file.accept = 'image/*';
    file.multiple = true;
    add.appendChild(file);
    head.appendChild(add);
    root.appendChild(head);

    var seg = JOS.ui.segmented([{ id: 'all', label: 'All photos' }, { id: 'fav', label: 'Favourites' }], 'all', function (id) {
      filter = id;
      renderGrid();
    });
    seg.className += ' gal-seg';
    root.appendChild(seg);

    var grid = JOS.el('div', 'gal-grid scroll');
    root.appendChild(grid);

    /* ---------- grid ---------- */

    function visible() {
      return photos.filter(function (p) { return filter === 'all' || p.fav; });
    }

    function renderGrid() {
      var list = visible();
      count.textContent = photos.length === 1 ? '1 photo' : photos.length + ' photos';
      grid.innerHTML = '';
      if (!list.length) {
        var e = JOS.el('div', 'empty', filter === 'fav' ? 'No favourites yet. Tap the heart in a photo.'
          : 'No photos yet. Tap + to add pictures from this phone.');
        grid.appendChild(e);
        return;
      }
      var cells = JOS.el('div', 'gal-cells');
      list.forEach(function (p, i) {
        var c = JOS.el('div', 'gal-cell' + (p.fav ? ' fav' : ''));
        c.style.backgroundImage = 'url("' + p.thumb + '")';
        JOS.tap(c, function () { openViewer(i); });
        cells.appendChild(c);
      });
      grid.appendChild(cells);
    }

    function load() {
      JOS.db.all('photos').then(function (list) {
        photos = list.sort(function (a, b) { return b.created - a.created; });
        renderGrid();
      }).catch(function (e) {
        count.textContent = '';
        grid.innerHTML = '';
        grid.appendChild(JOS.el('div', 'empty', 'Photos can not be stored here: ' + e.message));
      });
    }

    /* ---------- import ---------- */

    file.addEventListener('change', function () {
      var files = Array.prototype.slice.call(file.files || []);
      file.value = '';
      if (!files.length) return;
      var done = 0;
      var failed = 0;
      function next() {
        if (!files.length) {
          JOS.ui.toast(failed ? done + ' added, ' + failed + ' failed' : (done === 1 ? 'Photo added' : done + ' photos added'));
          load();
          return;
        }
        var f = files.shift();
        JOS.ui.toast('Adding photo ' + (done + failed + 1) + '...');
        var full;
        JOS.loadImageFile(f, FULL, FULL, 'contain', 0.82).then(function (data) {
          full = data;
          return JOS.resizeImage(data, THUMB, THUMB, 'cover', 0.7);
        }).then(function (thumb) {
          var id = JOS.uid('p');
          var meta = { id: id, created: f.lastModified || Date.now(), added: Date.now(), fav: false, thumb: thumb };
          return JOS.db.putPair('photos', meta, 'photoData', { id: id, data: full });
        }).then(function () {
          done++;
          next();
        }).catch(function (e) {
          failed++;
          if (window.console) console.error(e);
          if (e && /storage|quota/i.test(String(e.message || e.name))) {
            JOS.ui.alert('Storage full', 'There is no space left for more photos.');
            files = [];
          }
          next();
        });
      }
      next();
    });

    /* ---------- viewer ---------- */

    var viewer = JOS.el('div', 'gal-viewer');
    var vTop = JOS.el('div', 'gal-vtop');
    var back = JOS.el('button', 'back-btn light');
    back.type = 'button';
    back.innerHTML = ICON.back + '<span>Gallery</span>';
    var vDate = JOS.el('div', 'gal-vdate');
    vTop.appendChild(back);
    vTop.appendChild(vDate);
    var stage = JOS.el('div', 'gal-stage');
    var img = JOS.el('img', 'gal-img');
    img.alt = '';
    stage.appendChild(img);
    var vBar = JOS.el('div', 'gal-vbar');
    function vButton(svg, label) {
      var b = JOS.el('button', 'gal-act');
      b.type = 'button';
      b.innerHTML = svg + '<span>' + label + '</span>';
      vBar.appendChild(b);
      return b;
    }
    var favBtn = vButton(ICON.heart, 'Favourite');
    var wallBtn = vButton(ICON.wall, 'Wallpaper');
    var delBtn = vButton(ICON.trash, 'Delete');
    viewer.appendChild(stage);
    viewer.appendChild(vTop);
    viewer.appendChild(vBar);
    root.appendChild(viewer);

    var index = 0;
    var showing = null;
    var loadToken = 0;

    function setImg(p, from) {
      showing = p;
      vDate.textContent = dateLabel(p.created);
      favBtn.classList.toggle('on', !!p.fav);
      img.src = p.thumb; // instant preview, sharp version follows
      var t = ++loadToken;
      JOS.db.get('photoData', p.id).then(function (rec) {
        if (t === loadToken && rec) img.src = rec.data;
      });
      if (from) {
        img.style.transition = 'none';
        img.style.transform = 'translate3d(' + (from * 60) + 'px,0,0)';
        img.style.opacity = '0';
        JOS.reflow(img);
      }
      img.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s ease';
      img.style.transform = 'none';
      img.style.opacity = '1';
    }

    function openViewer(i) {
      var list = visible();
      index = i;
      viewer.classList.remove('chrome-off');
      viewer.classList.add('open');
      viewer.style.opacity = '';
      setImg(list[i], 0);
    }

    function closeViewer() {
      viewer.classList.remove('open');
      loadToken++;
      setTimeout(function () { if (!viewer.classList.contains('open')) img.removeAttribute('src'); }, 300);
      renderGrid();
    }

    function go(step) {
      var list = visible();
      var n = index + step;
      if (n < 0 || n >= list.length) {
        img.style.transition = 'transform 0.25s ease';
        img.style.transform = 'none';
        return;
      }
      index = n;
      setImg(list[n], step);
    }

    JOS.track(stage, {
      start: function () { return viewer.classList.contains('open'); },
      move: function (s) {
        img.style.transition = 'none';
        if (Math.abs(s.dx) > Math.abs(s.dy)) {
          img.style.transform = 'translate3d(' + s.dx + 'px,0,0)';
        } else if (s.dy > 0) {
          var k = Math.max(0.6, 1 - s.dy / 800);
          img.style.transform = 'translate3d(' + (s.dx * 0.5) + 'px,' + s.dy + 'px,0) scale(' + k + ')';
          viewer.style.opacity = String(Math.max(0.4, 1 - s.dy / 500));
        }
      },
      end: function (s) {
        viewer.style.opacity = '';
        var tap = Math.abs(s.dx) < 8 && Math.abs(s.dy) < 8;
        if (tap) {
          viewer.classList.toggle('chrome-off');
          return;
        }
        if (s.dy > 110 && s.dy > Math.abs(s.dx)) {
          closeViewer();
          return;
        }
        if (Math.abs(s.dx) > Math.abs(s.dy) && (Math.abs(s.dx) > 80 || Math.abs(s.vx) > 0.4)) {
          go(s.dx < 0 ? 1 : -1);
          return;
        }
        img.style.transition = 'transform 0.25s ease';
        img.style.transform = 'none';
      }
    });

    JOS.tap(back, closeViewer);
    JOS.tap(favBtn, function () {
      if (!showing) return;
      showing.fav = !showing.fav;
      favBtn.classList.toggle('on', showing.fav);
      JOS.db.put('photos', showing);
      JOS.ui.toast(showing.fav ? 'Added to favourites' : 'Removed from favourites');
    });
    JOS.tap(wallBtn, function () {
      if (!showing) return;
      var p = showing;
      JOS.ui.toast('Setting wallpaper...');
      JOS.db.get('photoData', p.id).then(function (rec) {
        return JOS.resizeImage(rec.data, 750, 1334, 'cover', 0.8);
      }).then(function (data) {
        if (!JOS.store.set('wallpaper.image', data)) throw new Error('No space left for the wallpaper.');
        if (JOS.settings.get('wallpaper') === 'photo') JOS.applyTheme();
        else JOS.settings.set('wallpaper', 'photo');
        JOS.ui.toast('Wallpaper set');
      }).catch(function (e) {
        JOS.ui.alert('Wallpaper not set', e.message);
      });
    });
    JOS.tap(delBtn, function () {
      if (!showing) return;
      var p = showing;
      JOS.ui.confirm('Delete photo?', 'It is removed from this phone. The original in your photo library stays.', 'Delete', true)
        .then(function (ok) {
          if (!ok) return;
          return JOS.db.removePair('photos', 'photoData', p.id).then(function () {
            photos = photos.filter(function (x) { return x.id !== p.id; });
            var list = visible();
            if (!list.length) {
              closeViewer();
              return;
            }
            index = Math.min(index, list.length - 1);
            setImg(list[index], 0);
          });
        });
    });

    body.galleryApi = {
      back: function () {
        if (viewer.classList.contains('open')) {
          closeViewer();
          return true;
        }
        return false;
      }
    };

    load();
  }

  JOS.registerApp({
    id: 'gallery',
    name: 'Gallery',
    glyph: 'gallery',
    colors: ['#E9AFAD', '#FE9B9B'],
    header: false,
    fixed: true,
    render: render
  });
})();
