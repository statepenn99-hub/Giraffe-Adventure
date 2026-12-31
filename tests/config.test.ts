import { describe, expect, it } from 'vitest';
import {
  ALL_MUSIC_ATTRIBUTIONS,
  getMusicTrackForTheme,
} from '../src/audio/musicPlayer.ts';
import { assetUrl } from '../src/config/assetUrl.ts';
import { getCutsceneForRoomTheme, LEVEL_CUTSCENES } from '../src/config/cutscenes.ts';
import { isSandboxEnabled } from '../src/config/sandboxMode.ts';
import { GAME_CREDITS_INFO } from '../src/ui/CreditsOverlay.ts';
import {
  createDefaultTuningConfig,
  FLOOR_Y,
  getRoomPreset,
  ROOM_PRESETS,
  RoomPresetSchema,
  RoomPropSchema,
  validateAllPresets,
  WIDE_WORLD_WIDTH,
  WORLD_WIDTH,
} from '../src/config/defaults.ts';
import {
  CONSUMABLE_CATALOG,
  PERSISTENT_UPGRADE_CATALOG,
} from '../src/config/powerUps.ts';
import { generateRandomizedRoomPreset } from '../src/config/roomGenerator.ts';
import type { MaterialType, RoomPresetId } from '../src/types/game.ts';

/** Deterministic PRNG (Mulberry32) for repeatable room generator tests */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return dx < (a.width + b.width) * 0.5 && dy < (a.height + b.height) * 0.5;
}

const ALL_SEVEN_MATERIALS: readonly MaterialType[] = [
  'wood',
  'pillow',
  'rubber',
  'heavy_box',
  'plastic',
  'breakable',
  'lamp',
];

