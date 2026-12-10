'use strict';
// ---------- synthesised battlefield audio ----------
class Sfx {
  constructor() {
    this.ac = null; this.vol = 0.5; this.recent = 0; this.last = 0;
  }
  init() {
    try {
      this.ac = new (window.AudioContext || window.webkitAudioContext)();
      const n = this.ac.sampleRate * 2, b = this.ac.createBuffer(1, n, this.ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
      this.master = this.ac.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ac.destination);
      this.duckG = this.ac.createGain(); this.duckG.connect(this.master);
      const comp = this.ac.createDynamicsCompressor(); comp.connect(this.duckG); this.out = comp;
    } catch (e) { this.ac = null; }
  }
  // point man: his own shots, his heart, and the ringing after a blast
  shot(kind) {
    if (!this.ac || this.vol <= 0) return; const t = this.ac.currentTime;
    if (kind === 'heavy') { this.burst(t, 0.11, 1100, 0.7, 0.5); this.tone(t, 0.08, 160, 60, 0.25); }
    else if (kind === 'pistol') this.burst(t, 0.07, 2200, 0.9, 0.32);
    else { this.burst(t, 0.09, 1500, 0.8, 0.45); this.tone(t, 0.06, 180, 70, 0.18); }
  }
  heart(g) { if (!this.ac || this.vol <= 0) return; const t = this.ac.currentTime; this.tone(t, 0.12, 62, 40, 0.5 * g); this.tone(t + 0.16, 0.1, 55, 38, 0.32 * g); }
  ring(k) {
    if (!this.ac || this.vol <= 0) return; const ac = this.ac, t = ac.currentTime, dur = 1.5 + k * 3.5;
    const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 3600 + Math.random() * 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * k + 0.01, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    const d = this.duckG.gain; d.cancelScheduledValues(t); d.setValueAtTime(Math.max(0.12, 1 - k * 0.85), t + 0.04); d.linearRampToValueAtTime(1, t + dur);
  }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  burst(t0, dur, freq, q, gain, type = 'bandpass', sweepTo) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur); f.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  }
  report(t, att, d, heavy) {
    const near = clamp(1 - d / 500, 0, 1);
    if (near > 0) this.burst(t, 0.04, 2600 / Math.sqrt(heavy), 0.6, 0.32 * att * near, 'highpass');
    this.burst(t, 0.07 + 0.05 * heavy, (d > 350 ? 700 : 1300) / Math.sqrt(heavy), 0.8, 0.34 * att);
    this.burst(t + 0.01, 0.16 * heavy, 420 / Math.sqrt(heavy), 0.6, 0.2 * att, 'lowpass');
    if (Math.random() < 0.6) this.burst(t + 0.18 + d / 2400 + Math.random() * 0.15, 0.5 + 0.2 * heavy, 280, 0.6, 0.07 * att * (0.4 + (1 - near)), 'lowpass');
  }
  tone(t0, dur, f0, f1, gain, type = 'sine') {
    const ac = this.ac, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.out); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  // crude vocal tract: two detuned saws through formant filters, pitch contour + vibrato + breath
  voice(t0, dur, f0, rise, gain) {
    const ac = this.ac, out = ac.createGain(); out.gain.setValueAtTime(0.0001, t0); out.gain.exponentialRampToValueAtTime(gain, t0 + 0.06); out.gain.setValueAtTime(gain, t0 + dur * 0.6); out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 5 + Math.random() * 3; lg.gain.value = f0 * 0.035; lfo.connect(lg);
    const mix = ac.createGain(); mix.gain.value = 0.5;
    for (const det of [0, 7]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.detune.value = det; o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f0 * rise, t0 + dur * 0.25); o.frequency.linearRampToValueAtTime(f0 * 0.75, t0 + dur); lg.connect(o.frequency); o.connect(mix); o.start(t0); o.stop(t0 + dur + 0.05); }
    for (const [f, q, g] of [[750, 5, 1], [1180, 6, 0.7], [2600, 8, 0.25]]) { const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.9 + Math.random() * 0.2); bp.Q.value = q; const gg = ac.createGain(); gg.gain.value = g; mix.connect(bp); bp.connect(gg); gg.connect(out); }
    out.connect(this.out); lfo.start(t0); lfo.stop(t0 + dur + 0.05);
    this.burst(t0, dur * 0.8, 1600, 0.8, gain * 0.25, 'bandpass');
  }
  play(kind, x, y, cam, force) {
    if (!this.ac || this.vol <= 0) return;
    const now = this.ac.currentTime;
    if (now - this.last > 0.1) { this.last = now; this.recent = 0; }
    if (this.recent > 16 && !force) return;
    const d = dist(x, y, cam.x, cam.y) / Math.max(0.6, cam.z) * 1.2;
    let att = force ? 1 : clamp(1 - d / 1100, 0, 1) ** 2;
    if (att < 0.02) return;
    this.recent++;
    const t = now + Math.min(0.4, d / 1500);
    const lp = d > 350;
    switch (kind) {
      // one report per round: the sharp crack of the muzzle blast, its body, and the echo rolling back off the hills
      case 'rifle': this.report(t, att, d, 1); break;
      case 'mg': this.report(t, att * 0.9, d, 1.08); break;
      case 'hmg': this.report(t, att * 1.2, d, 1.7); break;
      case 'auto': this.report(t, att * 1.3, d, 2.3); this.tone(t, 0.12, 120, 50, 0.25 * att); break;
      // a round passing close: the supersonic snap, then the whine of a ricochet or the thud into the ground
      case 'crack': this.burst(now, 0.025, 3600, 0.7, 0.55, 'highpass'); this.burst(now + 0.004, 0.05, 1900, 1.5, 0.3); break;
      case 'zing': this.tone(now, rand(0.3, 0.6), rand(2200, 3200), rand(700, 1100), 0.08, 'triangle'); break;
      case 'thud': this.burst(t, 0.08, 500, 1, 0.2 * att, 'lowpass'); break;
      case 'cannon': this.burst(t, 0.9, 380, 0.5, 0.9 * att, 'lowpass'); this.tone(t, 0.4, 90, 35, 0.6 * att); break;
      case 'rocket': this.burst(t, 0.6, 2500, 0.6, 0.35 * att, 'bandpass', 600); break;
      case 'mortar': this.burst(t, 0.3, 300, 0.7, 0.5 * att, 'lowpass'); break;
      case 'smallboom': this.burst(t, 0.5, 600, 0.6, 0.6 * att, 'lowpass'); break;
      case 'boom': this.burst(t, 1.2, 380, 0.6, 0.85 * att, 'lowpass'); this.tone(t, 0.5, 70, 30, 0.5 * att); break;
      case 'bigboom': this.burst(t, 2.0, 260, 0.6, 1.0 * att, 'lowpass'); this.tone(t, 0.9, 60, 25, 0.8 * att); break;
      case 'ricochet': this.tone(t, 0.25, 2400, 900, 0.12 * att, 'triangle'); break;
      case 'whistle': this.tone(t, 1.4, 1400, 500, 0.08 * att); break;
      case 'flare': this.burst(t, 0.12, 900, 0.8, 0.25 * att, 'lowpass'); this.tone(t + 0.1, 1.2, 1800, 2400, 0.03 * att, 'sine'); break;
      case 'rocketin': this.burst(t, 1.3, 3000, 1.5, 0.15 * att, 'bandpass', 800); break;
      case 'hit': this.burst(t, 0.07, 420, 1.2, 0.25 * att, 'lowpass'); this.tone(t, 0.09, 140, 60, 0.12 * att); break;
      case 'groan': if (d < 420) this.voice(t, rand(0.35, 0.7), rand(130, 175), 0.7, 0.16 * att); break;
      case 'scream': if (d < 520) this.voice(t, rand(0.9, 1.7), rand(300, 420), 1.6, 0.2 * att); break;
      case 'radio': this.burst(t, 0.25, 2200, 3, 0.15); this.tone(t + 0.05, 0.08, 1200, 1200, 0.08, 'square'); this.tone(t + 0.18, 0.08, 900, 900, 0.08, 'square'); break;
    }
  }
}
