/* sfx.js — tiny WebAudio synth for game sounds (toggleable) */
(function () {
  'use strict';
  let ctx = null;
  let enabled = localStorage.getItem('ib_sound') !== '0';

  function ac() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function tone(freq, dur, type = 'sine', vol = 0.14, when = 0, slideTo = null) {
    const c = ac(); if (!c || !enabled) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur = 0.25, vol = 0.1) {
    const c = ac(); if (!c || !enabled) return;
    const n = c.sampleRate * dur;
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; g.gain.value = vol;
    src.connect(g); g.connect(c.destination); src.start();
  }

  const SFX = {
    get enabled() { return enabled; },
    toggle() { enabled = !enabled; localStorage.setItem('ib_sound', enabled ? '1' : '0'); return enabled; },
    dice() { noise(0.22, 0.12); tone(340, 0.1, 'triangle', 0.08); tone(240, 0.12, 'triangle', 0.08, 0.09); },
    step() { tone(520, 0.05, 'square', 0.05); },
    gain() { tone(660, 0.1, 'sine', 0.12); tone(880, 0.14, 'sine', 0.12, 0.08); },
    loss() { tone(300, 0.16, 'sawtooth', 0.09, 0, 140); },
    card() { noise(0.1, 0.07); tone(980, 0.12, 'triangle', 0.1, 0.05); },
    build() { tone(500, 0.07, 'square', 0.09); tone(760, 0.09, 'square', 0.09, 0.06); },
    jail() { tone(180, 0.3, 'sawtooth', 0.13, 0, 90); },
    auction() { tone(700, 0.06, 'triangle', 0.09); },
    trade() { tone(600, 0.08, 'sine', 0.09); tone(900, 0.1, 'sine', 0.09, 0.09); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, i * 0.13)); },
    turn() { tone(440, 0.08, 'sine', 0.08); tone(550, 0.1, 'sine', 0.08, 0.08); },
  };
  window.SFX = SFX;
})();
