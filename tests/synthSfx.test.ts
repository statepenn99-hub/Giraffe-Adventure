import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeNormalizedGain,
  CUSTOM_CLIP_URLS,
  SynthSfx,
} from '../src/audio/synthSfx.ts';
import { assetUrl } from '../src/config/assetUrl.ts';

interface MockSourceNode {
  buffer: AudioBuffer | null;
  onended: (() => void) | null;
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

interface MockGainNode {
  gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
}

function makeFakeAudioBuffer(peakValue: number): AudioBuffer {
  const samples = new Float32Array([0, peakValue * 0.5, -peakValue, 0]);
  return {
    numberOfChannels: 1,
    getChannelData: () => samples,
  } as unknown as AudioBuffer;
}

describe('computeNormalizedGain', () => {
  it('boosts quiet clips toward target peak without exceeding maxGain', () => {
    const quietBuffer = makeFakeAudioBuffer(0.088);
    expect(computeNormalizedGain(quietBuffer, 0.45, 6.0)).toBeCloseTo(
      0.45 / 0.088,
      3,
    );

    const veryQuietBuffer = makeFakeAudioBuffer(0.01);
    expect(computeNormalizedGain(veryQuietBuffer, 0.45, 6.0)).toBe(6.0);
  });

  it('attenuates loud clips and returns 1 for silent buffers', () => {
    const loudBuffer = makeFakeAudioBuffer(0.9);
    expect(computeNormalizedGain(loudBuffer, 0.45, 6.0)).toBeCloseTo(0.5, 3);

    const silentBuffer = makeFakeAudioBuffer(0);
    expect(computeNormalizedGain(silentBuffer, 0.45, 6.0)).toBe(1);
  });
});

describe('SynthSfx custom Dr. Claw clips', () => {
  let currentTime = 1;
  let sources: MockSourceNode[] = [];
  let gains: MockGainNode[] = [];
  let fetchMock: ReturnType<typeof vi.fn>;
  let decodeAudioDataMock: ReturnType<typeof vi.fn>;

  const neutralBuffer = makeFakeAudioBuffer(0.158);
  const angryBuffer = makeFakeAudioBuffer(0.088);
  const odieBarkBuffer = makeFakeAudioBuffer(0.97);
  const ceciliaSaveMeBuffer = makeFakeAudioBuffer(0.32);
  const ceciliaLeaveLivLivBuffer = makeFakeAudioBuffer(0.28);
  const ceciliaYayWonBuffer = makeFakeAudioBuffer(0.35);

  beforeEach(() => {
    currentTime = 1;
    sources = [];
    gains = [];

    decodeAudioDataMock = vi.fn(async (raw: ArrayBuffer) => {
      const marker = new Uint8Array(raw)[0];
      if (marker === 1) return neutralBuffer;
      if (marker === 2) return angryBuffer;
      if (marker === 4) return ceciliaSaveMeBuffer;
      if (marker === 5) return ceciliaLeaveLivLivBuffer;
      if (marker === 6) return ceciliaYayWonBuffer;
      return odieBarkBuffer;
    });

    class FakeAudioContext {
      public state: AudioContextState = 'running';
      public destination = {};
      public sampleRate = 48000;

      public get currentTime(): number {
        return currentTime;
      }

      public resume = vi.fn(async () => undefined);
      public decodeAudioData = decodeAudioDataMock;

      public createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }

      public createBiquadFilter() {
        return {
          type: 'bandpass',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
        };
      }

      public createBuffer(_ch: number, len: number) {
        const arr = new Float32Array(len);
        return { getChannelData: () => arr };
      }

      public createBufferSource(): MockSourceNode {
        const node: MockSourceNode = {
          buffer: null,
          onended: null,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        };
        sources.push(node);
        return node;
      }

      public createGain(): MockGainNode {
        const node: MockGainNode = {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        };
        gains.push(node);
        return node;
      }
    }

    fetchMock = vi.fn(async (url: string) => {
      let byte = 3;
      if (url === CUSTOM_CLIP_URLS.dr_claw_neutral_meow) byte = 1;
      else if (url === CUSTOM_CLIP_URLS.dr_claw_angry_meow) byte = 2;
      else if (url === CUSTOM_CLIP_URLS.cecilia_save_me) byte = 4;
      else if (url === CUSTOM_CLIP_URLS.cecilia_leave_livliv) byte = 5;
      else if (url === CUSTOM_CLIP_URLS.cecilia_yay_we_won) byte = 6;
      const bytes = new Uint8Array([byte]);
      return {
        ok: true,
        arrayBuffer: async () => bytes.buffer,
      };
    });

    vi.stubGlobal('window', { AudioContext: FakeAudioContext });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preloads all boss audio clips once and plays them with normalized gain', async () => {
    const sfx = new SynthSfx();
    sfx.preloadCustomClips();
    sfx.preloadCustomClips();

    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/neutral_meow.m4a'));
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/angry_meow.m4a'));
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/odie-bark.m4a'));
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/save-me-giraffe.m4a'));
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/leave-liv-liv-alone.m4a'));
    expect(fetchMock).toHaveBeenCalledWith(assetUrl('assets/sounds/yay-we-won.m4a'));

    sfx.playDrClawNeutralMeow();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(1);
    });
    expect(sources[0].buffer).toBe(neutralBuffer);
    expect(sources[0].start).toHaveBeenCalledWith(1);
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.45 / 0.158, 3),
      1,
    );

    currentTime = 2;
    sfx.playDrClawAngryMeow();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(2);
    });
    expect(sources[1].buffer).toBe(angryBuffer);
    expect(sources[0].stop).toHaveBeenCalledTimes(1);
    expect(gains[1].gain.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.45 / 0.088, 3),
      2,
    );

    currentTime = 3;
    sfx.playSonicBark();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(3);
    });
    expect(sources[2].buffer).toBe(odieBarkBuffer);
    expect(sources[1].stop).toHaveBeenCalledTimes(1);
    expect(gains[2].gain.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.45 / 0.97, 3),
      3,
    );
  });

  it('throttles rapid damage meows but lets forced defeat meow play immediately', async () => {
    const sfx = new SynthSfx();
    sfx.playDrClawAngryMeow();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(1);
    });

    // Rapid second hit within cooldown (0.1s later) is ignored
    currentTime = 1.1;
    sfx.playDrClawAngryMeow();
    await Promise.resolve();
    expect(sources).toHaveLength(1);

    // Forced defeat meow interrupts and plays immediately
    sfx.playDrClawAngryMeow({ force: true });
    expect(sources).toHaveLength(2);
    expect(sources[0].stop).toHaveBeenCalledTimes(1);
    expect(sources[1].buffer).toBe(angryBuffer);
  });

  it('respects mute state and stops an active meow when muted', async () => {
    const sfx = new SynthSfx();
    sfx.playDrClawNeutralMeow();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(1);
    });

    sfx.setMuted(true);
    expect(sources[0].stop).toHaveBeenCalledTimes(1);

    currentTime = 5;
    sfx.playDrClawAngryMeow({ force: true });
    await Promise.resolve();
    expect(sources).toHaveLength(1);
  });

  it('fails gracefully if fetch rejects and falls back to synth for Sonic Bark', async () => {
    fetchMock.mockRejectedValue(new Error('network error'));
    const sfx = new SynthSfx();
    expect(() => sfx.playDrClawNeutralMeow()).not.toThrow();
    await Promise.resolve();
    expect(sources).toHaveLength(0);

    sfx.playSonicBark();
    await vi.waitFor(() => {
      // Fallback synth creates a noiseBurst buffer source + oscillators
      expect(sources).toHaveLength(1);
    });
  });

  it('plays all three Cecilia voice clips on their own voice channel without interrupting boss voices', async () => {
    const sfx = new SynthSfx();
    sfx.playCeciliaSaveMe();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(1);
    });
    expect(sources[0].buffer).toBe(ceciliaSaveMeBuffer);

    sfx.playCeciliaLeaveLivLivAlone();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(2);
    });
    expect(sources[0].stop).toHaveBeenCalledTimes(1);
    expect(sources[1].buffer).toBe(ceciliaLeaveLivLivBuffer);

    sfx.playCeciliaYayWeWon();
    await vi.waitFor(() => {
      expect(sources).toHaveLength(3);
    });
    expect(sources[1].stop).toHaveBeenCalledTimes(1);
    expect(sources[2].buffer).toBe(ceciliaYayWonBuffer);
  });
});
