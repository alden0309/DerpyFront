// DTD: the game's sounds, made on the fly with WebAudio (no sound files):
// gunshots, punches, crashes, a horn, sirens, and an engine whose note
// follows the revs. Quiet with distance; nothing until the first click
// (browsers won't play sound before it).

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private engine: {
    osc: OscillatorNode;
    osc2: OscillatorNode;
    gain: GainNode;
    filter: BiquadFilterNode;
  } | null = null;
  private siren: {
    osc: OscillatorNode;
    gain: GainNode;
    lfo: OscillatorNode;
  } | null = null;
  private horn: {
    osc: OscillatorNode;
    osc2: OscillatorNode;
    gain: GainNode;
  } | null = null;
  volume = 0.7;

  /** Starts the sound once the player has clicked (or pressed a key). */
  wake(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  private burst(
    dur: number,
    freq: number,
    q: number,
    gain: number,
    type: BiquadFilterType = "lowpass",
  ): void {
    const c = this.ctx;
    if (!c || !this.noise || !this.master || gain < 0.005) return;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  private thump(freq: number, dur: number, gain: number): void {
    const c = this.ctx;
    if (!c || !this.master || gain < 0.005) return;
    const o = c.createOscillator();
    o.type = "sine";
    const t = c.currentTime;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** How loud something `d` metres away is. */
  static falloff(d: number): number {
    return 1 / (1 + (d / 25) ** 2);
  }

  gunshot(weapon: number, dist = 0): void {
    const k = Audio.falloff(dist);
    if (weapon === 4) {
      this.burst(0.35, 1400, 0.7, 0.9 * k);
      this.thump(90, 0.25, 0.8 * k);
    } else if (weapon === 3) {
      this.burst(0.09, 2600, 0.8, 0.5 * k);
      this.thump(140, 0.08, 0.4 * k);
    } else if (weapon === 5) {
      this.burst(0.25, 5000, 4, 0.25 * k, "bandpass");
    } else {
      this.burst(0.16, 2200, 0.8, 0.7 * k);
      this.thump(120, 0.14, 0.6 * k);
    }
  }

  punch(dist = 0): void {
    const k = Audio.falloff(dist);
    this.thump(70, 0.12, 0.7 * k);
    this.burst(0.06, 900, 1, 0.3 * k);
  }

  crash(strength: number, dist = 0): void {
    const k = Audio.falloff(dist) * Math.min(1, strength / 20);
    this.burst(0.5, 700, 0.6, 0.9 * k);
    this.thump(60, 0.3, 0.7 * k);
  }

  /** The player's engine: on while driving, its note from the revs (0..1). */
  setEngine(on: boolean, revs: number, cart = false): void {
    const c = this.ctx;
    if (!c || !this.master) return;
    if (!on) {
      if (this.engine) {
        this.engine.gain.gain.setTargetAtTime(0, c.currentTime, 0.1);
      }
      return;
    }
    if (!this.engine) {
      const osc = c.createOscillator();
      const osc2 = c.createOscillator();
      osc.type = "sawtooth";
      osc2.type = "square";
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 2;
      const gain = c.createGain();
      gain.gain.value = 0;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain).connect(this.master);
      osc.start();
      osc2.start();
      this.engine = { osc, osc2, gain, filter };
    }
    const e = this.engine;
    const t = c.currentTime;
    const base = cart ? 120 : 42;
    e.osc.frequency.setTargetAtTime(base + revs * (cart ? 160 : 120), t, 0.05);
    e.osc2.frequency.setTargetAtTime(
      (base + revs * (cart ? 160 : 120)) * 0.502,
      t,
      0.05,
    );
    e.filter.frequency.setTargetAtTime(300 + revs * 1400, t, 0.05);
    e.gain.gain.setTargetAtTime(cart ? 0.05 : 0.09 + revs * 0.05, t, 0.08);
  }

  setHorn(on: boolean): void {
    const c = this.ctx;
    if (!c || !this.master) return;
    if (!this.horn) {
      const osc = c.createOscillator();
      const osc2 = c.createOscillator();
      osc.type = "square";
      osc2.type = "square";
      osc.frequency.value = 415;
      osc2.frequency.value = 523;
      const gain = c.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(this.master);
      osc.start();
      osc2.start();
      this.horn = { osc, osc2, gain };
    }
    this.horn.gain.gain.setTargetAtTime(on ? 0.07 : 0, c.currentTime, 0.02);
  }

  /** The police siren, as loud as the nearest cruiser. */
  setSiren(level: number): void {
    const c = this.ctx;
    if (!c || !this.master) return;
    if (!this.siren) {
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 900;
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.9;
      const depth = c.createGain();
      depth.gain.value = 320;
      lfo.connect(depth).connect(osc.frequency);
      const gain = c.createGain();
      gain.gain.value = 0;
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 2400;
      osc.connect(f).connect(gain).connect(this.master);
      osc.start();
      lfo.start();
      this.siren = { osc, gain, lfo };
    }
    this.siren.gain.gain.setTargetAtTime(
      Math.min(0.08, level * 0.08),
      c.currentTime,
      0.1,
    );
  }

  dispose(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
