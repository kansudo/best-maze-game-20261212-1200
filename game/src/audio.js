// Synthesised sound for The Cartographer's Descent: no audio files, just
// WebAudio oscillators and filtered noise. A soft plucked arpeggio drifts
// under play (a different scale per biome), and every action has a small,
// distinct voice — a key chime, a door grind, a guardian's warning thump —
// so the maze can be heard as well as seen. Mute with M or the speaker button.

const BIOME_SCALES = {
  fern: [262, 294, 330, 392, 440, 523],
  dune: [294, 311, 370, 440, 466, 587],
  tide: [247, 294, 349, 392, 494, 587],
  rose: [330, 370, 415, 494, 554, 659],
  frost: [349, 392, 440, 523, 587, 698],
  crystal: [370, 440, 554, 659, 740, 880],
  forge: [220, 262, 311, 349, 440, 523],
  obsidian: [233, 277, 349, 415, 466, 554],
};

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.scale = BIOME_SCALES.fern;
    this.step = 0;
  }

  /** Browsers only allow audio after a gesture; call from any click/key. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.25, gain = 0.14, freq = 900, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  // --- one voice per event -------------------------------------------------
  footstep() { this.noise({ dur: 0.05, gain: 0.025, freq: 500 }); }
  bump() { this.tone(90, { type: 'triangle', dur: 0.09, gain: 0.1 }); }
  gem(n = 0) { this.tone(880 + (n % 8) * 90, { type: 'triangle', dur: 0.16, gain: 0.12 }); }
  key() { [660, 880, 1320].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.22, gain: 0.14, delay: i * 0.07 })); }
  door() { this.noise({ dur: 0.5, gain: 0.16, freq: 320 }); this.tone(140, { type: 'sawtooth', dur: 0.45, gain: 0.05, slide: -60 }); }
  locked() { this.tone(180, { type: 'square', dur: 0.1, gain: 0.06 }); this.tone(160, { type: 'square', dur: 0.12, gain: 0.06, delay: 0.11 }); }
  hurt() { this.tone(320, { type: 'sawtooth', dur: 0.25, gain: 0.16, slide: -190 }); this.noise({ dur: 0.18, gain: 0.1, freq: 700 }); }
  shield() { this.tone(520, { type: 'triangle', dur: 0.3, gain: 0.14, slide: 260 }); }
  bomb() { this.noise({ dur: 0.55, gain: 0.3, freq: 240 }); this.tone(70, { dur: 0.5, gain: 0.22, slide: -30 }); }
  freeze() { [1560, 1240, 990].forEach((f, i) => this.tone(f, { dur: 0.3, gain: 0.08, delay: i * 0.06 })); }
  scroll() { this.noise({ dur: 0.35, gain: 0.07, freq: 2600 }); }
  teleport() { this.tone(440, { dur: 0.35, gain: 0.12, slide: 660 }); }
  snare() { this.tone(240, { type: 'triangle', dur: 0.2, gain: 0.12, slide: -120 }); }
  spike() { this.tone(1200, { type: 'square', dur: 0.08, gain: 0.07, slide: -700 }); }
  wakeGuardian() { this.tone(196, { type: 'triangle', dur: 0.4, gain: 0.14, slide: 98 }); }
  steal() { this.tone(990, { type: 'triangle', dur: 0.14, gain: 0.12, slide: 440 }); }
  win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.34, gain: 0.15, delay: i * 0.11 })); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.4, gain: 0.14, delay: i * 0.16 })); }
  click() { this.tone(700, { type: 'triangle', dur: 0.06, gain: 0.07 }); }

  /** A slow plucked pattern in the biome's scale; quiet enough to think over. */
  startMusic(biomeId) {
    this.scale = BIOME_SCALES[biomeId] || BIOME_SCALES.fern;
    this.stopMusic();
    const pattern = [0, 2, 4, 3, 5, 4, 2, 1];
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.muted || document.hidden) return;
      const note = this.scale[pattern[this.step % pattern.length] % this.scale.length];
      this.tone(note, { type: 'triangle', dur: 0.9, gain: 0.045 });
      if (this.step % 8 === 0) this.tone(this.scale[0] / 2, { dur: 1.8, gain: 0.05 });
      this.step++;
    }, 620);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
