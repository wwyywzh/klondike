/**
 * Procedural Web Audio API sound effects (zero external audio files).
 */
export class SoundManager {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  tone(freq, duration, { type = 'sine', gain = 0.08, delay = 0, freqEnd = null } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    vol.gain.setValueAtTime(0.0001, now);
    vol.gain.linearRampToValueAtTime(gain, now + 0.008);
    vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(vol);
    vol.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoiseBurst(duration, gain = 0.05, filterFreq = 1800) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.2;
    const vol = ctx.createGain();
    vol.gain.value = gain;
    src.connect(filter);
    filter.connect(vol);
    vol.connect(ctx.destination);
    src.start();
  }

  deal() {
    this.playNoiseBurst(0.055, 0.055, 1600);
    this.tone(240, 0.045, { type: 'triangle', gain: 0.025, freqEnd: 160 });
  }

  flip() {
    this.playNoiseBurst(0.045, 0.045, 2200);
    this.tone(420, 0.04, { type: 'triangle', gain: 0.025, freqEnd: 560 });
  }

  snap() {
    this.playNoiseBurst(0.035, 0.04, 1400);
    this.tone(310, 0.06, { type: 'triangle', gain: 0.05, freqEnd: 190 });
  }

  foundation(rank = 1) {
    // Ascending pentatonic chime as cards stack from A -> K
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    const base = scale[(rank - 1) % scale.length] * (rank > 6 ? 1.12 : 1);
    this.tone(base, 0.14, { type: 'sine', gain: 0.075 });
    this.tone(base * 1.5, 0.12, { type: 'triangle', gain: 0.028, delay: 0.02 });
  }

  recycle() {
    this.playNoiseBurst(0.09, 0.05, 1200);
    this.tone(340, 0.08, { type: 'triangle', gain: 0.035, freqEnd: 480 });
  }

  undo() {
    this.tone(380, 0.07, { type: 'sine', gain: 0.04, freqEnd: 260 });
  }

  invalid() {
    this.tone(170, 0.09, { type: 'sawtooth', gain: 0.032, freqEnd: 120 });
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51];
    const delays = [0, 0.09, 0.18, 0.27, 0.42, 0.52, 0.62];
    notes.forEach((n, i) => {
      this.tone(n, i === notes.length - 1 ? 0.55 : 0.16, {
        type: i >= 3 ? 'triangle' : 'sine',
        gain: 0.075,
        delay: delays[i],
      });
    });
  }
}
