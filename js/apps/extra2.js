/*
 * More Store apps (optional): Converter, Countdown, Snake, Memory. Data under "justaos.app.<id>.*".
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /* ---------- Converter ---------- */

  var UNITS = {
    Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, 'in': 0.0254 },
    Weight: { kg: 1, g: 0.001, t: 1000, lb: 0.45359237, oz: 0.028349523 },
    Speed: { 'km/h': 1, 'm/s': 3.6, mph: 1.609344, kn: 1.852 },
    Data: { MB: 1, KB: 1 / 1024, GB: 1024, TB: 1048576 },
    Temperature: { '°C': 'c', '°F': 'f', K: 'k' }
  };

  function toC(v, u) { return u === 'f' ? (v - 32) * 5 / 9 : u === 'k' ? v - 273.15 : v; }
  function fromC(v, u) { return u === 'f' ? v * 9 / 5 + 32 : u === 'k' ? v + 273.15 : v; }

  JOS.registerApp({
    id: 'converter', name: 'Converter', glyph: 'convert', colors: ['#3f8fb3', '#7cc6d6'], optional: true,
    category: 'Utilities', tagline: 'Units in a second',
    description: 'Convert length, weight, speed, data sizes and temperature while you type.',
    features: ['5 kinds of units', 'Live result', 'Swap with one tap'],
    render: function (body) {
      var kind = JOS.store.get('app.converter.kind', 'Length');
      var seg = JOS.el('div', 'chip-row cv-kinds');
      body.appendChild(seg);
      var box = JOS.el('div', 'list cv-box');
      body.appendChild(box);
      var input = JOS.el('input', 'field cv-input');
      input.type = 'text';
      input.setAttribute('inputmode', 'decimal');
      input.value = '1';
      var fromSel = JOS.el('select', 'cv-sel');
      var toSel = JOS.el('select', 'cv-sel');
      var result = JOS.el('div', 'cv-result');
      var swap = JOS.ui.button('⇅  Swap', 'plain', function () {
        var a = fromSel.value;
        fromSel.value = toSel.value;
        toSel.value = a;
        calc();
      });
      box.appendChild(input);
      box.appendChild(fromSel);
      box.appendChild(JOS.el('div', 'cv-arrow', '↓'));
      box.appendChild(toSel);
      box.appendChild(result);
      body.appendChild(swap);

      Object.keys(UNITS).forEach(function (k) {
        var b = JOS.el('button', 'chip', k);
        b.type = 'button';
        JOS.tap(b, function () {
          kind = k;
          JOS.store.set('app.converter.kind', k);
          fill();
        });
        seg.appendChild(b);
      });

      function fill() {
        Array.prototype.forEach.call(seg.children, function (b) { b.classList.toggle('on', b.textContent === kind); });
        fromSel.innerHTML = '';
        toSel.innerHTML = '';
        Object.keys(UNITS[kind]).forEach(function (u) {
          fromSel.appendChild(new Option(u, u));
          toSel.appendChild(new Option(u, u));
        });
        toSel.selectedIndex = 1;
        calc();
      }
      function calc() {
        var v = parseFloat(input.value.replace(',', '.'));
        if (isNaN(v)) {
          result.textContent = '-';
          return;
        }
        var t = UNITS[kind];
        var out = kind === 'Temperature' ? fromC(toC(v, t[fromSel.value]), t[toSel.value]) : v * t[fromSel.value] / t[toSel.value];
        result.textContent = String(parseFloat(out.toPrecision(8))) + ' ' + toSel.value;
      }
      input.addEventListener('input', calc);
      fromSel.addEventListener('change', calc);
      toSel.addEventListener('change', calc);
      fill();
    }
  });

  /* ---------- Countdown ---------- */

  JOS.registerApp({
    id: 'countdown', name: 'Countdown', glyph: 'calendar', colors: ['#c0567e', '#E9AFAD'], optional: true,
    category: 'Productivity', tagline: 'Days until the big day',
    description: 'Birthdays, holidays, exams: see how many days are left. The next event comes first.',
    features: ['Any number of events', 'Days left, or how long ago', 'Sorted by date'],
    render: function (body) {
      var KEY = 'app.countdown.events';
      var list = JOS.ui.group();
      body.appendChild(list);
      body.appendChild(JOS.ui.button('Add event', 'primary', add));

      function events() {
        var e = JOS.store.get(KEY, []);
        return Array.isArray(e) ? e : [];
      }
      function daysLeft(iso) {
        var p = iso.split('-');
        var then = new Date(+p[0], +p[1] - 1, +p[2]);
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return Math.round((then - today) / 86400000);
      }
      function draw() {
        list.innerHTML = '';
        var e = events().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        if (!e.length) list.appendChild(JOS.el('div', 'row', 'No events yet.'));
        e.forEach(function (ev) {
          var d = daysLeft(ev.date);
          var r = JOS.el('div', 'row cd-row' + (d < 0 ? ' past' : ''));
          var main = JOS.el('div', 'row-main');
          main.appendChild(JOS.el('b', null, ev.name));
          main.appendChild(JOS.el('small', null, ev.date));
          r.appendChild(main);
          var big = JOS.el('div', 'cd-days');
          big.appendChild(JOS.el('b', null, String(Math.abs(d))));
          big.appendChild(JOS.el('small', null, d === 0 ? 'today!' : d > 0 ? (d === 1 ? 'day left' : 'days left') : 'days ago'));
          r.appendChild(big);
          JOS.tap(r, function () {
            JOS.ui.confirm('Delete "' + ev.name + '"?', null, 'Delete', true).then(function (ok) {
              if (!ok) return;
              JOS.store.set(KEY, events().filter(function (x) { return x.id !== ev.id; }));
              draw();
            });
          });
          list.appendChild(r);
        });
      }
      function add() {
        JOS.ui.prompt('Event', 'What are you counting down to?', { maxLength: 30, placeholder: 'Summer holidays' }).then(function (name) {
          if (!name || !name.trim()) return;
          JOS.ui.sheet({
            title: 'Date', input: { type: 'date' },
            buttons: [{ label: 'Cancel', value: false }, { label: 'Save', value: true, style: 'strong' }]
          }).then(function (r) {
            if (!r.button || !/^\d{4}-\d{2}-\d{2}$/.test(r.value || '')) return;
            var e = events();
            e.push({ id: JOS.uid('e'), name: name.trim(), date: r.value });
            JOS.store.set(KEY, e);
            draw();
          });
        });
      }
      draw();
    }
  });

  /* ---------- Snake ---------- */

  JOS.registerApp({
    id: 'snake', name: 'Snake', glyph: 'snake', colors: ['#2f7a6b', '#55a88f'], optional: true,
    category: 'Games', tagline: 'Eat, grow, do not bite yourself',
    description: 'The old phone classic. Swipe to turn (arrow keys on the PC). Every apple makes you longer and faster.',
    features: ['Swipe controls', 'Gets faster', 'Best score is saved'],
    header: false, fixed: true,
    render: function (body) {
      var N = 17;
      var wrap = JOS.el('div', 'sn');
      body.appendChild(wrap);
      var info = JOS.el('div', 'sn-info');
      wrap.appendChild(info);
      var canvas = JOS.el('canvas', 'sn-canvas');
      wrap.appendChild(canvas);
      var msg = JOS.el('div', 'sn-msg', 'Swipe or tap to start');
      wrap.appendChild(msg);
      var px = 340;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvas.height = px * dpr;
      var g = canvas.getContext('2d');
      g.scale(dpr, dpr);
      var cell = px / N;
      var best = JOS.store.get('app.snake.best', 0);
      var snake, dir, next, apple, score, timer, running, speed;

      function reset() {
        snake = [{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }];
        dir = { x: 1, y: 0 };
        next = dir;
        score = 0;
        speed = 160;
        placeApple();
        draw();
      }
      function placeApple() {
        do {
          apple = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
        } while (snake.some(function (s) { return s.x === apple.x && s.y === apple.y; }));
      }
      function draw() {
        g.fillStyle = '#10161d';
        g.fillRect(0, 0, px, px);
        g.fillStyle = '#FE9B9B';
        g.beginPath();
        g.arc(apple.x * cell + cell / 2, apple.y * cell + cell / 2, cell * 0.38, 0, Math.PI * 2);
        g.fill();
        snake.forEach(function (s, i) {
          g.fillStyle = i === 0 ? '#9fd8b5' : '#55a88f';
          g.fillRect(s.x * cell + 1, s.y * cell + 1, cell - 2, cell - 2);
        });
        info.textContent = 'Score ' + score + '   ·   Best ' + best;
      }
      function step() {
        dir = next;
        var h = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
        if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || snake.some(function (s) { return s.x === h.x && s.y === h.y; })) {
          stop();
          if (score > best) {
            best = score;
            JOS.store.set('app.snake.best', best);
          }
          msg.textContent = 'Game over - score ' + score + '. Tap to play again';
          msg.style.display = '';
          draw();
          return;
        }
        snake.unshift(h);
        if (h.x === apple.x && h.y === apple.y) {
          score++;
          JOS.sound.click();
          placeApple();
          speed = Math.max(70, speed - 5);
          stop();
          running = true;
          timer = setInterval(step, speed);
        } else {
          snake.pop();
        }
        draw();
      }
      function start() {
        if (running) return;
        if (msg.textContent.indexOf('Game over') === 0) reset();
        msg.style.display = 'none';
        running = true;
        timer = setInterval(step, speed);
      }
      function stop() {
        running = false;
        clearInterval(timer);
      }
      function turn(x, y) {
        if (x === -dir.x && y === -dir.y) return;
        next = { x: x, y: y };
        start();
      }
      JOS.track(wrap, {
        end: function (s) {
          if (Math.abs(s.dx) < 20 && Math.abs(s.dy) < 20) {
            start();
            return;
          }
          if (Math.abs(s.dx) > Math.abs(s.dy)) turn(s.dx > 0 ? 1 : -1, 0);
          else turn(0, s.dy > 0 ? 1 : -1);
        }
      });
      function onKey(e) {
        var k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
        if (k) {
          e.preventDefault();
          turn(k[0], k[1]);
        }
      }
      document.addEventListener('keydown', onKey);
      body.cleanup = function () {
        stop();
        document.removeEventListener('keydown', onKey);
      };
      reset();
    },
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });

  /* ---------- Memory ---------- */

  var SYMBOLS = ['weather', 'music', 'clock', 'notes', 'gallery', 'light', 'dice', 'store'];

  JOS.registerApp({
    id: 'memory', name: 'Memory', glyph: 'cards', colors: ['#8C84DC', '#c6b6f0'], optional: true,
    category: 'Games', tagline: 'Find the pairs',
    description: 'Turn two cards at a time and find all 8 pairs with as few moves as you can.',
    features: ['16 cards', 'Move counter', 'Best result is saved'],
    render: function (body) {
      var info = JOS.el('div', 'ttt-status');
      body.appendChild(info);
      var grid = JOS.el('div', 'mem-grid');
      body.appendChild(grid);
      body.appendChild(JOS.ui.button('New game', 'primary', start));
      var best = JOS.store.get('app.memory.best', 0);
      var open = [];
      var moves = 0;
      var found = 0;
      var busy = false;

      function start() {
        var deck = SYMBOLS.concat(SYMBOLS);
        for (var i = deck.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var t = deck[i];
          deck[i] = deck[j];
          deck[j] = t;
        }
        grid.innerHTML = '';
        open = [];
        moves = 0;
        found = 0;
        busy = false;
        deck.forEach(function (sym) {
          var c = JOS.el('button', 'mem-card');
          c.type = 'button';
          c.innerHTML = JOS.glyph(sym);
          c.sym = sym;
          JOS.tap(c, function () { flip(c); });
          grid.appendChild(c);
        });
        status();
      }
      function status() {
        info.textContent = 'Moves ' + moves + (best ? '   ·   Best ' + best : '');
      }
      function flip(c) {
        if (busy || c.classList.contains('up') || c.classList.contains('done')) return;
        c.classList.add('up');
        open.push(c);
        if (open.length < 2) return;
        moves++;
        status();
        var a = open[0];
        var b = open[1];
        open = [];
        if (a.sym === b.sym) {
          a.classList.add('done');
          b.classList.add('done');
          JOS.sound.click();
          found++;
          if (found === SYMBOLS.length) {
            if (!best || moves < best) {
              best = moves;
              JOS.store.set('app.memory.best', best);
            }
            info.textContent = 'All pairs in ' + moves + ' moves!';
          }
          return;
        }
        busy = true;
        setTimeout(function () {
          a.classList.remove('up');
          b.classList.remove('up');
          busy = false;
        }, 750);
      }
      start();
    }
  });
})();
