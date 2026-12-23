import type { CompanionId } from '../types/game.ts';

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export class SynthSfx {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastBounceTime = 0;
  private lastThudTime = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playLaunch(companion: CompanionId): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    if (companion === 'stinky') {
      this.tone(ctx, 'triangle', 150, 340, now, 0.14, 0.16);
      this.tone(ctx, 'sine', 340, 180, now + 0.11, 0.14, 0.12);
    } else if (companion === 'livliv') {
      this.tone(ctx, 'sine', 260, 720, now, 0.12, 0.15);
      this.tone(ctx, 'triangle', 520, 920, now + 0.05, 0.11, 0.12);
    } else {
      this.tone(ctx, 'sine', 220, 580, now, 0.13, 0.16);
      this.tone(ctx, 'triangle', 460, 740, now + 0.04, 0.09, 0.1);
    }
  }

  public playBounce(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    if (now - this.lastBounceTime < 0.035) {
      return;
    }
    this.lastBounceTime = now;
    this.tone(ctx, 'sine', 300, 540, now, 0.06, 0.12);
    this.tone(ctx, 'sine', 540, 360, now + 0.05, 0.07, 0.09);
  }

  public playThud(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    if (now - this.lastThudTime < 0.035) {
      return;
    }
    this.lastThudTime = now;
    this.tone(ctx, 'triangle', 135, 50, now, 0.12, 0.16);
  }

  public playShatter(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.noiseBurst(ctx, now, 0.16, 1800, 0.16);
    this.tone(ctx, 'sine', 1420, 920, now, 0.09, 0.09);
    this.tone(ctx, 'triangle', 1920, 1280, now + 0.03, 0.11, 0.08);
  }

  public playElectricShock(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.noiseBurst(ctx, now, 0.24, 2400, 0.14);
    this.tone(ctx, 'sawtooth', 920, 260, now, 0.08, 0.1);
    this.tone(ctx, 'sawtooth', 1140, 320, now + 0.08, 0.09, 0.1);
    this.tone(ctx, 'square', 680, 190, now + 0.16, 0.1, 0.08);
  }

  public playSuperStink(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'sawtooth', 180, 560, now, 0.22, 0.12);
    this.tone(ctx, 'triangle', 260, 720, now + 0.08, 0.24, 0.13);
    this.tone(ctx, 'sine', 520, 880, now + 0.22, 0.18, 0.12);
  }

  public playCounterMove(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'square', 460, 150, now, 0.1, 0.12);
    this.tone(ctx, 'triangle', 320, 620, now + 0.07, 0.11, 0.13);
  }

  public playHairball(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'sawtooth', 240, 95, now, 0.18, 0.11);
    this.noiseBurst(ctx, now + 0.03, 0.12, 700, 0.08);
  }

  public playHammerSpin(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'triangle', 175, 485, now, 0.14, 0.12);
    this.tone(ctx, 'sine', 240, 560, now + 0.02, 0.11, 0.07);
    this.noiseBurst(ctx, now, 0.13, 980, 0.07);
  }

  public playPawSwipe(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.noiseBurst(ctx, now, 0.09, 2600, 0.15);
    this.tone(ctx, 'sawtooth', 880, 250, now, 0.08, 0.1);
  }

  public playHairballCough(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'sawtooth', 170, 86, now, 0.13, 0.11);
    this.noiseBurst(ctx, now + 0.01, 0.11, 520, 0.1);
    this.tone(ctx, 'triangle', 122, 72, now + 0.06, 0.11, 0.09);
  }

  public playDiaperPull(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Funny stretchy rubber-snap pop!
    this.tone(ctx, 'sine', 190, 520, now, 0.16, 0.13);
    this.tone(ctx, 'triangle', 620, 300, now + 0.14, 0.07, 0.15);
    this.noiseBurst(ctx, now + 0.14, 0.045, 1600, 0.1);
  }

  public playDiaperSplat(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Big comic splat + bass boom + fizzy noise burst!
    this.tone(ctx, 'sine', 130, 42, now, 0.24, 0.2);
    this.tone(ctx, 'sawtooth', 240, 70, now + 0.02, 0.18, 0.12);
    this.noiseBurst(ctx, now, 0.22, 1100, 0.18);
    this.noiseBurst(ctx, now + 0.06, 0.18, 2200, 0.1);
  }

  public playSonicBark(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Punchy double-tone dog "WOOF!" + ringing sonic wave!
    this.tone(ctx, 'sawtooth', 260, 125, now, 0.11, 0.15);
    this.tone(ctx, 'sawtooth', 310, 140, now + 0.09, 0.14, 0.16);
    this.noiseBurst(ctx, now, 0.14, 920, 0.12);
    this.tone(ctx, 'sine', 760, 480, now + 0.08, 0.22, 0.1);
  }

  public playOdieShake(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Rapid growly shake-wobble burst!
    for (let i = 0; i < 4; i += 1) {
      const start = now + i * 0.055;
      this.tone(ctx, 'sawtooth', 145 + (i % 2) * 35, 95, start, 0.05, 0.11);
      this.noiseBurst(ctx, start, 0.045, 680, 0.09);
    }
  }

  public playPowerUp(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.tone(ctx, 'triangle', freq, freq * 1.03, now + idx * 0.06, 0.11, 0.12);
    });
  }

  public playVictory(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.1;
      const dur = idx === notes.length - 1 ? 0.36 : 0.14;
      this.tone(ctx, 'triangle', freq, freq, start, dur, 0.14);
    });
  }

  public playDefeat(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [392.0, 369.99, 349.23, 311.13];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.13;
      const dur = idx === notes.length - 1 ? 0.38 : 0.14;
      this.tone(ctx, 'sawtooth', freq, freq * 0.96, start, dur, 0.09);
    });
  }

  private getContext(): AudioContext | null {
    if (this.muted) {
      return null;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }
      try {
        this.ctx = new AudioCtor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay restriction before user gesture; safely ignore.
      });
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    durationSec: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + durationSec);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.015, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.01);
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    filterFreq: number,
    peakGain: number,
  ): void {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + durationSec + 0.01);
  }
}
