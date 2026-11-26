/*
 * JUSTAOS UI kit for apps: switches, grouped lists, segmented controls, dialogs (sheet / confirm / prompt), toasts.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var ui = {};

  /** On/off switch. el.set(value) changes it without calling onChange. */
  ui.toggle = function (value, onChange) {
    var el = JOS.el('div', 'switch' + (value ? ' on' : ''));
    el.appendChild(JOS.el('i'));
    el.set = function (v) {
      value = !!v;
      el.classList.toggle('on', value);
    };
    JOS.tap(el, function () {
      el.set(!value);
      if (onChange) onChange(value);
    });
    return el;
  };

  ui.section = function (title) {
    return JOS.el('div', 'section', title);
  };

  ui.group = function () {
    return JOS.el('div', 'list');
  };

  /**
   * List row. opts: { label, value (text), right (element), onTap, danger, sub (small second line) }
   * Returns the row; row.valueEl is the value span.
   */
  ui.row = function (opts) {
    var row = JOS.el('div', 'row' + (opts.onTap ? ' tappable' : '') + (opts.danger ? ' danger' : ''));
    var left = JOS.el('div', 'row-main');
    left.appendChild(JOS.el('b', null, opts.label));
    if (opts.sub) left.appendChild(JOS.el('small', null, opts.sub));
    row.appendChild(left);
    if (opts.value !== undefined) {
      row.valueEl = JOS.el('span', null, opts.value);
      row.appendChild(row.valueEl);
    }
    if (opts.right) row.appendChild(opts.right);
    if (opts.onTap) {
      if (!opts.right && !opts.danger) row.appendChild(JOS.el('em', 'chev'));
      JOS.tap(row, function (e) { opts.onTap(e, row); });
    }
    return row;
  };

  /** Segmented control. items: [{ id, label }] */
  ui.segmented = function (items, active, onChange) {
    var el = JOS.el('div', 'seg');
    var buttons = {};
    items.forEach(function (it) {
      var b = JOS.el('button', 'seg-btn' + (it.id === active ? ' on' : ''), it.label);
      b.type = 'button';
      JOS.tap(b, function () {
        el.set(it.id);
        if (onChange) onChange(it.id);
      });
      buttons[it.id] = b;
      el.appendChild(b);
    });
    el.set = function (id) {
      Object.keys(buttons).forEach(function (k) { buttons[k].classList.toggle('on', k === id); });
    };
    return el;
  };

  /** Simple button. style: "primary" | "plain" | "danger" */
  ui.button = function (label, style, onTap) {
    var b = JOS.el('button', 'btn' + (style && style !== 'primary' ? ' btn-' + style : ''), label);
    b.type = 'button';
    JOS.tap(b, onTap);
    return b;
  };

  /* ---------- dialogs ---------- */

  /**
   * Modal sheet. opts: { title, message, input: { type, placeholder, value, numeric, maxLength },
   *   buttons: [{ label, value, style }] } -> Promise<{ button, value }>
   */
  ui.sheet = function (opts) {
    return new Promise(function (resolve) {
      var modal = JOS.el('div', 'modal');
      var card = JOS.el('div', 'modal-card');
      if (opts.title) card.appendChild(JOS.el('h3', null, opts.title));
      if (opts.message) card.appendChild(JOS.el('p', null, opts.message));
      var input = null;
      if (opts.input) {
        input = JOS.el('input', 'field');
        input.type = opts.input.type || 'text';
        if (opts.input.placeholder) input.placeholder = opts.input.placeholder;
        if (opts.input.value) input.value = opts.input.value;
        if (opts.input.maxLength) input.maxLength = opts.input.maxLength;
        if (opts.input.numeric) {
          input.setAttribute('inputmode', 'numeric');
          input.setAttribute('pattern', '[0-9]*');
        }
        input.setAttribute('autocomplete', 'off');
        input.setAttribute('autocorrect', 'off');
        input.setAttribute('autocapitalize', 'off');
        card.appendChild(input);
      }
      var row = JOS.el('div', 'modal-buttons');
      (opts.buttons || [{ label: 'OK', value: true }]).forEach(function (b) {
        var btn = JOS.el('button', 'modal-btn' + (b.style ? ' ' + b.style : ''), b.label);
        btn.type = 'button';
        JOS.tap(btn, function () { close(b.value); });
        row.appendChild(btn);
      });
      card.appendChild(row);
      modal.appendChild(card);
      JOS.root.appendChild(modal);
      JOS.reflow(modal);
      modal.classList.add('open');
      if (input) {
        input.focus();
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            var last = opts.buttons[opts.buttons.length - 1];
            close(last.value);
          }
        });
      }

      var closed = false;
      function close(value) {
        if (closed) return;
        closed = true;
        if (input) input.blur();
        modal.classList.remove('open');
        setTimeout(function () { if (modal.parentNode) modal.parentNode.removeChild(modal); }, 260);
        resolve({ button: value, value: input ? input.value : null });
      }
    });
  };

  ui.confirm = function (title, message, okLabel, danger) {
    return ui.sheet({
      title: title,
      message: message,
      buttons: [{ label: 'Cancel', value: false }, { label: okLabel || 'OK', value: true, style: danger ? 'danger' : 'strong' }]
    }).then(function (r) { return r.button === true; });
  };

  /** -> Promise<string|null> (null = cancelled) */
  ui.prompt = function (title, message, input) {
    return ui.sheet({
      title: title,
      message: message,
      input: input || {},
      buttons: [{ label: 'Cancel', value: false }, { label: 'OK', value: true, style: 'strong' }]
    }).then(function (r) { return r.button ? r.value : null; });
  };

  ui.alert = function (title, message) {
    return ui.sheet({ title: title, message: message, buttons: [{ label: 'OK', value: true, style: 'strong' }] });
  };

  var toastTimer = null;

  ui.toast = function (text) {
    var t = JOS.$('toast');
    if (!t) {
      t = JOS.el('div', 'toast');
      t.id = 'toast';
      JOS.root.appendChild(t);
    }
    t.textContent = text;
    JOS.reflow(t);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  };

  JOS.ui = ui;
})();
