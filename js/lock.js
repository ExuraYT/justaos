/*
 * JUSTAOS lock screen: clock + date, swipe up to unlock, optional PIN.
 * The PIN is a toy: it lives in localStorage ("justaos.pin") and protects nothing.
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  var EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  var MAX_TRIES = 5;
  var WAIT_SECONDS = 15;

  var lockEl, homeEl, timeEl, dateEl, pinTitle, pinDots, pinPad, pinCancel;
  var entered = '';
  var tries = 0;
  var blockedUntil = 0;
  var pinMode = false;
  var notesEl = null;
  var afterUnlock = null;

  function updateClock(d) {
    var now = d || new Date();
    timeEl.textContent = JOS.formatTime(now);
    dateEl.textContent = JOS.formatDate(now);
  }

  /* ---------- notifications on the lock screen ---------- */

  function renderNotes() {
    if (!notesEl) return;
    var list = JOS.notifications.list();
    notesEl.innerHTML = '';
    notesEl.style.display = list.length ? '' : 'none';
    if (!list.length) return;
    var head = JOS.el('div', 'lock-notes-head');
    head.appendChild(JOS.el('span', null, 'Notifications'));
    var clear = JOS.el('button', 'lock-clear', 'Clear');
    clear.type = 'button';
    JOS.tap(clear, function () { JOS.notifications.clear(); });
    head.appendChild(clear);
    notesEl.appendChild(head);
    list.slice(0, 3).forEach(function (n) {
      var c = JOS.notifications.card(n);
      JOS.tap(c, function () {
        JOS.notifications.remove(n.id);
        requestUnlock(function () { JOS.launch(n.app, n.params); });
      });
      notesEl.appendChild(c);
    });
    if (list.length > 3) notesEl.appendChild(JOS.el('div', 'lock-more', '+' + (list.length - 3) + ' more'));
  }

  /** Unlock (asking for the PIN if there is one), then run cb. */
  function requestUnlock(cb) {
    afterUnlock = cb || null;
    if (pin()) showPin();
    else unlock();
  }

  function pin() {
    var p = JOS.store.get('pin', '');
    return (typeof p === 'string' && /^\d{4,6}$/.test(p)) ? p : '';
  }

  /* ---------- PIN pad ---------- */

  function renderDots() {
    var len = pin().length || 4;
    pinDots.innerHTML = '';
    for (var i = 0; i < len; i++) {
      pinDots.appendChild(JOS.el('i', i < entered.length ? 'on' : ''));
    }
  }

  function setTitle() {
    var wait = Math.ceil((blockedUntil - Date.now()) / 1000);
    if (wait > 0) {
      pinTitle.textContent = 'Try again in ' + wait + ' s';
      setTimeout(setTitle, 500);
    } else {
      pinTitle.textContent = 'Enter PIN';
    }
  }

  function press(key) {
    if (Date.now() < blockedUntil) return;
    if (key === 'del') {
      entered = entered.slice(0, -1);
      renderDots();
      return;
    }
    var p = pin();
    if (entered.length >= p.length) return;
    entered += key;
    renderDots();
    if (entered.length < p.length) return;
    if (entered === p) {
      tries = 0;
      setTimeout(unlock, 120);
      return;
    }
    tries++;
    pinDots.classList.remove('shake');
    JOS.reflow(pinDots);
    pinDots.classList.add('shake');
    setTimeout(function () {
      entered = '';
      renderDots();
    }, 380);
    if (tries >= MAX_TRIES) {
      tries = 0;
      blockedUntil = Date.now() + WAIT_SECONDS * 1000;
      setTitle();
    }
  }

  function buildPad() {
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    keys.forEach(function (k) {
      var b = JOS.el('button', 'pin-key');
      b.type = 'button';
      if (k === '') {
        b.className += ' blank';
      } else if (k === 'del') {
        b.className += ' plain';
        b.setAttribute('aria-label', 'Delete');
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" ' +
          'stroke-linejoin="round"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>';
      } else {
        b.textContent = k;
      }
      if (k !== '') {
        JOS.tap(b, function () { press(k); });
      }
      pinPad.appendChild(b);
    });
    JOS.tap(pinCancel, hidePin);
  }

  function showPin() {
    pinMode = true;
    entered = '';
    renderDots();
    setTitle();
    lockEl.classList.add('pin-mode');
  }

  function hidePin() {
    afterUnlock = null;
    pinMode = false;
    entered = '';
    lockEl.classList.remove('pin-mode');
  }

  /* ---------- lock / unlock ---------- */

  function setLockY(y, animated) {
    lockEl.style.transition = animated ? 'transform 0.42s ' + EASE : 'none';
    lockEl.style.transform = 'translate3d(0,' + y + 'px,0)';
  }

  function peekHome(p) {
    homeEl.style.transition = 'none';
    homeEl.style.opacity = String(p);
    homeEl.style.transform = 'scale(' + (1.08 - 0.08 * p) + ')';
  }

  function clearPeek() {
    homeEl.style.transition = '';
    homeEl.style.opacity = '';
    homeEl.style.transform = '';
  }

  function unlock() {
    if (!JOS.state.locked) return;
    var h = JOS.size().height;
    clearPeek();
    setLockY(-h, true);
    homeEl.classList.remove('locked');
    JOS.root.classList.remove('locked');
    JOS.state.locked = false;
    setTimeout(function () {
      if (JOS.state.locked) return;
      hidePin();
      lockEl.classList.add('gone');
    }, 440);
    JOS.emit('unlock');
    if (afterUnlock) {
      var cb = afterUnlock;
      afterUnlock = null;
      setTimeout(cb, 460);
    }
  }

  function lock() {
    if (JOS.state.locked) return;
    if (JOS.home.isEditing()) JOS.home.exitEdit();
    JOS.state.locked = true;
    JOS.root.classList.add('locked');
    homeEl.classList.add('locked');
    lockEl.classList.remove('gone');
    hidePin();
    setLockY(0, false);
    updateClock();
    JOS.emit('lock');
  }

  function installSwipe() {
    JOS.track(lockEl, {
      start: function (s) {
        if (s.target.closest && s.target.closest('.lock-notes, .lock-music')) return false;
        return JOS.state.locked && !pinMode && !JOS.state.booting;
      },
      move: function (s) {
        var dy = Math.min(0, s.dy);
        setLockY(dy, false);
        peekHome(Math.min(1, -dy / (JOS.size().height * 0.6)));
      },
      end: function (s) {
        var h = JOS.size().height;
        if (s.dy < -h * 0.22 || s.vy < -0.5) {
          if (pin()) {
            setLockY(0, true);
            clearPeek();
            showPin();
          } else {
            unlock();
          }
          return;
        }
        if (Math.abs(s.dy) < 8 && Math.abs(s.dx) < 8) {
          // a tap: nudge the screen up a bit to show that it moves
          setLockY(-46, true);
          setTimeout(function () { if (JOS.state.locked && !pinMode) setLockY(0, true); }, 260);
          return;
        }
        setLockY(0, true);
        homeEl.style.transition = '';
        homeEl.style.opacity = '';
        homeEl.style.transform = '';
      }
    });
  }

  /** Keyboard on the PC: Enter / Space / arrow up = swipe, digits / Backspace = PIN. */
  function onKey(e) {
    if (!JOS.state.locked || JOS.state.booting) return;
    if (pinMode) {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Escape') hidePin();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp') {
      if (pin()) showPin();
      else unlock();
    }
  }

  JOS.lock = {
    init: function () {
      lockEl = JOS.$('lock');
      homeEl = JOS.$('home');
      timeEl = JOS.$('lock-time');
      dateEl = JOS.$('lock-date');
      pinTitle = JOS.$('pin-title');
      pinDots = JOS.$('pin-dots');
      pinPad = JOS.$('pin-pad');
      pinCancel = JOS.$('pin-cancel');
      notesEl = JOS.$('lock-notes');
      buildPad();
      installSwipe();
      updateClock();
      renderNotes();
      JOS.on('tick', updateClock);
      JOS.on('settings', function (e) { if (e.key === 'clock24') updateClock(); });
      JOS.on('notifications', renderNotes);
      document.addEventListener('keydown', onKey);
    },
    lock: lock,
    unlock: unlock,
    requestUnlock: requestUnlock,
    hasPin: function () {
      return !!pin();
    },
    isLocked: function () {
      return JOS.state.locked;
    }
  };
})();
