/** Tiny synthesised soundtrack: engine, rain, and UI/gate tones. No audio files. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  muted = false;
  private volume = 0.55;

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(ctx.destination);

      // Engine: two detuned oscillators through a low-pass.
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineFilter.Q.value = 1.4;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter.connect(this.engineGain).connect(this.master);

      this.oscA = ctx.createOscillator();
      this.oscA.type = 'sawtooth';
      this.oscA.frequency.value = 55;
      this.oscB = ctx.createOscillator();
      this.oscB.type = 'triangle';
      this.oscB.frequency.value = 82.5;
      const bGain = ctx.createGain();
      bGain.gain.value = 0.55;
      this.oscA.connect(this.engineFilter);
      this.oscB.connect(bGain).connect(this.engineFilter);
      this.oscA.start();
      this.oscB.start();

      // Rain: filtered white noise.
      const len = Math.floor(ctx.sampleRate * 2);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1500;
      bp.Q.value = 0.55;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0.04;
      src.connect(bp).connect(this.rainGain).connect(this.master);
      src.start();

      // Wind: the same noise through a low-pass, rising with speed for a rush of air.
      const lpWind = ctx.createBiquadFilter();
      lpWind.type = 'lowpass';
      lpWind.frequency.value = 520;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      src.connect(lpWind).connect(this.windGain).connect(this.master);

      // Police siren: a two-tone wail, silent until a chase is on.
      this.sirenOsc = ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 640;
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'lowpass';
      sirenFilter.frequency.value = 1500;
      sirenFilter.Q.value = 2.5;
      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(sirenFilter).connect(this.sirenGain).connect(this.master);
      this.sirenOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  /** level: 0 = silent, 1 = nearest unit right beside the player. */
  setSiren(level: number) {
    if (!this.ctx || !this.sirenOsc || !this.sirenGain) return;
    const t = this.ctx.currentTime;
    const l = Math.max(0, Math.min(1, level));
    const wail = 0.5 + 0.5 * Math.sin(t * 6.4);
    this.sirenOsc.frequency.setTargetAtTime(520 + wail * 300 + (Math.floor(t * 2.2) % 2) * 90, t, 0.03);
    this.sirenGain.gain.setTargetAtTime(l > 0.01 ? 0.016 + l * 0.05 : 0, t, 0.08);
  }

  update(speed01: number, throttle: number, boosting: boolean) {
    if (!this.ctx || !this.oscA) return;
    const t = this.ctx.currentTime;
    const f = 46 + speed01 * 165 + throttle * 20 + (boosting ? 24 : 0);
    this.oscA.frequency.setTargetAtTime(f, t, 0.06);
    this.oscB?.frequency.setTargetAtTime(f * 1.5, t, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(360 + speed01 * 1500 + (boosting ? 420 : 0), t, 0.08);
    this.engineGain?.gain.setTargetAtTime(0.022 + throttle * 0.05 + (boosting ? 0.035 : 0), t, 0.08);
    this.windGain?.gain.setTargetAtTime(speed01 * speed01 * 0.05 + (boosting ? 0.01 : 0), t, 0.1);
  }

  /** A short, quiet rev spike on each gear change. */
  gearShift(level = 1) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(105, t0);
    o.frequency.exponentialRampToValueAtTime(225, t0 + 0.07);
    o.frequency.exponentialRampToValueAtTime(150, t0 + 0.17);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(680, t0);
    f.Q.value = 1.2;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.042 * Math.max(0, Math.min(1.5, level)), t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
    o.connect(f).connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + 0.23);
  }

  quietEngine() {
    if (!this.ctx || !this.engineGain) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    this.windGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    this.setSiren(0);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  private tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime + start);
    g.gain.setValueAtTime(0, ctx.currentTime + start);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    o.connect(g).connect(this.master);
    o.start(ctx.currentTime + start);
    o.stop(ctx.currentTime + start + dur + 0.05);
  }

  chime(kind: 'gate' | 'finish' | 'fail' | 'start') {
    if (kind === 'gate') {
      this.tone(880, 0, 0.18, 'triangle', 0.16);
      this.tone(1320, 0.07, 0.24, 'sine', 0.13);
    } else if (kind === 'finish') {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.09, 0.38, 'triangle', 0.15));
    } else if (kind === 'fail') {
      this.tone(220, 0, 0.35, 'sawtooth', 0.09);
      this.tone(165, 0.16, 0.45, 'triangle', 0.13);
    } else {
      this.tone(330, 0, 0.14, 'triangle', 0.12);
      this.tone(660, 0.08, 0.2, 'sine', 0.1);
    }
  }
}
