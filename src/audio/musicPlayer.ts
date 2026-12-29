import { assetUrl } from '../config/assetUrl.ts';
import type { RoomTheme } from '../types/game.ts';

export interface LevelMusicTrack {
  theme: RoomTheme;
  levelLabel: string;
  title: string;
  artist: string;
  source: string;
  license: string;
  licenseUrl: string;
  url: string;
}

export const LEVEL_MUSIC_TRACKS: Record<RoomTheme, LevelMusicTrack> = {
  bedroom: {
    theme: 'bedroom',
    levelLabel: 'Level 1',
    title: "Sergio's Magic Dustbin",
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'Creative Commons: By Attribution 4.0 License',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    url: assetUrl('assets/music/sergios-magic-dustbin.mp3'),
  },
  kitchen: {
    theme: 'kitchen',
    levelLabel: 'Level 2',
    title: 'Goblin Tinker Soldier Spy',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'Creative Commons: By Attribution 4.0 License',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    url: assetUrl('assets/music/goblin-tinker-soldier-spy.mp3'),
  },
  family_room: {
    theme: 'family_room',
    levelLabel: 'Level 3',
    title: 'DarxieLand',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'Creative Commons: By Attribution 4.0 License',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    url: assetUrl('assets/music/darxieland.mp3'),
  },
  dining_room: {
    theme: 'dining_room',
    levelLabel: 'Level 4',
    title: 'Farting Around',
    artist: 'Kevin MacLeod',
    source: 'incompetech.com',
    license: 'Creative Commons: By Attribution 4.0 License',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    url: assetUrl('assets/music/farting-around.mp3'),
  },
};

export const ALL_MUSIC_ATTRIBUTIONS: readonly LevelMusicTrack[] = [
  LEVEL_MUSIC_TRACKS.bedroom,
  LEVEL_MUSIC_TRACKS.kitchen,
  LEVEL_MUSIC_TRACKS.family_room,
  LEVEL_MUSIC_TRACKS.dining_room,
];

export function getMusicTrackForTheme(theme: RoomTheme): LevelMusicTrack {
  return LEVEL_MUSIC_TRACKS[theme] ?? LEVEL_MUSIC_TRACKS.bedroom;
}

/**
 * Looping per-level background music player with graceful browser autoplay unlock.
 */
export class MusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentTheme: RoomTheme | null = null;
  private muted = false;
  private volume = 0.24;
  private unlockBound = false;

  public constructor() {
    if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      this.audio = new Audio();
      this.audio.loop = true;
      this.audio.preload = 'auto';
      this.audio.volume = this.volume;
    }
  }

  public setRoomTheme(theme: RoomTheme): void {
    if (this.currentTheme === theme && this.audio) {
      if (!this.muted && this.audio.paused) {
        this.tryPlay();
      }
      return;
    }

    this.currentTheme = theme;
    if (!this.audio) {
      return;
    }

    const track = getMusicTrackForTheme(theme);
    this.audio.pause();
    this.audio.src = track.url;
    this.audio.currentTime = 0;
    this.audio.volume = this.muted ? 0 : this.volume;

    if (!this.muted) {
      this.tryPlay();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.audio) {
      return;
    }
    if (muted) {
      this.audio.pause();
    } else if (this.currentTheme) {
      this.audio.volume = this.volume;
      this.tryPlay();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.audio && !this.muted) {
      this.audio.volume = this.volume;
    }
  }

  private tryPlay(): void {
    if (!this.audio || this.muted) {
      return;
    }
    const playPromise = this.audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        this.bindAutoplayUnlock();
      });
    }
  }

  private bindAutoplayUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') {
      return;
    }
    this.unlockBound = true;
    window.addEventListener('pointerdown', this.handleUnlock, { once: true, capture: true });
    window.addEventListener('click', this.handleUnlock, { once: true, capture: true });
    window.addEventListener('keydown', this.handleUnlock, { once: true, capture: true });
  }

  private readonly handleUnlock = (): void => {
    this.unlockBound = false;
    window.removeEventListener('pointerdown', this.handleUnlock, true);
    window.removeEventListener('click', this.handleUnlock, true);
    window.removeEventListener('keydown', this.handleUnlock, true);
    if (!this.muted && this.audio && this.currentTheme && this.audio.paused) {
      this.tryPlay();
    }
  };

  public destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleUnlock, true);
      window.removeEventListener('click', this.handleUnlock, true);
      window.removeEventListener('keydown', this.handleUnlock, true);
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
  }
}
