// Background music for the report films, made in the browser (no audio file, nothing to license).
// A warm, slow chord loop: soft pad, a light plucked arpeggio and a gentle pulse. It dips under the narration.
const Music = (() => {
  let ctx = null, master = null, bus = null, on = localStorage.getItem('bt-music') !== 'off', running = false, nextAt = 0, step = 0, tick = null;
  const BPM = 84, BEAT = 60 / BPM, STEP = BEAT / 2;               // eighth notes
  // I – vi – IV – V in D major, two bars each (semitones from A4 = 440 Hz)
  const CHORDS = [[-7, -3, 0, 4], [-10, -7, -3, 2], [-14, -10, -7, -2], [-12, -8, -5, 0]];
  const hz = n => 440 * Math.pow(2, n / 12);
  const LOUD = 0.16, SOFT = 0.055;

  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.connect(master);
    // a short feedback delay gives the space of a room without a reverb file
    bus = ctx.createGain(); bus.connect(comp);
    const dly = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain(), lp = ctx.createBiquadFilter();
    dly.delayTime.value = BEAT * 0.75; fb.gain.value = 0.28; wet.gain.value = 0.22; lp.type = 'lowpass'; lp.frequency.value = 2200;
    bus.connect(dly); dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(wet); wet.connect(comp);
  }
  function voice(type, f, t, dur, vol, attack = 0.02, cutoff = 3000) {
    const o = ctx.createOscillator(), g = ctx.createGain(), flt = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = f; flt.type = 'lowpass'; flt.frequency.value = cutoff;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(flt); flt.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function pulse(t, vol) { // a soft kick-like thump
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.25);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.3);
  }
  function schedule() {
    while (nextAt < ctx.currentTime + 0.25) {
      const bar = Math.floor(step / 8), chord = CHORDS[Math.floor(bar / 2) % CHORDS.length], inBar = step % 8, t = nextAt;
      if (inBar === 0 && bar % 2 === 0) chord.forEach((n, k) => { voice('triangle', hz(n), t, BEAT * 8.2, 0.05, 0.9, 1400); voice('sine', hz(n - 12 * (k === 0)), t, BEAT * 8.2, 0.035, 1.2, 900); });
      if (inBar === 0) voice('sine', hz(chord[0] - 24), t, BEAT * 3.8, 0.09, 0.05, 600);   // bass
      const arp = [0, 1, 2, 3, 2, 1, 2, 3][inBar];
      if (step >= 16) voice('triangle', hz(chord[arp] + 12), t, STEP * 2.5, 0.035, 0.005, 2600); // pluck enters after two bars
      if (step >= 32 && (inBar === 0 || inBar === 4)) pulse(t, 0.11);
      nextAt += STEP; step++;
    }
  }
  function level(v, secs = 0.8) { if (!ctx) return; const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(on ? v : 0, t + secs); }
  let target = LOUD;
  return {
    get on() { return on; },
    start() {
      if (!on) return;
      try { init(); } catch (e) { return; }
      ctx.resume();
      if (!running) { running = true; nextAt = ctx.currentTime + 0.1; tick = setInterval(schedule, 80); }
      level(target, 1.5);
    },
    pause() { if (!ctx || !running) return; level(0, 0.4); setTimeout(() => { if (master.gain.value < 0.01) { clearInterval(tick); running = false; } }, 500); },
    duck(talking) { target = talking ? SOFT : LOUD; if (running) level(target, 0.6); },
    end() { if (!ctx || !running) return; level(0, 4); setTimeout(() => { clearInterval(tick); running = false; }, 4200); },
    toggle() { on = !on; localStorage.setItem('bt-music', on ? 'on' : 'off'); if (on) this.start(); else if (ctx) level(0, 0.3); return on; },
  };
})();
