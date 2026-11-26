/*
 * Clock app: world clock (analog face + cities), alarms, stopwatch, timer.
 * JOS.clockService keeps timer/stopwatch/alarms running while the app is closed (state in localStorage, based on
 * timestamps, so it survives reloads). Alarms and the timer can only ring while JUSTAOS is open - a web app
 * cannot wake the phone. A timer that ran out in the background is reported when JUSTAOS comes back.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var CITIES = [
    ['Berlin', 'Europe/Berlin'], ['London', 'Europe/London'], ['Paris', 'Europe/Paris'], ['Madrid', 'Europe/Madrid'],
    ['Rome', 'Europe/Rome'], ['Istanbul', 'Europe/Istanbul'], ['Moscow', 'Europe/Moscow'], ['Reykjavik', 'Atlantic/Reykjavik'],
    ['Cairo', 'Africa/Cairo'], ['Lagos', 'Africa/Lagos'], ['Johannesburg', 'Africa/Johannesburg'], ['Dubai', 'Asia/Dubai'],
    ['Mumbai', 'Asia/Kolkata'], ['Bangkok', 'Asia/Bangkok'], ['Singapore', 'Asia/Singapore'], ['Hong Kong', 'Asia/Hong_Kong'],
    ['Beijing', 'Asia/Shanghai'], ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney'],
    ['Auckland', 'Pacific/Auckland'], ['Honolulu', 'Pacific/Honolulu'], ['Los Angeles', 'America/Los_Angeles'],
    ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'], ['New York', 'America/New_York'],
    ['Toronto', 'America/Toronto'], ['Mexico City', 'America/Mexico_City'], ['São Paulo', 'America/Sao_Paulo'],
    ['Buenos Aires', 'America/Argentina/Buenos_Aires']
  ];

  function cityName(tz) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i][1] === tz) return CITIES[i][0];
    return tz.split('/').pop().replace(/_/g, ' ');
  }

  /* ---------- time zones ---------- */

  var formatters = {};

  /** { h, m, offsetMin, dayDiff } of a time zone right now, or null if the browser does not know it. */
  function zoneTime(tz, now) {
    try {
      var f = formatters[tz];
      if (!f) {
        f = formatters[tz] = new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'
        });
      }
      var parts = {};
      f.formatToParts(now).forEach(function (p) { parts[p.type] = p.value; });
      var h = parseInt(parts.hour, 10) % 24;
      var m = parseInt(parts.minute, 10);
      var there = Date.UTC(+parts.year, +parts.month - 1, +parts.day, h, m);
      var here = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
      var offsetMin = Math.round((there - here) / 60000);
      var dayDiff = Math.round((Date.UTC(+parts.year, +parts.month - 1, +parts.day) -
        Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      return { h: h, m: m, offsetMin: offsetMin, dayDiff: dayDiff };
    } catch (e) {
      return null;
    }
  }

  function offsetLabel(z) {
    var day = z.dayDiff === 0 ? 'Today' : z.dayDiff > 0 ? 'Tomorrow' : 'Yesterday';
    if (z.offsetMin === 0) return day + ', same time';
    var sign = z.offsetMin > 0 ? '+' : '−';
    var abs = Math.abs(z.offsetMin);
    var hrs = Math.floor(abs / 60);
    var mins = abs % 60;
    return day + ', ' + sign + hrs + (mins ? ':' + JOS.pad2(mins) : '') + ' h';
  }

  /* ---------- service (runs always) ---------- */

  var timer = JOS.store.get('clock.timer', null);
  var sw = JOS.store.get('clock.stopwatch', null) || { running: false, startAt: 0, base: 0, laps: [] };
  var alarms = JOS.store.get('clock.alarms', []);
  if (!Array.isArray(alarms)) alarms = [];
  var lastAlarmKey = '';

  function saveTimer() { JOS.store.set('clock.timer', timer); }
  function saveSw() { JOS.store.set('clock.stopwatch', sw); }
  function saveAlarms() { JOS.store.set('clock.alarms', alarms); }

  var service = {
    /* timer: { duration, endAt (running) | remaining (paused) } */
    timer: function () { return timer; },
    timerRemaining: function () {
      if (!timer) return 0;
      return timer.endAt ? Math.max(0, timer.endAt - Date.now()) : timer.remaining;
    },
    timerStart: function (ms) {
      timer = { duration: ms, endAt: Date.now() + ms, remaining: ms };
      saveTimer();
      JOS.emit('clock');
    },
    timerPause: function () {
      if (!timer || !timer.endAt) return;
      timer.remaining = Math.max(0, timer.endAt - Date.now());
      timer.endAt = 0;
      saveTimer();
      JOS.emit('clock');
    },
    timerResume: function () {
      if (!timer || timer.endAt) return;
      timer.endAt = Date.now() + timer.remaining;
      saveTimer();
      JOS.emit('clock');
    },
    timerCancel: function () {
      timer = null;
      saveTimer();
      JOS.emit('clock');
    },
    timerStatus: function () {
      if (!timer) return '';
      return JOS.formatDuration(Math.ceil(service.timerRemaining() / 1000) * 1000) + (timer.endAt ? '' : ' (paused)');
    },

    /* stopwatch */
    swElapsed: function () {
      return sw.base + (sw.running ? Date.now() - sw.startAt : 0);
    },
    swStart: function () {
      if (sw.running) return;
      sw.running = true;
      sw.startAt = Date.now();
      saveSw();
      JOS.emit('clock');
    },
    swStop: function () {
      if (!sw.running) return;
      sw.base = service.swElapsed();
      sw.running = false;
      saveSw();
      JOS.emit('clock');
    },
    swLap: function () {
      sw.laps.push(service.swElapsed());
      if (sw.laps.length > 99) sw.laps.shift();
      saveSw();
    },
    swReset: function () {
      sw = { running: false, startAt: 0, base: 0, laps: [] };
      saveSw();
      JOS.emit('clock');
    },
    sw: function () { return sw; },
    stopwatchStatus: function () {
      return sw.running ? JOS.formatDuration(service.swElapsed()) : '';
    },

    /* alarms: [{ id, time "HH:MM", label, on }] */
    alarms: function () {
      return alarms.slice().sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
    },
    saveAlarm: function (a) {
      var found = false;
      alarms.forEach(function (x, i) { if (x.id === a.id) { alarms[i] = a; found = true; } });
      if (!found) alarms.push(a);
      saveAlarms();
      JOS.emit('clock');
    },
    removeAlarm: function (id) {
      alarms = alarms.filter(function (a) { return a.id !== id; });
      saveAlarms();
      JOS.emit('clock');
    },
    nextAlarm: function () {
      var on = alarms.filter(function (a) { return a.on; });
      if (!on.length) return '';
      var now = new Date();
      var nowKey = JOS.pad2(now.getHours()) + ':' + JOS.pad2(now.getMinutes());
      on.sort(function (a, b) { return a.time < b.time ? -1 : 1; });
      var next = on.filter(function (a) { return a.time > nowKey; })[0] || on[0];
      return alarmLabel(next.time);
    }
  };

  function alarmLabel(hhmm) {
    var p = hhmm.split(':');
    var d = new Date();
    d.setHours(+p[0], +p[1], 0, 0);
    return JOS.formatTime(d, { suffix: true });
  }

  function check(now) {
    if (timer && timer.endAt && timer.endAt <= Date.now()) {
      var mins = Math.round(timer.duration / 60000);
      var late = Date.now() - timer.endAt > 5000;
      timer = null;
      saveTimer();
      JOS.notify({
        app: 'clock',
        title: 'Timer done',
        text: (mins >= 1 ? 'Your ' + mins + ' min timer' : 'Your timer') + (late ? ' finished while JUSTAOS was closed.' : ' has finished.'),
        params: { tab: 'timer' }
      });
      JOS.emit('clock');
    }
    var key = JOS.pad2(now.getHours()) + ':' + JOS.pad2(now.getMinutes());
    var dayKey = now.toDateString() + ' ' + key;
    if (lastAlarmKey === dayKey) return;
    alarms.forEach(function (a) {
      if (a.on && a.time === key) {
        lastAlarmKey = dayKey;
        JOS.notify({ app: 'clock', title: 'Alarm ' + alarmLabel(a.time), text: a.label || 'Time to go!', params: { tab: 'alarm' } });
      }
    });
  }

  JOS.clockService = service;
  JOS.on('tick', check);

  /* ---------- UI ---------- */

  var TABS = [
    { id: 'world', label: 'World' },
    { id: 'alarm', label: 'Alarms' },
    { id: 'stopwatch', label: 'Stopwatch' },
    { id: 'timer', label: 'Timer' }
  ];

  function faceSvg() {
    var ticks = '';
    for (var i = 0; i < 60; i++) {
      var major = i % 5 === 0;
      ticks += '<line x1="100" y1="' + (major ? 12 : 14) + '" x2="100" y2="' + (major ? 24 : 19) + '" stroke-width="' +
        (major ? 3 : 1.2) + '" transform="rotate(' + (i * 6) + ' 100 100)"/>';
    }
    return '<svg viewBox="0 0 200 200" class="face">' +
      '<circle cx="100" cy="100" r="96" class="face-bg"/>' +
      '<g class="face-ticks" stroke-linecap="round">' + ticks + '</g>' +
      '<line class="hand-h" x1="100" y1="100" x2="100" y2="56" stroke-width="6" stroke-linecap="round"/>' +
      '<line class="hand-m" x1="100" y1="100" x2="100" y2="32" stroke-width="4" stroke-linecap="round"/>' +
      '<line class="hand-s" x1="100" y1="114" x2="100" y2="26" stroke-width="1.8" stroke-linecap="round"/>' +
      '<circle cx="100" cy="100" r="5" class="face-pin"/></svg>';
  }

  function render(body, app, win, params) {
    var root = JOS.el('div', 'clock');
    body.appendChild(root);
    var tab = (params && params.tab) || JOS.store.get('clock.tab', 'world');
    var seg = JOS.ui.segmented(TABS, tab, function (id) { show(id); });
    root.appendChild(seg);
    var pane = JOS.el('div', 'clock-pane scroll');
    root.appendChild(pane);

    var stopLoop = null;
    var onTick = null;
    var onClock = null;

    function teardown() {
      if (stopLoop) stopLoop();
      stopLoop = null;
      if (onTick) JOS.off('tick', onTick);
      if (onClock) JOS.off('clock', onClock);
      onTick = null;
      onClock = null;
    }

    function show(id) {
      teardown();
      tab = id;
      seg.set(id);
      JOS.store.set('clock.tab', id);
      pane.innerHTML = '';
      pane.scrollTop = 0;
      if (id === 'world') world();
      else if (id === 'alarm') alarmPane();
      else if (id === 'stopwatch') stopwatchPane();
      else timerPane();
    }

    function loop(fn) {
      var running = true;
      function frame() {
        if (!running) return;
        fn();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      stopLoop = function () { running = false; };
    }

    /* world clock */
    function world() {
      var editing = false;
      var top = JOS.el('div', 'world-top');
      top.innerHTML = faceSvg();
      var digital = JOS.el('div', 'world-digital');
      top.appendChild(digital);
      pane.appendChild(top);
      var hands = {
        h: top.querySelector('.hand-h'),
        m: top.querySelector('.hand-m'),
        s: top.querySelector('.hand-s')
      };
      var listEl = JOS.el('div', 'list');
      pane.appendChild(listEl);
      var actions = JOS.el('div', 'btn-row');
      var addBtn = JOS.ui.button('Add city', 'plain', function () { picker(); });
      var editBtn = JOS.ui.button('Edit', 'plain', function () {
        editing = !editing;
        editBtn.textContent = editing ? 'Done' : 'Edit';
        renderCities();
      });
      actions.appendChild(addBtn);
      actions.appendChild(editBtn);
      pane.appendChild(actions);

      function cities() {
        var c = JOS.store.get('clock.cities', null);
        return Array.isArray(c) ? c : ['Europe/London', 'America/New_York', 'Asia/Tokyo'];
      }

      function renderCities() {
        var now = new Date();
        listEl.innerHTML = '';
        var list = cities();
        if (!list.length) listEl.appendChild(JOS.el('div', 'row', 'No cities yet.'));
        list.forEach(function (tz) {
          var z = zoneTime(tz, now);
          if (!z) return;
          var row = JOS.el('div', 'row city');
          var left = JOS.el('div', 'row-main');
          left.appendChild(JOS.el('b', null, cityName(tz)));
          left.appendChild(JOS.el('small', null, offsetLabel(z)));
          row.appendChild(left);
          var d = new Date();
          d.setHours(z.h, z.m, 0, 0);
          row.appendChild(JOS.el('span', 'city-time', JOS.formatTime(d, { suffix: true })));
          if (editing) {
            var del = JOS.el('button', 'del-btn', 'Remove');
            del.type = 'button';
            JOS.tap(del, function () {
              JOS.store.set('clock.cities', cities().filter(function (x) { return x !== tz; }));
              renderCities();
            });
            row.appendChild(del);
          }
          listEl.appendChild(row);
        });
      }

      function picker() {
        pane.innerHTML = '';
        var head = JOS.el('div', 'pick-head');
        head.appendChild(JOS.el('b', null, 'Choose a city'));
        head.appendChild(JOS.ui.button('Cancel', 'plain', function () { show('world'); }));
        pane.appendChild(head);
        var have = cities();
        var group = JOS.el('div', 'list');
        var now = new Date();
        CITIES.slice().sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }).forEach(function (c) {
          if (have.indexOf(c[1]) >= 0) return;
          var z = zoneTime(c[1], now);
          if (!z) return;
          group.appendChild(JOS.ui.row({
            label: c[0],
            sub: offsetLabel(z),
            onTap: function () {
              JOS.store.set('clock.cities', cities().concat([c[1]]));
              show('world');
            }
          }));
        });
        pane.appendChild(group);
      }

      function update(d) {
        d = d || new Date();
        var s = d.getSeconds();
        var m = d.getMinutes() + s / 60;
        var h = (d.getHours() % 12) + m / 60;
        hands.h.setAttribute('transform', 'rotate(' + (h * 30) + ' 100 100)');
        hands.m.setAttribute('transform', 'rotate(' + (m * 6) + ' 100 100)');
        hands.s.setAttribute('transform', 'rotate(' + (s * 6) + ' 100 100)');
        digital.innerHTML = '<b>' + JOS.formatTime(d, { seconds: true, suffix: true }) + '</b><span>' +
          JOS.escapeHtml(JOS.formatDate(d)) + '</span>';
        if (s === 0) renderCities();
      }

      renderCities();
      update();
      onTick = update;
      JOS.on('tick', onTick);
    }

    /* alarms */
    function alarmPane() {
      pane.appendChild(JOS.el('p', 'hint', 'Alarms ring while JUSTAOS is open. A web app cannot wake the phone.'));
      var listEl = JOS.el('div', 'list');
      pane.appendChild(listEl);
      var add = JOS.ui.button('Add alarm', 'primary', function () { edit(null); });
      pane.appendChild(add);

      function renderAlarms() {
        listEl.innerHTML = '';
        var list = service.alarms();
        if (!list.length) {
          listEl.appendChild(JOS.el('div', 'row', 'No alarms.'));
          return;
        }
        list.forEach(function (a) {
          var row = JOS.el('div', 'row alarm' + (a.on ? '' : ' off'));
          var left = JOS.el('div', 'row-main');
          left.appendChild(JOS.el('b', 'alarm-time', alarmLabel(a.time)));
          left.appendChild(JOS.el('small', null, a.label || 'Alarm'));
          row.appendChild(left);
          var t = JOS.ui.toggle(a.on, function (v) {
            a.on = v;
            service.saveAlarm(a);
          });
          row.appendChild(t);
          JOS.tap(left, function () { edit(a); });
          listEl.appendChild(row);
        });
      }

      function edit(a) {
        var isNew = !a;
        var now = new Date();
        var value = a ? a.time : JOS.pad2((now.getHours() + 1) % 24) + ':00';
        JOS.ui.sheet({
          title: isNew ? 'New alarm' : 'Edit alarm',
          input: { type: 'time', value: value },
          buttons: isNew ? [{ label: 'Cancel', value: 'cancel' }, { label: 'Next', value: 'save', style: 'strong' }]
            : [{ label: 'Cancel', value: 'cancel' }, { label: 'Delete', value: 'delete', style: 'danger' }, { label: 'Next', value: 'save', style: 'strong' }]
        }).then(function (r) {
          if (r.button === 'delete') {
            service.removeAlarm(a.id);
            return;
          }
          if (r.button !== 'save') return;
          var time = (r.value || '').slice(0, 5);
          if (!/^\d{2}:\d{2}$/.test(time)) {
            JOS.ui.alert('No time', 'Please choose a time.');
            return;
          }
          JOS.ui.prompt('Label', 'Optional, e.g. "School".', { value: a ? a.label : '', maxLength: 30 }).then(function (label) {
            var alarm = a || { id: 'a' + Date.now().toString(36), on: true };
            alarm.time = time;
            alarm.label = label === null ? (a ? a.label : '') : label.trim();
            alarm.on = true;
            service.saveAlarm(alarm);
            JOS.ui.toast('Alarm set for ' + alarmLabel(time));
          });
        });
      }

      renderAlarms();
      onClock = renderAlarms;
      JOS.on('clock', onClock);
    }

    /* stopwatch */
    function stopwatchPane() {
      var display = JOS.el('div', 'sw-display');
      pane.appendChild(display);
      var row = JOS.el('div', 'round-row');
      var left = JOS.el('button', 'round-btn');
      left.type = 'button';
      var right = JOS.el('button', 'round-btn');
      right.type = 'button';
      row.appendChild(left);
      row.appendChild(right);
      pane.appendChild(row);
      var laps = JOS.el('div', 'list laps');
      pane.appendChild(laps);

      function renderButtons() {
        var s = service.sw();
        left.textContent = s.running ? 'Lap' : 'Reset';
        left.disabled = !s.running && !service.swElapsed();
        right.textContent = s.running ? 'Stop' : 'Start';
        right.className = 'round-btn ' + (s.running ? 'stop' : 'go');
      }

      function renderLaps() {
        var s = service.sw();
        laps.innerHTML = '';
        laps.style.display = s.laps.length ? '' : 'none';
        var splits = s.laps.map(function (t, i) { return t - (i ? s.laps[i - 1] : 0); });
        var min = Math.min.apply(null, splits);
        var max = Math.max.apply(null, splits);
        for (var i = splits.length - 1; i >= 0; i--) {
          var cls = splits.length > 2 ? (splits[i] === min ? ' best' : splits[i] === max ? ' worst' : '') : '';
          var r = JOS.el('div', 'row lap' + cls);
          r.appendChild(JOS.el('b', null, 'Lap ' + (i + 1)));
          r.appendChild(JOS.el('span', null, JOS.formatDuration(splits[i], true)));
          laps.appendChild(r);
        }
      }

      JOS.tap(left, function () {
        if (service.sw().running) service.swLap();
        else service.swReset();
        renderButtons();
        renderLaps();
      });
      JOS.tap(right, function () {
        if (service.sw().running) service.swStop();
        else service.swStart();
        renderButtons();
      });

      renderButtons();
      renderLaps();
      onClock = function () {
        renderButtons();
        renderLaps();
      };
      JOS.on('clock', onClock);
      loop(function () {
        display.textContent = JOS.formatDuration(service.swElapsed(), true);
      });
    }

    /* timer */
    function timerPane() {
      var t = service.timer();
      if (!t) return timerSetup();

      var R = 88;
      var C = 2 * Math.PI * R;
      var ring = JOS.el('div', 'timer-ring');
      ring.innerHTML = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="' + R + '" class="ring-bg"/>' +
        '<circle cx="100" cy="100" r="' + R + '" class="ring-fg" stroke-dasharray="' + C + '" transform="rotate(-90 100 100)"/></svg>';
      var label = JOS.el('div', 'timer-left');
      var total = JOS.el('div', 'timer-total', 'of ' + JOS.formatDuration(t.duration));
      ring.appendChild(label);
      ring.appendChild(total);
      pane.appendChild(ring);
      var fg = ring.querySelector('.ring-fg');

      var row = JOS.el('div', 'round-row');
      var cancel = JOS.el('button', 'round-btn', 'Cancel');
      cancel.type = 'button';
      var pause = JOS.el('button', 'round-btn');
      pause.type = 'button';
      row.appendChild(cancel);
      row.appendChild(pause);
      pane.appendChild(row);

      function buttons() {
        var tt = service.timer();
        if (!tt) return;
        pause.textContent = tt.endAt ? 'Pause' : 'Resume';
        pause.className = 'round-btn ' + (tt.endAt ? 'stop' : 'go');
      }
      JOS.tap(cancel, function () { service.timerCancel(); });
      JOS.tap(pause, function () {
        var tt = service.timer();
        if (!tt) return;
        if (tt.endAt) service.timerPause();
        else service.timerResume();
        buttons();
      });
      buttons();

      var lastText = '';
      loop(function () {
        var tt = service.timer();
        if (!tt) return;
        var left = service.timerRemaining();
        var text = JOS.formatDuration(Math.ceil(left / 1000) * 1000);
        if (text !== lastText) {
          label.textContent = text;
          lastText = text;
        }
        fg.setAttribute('stroke-dashoffset', String(C * (1 - left / tt.duration)));
      });
      onClock = function () { if (!service.timer()) show('timer'); else buttons(); };
      JOS.on('clock', onClock);
    }

    function timerSetup() {
      var ms = JOS.store.get('clock.lastTimer', 5 * 60000);
      var display = JOS.el('div', 'timer-set');
      pane.appendChild(display);
      var adjust = JOS.el('div', 'chip-row');
      [['− 1 min', -60000], ['− 10 s', -10000], ['+ 10 s', 10000], ['+ 1 min', 60000]].forEach(function (a) {
        var b = JOS.el('button', 'chip', a[0]);
        b.type = 'button';
        JOS.tap(b, function () {
          ms = JOS.clamp(ms + a[1], 10000, 24 * 3600000 - 1000);
          paint();
        });
        adjust.appendChild(b);
      });
      pane.appendChild(adjust);
      pane.appendChild(JOS.el('div', 'section', 'Presets'));
      var presets = JOS.el('div', 'chip-row presets');
      [1, 3, 5, 10, 15, 25, 30, 60].forEach(function (m) {
        var b = JOS.el('button', 'chip', m + ' min');
        b.type = 'button';
        JOS.tap(b, function () {
          ms = m * 60000;
          paint();
        });
        presets.appendChild(b);
      });
      pane.appendChild(presets);
      pane.appendChild(JOS.ui.button('Start', 'primary', function () {
        JOS.store.set('clock.lastTimer', ms);
        service.timerStart(ms);
      }));

      function paint() {
        display.textContent = JOS.formatDuration(ms);
      }
      paint();
      onClock = function () { if (service.timer()) show('timer'); };
      JOS.on('clock', onClock);
    }

    body.clockApi = {
      show: show,
      teardown: teardown
    };
    show(tab);
  }

  JOS.registerApp({
    id: 'clock',
    name: 'Clock',
    glyph: 'clock',
    colors: ['#27303d', '#56677f'],
    fixed: true,
    render: render,
    onParams: function (params, win) {
      var body = win.querySelector('.win-body');
      if (body && body.clockApi && params.tab) body.clockApi.show(params.tab);
    },
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.clockApi) body.clockApi.teardown();
    }
  });
})();
