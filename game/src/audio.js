// audio.js — tiny WebAudio sound kit: an engine hum that follows revs,
// countdown beeps, a skid hiss and a finish jingle. Everything is
// synthesized; the game ships no audio files. Safe when audio is blocked.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidGain = null;
  }

  // Must be called from a user gesture at least once.
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();

      const len = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer; noise.loop = true;
      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass'; band.frequency.value = 1800;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      noise.connect(band).connect(this.skidGain).connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null; // headless or blocked: stay silent, never crash
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.skidGain) this.skidGain.gain.value = 0;
  }

  // Engine pitch tracks speed; skid noise tracks drifting/off-road.
  updateEngine(speedPct, drifting, offroad, running) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedPct * 210;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineGain.gain.setTargetAtTime(running ? 0.045 + speedPct * 0.05 : 0, t, 0.08);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.06 : offroad && speedPct > 0.2 ? 0.03 : 0, t, 0.06);
  }

  beep(freq = 440, dur = 0.12, type = 'square', gain = 0.06) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur);
  }

  countBeep(final) { this.beep(final ? 880 : 440, final ? 0.35 : 0.14); }
  bump() { this.beep(90, 0.1, 'triangle', 0.12); }
  lapChime() { this.beep(660, 0.1); setTimeout(() => this.beep(990, 0.14), 90); }
  finishJingle(win) {
    const notes = win ? [523, 659, 784, 1047] : [392, 330, 262];
    notes.forEach((n, i) => setTimeout(() => this.beep(n, 0.22, 'triangle', 0.08), i * 130));
  }
}
