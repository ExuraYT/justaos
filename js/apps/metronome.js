/*
 * Store app Metronome: 30-240 BPM, 2/4 3/4 4/4 6/8, accent on beat 1, tap tempo. Web Audio clicks scheduled
 * ahead of time (steady even when the page is busy). Data: "justaos.app.metronome.*".
 */
(function () {
  'use strict';

  var JOS = window.JOS;

  JOS.registerApp({
    id: 'metronome', name: 'Metronome', glyph: 'metronome', colors: ['#56606b', '#9aa3ad'], optional: true,
    category: 'Music', tagline: 'Keep the beat',
    description: 'A steady click for practising music. Choose the speed and the beats per bar, or tap the tempo.',
    features: ['30 - 240 BPM', '2/4, 3/4, 4/4, 6/8 with accent', 'Tap tempo'],
    render: function (body) {
      var bpm = JOS.store.get('app.metronome.bpm', 100);
      var beats = JOS.store.get('app.metronome.beats', 4);
      var ctx = null;
      var running = false;
      var beat = 0;
      var nextTime = 0;
      var timer = null;
      var taps = [];

      var big = JOS.el('div', 'mt-bpm');
      body.appendChild(big);
      var dots = JOS.el('div', 'mt-dots');
      body.appendChild(dots);
      var row = JOS.el('div', 'chip-row');
      [['− 5', -5], ['− 1', -1], ['+ 1', 1], ['+ 5', 5]].forEach(function (a) {
        var b = JOS.el('button', 'chip', a[0]);
        b.type = 'button';
        JOS.tap(b, function () { setBpm(bpm + a[1]); });
        row.appendChild(b);
      });
      body.appendChild(row);
      var meter = JOS.el('div', 'chip-row');
      [2, 3, 4, 6].forEach(function (n) {
        var b = JOS.el('button', 'chip' + (n === beats ? ' on' : ''), n + (n === 6 ? '/8' : '/4'));
        b.type = 'button';
        JOS.tap(b, function () {
          beats = n;
          JOS.store.set('app.metronome.beats', n);
          Array.prototype.forEach.call(meter.children, function (x) { x.classList.toggle('on', x === b); });
          paint();
        });
        meter.appendChild(b);
      });
      body.appendChild(meter);
      var start = JOS.ui.button('Start', 'primary', toggle);
      body.appendChild(start);
      body.appendChild(JOS.ui.button('Tap tempo', 'plain', tapTempo));

      function setBpm(v) {
        bpm = JOS.clamp(Math.round(v), 30, 240);
        JOS.store.set('app.metronome.bpm', bpm);
        paint();
      }
      function paint() {
        big.innerHTML = '<b>' + bpm + '</b><span>BPM</span>';
        dots.innerHTML = '';
        for (var i = 0; i < beats; i++) dots.appendChild(JOS.el('i', i === 0 ? 'first' : ''));
      }
      function click(time, accent) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.frequency.value = accent ? 1500 : 1000;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.4, time + 0.002);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(time);
        osc.stop(time + 0.06);
      }
      function schedule() {
        while (nextTime < ctx.currentTime + 0.12) {
          var b = beat;
          click(nextTime, b === 0);
          setTimeout(function () {
            if (!running) return;
            Array.prototype.forEach.call(dots.children, function (d, i) { d.classList.toggle('on', i === b); });
          }, Math.max(0, (nextTime - ctx.currentTime) * 1000));
          nextTime += 60 / bpm;
          beat = (beat + 1) % beats;
        }
      }
      function toggle() {
        if (running) {
          stop();
          return;
        }
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) {
          JOS.ui.alert('No sound', 'This browser can not play sounds.');
          return;
        }
        if (!ctx) ctx = new Ctx();
        if (ctx.resume) ctx.resume();
        running = true;
        beat = 0;
        nextTime = ctx.currentTime + 0.05;
        timer = setInterval(schedule, 25);
        start.textContent = 'Stop';
      }
      function stop() {
        running = false;
        clearInterval(timer);
        start.textContent = 'Start';
        Array.prototype.forEach.call(dots.children, function (d) { d.classList.remove('on'); });
      }
      function tapTempo() {
        var now = Date.now();
        taps = taps.filter(function (t) { return now - t < 2500; });
        taps.push(now);
        if (taps.length >= 2) setBpm(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1)));
      }
      body.cleanup = function () {
        stop();
        if (ctx && ctx.close) ctx.close();
      };
      paint();
    },
    onClose: function (win) {
      var body = win.querySelector('.win-body');
      if (body && body.cleanup) body.cleanup();
    }
  });
})();
