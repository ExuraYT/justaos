/*
 * Store apps (optional: installed through the Store): Tasks, Sketch, Dice & Coin, Tic Tac Toe, Light.
 * Their data uses "justaos.app.<id>.*" so removing an app deletes it.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /* ---------- Tasks ---------- */

  JOS.registerApp({
    id: 'tasks', name: 'Tasks', glyph: 'tasks', colors: ['#55a88f', '#9fd8b5'], optional: true,
    category: 'Productivity', tagline: 'A simple to-do list',
    description: 'Write down what you need to do and tick it off. Open tasks stay on top, done ones fade out.',
    features: ['Add tasks with one line', 'Tap to tick off', 'Clear all done tasks at once'],
    render: function (body) {
      var KEY = 'app.tasks.items';
      var items = JOS.store.get(KEY, []);
      if (!Array.isArray(items)) items = [];
      var row = JOS.el('div', 'br-bar');
      var input = JOS.el('input', 'field br-input');
      input.placeholder = 'New task';
      input.maxLength = 120;
      row.appendChild(input);
      var add = JOS.ui.button('Add', 'primary', addTask);
      add.className += ' br-go';
      row.appendChild(add);
      body.appendChild(row);
      var list = JOS.ui.group();
      list.className += ' tasks';
      body.appendChild(list);
      var clear = JOS.ui.button('Clear done tasks', 'plain', function () {
        items = items.filter(function (t) { return !t.done; });
        save();
      });
      body.appendChild(clear);

      function save() {
        JOS.store.set(KEY, items);
        draw();
      }
      function addTask() {
        var t = input.value.trim();
        if (!t) return;
        items.unshift({ id: JOS.uid('k'), text: t, done: false });
        input.value = '';
        save();
      }
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') addTask(); });
      function draw() {
        list.innerHTML = '';
        var sorted = items.filter(function (t) { return !t.done; }).concat(items.filter(function (t) { return t.done; }));
        if (!sorted.length) list.appendChild(JOS.el('div', 'row', 'No tasks. Enjoy your free time!'));
        sorted.forEach(function (t) {
          var r = JOS.el('div', 'row task' + (t.done ? ' done' : ''));
          r.appendChild(JOS.el('span', 'chk'));
          r.appendChild(JOS.el('div', 'row-main', t.text));
          JOS.tap(r, function () {
            t.done = !t.done;
            if (t.done) JOS.sound.click();
            save();
          });
          list.appendChild(r);
        });
        clear.style.display = items.some(function (t) { return t.done; }) ? '' : 'none';
      }
      draw();
    }
  });

  /* ---------- Sketch ---------- */

  var COLORS = ['#18212b', '#e5484d', '#f08a5d', '#f5c66e', '#55a88f', '#3f8fb3', '#8C84DC', '#ffffff'];

  JOS.registerApp({
    id: 'sketch', name: 'Sketch', glyph: 'sketch', colors: ['#f08a5d', '#f5c66e'], optional: true,
    category: 'Creativity', tagline: 'Draw with your finger',
    description: 'A drawing pad with colours and brush sizes. Save your picture straight into the Gallery.',
    features: ['8 colours, 3 brush sizes', 'Undo the last strokes', 'Save to the Gallery'],
    header: false, fixed: true,
    render: function (body) {
      var color = COLORS[0];
      var size = 6;
      var undo = [];
      var wrap = JOS.el('div', 'sk');
      body.appendChild(wrap);
      var canvas = JOS.el('canvas', 'sk-canvas');
      wrap.appendChild(canvas);
      var bar = JOS.el('div', 'sk-bar');
      wrap.appendChild(bar);
      var colors = JOS.el('div', 'sk-colors');
      COLORS.forEach(function (c) {
        var b = JOS.el('button', 'sk-color' + (c === color ? ' on' : ''));
        b.type = 'button';
        b.style.background = c;
        JOS.tap(b, function () {
          color = c;
          Array.prototype.forEach.call(colors.children, function (x) { x.classList.toggle('on', x === b); });
        });
        colors.appendChild(b);
      });
      bar.appendChild(colors);
      var tools = JOS.el('div', 'sk-tools');
      var sizeBtn = JOS.el('button', 'chip', 'Size M');
      sizeBtn.type = 'button';
      JOS.tap(sizeBtn, function () {
        size = size === 3 ? 6 : size === 6 ? 14 : 3;
        sizeBtn.textContent = 'Size ' + (size === 3 ? 'S' : size === 6 ? 'M' : 'L');
      });
      function chip(label, fn) {
        var b = JOS.el('button', 'chip', label);
        b.type = 'button';
        JOS.tap(b, fn);
        tools.appendChild(b);
      }
      tools.appendChild(sizeBtn);
      chip('Undo', function () {
        if (!undo.length) return;
        g.putImageData(undo.pop(), 0, 0);
      });
      chip('Clear', function () {
        snapshot();
        fill();
      });
      chip('Save', save);
      bar.appendChild(tools);

      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var g = canvas.getContext('2d');
      setTimeout(function () {
        canvas.width = Math.round(canvas.clientWidth * dpr);
        canvas.height = Math.round(canvas.clientHeight * dpr);
        g.scale(dpr, dpr);
        fill();
      }, 30);

      function fill() {
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.restore();
      }
      function snapshot() {
        try {
          undo.push(g.getImageData(0, 0, canvas.width, canvas.height));
          if (undo.length > 4) undo.shift(); // each snapshot is a few MB on the iPhone
        } catch (e) { /* ignore */ }
      }
      var last = null;
      function pt(s) {
        var r = JOS.rectIn(canvas);
        return { x: s.x - r.left, y: s.y - r.top };
      }
      JOS.track(canvas, {
        start: function (s) {
          snapshot();
          last = pt(s);
          g.fillStyle = color;
          g.beginPath();
          g.arc(last.x, last.y, size / 2, 0, Math.PI * 2);
          g.fill();
          return true;
        },
        move: function (s) {
          var p = pt(s);
          g.strokeStyle = color;
          g.lineWidth = size;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.beginPath();
          g.moveTo(last.x, last.y);
          g.lineTo(p.x, p.y);
          g.stroke();
          last = p;
        }
      });

      function save() {
        var data = canvas.toDataURL('image/jpeg', 0.85);
        JOS.resizeImage(data, 240, 240, 'cover', 0.7).then(function (thumb) {
          var id = JOS.uid('p');
          return JOS.db.putPair('photos', { id: id, created: Date.now(), added: Date.now(), fav: false, thumb: thumb },
            'photoData', { id: id, data: data });
        }).then(function () {
          JOS.ui.toast('Saved to the Gallery');
        }).catch(function (e) {
          JOS.ui.alert('Not saved', e.message);
        });
      }
    }
  });

  /* ---------- Dice & Coin ---------- */

  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  JOS.registerApp({
    id: 'dice', name: 'Dice', glyph: 'dice', colors: ['#c0567e', '#f08a5d'], optional: true,
    category: 'Games', tagline: 'Roll dice or flip a coin',
    description: 'For board games and quick decisions: roll one to three dice or flip a coin.',
    features: ['1, 2 or 3 dice with total', 'Coin flip', 'Tap anywhere to roll again'],
    render: function (body) {
      var count = JOS.store.get('app.dice.count', 2);
      var mode = 'dice';
      var seg = JOS.ui.segmented([{ id: 'dice', label: 'Dice' }, { id: 'coin', label: 'Coin' }], mode, function (m) {
        mode = m;
        draw();
      });
      body.appendChild(seg);
      var stage = JOS.el('div', 'dc-stage');
      body.appendChild(stage);
      var result = JOS.el('div', 'dc-result', 'Tap to roll');
      body.appendChild(result);
      var countRow = JOS.el('div', 'chip-row');
      [1, 2, 3].forEach(function (n) {
        var b = JOS.el('button', 'chip', n + (n === 1 ? ' die' : ' dice'));
        b.type = 'button';
        JOS.tap(b, function () {
          count = n;
          JOS.store.set('app.dice.count', n);
          draw();
        });
        countRow.appendChild(b);
      });
      body.appendChild(countRow);

      function die(v) {
        var d = JOS.el('div', 'dc-die');
        for (var i = 0; i < 9; i++) d.appendChild(JOS.el('i', PIPS[v].indexOf(i) >= 0 ? 'on' : ''));
        return d;
      }
      function draw() {
        stage.innerHTML = '';
        countRow.style.display = mode === 'dice' ? '' : 'none';
        if (mode === 'dice') {
          for (var i = 0; i < count; i++) stage.appendChild(die(i + 1));
        } else {
          stage.appendChild(JOS.el('div', 'dc-coin', '?'));
        }
        result.textContent = 'Tap to ' + (mode === 'dice' ? 'roll' : 'flip');
      }
      function roll() {
        JOS.sound.click();
        if (mode === 'coin') {
          var heads = Math.random() < 0.5;
          var coin = JOS.el('div', 'dc-coin spin', heads ? 'H' : 'T');
          stage.innerHTML = '';
          stage.appendChild(coin);
          result.textContent = '...';
          setTimeout(function () { result.textContent = heads ? 'Heads' : 'Tails'; }, 650);
          return;
        }
        var total = 0;
        stage.innerHTML = '';
        for (var i = 0; i < count; i++) {
          var v = 1 + Math.floor(Math.random() * 6);
          total += v;
          var d = die(v);
          d.className += ' spin';
          stage.appendChild(d);
        }
        result.textContent = '...';
        setTimeout(function () { result.textContent = count > 1 ? 'Total ' + total : 'You rolled ' + total; }, 650);
      }
      JOS.tap(stage, roll);
      draw();
    }
  });

  /* ---------- Tic Tac Toe ---------- */

  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

  function winner(b) {
    for (var i = 0; i < LINES.length; i++) {
      var l = LINES[i];
      if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { who: b[l[0]], line: l };
    }
    return b.indexOf('') < 0 ? { who: 'draw', line: [] } : null;
  }

  /** Computer: win, block, centre, corner, any. */
  function aiMove(b) {
    function find(p) {
      for (var i = 0; i < LINES.length; i++) {
        var l = LINES[i];
        var vals = l.map(function (x) { return b[x]; });
        if (vals.filter(function (v) { return v === p; }).length === 2 && vals.indexOf('') >= 0) return l[vals.indexOf('')];
      }
      return -1;
    }
    var m = find('O');
    if (m < 0) m = find('X');
    if (m < 0 && !b[4]) m = 4;
    if (m < 0) {
      var corners = [0, 2, 6, 8].filter(function (x) { return !b[x]; });
      if (corners.length && Math.random() < 0.8) m = corners[Math.floor(Math.random() * corners.length)];
    }
    if (m < 0) {
      var free = [];
      b.forEach(function (v, i) { if (!v) free.push(i); });
      m = free[Math.floor(Math.random() * free.length)];
    }
    return m;
  }

  JOS.registerApp({
    id: 'tictactoe', name: 'Tic Tac Toe', glyph: 'grid', colors: ['#5b4b8a', '#8C84DC'], optional: true,
    category: 'Games', tagline: 'Three in a row',
    description: 'The classic: play against the phone or hand it to a friend. The score is kept.',
    features: ['Against the computer or 2 players', 'Score board', 'Winning line lights up'],
    render: function (body) {
      var mode = JOS.store.get('app.tictactoe.mode', 'ai');
      var score = JOS.store.get('app.tictactoe.score', { X: 0, O: 0, draw: 0 });
      var board, turn, over;
      body.appendChild(JOS.ui.segmented([{ id: 'ai', label: 'vs Phone' }, { id: 'two', label: '2 Players' }], mode, function (m) {
        mode = m;
        JOS.store.set('app.tictactoe.mode', m);
        reset();
      }));
      var status = JOS.el('div', 'ttt-status');
      body.appendChild(status);
      var grid = JOS.el('div', 'ttt-grid');
      body.appendChild(grid);
      var cells = [];
      for (var i = 0; i < 9; i++) {
        (function (idx) {
          var c = JOS.el('button', 'ttt-cell');
          c.type = 'button';
          JOS.tap(c, function () { play(idx, false); });
          cells.push(c);
          grid.appendChild(c);
        })(i);
      }
      var scoreEl = JOS.el('div', 'ttt-score');
      body.appendChild(scoreEl);
      body.appendChild(JOS.ui.button('New game', 'primary', reset));

      function paint() {
        cells.forEach(function (c, i) {
          c.textContent = board[i];
          c.className = 'ttt-cell' + (board[i] ? ' ' + board[i].toLowerCase() : '');
        });
        scoreEl.textContent = 'X ' + score.X + '   ·   O ' + score.O + '   ·   Draw ' + score.draw;
      }
      function reset() {
        board = ['', '', '', '', '', '', '', '', ''];
        turn = 'X';
        over = false;
        status.textContent = mode === 'ai' ? 'You are X - your turn' : 'X starts';
        paint();
      }
      function play(i, byAi) {
        if (over || board[i] || (mode === 'ai' && turn === 'O' && !byAi)) return;
        board[i] = turn;
        JOS.sound.click();
        var w = winner(board);
        if (w) {
          over = true;
          score[w.who] = (score[w.who] || 0) + 1;
          JOS.store.set('app.tictactoe.score', score);
          paint();
          w.line.forEach(function (x) { cells[x].className += ' win'; });
          status.textContent = w.who === 'draw' ? 'Draw!' : (mode === 'ai' ? (w.who === 'X' ? 'You win!' : 'The phone wins') : w.who + ' wins!');
          return;
        }
        turn = turn === 'X' ? 'O' : 'X';
        paint();
        if (mode === 'ai' && turn === 'O') {
          status.textContent = 'The phone is thinking...';
          setTimeout(function () { play(aiMove(board), true); }, 450);
        } else {
          status.textContent = mode === 'ai' ? 'Your turn' : turn + ' to play';
        }
      }
      reset();
    }
  });

  /* ---------- Light ---------- */

  var LIGHTS = { white: '#ffffff', warm: '#ffe2b0', red: '#ff3b3b' };

  JOS.registerApp({
    id: 'light', name: 'Light', glyph: 'light', colors: ['#f5c66e', '#f9d27b'], optional: true,
    category: 'Utilities', tagline: 'Your screen as a lamp',
    description: 'Turns the whole screen into a soft lamp: white, warm or red (red keeps your eyes used to the dark). ' +
      'For the strongest light turn the brightness up in the iOS Control Center.',
    features: ['White, warm and red light', 'Tap to switch on and off', 'Ignores the JUSTAOS dimming'],
    header: false, fixed: true, dark: true,
    render: function (body) {
      var on = true;
      var tone = JOS.store.get('app.light.tone', 'white');
      var lamp = JOS.el('div', 'lt');
      body.appendChild(lamp);
      var hint = JOS.el('div', 'lt-hint', 'Tap to switch off');
      lamp.appendChild(hint);
      var chips = JOS.el('div', 'chip-row lt-chips');
      Object.keys(LIGHTS).forEach(function (k) {
        var b = JOS.el('button', 'chip', k.charAt(0).toUpperCase() + k.slice(1));
        b.type = 'button';
        JOS.tap(b, function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          tone = k;
          on = true;
          JOS.store.set('app.light.tone', k);
          paint();
        });
        chips.appendChild(b);
      });
      lamp.appendChild(chips);
      function paint() {
        lamp.style.background = on ? LIGHTS[tone] : '#000';
        lamp.classList.toggle('off', !on);
        hint.textContent = on ? 'Tap to switch off' : 'Tap to switch on';
        JOS.$('brightness').style.opacity = '0';
      }
      JOS.tap(lamp, function () {
        on = !on;
        paint();
      });
      paint();
    },
    onClose: function () {
      JOS.applyTheme(); // brings the user's dimming back
    }
  });
})();
