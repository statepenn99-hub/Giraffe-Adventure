import { assetUrl } from '../config/assetUrl.ts';
import type { CompanionId } from '../types/game.ts';

type WebkitAudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export type CustomClipId =
  | 'dr_claw_neutral_meow'
  | 'dr_claw_angry_meow'
  | 'odie_bark'
  | 'cecilia_save_me'
  | 'cecilia_leave_livliv'
  | 'cecilia_yay_we_won';

export const CUSTOM_CLIP_URLS: Record<CustomClipId, string> = {
  dr_claw_neutral_meow: assetUrl('assets/sounds/neutral_meow.m4a'),
  dr_claw_angry_meow: assetUrl('assets/sounds/angry_meow.m4a'),
  odie_bark: assetUrl('assets/sounds/odie-bark.m4a'),
  cecilia_save_me: assetUrl('assets/sounds/save-me-giraffe.m4a'),
  cecilia_leave_livliv: assetUrl('assets/sounds/leave-liv-liv-alone.m4a'),
  cecilia_yay_we_won: assetUrl('assets/sounds/yay-we-won.m4a'),
};

const CUSTOM_CLIP_TARGET_PEAK = 0.45;
const CUSTOM_CLIP_MAX_GAIN = 6.0;
const DR_CLAW_VOICE_COOLDOWN_SEC = 0.35;
const DR_CLAW_NEUTRAL_COOLDOWN_SEC = 0.25;

/**
 * Computes a linear gain multiplier that normalizes an AudioBuffer's peak
 * amplitude to `targetPeak` without exceeding `maxGain`.
 */
export function computeNormalizedGain(
  buffer: AudioBuffer,
  targetPeak = CUSTOM_CLIP_TARGET_PEAK,
  maxGain = CUSTOM_CLIP_MAX_GAIN,
): number {
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 1) {
      const abs = Math.abs(data[i]);
      if (abs > peak) {
        peak = abs;
      }
    }
  }
  if (peak <= 0.0001) {
    return 1;
  }
  return Math.min(maxGain, targetPeak / peak);
}

export class SynthSfx {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastBounceTime = 0;
  private lastThudTime = 0;

  private rawClipPromises = new Map<CustomClipId, Promise<ArrayBuffer | null>>();
  private decodedClips = new Map<CustomClipId, AudioBuffer>();
  private decodedClipGains = new Map<CustomClipId, number>();
  private decodingPromises = new Map<CustomClipId, Promise<AudioBuffer | null>>();
  private activeBossVoice: AudioBufferSourceNode | null = null;
  private lastBossVoiceTime = -Infinity;
  private bossVoiceSeq = 0;
  private activeCeciliaVoice: AudioBufferSourceNode | null = null;
  private ceciliaVoiceSeq = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopBossVoice();
      this.stopCeciliaVoice();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public preloadCustomClips(): void {
    (Object.keys(CUSTOM_CLIP_URLS) as CustomClipId[]).forEach((clipId) => {
      void this.fetchRawClip(clipId);
    });
  }

  public playDrClawNeutralMeow(): void {
    this.playBossVoiceClip('dr_claw_neutral_meow', {
      cooldownSec: DR_CLAW_NEUTRAL_COOLDOWN_SEC,
      force: false,
    });
  }

  public playDrClawAngryMeow(options?: { force?: boolean }): void {
    this.playBossVoiceClip('dr_claw_angry_meow', {
      cooldownSec: DR_CLAW_VOICE_COOLDOWN_SEC,
      force: options?.force ?? false,
    });
  }

  public playCeciliaSaveMe(): void {
    this.playCeciliaVoiceClip('cecilia_save_me');
  }

  public playCeciliaLeaveLivLivAlone(): void {
    this.playCeciliaVoiceClip('cecilia_leave_livliv');
  }

