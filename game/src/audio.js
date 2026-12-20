// WebAudio synthesis: radial engine, slipstream, scoop spray, drop, chimes.
// No audio files; everything is oscillators and filtered noise.

export class SoundBank {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle/rpm.
    this.engGain = c.createGain(); this.engGain.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620;
    this.osc1 = c.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = c.createOscillator(); this.osc2.type = 'square';
    const g2 = c.createGain(); g2.gain.value = 0.4;
    this.osc1.connect(lp); this.osc2.connect(g2); g2.connect(lp);
    lp.connect(this.engGain); this.engGain.connect(this.master);
    this.osc1.start(); this.osc2.start();
    // Wind / spray noise loop.
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2; }
    this.noiseBuf = buf;
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    this.windGain = c.createGain(); this.windGain.gain.value = 0;
    src.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
  }
  setFlight(throttle, speedKt, scooping, dropping) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, rpm = 42 + throttle * 78 + speedKt * 0.12;
    this.osc1.frequency.setTargetAtTime(rpm, t, 0.08);
    this.osc2.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
    this.engGain.gain.setTargetAtTime(this.muted ? 0 : 0.05 + throttle * 0.11, t, 0.1);
    const wind = Math.min(0.16, speedKt / 900) + (scooping ? 0.22 : 0) + (dropping ? 0.1 : 0);
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : wind, t, 0.12);
  }
  blip(freq, dur = 0.16, type = 'sine', gain = 0.22, slide = 0) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  splash(big = false) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noiseBuf;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = big ? 500 : 1100;
    const g = c.createGain(), t = c.currentTime;
    g.gain.setValueAtTime(big ? 0.6 : 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 1.1 : 0.55));
    src.connect(lp); lp.connect(g); g.connect(this.master); src.start(t); src.stop(t + 1.2);
  }
  chime(good = true) { this.blip(good ? 880 : 220, 0.22, 'triangle', 0.25); setTimeout(() => this.blip(good ? 1318 : 164, 0.3, 'triangle', 0.22), 110); }
  alarm() { this.blip(1180, 0.14, 'square', 0.08); }
  crash() { this.splash(true); this.blip(90, 0.8, 'sawtooth', 0.35, -55); }
  toggleMute() { this.muted = !this.muted; if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.5; return this.muted; }
}
