/*
 * Calculator app: shows the whole expression, a live result and a small history. Real precedence
 * (x and / before + and -), percent, sign change, backspace. No eval(): own parser (JOS.calc).
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  /* ---------- parser (also used by the search) ---------- */

  function tokenize(src) {
    var s = src.replace(/\s+/g, '')
      .replace(/[x×]/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/,/g, '.');
    var tokens = [];
    var i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/[0-9.]/.test(c)) {
        var j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        var num = s.slice(i, j);
        if ((num.match(/\./g) || []).length > 1 || num === '.') return null;
        tokens.push({ t: 'n', v: parseFloat(num) });
        i = j;
      } else if ('+-*/^()%'.indexOf(c) >= 0) {
        tokens.push({ t: 'o', v: c });
        i++;
      } else {
        return null;
      }
    }
    return tokens;
  }

  var PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3, 'neg': 4 };

  /** Shunting-yard to RPN, then evaluate. Returns a number or null. */
  function evaluateTokens(tokens) {
    var out = [];
    var ops = [];
    var prev = null; // previous token kind: 'n', 'o', '(', ')'
    for (var i = 0; i < tokens.length; i++) {
      var tk = tokens[i];
      if (tk.t === 'n') {
        out.push(tk.v);
        prev = 'n';
      } else if (tk.v === '(') {
        ops.push('(');
        prev = '(';
      } else if (tk.v === ')') {
        while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
        if (!ops.length) return null;
        ops.pop();
        prev = ')';
      } else if (tk.v === '%') {
        if (prev !== 'n' && prev !== ')') return null;
        out.push('%');
      } else {
        var op = tk.v;
        if (op === '-' && (prev === null || prev === 'o' || prev === '(')) op = 'neg';
        else if (op === '+' && (prev === null || prev === 'o' || prev === '(')) continue;
        else if (prev !== 'n' && prev !== ')') return null;
        while (ops.length) {
          var top = ops[ops.length - 1];
          if (top === '(') break;
          var right = op === '^' || op === 'neg';
          if (PREC[top] > PREC[op] || (PREC[top] === PREC[op] && !right)) out.push(ops.pop());
          else break;
        }
        ops.push(op);
        prev = 'o';
      }
    }
    while (ops.length) {
      var o = ops.pop();
      if (o === '(') return null;
      out.push(o);
    }
    var st = [];
    for (var k = 0; k < out.length; k++) {
      var x = out[k];
      if (typeof x === 'number') st.push(x);
      else if (x === 'neg') {
        if (!st.length) return null;
        st.push(-st.pop());
      } else if (x === '%') {
        if (!st.length) return null;
        st.push(st.pop() / 100);
      } else {
        if (st.length < 2) return null;
        var b = st.pop();
        var a = st.pop();
        if (x === '+') st.push(a + b);
        else if (x === '-') st.push(a - b);
        else if (x === '*') st.push(a * b);
        else if (x === '/') st.push(a / b);
        else if (x === '^') st.push(Math.pow(a, b));
      }
    }
    return st.length === 1 ? st[0] : null;
  }

  function format(v) {
    if (!isFinite(v)) return 'Error';
    if (v === 0) return '0';
    var abs = Math.abs(v);
    if (abs >= 1e15 || abs < 1e-9) return v.toExponential(6).replace(/\.?0+e/, 'e');
    return String(parseFloat(v.toPrecision(12)));
  }

  JOS.calc = {
    /** "12*3" -> "36", null when it is not a valid expression. */
    evaluate: function (src) {
      var tokens = tokenize(src);
      if (!tokens || !tokens.length) return null;
      var v = evaluateTokens(tokens);
      return v === null ? null : format(v);
    }
  };

  /* ---------- app ---------- */

  var KEYS = [
    ['C', 'fn'], ['back', 'fn'], ['%', 'fn'], ['/', 'op'],
    ['7', 'num'], ['8', 'num'], ['9', 'num'], ['*', 'op'],
    ['4', 'num'], ['5', 'num'], ['6', 'num'], ['-', 'op'],
    ['1', 'num'], ['2', 'num'], ['3', 'num'], ['+', 'op'],
    ['neg', 'fn'], ['0', 'num'], ['.', 'num'], ['=', 'eq']
  ];

  var LABEL = { '/': '÷', '*': '×', '-': '−', '+': '+', 'neg': '±', '=': '=' };
  var BACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" ' +
    'stroke-linejoin="round"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>';

  function pretty(expr) {
    return expr.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\+/g, ' + ')
      .replace(/(\d|\)|%)-/g, '$1 − ').replace(/-/g, '−');
  }

  function render(body, app, win, params) {
    var expr = '';
    var done = false;
    var history = JOS.store.get('calc.history', []);
    if (!Array.isArray(history)) history = [];

    var wrap = JOS.el('div', 'calc');
    var screen = JOS.el('div', 'calc-screen');
    var histEl = JOS.el('div', 'calc-history');
    var exprEl = JOS.el('div', 'calc-expr');
    var resultEl = JOS.el('div', 'calc-result');
    screen.appendChild(histEl);
    screen.appendChild(exprEl);
    screen.appendChild(resultEl);
    wrap.appendChild(screen);
    var pad = JOS.el('div', 'calc-pad');
    wrap.appendChild(pad);
    body.appendChild(wrap);

    function lastNumberStart() {
      var i = expr.length;
      while (i > 0 && /[0-9.]/.test(expr[i - 1])) i--;
      return i;
    }

    function show() {
      histEl.innerHTML = '';
      history.slice(-3).forEach(function (h) { histEl.appendChild(JOS.el('div', null, h)); });
      exprEl.textContent = expr ? pretty(expr) : '';
      var preview = expr ? JOS.calc.evaluate(expr) : null;
      var big = done ? expr : (preview !== null ? preview : (expr ? pretty(expr) : '0'));
      if (done) exprEl.textContent = '';
      resultEl.textContent = big;
      resultEl.classList.toggle('preview', !done && !!expr && preview !== null && preview !== expr);
      var len = big.length;
      resultEl.style.fontSize = (len > 14 ? 34 : len > 10 ? 44 : len > 7 ? 56 : 68) + 'px';
    }

    function press(k) {
      JOS.sound.click();
      var last = expr.slice(-1);
      if (/^[0-9]$/.test(k)) {
        if (done) { expr = ''; done = false; }
        var start = lastNumberStart();
        if (expr.slice(start) === '0') expr = expr.slice(0, start);
        if (last === '%') expr += '*';
        expr += k;
      } else if (k === '.') {
        if (done) { expr = ''; done = false; }
        var num = expr.slice(lastNumberStart());
        if (num.indexOf('.') >= 0) return;
        if (!num) expr += '0';
        expr += '.';
      } else if ('+-*/'.indexOf(k) >= 0) {
        done = false;
        if (expr === 'Error') expr = '';
        if (!expr) {
          if (k === '-') expr = '-';
          return show();
        }
        if ('+-*/'.indexOf(last) >= 0) {
          if (expr.length === 1) return;
          expr = expr.slice(0, -1);
        }
        expr += k;
      } else if (k === '%') {
        if (/[0-9)]/.test(last)) expr += '%';
        done = false;
      } else if (k === 'neg') {
        if (done || expr === 'Error') done = false;
        var s = lastNumberStart();
        if (s === expr.length) return;
        var before = expr.slice(0, s);
        if (before.slice(-1) === '-' && (s === 1 || '+-*/('.indexOf(before.slice(-2, -1)) >= 0)) {
          expr = before.slice(0, -1) + expr.slice(s);
        } else {
          expr = before + '-' + expr.slice(s);
        }
      } else if (k === 'C') {
        if (!expr) {
          history = [];
          JOS.store.set('calc.history', history);
        }
        expr = '';
        done = false;
      } else if (k === 'back') {
        if (done) { expr = ''; done = false; } else expr = expr.slice(0, -1);
      } else if (k === '=') {
        if (!expr || done) return;
        var r = JOS.calc.evaluate(expr);
        if (r === null) {
          resultEl.classList.remove('shake');
          JOS.reflow(resultEl);
          resultEl.classList.add('shake');
          return;
        }
        history.push(pretty(expr) + ' = ' + r);
        if (history.length > 20) history = history.slice(-20);
        JOS.store.set('calc.history', history);
        expr = r === 'Error' ? 'Error' : r;
        done = true;
      }
      show();
    }

    KEYS.forEach(function (def) {
      var b = JOS.el('button', 'calc-key ' + def[1]);
      b.type = 'button';
      if (def[0] === 'back') b.innerHTML = BACK_SVG;
      else b.textContent = LABEL[def[0]] || def[0];
      if (def[0] === '0') b.className += ' zero';
      b.addEventListener('touchstart', function () { b.classList.add('down'); }, { passive: true });
      b.addEventListener('touchend', function () { b.classList.remove('down'); });
      b.addEventListener('touchcancel', function () { b.classList.remove('down'); });
      JOS.tap(b, function () { press(def[0]); });
      pad.appendChild(b);
    });

    function onKey(e) {
      if (JOS.state.locked) return;
      var k = e.key;
      if (/^[0-9]$/.test(k) || '+-*/%.'.indexOf(k) >= 0 && k.length === 1) press(k);
      else if (k === ',') press('.');
      else if (k === 'Enter' || k === '=') { e.preventDefault(); press('='); }
      else if (k === 'Backspace') press('back');
      else if (k === 'Delete' || k === 'c' || k === 'C') press('C');
      else if (k === 'x' || k === 'X') press('*');
    }
    document.addEventListener('keydown', onKey);
    body.cleanup = function () { document.removeEventListener('keydown', onKey); };

    if (params && params.expression) {
      var r0 = JOS.calc.evaluate(params.expression);
      if (r0 !== null) {
        history.push(pretty(params.expression.replace(/[x×]/g, '*').replace(/÷/g, '/')) + ' = ' + r0);
        expr = r0;
        done = true;
      }
    }
    show();
  }

  JOS.registerApp({
    id: 'calculator',
    name: 'Calculator',
    glyph: 'calculator',
    colors: ['#3a4759', '#1d242f'],
    header: false,
    fixed: true,
    dark: true,
    render: render,
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });
})();