  public playCeciliaYayWeWon(): void {
    this.playCeciliaVoiceClip('cecilia_yay_we_won');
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

  public playBlowoutFart(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Hilarious raspy brassy cartoon raspberry fart blast + supersonic diaper pop!
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.34);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.56);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfo.frequency.linearRampToValueAtTime(17, now + 0.54);
    lfoGain.gain.setValueAtTime(26, now);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26, now + 0.03);
    gain.gain.setValueAtTime(0.24, now + 0.36);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.6);
    lfo.stop(now + 0.6);

    // Sputtery puff + diaper rocket POP!
    this.noiseBurst(ctx, now, 0.38, 480, 0.18);
    this.tone(ctx, 'sine', 280, 920, now + 0.22, 0.14, 0.15);
  }

  public playSonicBark(): void {
    this.playBossVoiceClip('odie_bark', {
      cooldownSec: 0,
      force: true,
      fallback: (ctx) => {
        const now = ctx.currentTime;
        // Fallback punchy double-tone dog "WOOF!" + ringing sonic wave
        this.tone(ctx, 'sawtooth', 260, 125, now, 0.11, 0.15);
        this.tone(ctx, 'sawtooth', 310, 140, now + 0.09, 0.14, 0.16);
        this.noiseBurst(ctx, now, 0.14, 920, 0.12);
        this.tone(ctx, 'sine', 760, 480, now + 0.08, 0.22, 0.1);
      },
    });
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

  public playOogiPincushion(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Sharp prickly bristle burst + bubbly poison sizzle
    this.noiseBurst(ctx, now, 0.12, 3000, 0.14);
    this.tone(ctx, 'sawtooth', 780, 320, now, 0.1, 0.12);
    this.tone(ctx, 'triangle', 460, 210, now + 0.07, 0.14, 0.11);
  }

  public playOogiEyeWave(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Spooky whimsical wavy hypnosis gravity pulse!
    this.tone(ctx, 'sine', 420, 690, now, 0.14, 0.13);
    this.tone(ctx, 'sine', 690, 360, now + 0.13, 0.15, 0.13);
    this.tone(ctx, 'triangle', 540, 820, now + 0.24, 0.16, 0.1);
  }

  public playEyesReturned(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    this.tone(ctx, 'sine', 480, 960, now, 0.12, 0.13);
    this.tone(ctx, 'triangle', 720, 1280, now + 0.09, 0.14, 0.12);
  }

  public playOogiWaggle(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Playful rubbery boing-waggle while Pink Oogi hovers mid-air
    this.tone(ctx, 'sine', 260, 440, now, 0.09, 0.1);
    this.tone(ctx, 'sine', 440, 290, now + 0.09, 0.09, 0.1);
  }

  public playOogiBellyFlop(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Giant booming cartoon belly-flop splat!
    this.tone(ctx, 'sine', 160, 38, now, 0.3, 0.22);
    this.tone(ctx, 'triangle', 220, 58, now + 0.02, 0.24, 0.16);
    this.noiseBurst(ctx, now, 0.25, 950, 0.18);
  }

  public playCatFoodBurp(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const duration = 0.96;

    // LOUD rumbling cartoon vocal-formant BELCH ("BUUURRRRAAAAP-urp!")
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.58, now + 0.045);
    masterGain.gain.setValueAtTime(0.62, now + 0.24);
    masterGain.gain.linearRampToValueAtTime(0.48, now + 0.66);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    masterGain.connect(ctx.destination);

    // Primary guttural vocal-cord pulse
    const voice = ctx.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(76, now);
    voice.frequency.linearRampToValueAtTime(108, now + 0.14);
    voice.frequency.exponentialRampToValueAtTime(56, now + 0.62);
    voice.frequency.exponentialRampToValueAtTime(42, now + duration);

    // Deep chest sub-growl
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.setValueAtTime(42, now);
    sub.frequency.linearRampToValueAtTime(54, now + 0.16);
    sub.frequency.exponentialRampToValueAtTime(30, now + duration);

    // Heavy wet throat-flutter LFO modulating both pitch & amplitude
    const flutterLfo = ctx.createOscillator();
    const pitchMod = ctx.createGain();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.setValueAtTime(21, now);
    flutterLfo.frequency.linearRampToValueAtTime(12, now + duration);
    pitchMod.gain.setValueAtTime(26, now);
    flutterLfo.connect(pitchMod);
    pitchMod.connect(voice.frequency);

    // Dual throat + open-mouth formant bandpass filters for unmistakable belch timbre
    const formantLow = ctx.createBiquadFilter();
    formantLow.type = 'bandpass';
    formantLow.frequency.setValueAtTime(290, now);
    formantLow.frequency.linearRampToValueAtTime(220, now + duration);
    formantLow.Q.setValueAtTime(2.4, now);

    const formantMouth = ctx.createBiquadFilter();
    formantMouth.type = 'bandpass';
    formantMouth.frequency.setValueAtTime(860, now);
    formantMouth.frequency.exponentialRampToValueAtTime(480, now + duration);
    formantMouth.Q.setValueAtTime(3.2, now);

    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.9, now);
    const mouthGain = ctx.createGain();
    mouthGain.gain.setValueAtTime(0.75, now);

    voice.connect(formantLow);
    sub.connect(formantLow);
    voice.connect(formantMouth);
    formantLow.connect(lowGain);
    formantMouth.connect(mouthGain);
    lowGain.connect(masterGain);
    mouthGain.connect(masterGain);

    voice.start(now);
    sub.start(now);
    flutterLfo.start(now);
    voice.stop(now + duration + 0.02);
    sub.stop(now + duration + 0.02);
    flutterLfo.stop(now + duration + 0.02);

    // Wet bubbly throat air rush + comic final "urp!" hiccup pop
    this.noiseBurst(ctx, now + 0.02, 0.72, 640, 0.28);
    this.tone(ctx, 'sawtooth', 95, 165, now + 0.78, 0.11, 0.22);
  }

  public playBraSlingshot(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Elastic stretch + snappy TWANG!
    this.tone(ctx, 'triangle', 180, 520, now, 0.14, 0.14);
    this.tone(ctx, 'sawtooth', 580, 190, now + 0.12, 0.18, 0.15);
    this.noiseBurst(ctx, now + 0.12, 0.1, 1400, 0.1);
  }

  public playSmokePuff(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Soft whooshy cartoon puff cloud
    this.noiseBurst(ctx, now, 0.34, 720, 0.16);
    this.tone(ctx, 'sine', 240, 140, now, 0.24, 0.08);
  }

  public playLitterToss(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i += 1) {
      const t = now + i * 0.07;
      this.tone(ctx, 'triangle', 320 + i * 40, 190, t, 0.08, 0.1);
      this.noiseBurst(ctx, t, 0.06, 1200, 0.08);
    }
  }

  public playCeciliaRescueFanfare(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.095;
      const dur = idx === notes.length - 1 ? 0.55 : 0.14;
      this.tone(ctx, 'triangle', freq, freq * 1.01, start, dur, 0.16);
    });
  }

  public playLevelUp(): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    // Celebratory 5-note permanent level-up fanfare!
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const dur = idx === notes.length - 1 ? 0.36 : 0.12;
      this.tone(ctx, 'triangle', freq, freq * 1.01, start, dur, 0.14);
    });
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
    this.warmDecodedClips(this.ctx);
    return this.ctx;
  }

  private stopBossVoice(): void {
    if (this.activeBossVoice) {
      try {
        this.activeBossVoice.stop();
      } catch {
        // Ignore if source already ended.
      }
      this.activeBossVoice = null;
    }
  }

  private stopCeciliaVoice(): void {
    if (this.activeCeciliaVoice) {
      try {
        this.activeCeciliaVoice.stop();
      } catch {
        // Ignore if source already ended.
      }
      this.activeCeciliaVoice = null;
    }
  }

  private playCeciliaVoiceClip(clipId: CustomClipId): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const seq = ++this.ceciliaVoiceSeq;
    const cached = this.decodedClips.get(clipId);
    if (cached) {
      this.startCeciliaVoiceBuffer(ctx, clipId, cached);
      return;
    }
    void this.ensureDecodedClip(ctx, clipId).then((decoded) => {
      if (this.muted || this.ceciliaVoiceSeq !== seq || !decoded) {
        return;
      }
      this.startCeciliaVoiceBuffer(ctx, clipId, decoded);
    });
  }

  private startCeciliaVoiceBuffer(
    ctx: AudioContext,
    clipId: CustomClipId,
    buffer: AudioBuffer,
  ): void {
    this.stopCeciliaVoice();
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    // Keep Cecilia's spoken voice crisp and slightly boosted over SFX
    const baseGain = this.decodedClipGains.get(clipId) ?? 1;
    const level = Math.min(CUSTOM_CLIP_MAX_GAIN, baseGain * 1.35);
    gain.gain.setValueAtTime(level, ctx.currentTime);

    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      if (this.activeCeciliaVoice === source) {
        this.activeCeciliaVoice = null;
      }
    };
    this.activeCeciliaVoice = source;
    source.start(ctx.currentTime);
  }

  private fetchRawClip(clipId: CustomClipId): Promise<ArrayBuffer | null> {
    const existing = this.rawClipPromises.get(clipId);
    if (existing) {
      return existing;
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve(null);
    }
    const url = CUSTOM_CLIP_URLS[clipId];
    const promise = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    this.rawClipPromises.set(clipId, promise);
    return promise;
  }

  private warmDecodedClips(ctx: AudioContext): void {
    (Object.keys(CUSTOM_CLIP_URLS) as CustomClipId[]).forEach((clipId) => {
      if (!this.decodedClips.has(clipId) && !this.decodingPromises.has(clipId)) {
        void this.ensureDecodedClip(ctx, clipId);
      }
    });
  }

  private ensureDecodedClip(
    ctx: AudioContext,
    clipId: CustomClipId,
  ): Promise<AudioBuffer | null> {
    const cached = this.decodedClips.get(clipId);
    if (cached) {
      return Promise.resolve(cached);
    }
    const inFlight = this.decodingPromises.get(clipId);
    if (inFlight) {
      return inFlight;
    }

    const promise = this.fetchRawClip(clipId)
      .then(async (raw) => {
        if (!raw) {
          return null;
        }
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.decodedClips.set(clipId, decoded);
        this.decodedClipGains.set(clipId, computeNormalizedGain(decoded));
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.decodingPromises.delete(clipId);
      });

    this.decodingPromises.set(clipId, promise);
    return promise;
  }

  private playBossVoiceClip(
    clipId: CustomClipId,
    options: {
      cooldownSec: number;
      force: boolean;
      fallback?: (ctx: AudioContext) => void;
    },
  ): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    if (!options.force && now - this.lastBossVoiceTime < options.cooldownSec) {
      return;
    }
    this.lastBossVoiceTime = now;
    const seq = ++this.bossVoiceSeq;

    const cached = this.decodedClips.get(clipId);
    if (cached) {
      this.startBossVoiceBuffer(ctx, clipId, cached);
      return;
    }

    void this.ensureDecodedClip(ctx, clipId).then((decoded) => {
      if (this.muted || this.bossVoiceSeq !== seq) {
        return;
      }
      if (!decoded) {
        options.fallback?.(ctx);
        return;
      }
      this.startBossVoiceBuffer(ctx, clipId, decoded);
    });
  }

  private startBossVoiceBuffer(
    ctx: AudioContext,
    clipId: CustomClipId,
    buffer: AudioBuffer,
  ): void {
    this.stopBossVoice();
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    const level = this.decodedClipGains.get(clipId) ?? 1;
    gain.gain.setValueAtTime(level, ctx.currentTime);

    source.connect(gain);
    gain.connect(ctx.destination);
    source.onended = () => {
      if (this.activeBossVoice === source) {
        this.activeBossVoice = null;
      }
    };
    this.activeBossVoice = source;
    source.start(ctx.currentTime);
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
