/* Efectos de sonido sintetizados con Web Audio API. */
window.Sfx = (function () {
  'use strict';
  let ctx = null, master = null, noise = null, vol = 0.6;

  function init() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = vol;
      master.connect(comp).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  }
  function volume(v) { vol = v; if (master) master.gain.value = v; }

  function out(gain, dur, at, pan) {
    const g = ctx.createGain(), t = at || ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master); }
    else g.connect(master);
    return g;
  }
  function tone(type, f0, f1, dur, gain, delay, pan) {
    const t = ctx.currentTime + (delay || 0), o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(out(gain, dur, t, pan));
    o.start(t); o.stop(t + dur);
  }
  function burst(type, freq, q, dur, gain, pan) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(out(gain, dur, 0, pan));
    s.start(0, Math.random() * 0.5, dur);
  }
  const on = fn => (...a) => { if (ctx && vol > 0) fn(...a); };

  return {
    init, volume,
    shot: on(() => { burst('bandpass', 1900, 0.7, 0.06, 0.32); tone('triangle', 190, 55, 0.07, 0.35); }),
    hit: on(streak => { // sube de tono con la racha, por semitonos
      const f = 880 * Math.pow(2, Math.min(streak || 0, 12) / 12);
      tone('sine', f, f, 0.16, 0.34); tone('sine', f * 2.01, f * 2.01, 0.09, 0.14);
    }),
    head: on(() => { tone('sine', 1760, 1760, 0.2, 0.34); tone('sine', 2640, 2640, 0.14, 0.16); }),
    miss: on(() => { tone('sine', 120, 48, 0.12, 0.5); burst('lowpass', 320, 0.5, 0.07, 0.28); }),
    dead: on(() => { burst('bandpass', 1100, 0.6, 0.1, 0.4, 0.3); tone('sawtooth', 260, 70, 0.3, 0.14); }),
    tick: on(() => tone('sine', 1250, 1250, 0.03, 0.07)),
    count: on(last => tone('square', last ? 880 : 440, last ? 880 : 440, last ? 0.2 : 0.09, 0.08)),
    flashIn: on((dur, pan) => { tone('sawtooth', 700, 2600, dur, 0.09, 0, pan); burst('highpass', 3500, 0.5, 0.15, 0.3, pan); }),
    flashPop: on((pan, blind) => {
      burst('lowpass', 2600, 0.5, 0.25, 0.7, pan); tone('triangle', 150, 40, 0.2, 0.5, 0, pan);
      if (blind) tone('sine', 3900, 3900, 1.6, 0.05);
    }),
    reload: on(() => { burst('bandpass', 2600, 3, 0.04, 0.25); setTimeout(() => burst('bandpass', 1500, 3, 0.05, 0.3), 350); }),
    end: on(() => [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.3, 0.2, i * 0.09)))
  };
})();
