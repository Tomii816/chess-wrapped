// Minimalist Web Audio API acoustic board and glass UI synthesizer

class ChessAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * 0.12);
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playWoodTap(delaySec = 0, intensity = 1, pitchBias = 1) {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime + delaySec;
    const jitter = (0.96 + Math.random() * 0.08) * pitchBias;

    // Crisp filtered noise click (piece wood contact)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1080 * jitter, now);
    filter.Q.setValueAtTime(1.9, now);

    const noiseGain = ctx.createGain();
    const clickVol = Math.max(0.01, 0.14 * intensity);
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(clickVol, now + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.032);

    // Warm damped woody resonance body
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(215 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(92 * jitter, now + 0.045);

    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = "lowpass";
    bodyFilter.frequency.setValueAtTime(520, now);

    const oscGain = ctx.createGain();
    const bodyVol = Math.max(0.01, 0.16 * intensity);
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(bodyVol, now + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(bodyFilter);
    bodyFilter.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playMove() {
    this.playWoodTap(0, 1, 1);
  }

  playCapture() {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;

    this.playWoodTap(0, 1.15, 0.92);
    this.playWoodTap(0.02, 0.85, 1.16);

    // Subtle low wood thump
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playCastle() {
    this.playWoodTap(0, 0.95, 1.0);
    this.playWoodTap(0.095, 0.9, 1.08);
  }

  playCheck() {
    const ctx = this.getContext();
    if (!ctx) return;
    this.playWoodTap(0, 1.05, 1.04);

    // Subtle acoustic harmonic ping
    const now = ctx.currentTime + 0.012;
    const freqs = [660, 990];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now);

      const gain = ctx.createGain();
      const peak = idx === 0 ? 0.055 : 0.025;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    });
  }

  playCorrect() {
    const ctx = this.getContext();
    if (!ctx) return;

    // Airy modern glass chime: C6 + G6 + soft shimmer
    const notes = [
      { freq: 1046.5, delay: 0, peak: 0.085, dur: 0.48 },
      { freq: 1567.98, delay: 0.058, peak: 0.075, dur: 0.56 },
      { freq: 2093.0, delay: 0.068, peak: 0.022, dur: 0.42 },
    ];

    notes.forEach(({ freq, delay, peak, dur }) => {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    });
  }

  playBrilliant() {
    const ctx = this.getContext();
    if (!ctx) return;

    // Luminous modern glass major-9th arpeggio: G5 -> B5 -> D6 -> A6 with airy shimmer
    const notes = [
      { freq: 783.99, delay: 0, peak: 0.058, dur: 0.46 },
      { freq: 987.77, delay: 0.055, peak: 0.064, dur: 0.52 },
      { freq: 1174.66, delay: 0.11, peak: 0.072, dur: 0.62 },
      { freq: 1760.0, delay: 0.165, peak: 0.068, dur: 0.78 },
      { freq: 2349.32, delay: 0.185, peak: 0.022, dur: 0.58 },
    ];

    notes.forEach(({ freq, delay, peak, dur }) => {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    });
  }

  playWrong() {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    // Muted low felt/wood thud
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(240, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.1);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(142, now);
    osc.frequency.exponentialRampToValueAtTime(76, now + 0.13);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playReveal() {
    const ctx = this.getContext();
    if (!ctx) return;

    // Warm frosted chord bloom (C4 - G4 - D5)
    const freqs = [261.63, 392.0, 587.33];
    freqs.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.038;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.04, now + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    });
  }

  playSelect() {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1850, now);
    bp.Q.setValueAtTime(2.4, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.0015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.02);
  }

  playMoveFromFlags(san: string, flags: string) {
    if (san.includes("+") || san.includes("#")) {
      this.playCheck();
      return;
    }
    if (flags.includes("k") || flags.includes("q") || san.startsWith("O-O")) {
      this.playCastle();
      return;
    }
    if (flags.includes("c") || flags.includes("e") || san.includes("x")) {
      this.playCapture();
      return;
    }
    this.playMove();
  }
}

export const chessAudio = new ChessAudioEngine();
