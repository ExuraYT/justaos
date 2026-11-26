/*
 * Settings app: profile name, dark mode, theme colour, wallpaper (presets or own photo), lock screen PIN,
 * auto lock, clock format, home screen widget, notifications, reset.
 */
(function () {
  'use strict';

  var JOS = window.JOS;
  var ui = null;

  function pinValid(p) {
    return /^\d{4,6}$/.test(p);
  }

  function askNewPin() {
    return ui.prompt('New PIN', 'Choose 4 to 6 digits. This is only a lock for fun, not real security.',
      { type: 'password', numeric: true, maxLength: 6, placeholder: '••••' })
      .then(function (first) {
        if (first === null) return false;
        if (!pinValid(first)) {
          ui.alert('PIN not saved', 'The PIN must be 4 to 6 digits.');
          return false;
        }
        return ui.prompt('Repeat PIN', 'Enter the same PIN again.',
          { type: 'password', numeric: true, maxLength: 6 }).then(function (second) {
          if (second === null) return false;
          if (second !== first) {
            ui.alert('PIN not saved', 'The two PINs were different.');
            return false;
          }
          JOS.store.set('pin', first);
          ui.toast('PIN saved');
          return true;
        });
      });
  }

  function askCurrentPin() {
    var current = JOS.store.get('pin', '');
    if (!current) return Promise.resolve(true);
    return ui.prompt('Current PIN', null, { type: 'password', numeric: true, maxLength: 6 }).then(function (v) {
      if (v === null) return false;
      if (v !== current) {
        ui.alert('Wrong PIN', 'That is not the current PIN.');
        return false;
      }
      return true;
    });
  }

  function render(body) {
    ui = JOS.ui;
    var s = JOS.settings;

    /* profile */
    body.appendChild(ui.section('Profile'));
    var profile = ui.group();
    var nameRow = ui.row({
      label: 'Your name',
      value: s.get('name') || 'Not set',
      onTap: function () {
        ui.prompt('Your name', 'Used for the greeting on the home screen.',
          { value: s.get('name'), maxLength: 24, placeholder: 'Name' }).then(function (v) {
          if (v === null) return;
          s.set('name', v.trim());
          nameRow.valueEl.textContent = s.get('name') || 'Not set';
        });
      }
    });
    profile.appendChild(nameRow);
    body.appendChild(profile);

    /* appearance */
    body.appendChild(ui.section('Appearance'));
    var look = ui.group();
    var darkToggle = ui.toggle(s.get('dark'), function (v) { s.set('dark', v); });
    look.appendChild(ui.row({ label: 'Dark mode', right: darkToggle }));
    var themeRow = JOS.el('div', 'row swatch-row');
    var swatches = {};
    Object.keys(JOS.THEMES).forEach(function (id) {
      var t = JOS.THEMES[id];
      var b = JOS.el('button', 'swatch' + (s.get('theme') === id ? ' on' : ''));
      b.type = 'button';
      b.style.backgroundImage = 'linear-gradient(160deg, ' + t.stops[0] + ', ' + t.stops[3] + ')';
      b.appendChild(JOS.el('span', null, t.name));
      JOS.tap(b, function () {
        s.set('theme', id);
        Object.keys(swatches).forEach(function (k) { swatches[k].classList.toggle('on', k === id); });
      });
      swatches[id] = b;
      themeRow.appendChild(b);
    });
    look.appendChild(themeRow);
    body.appendChild(look);

    /* wallpaper */
    body.appendChild(ui.section('Wallpaper'));
    var grid = JOS.el('div', 'wp-grid');
    var thumbs = {};
    var fileInput = JOS.el('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.className = 'file-cover';

    function markWallpaper() {
      var current = s.get('wallpaper');
      Object.keys(thumbs).forEach(function (k) { thumbs[k].classList.toggle('on', k === current); });
    }

    JOS.WALLPAPERS.forEach(function (wp) {
      var t = JOS.el('div', 'wp-thumb');
      t.setAttribute('data-wp', wp.id);
      if (wp.id === 'photo') {
        var img = JOS.store.get('wallpaper.image', '');
        if (img) t.style.backgroundImage = 'url("' + img + '")';
        t.appendChild(JOS.el('span', 'wp-plus', img ? '' : '+'));
      }
      t.appendChild(JOS.el('b', null, wp.id === 'photo' ? 'Own photo' : wp.name));
      if (wp.id === 'photo') {
        // the real file input lies invisibly on top: iOS only opens the picker for a direct tap
        t.appendChild(fileInput);
        thumbs[wp.id] = t;
        grid.appendChild(t);
        return;
      }
      JOS.tap(t, function () {
        s.set('wallpaper', wp.id);
        markWallpaper();
      });
      thumbs[wp.id] = t;
      grid.appendChild(t);
    });
    body.appendChild(grid);
    markWallpaper();

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      ui.toast('Preparing photo...');
      JOS.loadImageFile(file, 750, 1334, 'cover', 0.8).then(function (data) {
        if (!JOS.store.set('wallpaper.image', data)) {
          ui.alert('Photo too big', 'There is not enough storage for this photo.');
          return;
        }
        thumbs.photo.style.backgroundImage = 'url("' + data + '")';
        thumbs.photo.querySelector('.wp-plus').textContent = '';
        if (s.get('wallpaper') === 'photo') JOS.applyTheme();
        else s.set('wallpaper', 'photo');
        markWallpaper();
        ui.toast('Wallpaper set');
      }).catch(function (e) {
        ui.alert('Could not use this photo', e && e.message ? e.message : 'Unknown error');
      });
    });

    /* lock screen */
    body.appendChild(ui.section('Lock screen'));
    var lockGroup = ui.group();
    var pinRow = ui.row({ label: 'PIN', value: '', onTap: function () { pinMenu(); } });
    function updatePinRow() {
      pinRow.valueEl.textContent = JOS.store.get('pin', '') ? 'On' : 'Off';
    }
    updatePinRow();
    function pinMenu() {
      if (!JOS.store.get('pin', '')) {
        askNewPin().then(updatePinRow);
        return;
      }
      ui.sheet({
        title: 'PIN',
        message: 'The PIN is asked after swiping up on the lock screen.',
        buttons: [
          { label: 'Cancel', value: 'cancel' },
          { label: 'Remove', value: 'remove', style: 'danger' },
          { label: 'Change', value: 'change', style: 'strong' }
        ]
      }).then(function (r) {
        if (r.button === 'change') {
          askCurrentPin().then(function (ok) { if (ok) askNewPin().then(updatePinRow); });
        } else if (r.button === 'remove') {
          askCurrentPin().then(function (ok) {
            if (!ok) return;
            JOS.store.remove('pin');
            updatePinRow();
            ui.toast('PIN removed');
          });
        }
      });
    }
    lockGroup.appendChild(pinRow);
    lockGroup.appendChild(ui.row({
      label: 'Lock when leaving',
      sub: 'Locks when you switch away from JUSTAOS',
      right: ui.toggle(s.get('autoLock'), function (v) { s.set('autoLock', v); })
    }));
    body.appendChild(lockGroup);

    /* general */
    body.appendChild(ui.section('General'));
    var general = ui.group();
    general.appendChild(ui.row({
      label: '24-hour time',
      right: ui.toggle(s.get('clock24'), function (v) { s.set('clock24', v); })
    }));
    general.appendChild(ui.row({
      label: 'Home screen widget',
      sub: 'Clock and greeting on the first page',
      right: ui.toggle(s.get('widget'), function (v) { s.set('widget', v); })
    }));
    general.appendChild(ui.row({
      label: 'Reduce motion',
      sub: 'Fewer animations - faster on older phones',
      right: ui.toggle(s.get('reduceMotion'), function (v) { s.set('reduceMotion', v); })
    }));
    body.appendChild(general);

    body.appendChild(ui.section('Notifications'));
    var notes = ui.group();
    var dndToggle = ui.toggle(s.get('dnd'), function (v) { s.set('dnd', v); });
    notes.appendChild(ui.row({ label: 'Do Not Disturb', sub: 'No banners and no sounds', right: dndToggle }));
    var soundToggle = ui.toggle(s.get('sounds'), function (v) { s.set('sounds', v); });
    notes.appendChild(ui.row({ label: 'Sounds', right: soundToggle }));
    notes.appendChild(ui.row({
      label: 'Send a test notification',
      onTap: function () {
        JOS.notify({ app: 'settings', title: 'Hello from JUSTAOS', text: 'Notifications work.' });
      }
    }));
    body.appendChild(notes);

    // keep switches in sync when the control centre changes something
    function onSettings(e) {
      if (e.key === 'dark') darkToggle.set(e.value);
      if (e.key === 'dnd') dndToggle.set(e.value);
      if (e.key === 'sounds') soundToggle.set(e.value);
      if (e.key === 'theme') {
        Object.keys(swatches).forEach(function (k) { swatches[k].classList.toggle('on', k === e.value); });
      }
    }
    JOS.on('settings', onSettings);
    body.cleanup = function () { JOS.off('settings', onSettings); };

    /* system */
    body.appendChild(ui.section('System'));
    var sys = ui.group();
    sys.appendChild(ui.row({ label: 'About JUSTAOS', onTap: function () { JOS.launch('about'); } }));
    sys.appendChild(ui.row({
      label: 'Reset home screen layout',
      onTap: function () {
        ui.confirm('Reset layout?', 'All icons go back to their first places.', 'Reset').then(function (ok) {
          if (ok) {
            JOS.home.resetLayout();
            ui.toast('Layout reset');
          }
        });
      }
    }));
    sys.appendChild(ui.row({
      label: 'Erase all data',
      danger: true,
      onTap: function () {
        ui.confirm('Erase everything?', 'Notes, photos, music, settings, PIN, wallpaper and layout are deleted from this device. This cannot be undone.',
          'Erase', true).then(function (ok) {
          if (!ok) return;
          JOS.store.clearAll();
          JOS.db.destroy().then(function () { window.location.reload(); });
        });
      }
    }));
    body.appendChild(sys);
    body.appendChild(JOS.el('div', 'foot-note', 'JUSTAOS ' + JOS.VERSION + ' · everything stays on this device'));
  }

  JOS.registerApp({
    id: 'settings',
    name: 'Settings',
    glyph: 'sliders',
    colors: ['#5d6f82', '#9aaabb'],
    render: render,
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });
})();
