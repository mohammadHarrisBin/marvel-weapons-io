type ToneOpts = {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  dur: number;
  gain?: number;
  attack?: number;
  delay?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterEnd?: number;
  q?: number;
  send?: number;
};

type NoiseOpts = {
  dur: number;
  gain?: number;
  type?: BiquadFilterType;
  freq?: number;
  endFreq?: number;
  q?: number;
  attack?: number;
  delay?: number;
  send?: number;
};

/** All sounds are generated in code with the Web Audio API. No audio files. */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverb: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private charge: {
    osc: OscillatorNode;
    osc2: OscillatorNode;
    gain: GainNode;
    filter: BiquadFilterNode;
    kind: 'mjolnir' | 'repulsor';
  } | null = null;
  private blockNodes: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode } | null = null;
  muted = false;

  unlock(): void {
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch {
        return;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 5;
      this.master.connect(comp);
      comp.connect(ctx.destination);

      // Generated reverb impulse (decaying stereo noise).
      const len = Math.floor(ctx.sampleRate * 1.8);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = impulse.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = impulse;
      this.reverb = ctx.createGain();
      this.reverb.gain.value = 0.7;
      this.reverb.connect(conv);
      conv.connect(this.master);

      // Reusable white noise buffer.
      const nlen = Math.floor(ctx.sampleRate * 2);
      this.noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
      const nd = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.62, this.ctx.currentTime, 0.03);
  }

  private tone(o: ToneOpts): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(10, o.freq), t0);
    if (o.endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.endFreq), t0 + o.dur);
    const g = ctx.createGain();
    const peak = o.gain ?? 0.2;
    const a = Math.min(o.attack ?? 0.006, o.dur * 0.45);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    let node: AudioNode = osc;
    if (o.filterType) {
      const f = ctx.createBiquadFilter();
      f.type = o.filterType;
      f.frequency.setValueAtTime(o.filterFreq ?? 1200, t0);
      if (o.filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filterEnd), t0 + o.dur);
      f.Q.value = o.q ?? 1;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(this.master);
    if (o.send && this.reverb) {
      const s = ctx.createGain();
      s.gain.value = o.send;
      g.connect(s);
      s.connect(this.reverb);
    }
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  private noise(o: NoiseOpts): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'bandpass';
    f.frequency.setValueAtTime(o.freq ?? 800, t0);
    if (o.endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.endFreq), t0 + o.dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.2;
    const a = Math.min(o.attack ?? 0.004, o.dur * 0.5);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    if (o.send && this.reverb) {
      const s = ctx.createGain();
      s.gain.value = o.send;
      g.connect(s);
      s.connect(this.reverb);
    }
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + o.dur + 0.05);
  }

  // ---------- Generic ----------
  uiClick(): void {
    this.tone({ freq: 720, endFreq: 480, type: 'triangle', dur: 0.06, gain: 0.07 });
  }

  switchWeapon(): void {
    this.tone({ freq: 420, endFreq: 780, type: 'triangle', dur: 0.11, gain: 0.1 });
    this.noise({ dur: 0.16, gain: 0.08, type: 'bandpass', freq: 1200, endFreq: 3200, q: 1.2 });
    this.tone({ freq: 1180, type: 'sine', dur: 0.16, gain: 0.035, delay: 0.05, send: 0.3 });
  }

  dud(): void {
    this.tone({ freq: 170, endFreq: 105, type: 'triangle', dur: 0.09, gain: 0.1 });
    this.noise({ dur: 0.05, gain: 0.04, type: 'lowpass', freq: 500 });
  }

  // ---------- Ten Rings ----------
  ringsLaunch(): void {
    this.noise({ dur: 0.38, gain: 0.16, type: 'bandpass', freq: 700, endFreq: 4200, q: 1.4 });
    this.tone({ freq: 110, endFreq: 70, type: 'sawtooth', dur: 0.24, gain: 0.09, filterType: 'lowpass', filterFreq: 500 });
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    notes.forEach((n, i) => {
      this.tone({ freq: n, endFreq: n * 1.04, type: 'triangle', dur: 0.26, gain: 0.065, delay: i * 0.03, send: 0.25 });
      this.tone({ freq: n * 2, type: 'sine', dur: 0.18, gain: 0.025, delay: i * 0.03 + 0.01 });
    });
  }

  ringHit(streak: number): void {
    const base = 880 * Math.pow(2, (streak % 6) / 12);
    this.tone({ freq: base, endFreq: base * 1.5, type: 'triangle', dur: 0.16, gain: 0.13, send: 0.25 });
    this.tone({ freq: base * 2.01, type: 'sine', dur: 0.1, gain: 0.05 });
    this.noise({ dur: 0.05, gain: 0.06, type: 'highpass', freq: 2800 });
    this.tone({ freq: 130, endFreq: 65, type: 'sine', dur: 0.12, gain: 0.16 });
  }

  // ---------- Mjolnir ----------
  mjolnirWhoosh(charge: number): void {
    this.noise({ dur: 0.36 + charge * 0.1, gain: 0.22, type: 'bandpass', freq: 260, endFreq: 1500, q: 1.3 });
    this.tone({ freq: 95, endFreq: 55, type: 'sawtooth', dur: 0.32, gain: 0.12, filterType: 'lowpass', filterFreq: 520 });
    this.tone({ freq: 1800, endFreq: 380, type: 'sine', dur: 0.16, gain: 0.05, delay: 0.02 });
  }

  hammerImpact(): void {
    this.tone({ freq: 130, endFreq: 36, type: 'sine', dur: 0.38, gain: 0.45 });
    this.noise({ dur: 0.28, gain: 0.34, type: 'lowpass', freq: 1600, endFreq: 180, q: 0.7 });
    this.tone({ freq: 620, endFreq: 470, type: 'triangle', dur: 0.26, gain: 0.11, send: 0.35 });
    this.noise({ dur: 0.06, gain: 0.16, type: 'highpass', freq: 2400 });
  }

  hammerCatch(): void {
    this.tone({ freq: 190, endFreq: 120, type: 'triangle', dur: 0.14, gain: 0.1 });
    this.noise({ dur: 0.08, gain: 0.06, type: 'bandpass', freq: 900, q: 1.5 });
  }

  thunder(power: number): void {
    this.noise({ dur: 0.09, gain: 0.3, type: 'highpass', freq: 1400 });
    this.noise({ dur: 1.25, gain: 0.42 * (0.75 + power * 0.25), type: 'lowpass', freq: 5500, endFreq: 180, q: 0.7, send: 0.65 });
    this.tone({ freq: 74, endFreq: 26, type: 'sine', dur: 1.15, gain: 0.5 * (0.8 + power * 0.2) });
    this.noise({ dur: 1.0, gain: 0.3, type: 'lowpass', freq: 220, endFreq: 90, delay: 0.08, send: 0.5 });
    this.tone({ freq: 46, endFreq: 30, type: 'triangle', dur: 0.9, gain: 0.28, delay: 0.06 });
  }

  // ---------- Shield ----------
  shieldThrow(): void {
    this.noise({ dur: 0.32, gain: 0.2, type: 'bandpass', freq: 520, endFreq: 1900, q: 1.6 });
    this.tone({ freq: 360, endFreq: 240, type: 'triangle', dur: 0.32, gain: 0.09, send: 0.2 });
    this.tone({ freq: 1250, type: 'sine', dur: 0.25, gain: 0.035, delay: 0.03, send: 0.3 });
  }

  shieldBounce(): void {
    this.tone({ freq: 1280, endFreq: 1180, type: 'triangle', dur: 0.24, gain: 0.15, send: 0.35 });
    this.tone({ freq: 1910, endFreq: 1850, type: 'sine', dur: 0.14, gain: 0.07 });
    this.noise({ dur: 0.045, gain: 0.09, type: 'bandpass', freq: 2400, q: 2 });
    this.tone({ freq: 160, endFreq: 80, type: 'sine', dur: 0.1, gain: 0.12 });
  }

  shieldHit(): void {
    this.tone({ freq: 190, endFreq: 68, type: 'sine', dur: 0.24, gain: 0.38 });
    this.tone({ freq: 960, endFreq: 820, type: 'triangle', dur: 0.2, gain: 0.11, send: 0.3 });
    this.noise({ dur: 0.1, gain: 0.22, type: 'lowpass', freq: 1500, endFreq: 300 });
  }

  shieldCatch(): void {
    this.tone({ freq: 520, endFreq: 650, type: 'triangle', dur: 0.12, gain: 0.12 });
    this.noise({ dur: 0.07, gain: 0.08, type: 'bandpass', freq: 1400, q: 1.6 });
    this.tone({ freq: 130, endFreq: 90, type: 'sine', dur: 0.1, gain: 0.12 });
  }

  blockStart(): void {
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.stopBlock(true);
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 150;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 228;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.08);
    g.gain.setTargetAtTime(0.055, t + 0.1, 0.2);
    osc.connect(g);
    osc2.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc2.start(t);
    this.blockNodes = { osc, osc2, gain: g };
    this.noise({ dur: 0.5, gain: 0.05, type: 'bandpass', freq: 900, endFreq: 1800, attack: 0.12, q: 2 });
  }

  stopBlock(silent = false): void {
    const ctx = this.ctx;
    const nodes = this.blockNodes;
    if (!ctx || !nodes) return;
    this.blockNodes = null;
    const t = ctx.currentTime;
    nodes.gain.gain.cancelScheduledValues(t);
    nodes.gain.gain.setTargetAtTime(0.0001, t, silent ? 0.01 : 0.05);
    try {
      nodes.osc.stop(t + 0.35);
      nodes.osc2.stop(t + 0.35);
    } catch {
      /* already stopped */
    }
  }

  // ---------- Repulsor ----------
  repulsorShot(): void {
    this.tone({ freq: 1500, endFreq: 240, type: 'sawtooth', dur: 0.16, gain: 0.14, filterType: 'lowpass', filterFreq: 2800, filterEnd: 800, q: 4 });
    this.tone({ freq: 2200, endFreq: 700, type: 'sine', dur: 0.12, gain: 0.07 });
    this.noise({ dur: 0.06, gain: 0.07, type: 'highpass', freq: 1800 });
  }

  repulsorHit(): void {
    this.noise({ dur: 0.16, gain: 0.2, type: 'bandpass', freq: 2300, endFreq: 550, q: 1.1 });
    this.tone({ freq: 150, endFreq: 45, type: 'sine', dur: 0.2, gain: 0.26 });
  }

  unibeamFire(charge: number): void {
    const p = 0.7 + charge * 0.3;
    this.tone({ freq: 170, endFreq: 46, type: 'sawtooth', dur: 0.8, gain: 0.26 * p, filterType: 'lowpass', filterFreq: 1100, filterEnd: 180, q: 2, send: 0.2 });
    this.tone({ freq: 58, endFreq: 38, type: 'sine', dur: 0.95, gain: 0.36 * p });
    this.noise({ dur: 0.8, gain: 0.25 * p, type: 'highpass', freq: 1100, endFreq: 420, q: 0.7 });
    this.noise({ dur: 0.75, gain: 0.1, type: 'bandpass', freq: 3000, endFreq: 2200, q: 2, send: 0.3 });
    this.tone({ freq: 1250, endFreq: 900, type: 'sine', dur: 0.55, gain: 0.055, send: 0.2 });
  }

  // ---------- Charge loops ----------
  startCharge(kind: 'mjolnir' | 'repulsor'): void {
    this.unlock();
    this.stopCharge();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = kind === 'repulsor' ? 'sawtooth' : 'triangle';
    osc.frequency.value = kind === 'repulsor' ? 70 : 55;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = kind === 'repulsor' ? 140 : 82.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    filter.Q.value = 3;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.075, t + 0.16);
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc2.start(t);
    this.charge = { osc, osc2, gain, filter, kind };
  }

  setCharge(level: number): void {
    const ctx = this.ctx;
    const c = this.charge;
    if (!ctx || !c) return;
    const t = ctx.currentTime;
    const base = c.kind === 'repulsor' ? 70 : 55;
    const freq = base * (1 + level * 5.2);
    c.osc.frequency.setTargetAtTime(freq, t, 0.05);
    c.osc2.frequency.setTargetAtTime(freq * 1.5, t, 0.05);
    c.filter.frequency.setTargetAtTime(320 + level * 1700, t, 0.06);
    c.gain.gain.setTargetAtTime(0.06 + level * 0.055, t, 0.06);
  }

  stopCharge(): void {
    const ctx = this.ctx;
    const c = this.charge;
    if (!ctx || !c) return;
    this.charge = null;
    const t = ctx.currentTime;
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setTargetAtTime(0.0001, t, 0.035);
    try {
      c.osc.stop(t + 0.25);
      c.osc2.stop(t + 0.25);
    } catch {
      /* already stopped */
    }
  }

  chargeCrackle(kind: 'mjolnir' | 'repulsor', level: number): void {
    if (kind === 'mjolnir') {
      this.noise({ dur: 0.045, gain: 0.05 + level * 0.08, type: 'highpass', freq: 2100 + Math.random() * 1500 });
      if (Math.random() < 0.5) {
        this.tone({ freq: 900 + Math.random() * 900, endFreq: 1800 + Math.random() * 900, type: 'sawtooth', dur: 0.05, gain: 0.035 + level * 0.03, filterType: 'highpass', filterFreq: 700 });
      }
    } else {
      this.tone({ freq: 300 + level * 700, endFreq: 500 + level * 900, type: 'sine', dur: 0.05, gain: 0.035 + level * 0.03 });
    }
  }

  // ---------- Infinity Gauntlet ----------
  snap(): void {
    this.noise({ dur: 0.025, gain: 0.38, type: 'highpass', freq: 3000 });
    this.tone({ freq: 1700, endFreq: 820, type: 'sine', dur: 0.035, gain: 0.22 });
    this.tone({ freq: 120, endFreq: 27, type: 'sine', dur: 1.25, gain: 0.62, delay: 0.035 });
    this.noise({ dur: 1.1, gain: 0.42, type: 'lowpass', freq: 2800, endFreq: 120, q: 0.7, delay: 0.035, send: 0.75 });
    this.noise({ dur: 0.45, gain: 0.24, type: 'highpass', freq: 1800, endFreq: 400, delay: 0.04, send: 0.5 });
    this.tone({ freq: 190, endFreq: 42, type: 'sawtooth', dur: 0.8, gain: 0.16, filterType: 'lowpass', filterFreq: 650, delay: 0.04, send: 0.3 });
    [659.25, 987.77, 1318.51, 1975.53].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.9, gain: 0.05, delay: 0.16 + i * 0.07, send: 0.8 });
    });
  }

  dust(): void {
    this.noise({ dur: 1.0, gain: 0.15, type: 'bandpass', freq: 520, endFreq: 2400, q: 0.7, attack: 0.12, send: 0.4 });
    this.noise({ dur: 0.55, gain: 0.08, type: 'highpass', freq: 2600, attack: 0.2, send: 0.3 });
  }

  // ---------- Sling Ring ----------
  portalOpen(): void {
    this.noise({ dur: 0.55, gain: 0.2, type: 'bandpass', freq: 280, endFreq: 3200, q: 1.8 });
    this.tone({ freq: 170, endFreq: 620, type: 'triangle', dur: 0.55, gain: 0.085, send: 0.25 });
    [392, 587.33, 783.99, 1174.66].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.42, gain: 0.06, delay: 0.08 + i * 0.06, send: 0.5 });
      this.tone({ freq: f * 2, type: 'sine', dur: 0.22, gain: 0.02, delay: 0.08 + i * 0.06 });
    });
  }

  portalBoom(): void {
    this.noise({ dur: 0.55, gain: 0.32, type: 'bandpass', freq: 900, endFreq: 2600, q: 1.3, send: 0.4 });
    this.tone({ freq: 150, endFreq: 32, type: 'sine', dur: 0.65, gain: 0.52 });
    this.noise({ dur: 0.55, gain: 0.38, type: 'lowpass', freq: 1900, endFreq: 150, q: 0.7, send: 0.55 });
    this.noise({ dur: 0.22, gain: 0.14, type: 'highpass', freq: 2800, send: 0.3 });
    [523.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', dur: 0.5, gain: 0.045, delay: 0.05 + i * 0.05, send: 0.7 });
    });
  }

  /** Warm chime when the healing staff starts to channel. */
  healCast(loud = true): void {
    const g = loud ? 1 : 0.4;
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      this.tone({ freq: f, endFreq: f * 1.01, type: 'sine', dur: 0.9, gain: 0.075 * g, delay: i * 0.07, attack: 0.03, send: 0.6 });
      this.tone({ freq: f * 2, type: 'triangle', dur: 0.5, gain: 0.022 * g, delay: i * 0.07 + 0.02, attack: 0.02, send: 0.5 });
    });
    this.noise({ dur: 0.5, gain: 0.035 * g, type: 'highpass', freq: 3600, endFreq: 6200, send: 0.4 });
  }

  /** Soft two-note swell on each heal tick. */
  healTick(loud = true): void {
    const g = loud ? 1 : 0.35;
    [659.25, 987.77].forEach((f, i) => {
      this.tone({ freq: f, endFreq: f * 1.03, type: 'sine', dur: 0.36, gain: 0.06 * g, delay: i * 0.06, attack: 0.02, send: 0.55 });
    });
    this.tone({ freq: 1318.51, type: 'triangle', dur: 0.22, gain: 0.025 * g, delay: 0.1, send: 0.5 });
  }

  pickup(): void {
    const notes = [659.25, 987.77, 1318.51, 1760];
    notes.forEach((n, i) => {
      this.tone({ freq: n, endFreq: n * 1.02, type: 'triangle', dur: 0.24, gain: 0.09, delay: i * 0.05, send: 0.3 });
      this.tone({ freq: n * 2, type: 'sine', dur: 0.16, gain: 0.03, delay: i * 0.05 + 0.01 });
    });
    this.noise({ dur: 0.34, gain: 0.06, type: 'highpass', freq: 2600, endFreq: 6200 });
  }


  // ---------- Feedback: kills, streaks, respawn ----------
  killConfirm(streak = 1): void {
    const lift = Math.min(streak - 1, 5);
    this.noise({ dur: 0.05, gain: 0.24, type: 'highpass', freq: 2600 });
    this.tone({ freq: 150, endFreq: 52, type: 'sine', dur: 0.3, gain: 0.34 });
    [523.25, 659.25, 783.99].forEach((n, i) => {
      const f = n * Math.pow(2, lift / 12);
      this.tone({ freq: f, endFreq: f * 1.5, type: 'triangle', dur: 0.24, gain: 0.11, delay: 0.03 + i * 0.055, send: 0.45 });
      this.tone({ freq: f * 2, type: 'sine', dur: 0.16, gain: 0.04, delay: 0.04 + i * 0.055, send: 0.3 });
    });
    if (lift > 0) {
      this.noise({ dur: 0.3, gain: 0.07, type: 'highpass', freq: 3200, delay: 0.12, send: 0.4 });
      this.tone({ freq: 1046.5 * Math.pow(2, lift / 12), endFreq: 1568, type: 'triangle', dur: 0.34, gain: 0.09, delay: 0.2, send: 0.5 });
    }
  }

  ready(): void {
    this.tone({ freq: 440, endFreq: 660, type: 'triangle', dur: 0.16, gain: 0.1, send: 0.3 });
    this.tone({ freq: 660, endFreq: 880, type: 'triangle', dur: 0.22, gain: 0.09, delay: 0.11, send: 0.35 });
    this.noise({ dur: 0.3, gain: 0.05, type: 'highpass', freq: 2400, endFreq: 5200, delay: 0.05 });
  }

  death(): void {
    this.tone({ freq: 220, endFreq: 46, type: 'sawtooth', dur: 0.7, gain: 0.28, filterType: 'lowpass', filterFreq: 900, filterEnd: 160, send: 0.3 });
    this.tone({ freq: 82, endFreq: 32, type: 'sine', dur: 0.7, gain: 0.36 });
    this.noise({ dur: 0.5, gain: 0.22, type: 'lowpass', freq: 1200, endFreq: 140, send: 0.35 });
  }

  dummySpawn(): void {
    this.tone({ freq: 520, endFreq: 780, type: 'sine', dur: 0.26, gain: 0.045, send: 0.35 });
    this.tone({ freq: 780, endFreq: 1040, type: 'sine', dur: 0.2, gain: 0.03, delay: 0.06, send: 0.35 });
  }
}