describe('config defaults & Zod schema validation', () => {
  it('validates all room presets cleanly with validateAllPresets()', () => {
    expect(() => validateAllPresets()).not.toThrow();

    const presetIds: RoomPresetId[] = [
      'classic_bedroom',
      'super_stink_arena',
      'chaos_stress_test',
      'kitchen',
      'family_room',
    ];
    for (const id of presetIds) {
      const preset = getRoomPreset(id);
      expect(RoomPresetSchema.parse(preset).id).toBe(id);

      // Every prop inside a preset must have a unique ID
      const ids = preset.props.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('uses balanced default damage values for litter box poo blast and Liv Liv Blowout', () => {
    const tuning = createDefaultTuningConfig();
    expect(tuning.litterBitCount).toBe(12);
    expect(tuning.litterBitDamage).toBe(2);
    expect(tuning.litterBitCount * tuning.litterBitDamage).toBe(24);
    expect(tuning.livLivBlowoutDamageMultiplier).toBe(2.5);
  });

  it('rejects malformed room props via Zod schema', () => {
    expect(() =>
      RoomPropSchema.parse({
        id: '',
        label: 'Bad',
        material: 'wood',
        x: 500,
        y: 400,
        width: 40,
        height: 40,
      }),
    ).toThrow();

    expect(() =>
      RoomPropSchema.parse({
        id: 'oob',
        label: 'Out of Bounds',
        material: 'wood',
        x: WORLD_WIDTH + 50,
        y: FLOOR_Y + 20,
        width: 40,
        height: 40,
      }),
    ).toThrow();

    expect(() =>
      RoomPropSchema.parse({
        id: 'unknown_mat',
        label: 'Mystery',
        material: 'titanium',
        x: 500,
        y: 400,
        width: 40,
        height: 40,
      }),
    ).toThrow();
  });

  it('includes all 7 bedroom material archetypes in classic_bedroom', () => {
    const classic = ROOM_PRESETS.classic_bedroom;
    const presentMaterials = new Set(classic.props.map((prop) => prop.material));

    for (const material of ALL_SEVEN_MATERIALS) {
      expect(presentMaterials.has(material)).toBe(true);
    }
    expect(presentMaterials.size).toBe(7);
  });

  it('populates chaos_stress_test with >= 50 props for stress benchmarking', () => {
    const chaos = ROOM_PRESETS.chaos_stress_test;
    expect(chaos.props.length).toBeGreaterThanOrEqual(50);
  });

  it('configures Stinky with zero static restitution, Pinky + Bouncy Ball with positive linear bounce decay, and Liv Liv faster than both Stinky & Pinky', () => {
    const tuning = createDefaultTuningConfig();

    expect(tuning.stinky.staticRestitution).toBe(0);
    expect(tuning.stinky.bounceDecayFractionOfMax).toBe(0);

    expect(tuning.pinky.restitution).toBeGreaterThan(0.5);
    expect(tuning.pinky.bounceDecayFractionOfMax).toBeGreaterThan(0);

    expect(tuning.materials.rubber.restitution).toBeGreaterThan(0.5);
    expect(tuning.materials.rubber.bounceDecayFractionOfMax).toBeGreaterThan(0);

    expect(tuning.livliv.maxLaunchSpeedPx).toBeGreaterThan(tuning.stinky.maxLaunchSpeedPx);
    expect(tuning.livliv.maxLaunchSpeedPx).toBeGreaterThan(tuning.pinky.maxLaunchSpeedPx);
    expect(tuning.livLivDiaperChargeTurns).toBeGreaterThanOrEqual(1);
    expect(tuning.odieMaxHp).toBeGreaterThan(tuning.drClawMaxHp);
  });

  it('includes all 7 material archetypes and Kitchen theme metadata in ROOM_PRESETS.kitchen', () => {
    const kitchen = ROOM_PRESETS.kitchen;
    expect(kitchen.theme).toBe('kitchen');
    expect(kitchen.bossId).toBe('odie');
    expect(kitchen.hasCeilingFan).toBe(false);
    expect(kitchen.hasLitterBox).toBe(false);
    expect(kitchen.hasBlowingCurtains).toBe(false);
    expect(kitchen.shelves).toEqual([]);
    expect(kitchen.desk.width).toBe(320);
    expect(kitchen.desk.height).toBe(200);
    expect(kitchen.desk.y + kitchen.desk.height * 0.5).toBe(FLOOR_Y);

    const presentMaterials = new Set(kitchen.props.map((prop) => prop.material));
    for (const material of ALL_SEVEN_MATERIALS) {
      expect(presentMaterials.has(material)).toBe(true);
    }
    expect(presentMaterials.size).toBe(7);
  });

  it('configures breakable and lamp materials with shatter thresholds and effects, while solid materials stay unbreakable', () => {
    const tuning = createDefaultTuningConfig();

    expect(tuning.materials.breakable.shatterSpeedThreshold).toBeGreaterThan(0);
    expect(tuning.materials.breakable.shatterEffect).toBe('drop_powerup');

    expect(tuning.materials.lamp.shatterSpeedThreshold).toBeGreaterThan(0);
    expect(tuning.materials.lamp.shatterEffect).toBe('electric_shock');

    for (const unbreakable of ['wood', 'pillow', 'rubber', 'heavy_box', 'plastic'] as const) {
      expect(tuning.materials[unbreakable].shatterSpeedThreshold).toBe(0);
      expect(tuning.materials[unbreakable].shatterEffect).toBe('none');
    }
  });

  it('returns fresh cloned material configs from createDefaultTuningConfig()', () => {
    const a = createDefaultTuningConfig();
    const b = createDefaultTuningConfig();
    a.materials.wood.density = 99;
    expect(b.materials.wood.density).not.toBe(99);
  });

  describe('generateRandomizedRoomPreset', () => {
    const presetIds: RoomPresetId[] = [
      'classic_bedroom',
      'super_stink_arena',
      'chaos_stress_test',
      'kitchen',
      'family_room',
    ];
    const SEED_COUNT = 30;

    it('generates Zod-valid, unique-ID, non-overlapping layouts across 30 deterministic seeds for all 3 presets', () => {
      for (const presetId of presetIds) {
        for (let seed = 1; seed <= SEED_COUNT; seed++) {
          const generated = generateRandomizedRoomPreset(presetId, createSeededRng(seed));

          // Passes Zod validation cleanly
          const parsed = RoomPresetSchema.parse(generated);
          expect(parsed.id).toBe(presetId);

          // Deterministic for identical seed
          const repeated = generateRandomizedRoomPreset(presetId, createSeededRng(seed));
          expect(generated).toEqual(repeated);

          // Unique prop IDs
          const propIds = generated.props.map((p) => p.id);
          expect(new Set(propIds).size).toBe(propIds.length);

          // Zero prop-to-prop bounding-box overlaps on spawn
          for (let i = 0; i < generated.props.length; i++) {
            for (let j = i + 1; j < generated.props.length; j++) {
              const a = generated.props[i];
              const b = generated.props[j];
              expect(
                boxesOverlap(a, b),
                `${presetId} seed=${seed}: prop "${a.id}" overlaps "${b.id}"`,
              ).toBe(false);
            }
          }
        }
      }
    });

    it('always includes ceilingFan, wallSwitch, lamp, bouncy ball, revive breakable, and heal breakable in classic_bedroom', () => {
      for (let seed = 1; seed <= SEED_COUNT; seed++) {
        const room = generateRandomizedRoomPreset('classic_bedroom', createSeededRng(seed));

        expect(room.ceilingFan).toBeDefined();
        expect(room.wallSwitch).toBeDefined();
        expect(room.props.some((p) => p.material === 'lamp')).toBe(true);
        expect(room.props.some((p) => p.material === 'rubber')).toBe(true);
        expect(
          room.props.some((p) => p.material === 'breakable' && p.powerUpDrop === 'revive'),
        ).toBe(true);
        expect(
          room.props.some((p) => p.material === 'breakable' && p.powerUpDrop === 'heal'),
        ).toBe(true);
      }
    });

    it('produces varied prop, fan, and switch positions across different seeds', () => {
      for (const presetId of presetIds) {
        const fanXs = new Set<number>();
        const switchYs = new Set<number>();
        const layoutSignatures = new Set<string>();

        for (let seed = 1; seed <= SEED_COUNT; seed++) {
          const room = generateRandomizedRoomPreset(presetId, createSeededRng(seed));
          expect(room.ceilingFan).toBeDefined();
          expect(room.wallSwitch).toBeDefined();
          fanXs.add(room.ceilingFan!.x);
          switchYs.add(room.wallSwitch!.y);

          const sig = room.props
            .map((p) => `${p.id}:${p.material}@${p.x},${p.y}:${p.powerUpDrop ?? ''}`)
            .join('|');
          layoutSignatures.add(sig);
        }

        expect(fanXs.size).toBeGreaterThan(5);
        expect(switchYs.size).toBeGreaterThan(5);
        expect(layoutSignatures.size).toBeGreaterThan(10);
      }
    });

    it('keeps chaos_stress_test at >= 50 props across all 30 seeds', () => {
      for (let seed = 1; seed <= SEED_COUNT; seed++) {
        const chaos = generateRandomizedRoomPreset('chaos_stress_test', createSeededRng(seed));
        expect(chaos.props.length).toBeGreaterThanOrEqual(50);
      }
    });

    it('includes a Gift Box breakable prop with a valid persistent upgrade or consumable drop in classic_bedroom', () => {
      const validGiftDrops = new Set<string>([
        ...PERSISTENT_UPGRADE_CATALOG.map((u) => u.id),
        ...CONSUMABLE_CATALOG.map((c) => c.id),
      ]);
      const seenDrops = new Set<string>();

      for (let seed = 1; seed <= SEED_COUNT; seed++) {
        const room = generateRandomizedRoomPreset('classic_bedroom', createSeededRng(seed));
        const giftBox = room.props.find(
          (p) => p.material === 'breakable' && p.label === 'Gift Box',
        );

        expect(giftBox).toBeDefined();
        expect(giftBox!.powerUpDrop).toBeDefined();
        expect(validGiftDrops.has(giftBox!.powerUpDrop!)).toBe(true);
        seenDrops.add(giftBox!.powerUpDrop!);
      }

      // Across 30 seeds, Gift Box drops vary across multiple upgrade/consumable rewards
      expect(seenDrops.size).toBeGreaterThan(2);
    });

    it('includes a valid non-overlapping litterBox across all 30 seeds for every preset', () => {
      for (const presetId of presetIds) {
        for (let seed = 1; seed <= SEED_COUNT; seed++) {
          const room = generateRandomizedRoomPreset(presetId, createSeededRng(seed));
          expect(room.litterBox).toBeDefined();

          const litterBox = room.litterBox!;
          expect(litterBox.width).toBeGreaterThan(0);
          expect(litterBox.height).toBeGreaterThan(0);
          const roomMaxWidth = room.worldWidth ?? WORLD_WIDTH;
          expect(litterBox.x).toBeGreaterThan(80);
          expect(litterBox.x).toBeLessThan(roomMaxWidth - 80);

          for (const prop of room.props) {
            expect(
              boxesOverlap(litterBox, prop),
              `${presetId} seed=${seed}: litterBox overlaps prop "${prop.id}"`,
            ).toBe(false);
          }
        }
      }
    });

    it('eliminates floating shelves and places a properly-scaled open-underneath desk with zero tabletop apron overlaps across all presets and 30 seeds', () => {
      const getDeskApronBox = (desk: {
        x: number;
        y: number;
        width: number;
        height: number;
        topThickness: number;
      }) => {
        const deskTopY = desk.y - desk.height * 0.5;
        return {
          x: desk.x,
          y: deskTopY + desk.topThickness * 0.5,
          width: desk.width,
          height: desk.topThickness,
        };
      };

      for (const presetId of presetIds) {
        // Static preset check
        const staticPreset = getRoomPreset(presetId);
        expect(staticPreset.shelves).toEqual([]);
        expect(staticPreset.desk.width).toBeGreaterThanOrEqual(300);
        expect(staticPreset.desk.height).toBeGreaterThanOrEqual(165);
        expect(staticPreset.desk.topThickness).toBeLessThanOrEqual(56);
        expect(staticPreset.desk.y + staticPreset.desk.height * 0.5).toBe(FLOOR_Y);

        const staticApron = getDeskApronBox(staticPreset.desk);
        expect(boxesOverlap(staticApron, staticPreset.litterBox)).toBe(false);
        for (const prop of staticPreset.props) {
          expect(
            boxesOverlap(staticApron, prop),
            `static ${presetId}: desk tabletop apron overlaps prop "${prop.id}"`,
          ).toBe(false);
        }

        // Procedural generator check across 30 seeds
        for (let seed = 1; seed <= SEED_COUNT; seed++) {
          const room = generateRandomizedRoomPreset(presetId, createSeededRng(seed));
          expect(room.shelves).toEqual([]);
          expect(room.desk).toBeDefined();
          expect(room.desk.width).toBeGreaterThanOrEqual(300);
          expect(room.desk.height).toBeGreaterThanOrEqual(165);
          expect(room.desk.topThickness).toBeLessThanOrEqual(56);
          expect(room.desk.y + room.desk.height * 0.5).toBe(FLOOR_Y);

          const apron = getDeskApronBox(room.desk);
          expect(
            boxesOverlap(apron, room.litterBox),
            `${presetId} seed=${seed}: desk tabletop apron overlaps litterBox`,
          ).toBe(false);

          for (const prop of room.props) {
            expect(
              boxesOverlap(apron, prop),
              `${presetId} seed=${seed}: desk tabletop apron overlaps prop "${prop.id}"`,
            ).toBe(false);
          }
        }
      }
    });

    it('generates Zod-valid Kitchen rooms across 30 seeds with all 7 materials, grounded 320x200 table, and Odie metadata', () => {
      for (let seed = 1; seed <= SEED_COUNT; seed++) {
        const kitchen = generateRandomizedRoomPreset('kitchen', createSeededRng(seed));
        expect(kitchen.theme).toBe('kitchen');
        expect(kitchen.bossId).toBe('odie');
        expect(kitchen.hasCeilingFan).toBe(false);
        expect(kitchen.hasLitterBox).toBe(false);
        expect(kitchen.hasBlowingCurtains).toBe(false);
        expect(kitchen.shelves).toEqual([]);
        expect(kitchen.desk.width).toBe(320);
        expect(kitchen.desk.height).toBe(200);
        expect(kitchen.desk.y + kitchen.desk.height * 0.5).toBe(FLOOR_Y);

        const mats = new Set(kitchen.props.map((p) => p.material));
        for (const material of ALL_SEVEN_MATERIALS) {
          expect(mats.has(material), `kitchen seed=${seed} missing ${material}`).toBe(true);
        }
      }
    });

    it('generates Zod-valid 2x-wide Family Room (2560px) across 30 seeds with all 7 materials, open coffee table, zero overlaps, and Pink Oogi metadata', () => {
      const staticFamily = getRoomPreset('family_room');
      expect(staticFamily.worldWidth).toBe(WIDE_WORLD_WIDTH);
      expect(staticFamily.theme).toBe('family_room');
      expect(staticFamily.bossId).toBe('pink_oogi');
      expect(staticFamily.drClawPos.x).toBeGreaterThan(2000);

      for (let seed = 1; seed <= SEED_COUNT; seed++) {
        const room = generateRandomizedRoomPreset('family_room', createSeededRng(seed));
        expect(RoomPresetSchema.parse(room).id).toBe('family_room');
        expect(room.worldWidth).toBe(WIDE_WORLD_WIDTH);
        expect(room.theme).toBe('family_room');
        expect(room.bossId).toBe('pink_oogi');
        expect(room.shelves).toEqual([]);
        expect(room.desk.y + room.desk.height * 0.5).toBe(FLOOR_Y);

        const mats = new Set(room.props.map((p) => p.material));
        for (const material of ALL_SEVEN_MATERIALS) {
          expect(mats.has(material), `family_room seed=${seed} missing ${material}`).toBe(true);
        }

        // Zero prop-to-prop overlaps
        for (let i = 0; i < room.props.length; i++) {
          for (let j = i + 1; j < room.props.length; j++) {
            expect(
              boxesOverlap(room.props[i], room.props[j]),
              `family_room seed=${seed}: prop "${room.props[i].id}" overlaps "${room.props[j].id}"`,
            ).toBe(false);
          }
        }
      }
    });

    it('defines valid comic-strip cutscenes for all 4 room themes', () => {
      for (const theme of ['bedroom', 'kitchen', 'family_room', 'dining_room'] as const) {
        const cs = getCutsceneForRoomTheme(theme);
        expect(cs).toBe(LEVEL_CUTSCENES[theme]);
        expect(cs.panels.length).toBe(cs.panelCount);
        expect(cs.imageUrl).toMatch(/^(\.?\/)assets\/cutscenes\/cutscene_level[1-4]\.jpg$/);
        for (const p of cs.panels) {
          expect(p.bubbles.length).toBeGreaterThan(0);
        }
      }
    });

    it('maps all 4 Incompetech music tracks with complete Kevin MacLeod CC-BY 4.0 attributions', () => {
      expect(getMusicTrackForTheme('bedroom').title).toBe("Sergio's Magic Dustbin");
      expect(getMusicTrackForTheme('kitchen').title).toBe('Goblin Tinker Soldier Spy');
      expect(getMusicTrackForTheme('family_room').title).toBe('DarxieLand');
      expect(getMusicTrackForTheme('dining_room').title).toBe('Farting Around');

      expect(ALL_MUSIC_ATTRIBUTIONS).toHaveLength(4);
      for (const track of ALL_MUSIC_ATTRIBUTIONS) {
        expect(track.artist).toBe('Kevin MacLeod');
        expect(track.source).toBe('incompetech.com');
        expect(track.license).toContain('Creative Commons: By Attribution 4.0');
        expect(track.url).toMatch(/^(\.?\/)assets\/music\/.+\.mp3$/);
      }
    });

    it('resolves assetUrl cleanly across relative, root, and subpath bases', () => {
      expect(assetUrl('assets/sprites/giraffe.png', './')).toBe('./assets/sprites/giraffe.png');
      expect(assetUrl('/assets/sprites/giraffe.png', './')).toBe('./assets/sprites/giraffe.png');
      expect(assetUrl('assets/sprites/giraffe.png', '/')).toBe('/assets/sprites/giraffe.png');
      expect(assetUrl('/assets/bg-bedroom.jpg', '/Giraffe-Adventure')).toBe(
        '/Giraffe-Adventure/assets/bg-bedroom.jpg',
      );
      expect(assetUrl('assets/bg-bedroom.jpg', '/Giraffe-Adventure/')).toBe(
        '/Giraffe-Adventure/assets/bg-bedroom.jpg',
      );
    });

    it('gates sandbox mode behind explicit ?sandbox=1 or ?sandbox=true query flags', () => {
      expect(isSandboxEnabled('')).toBe(false);
      expect(isSandboxEnabled('?sandbox=0')).toBe(false);
      expect(isSandboxEnabled('?sandbox=false')).toBe(false);
      expect(isSandboxEnabled('?foo=bar')).toBe(false);
      expect(isSandboxEnabled('?sandbox=1')).toBe(true);
      expect(isSandboxEnabled('?sandbox=true')).toBe(true);
      expect(isSandboxEnabled('?level=2&sandbox=TRUE')).toBe(true);
    });

    it('includes accurate credits and disclaimer copy for the Level 4 finale', () => {
      expect(GAME_CREDITS_INFO.creativeDirector).toBe('Cecilia McCarty');
      expect(GAME_CREDITS_INFO.gameCreator).toBe('JP McCarty');
      expect(GAME_CREDITS_INFO.disclaimer).toContain('Nano Banana');
      expect(GAME_CREDITS_INFO.disclaimer).toContain('Gemini via Antigravity');
      expect(GAME_CREDITS_INFO.disclaimer).toContain('McCarty household');
      expect(GAME_CREDITS_INFO.disclaimer).toContain('Mrs. Hass');
    });
  });
});
