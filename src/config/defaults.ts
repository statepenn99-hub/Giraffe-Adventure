import { z } from 'zod';
import type {
  GameTuningConfig,
  MaterialConfig,
  MaterialType,
  RoomPresetDef,
  RoomPresetId,
  RoomPropDef,
} from '../types/game.ts';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const FLOOR_Y = 668;
export const WALL_THICKNESS = 48;

export const RoomPropSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  material: z.enum([
    'wood',
    'pillow',
    'rubber',
    'heavy_box',
    'plastic',
    'breakable',
    'lamp',
  ]),
  x: z.number().min(80).max(WORLD_WIDTH - 80),
  y: z.number().min(60).max(FLOOR_Y),
  width: z.number().min(16).max(320),
  height: z.number().min(16).max(320),
  powerUpDrop: z
    .enum([
      'revive',
      'heal',
      'damage_boost',
      'velocity_boost',
      'max_hp_boost',
      'cozy_shield',
      'double_damage',
      'revive_kit',
      'freeze_enemies',
      'weak_enemies',
      'stinky_brick_boom',
      'pinky_bff',
    ])
    .optional(),
});

export const RoomPresetSchema = z.object({
  id: z.enum(['classic_bedroom', 'super_stink_arena', 'chaos_stress_test']),
  name: z.string().min(1),
  description: z.string().min(1),
  giraffePos: z.object({ x: z.number(), y: z.number() }),
  drClawPos: z.object({ x: z.number(), y: z.number() }),
  ceilingFan: z.object({
    x: z.number().min(200).max(WORLD_WIDTH - 200),
    y: z.number().min(56).max(200),
    width: z.number().min(90).max(260),
    height: z.number().min(18).max(60),
  }),
  wallSwitch: z.object({
    x: z.number().min(56).max(WORLD_WIDTH - 56),
    y: z.number().min(120).max(FLOOR_Y - 120),
    width: z.number().min(22).max(60),
    height: z.number().min(36).max(90),
  }),
  litterBox: z.object({
    x: z.number().min(220).max(WORLD_WIDTH - 220),
    y: z.number().min(FLOOR_Y - 60).max(FLOOR_Y),
    width: z.number().min(68).max(140),
    height: z.number().min(22).max(52),
  }),
  shelves: z.array(
    z.object({
      x: z.number(),
      y: z.number(),
      width: z.number().positive(),
      height: z.number().positive(),
    }),
  ),
  props: z.array(RoomPropSchema),
});

export const DEFAULT_MATERIALS: Record<MaterialType, MaterialConfig> = {
  wood: {
    type: 'wood',
    label: 'Wood Block',
    icon: '🪵',
    colorHex: 0xc88a4b,
    strokeHex: 0x7c4d1f,
    shape: 'box',
    density: 1.15,
    friction: 0.6,
    restitution: 0.18,
    linearDamping: 0.25,
    angularDamping: 0.4,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 700,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 0,
    shatterEffect: 'none',
    shrapnelCount: 0,
    shrapnelDamage: 0,
  },
  pillow: {
    type: 'pillow',
    label: 'Soft Pillow',
    icon: '🛏️',
    colorHex: 0xb79ced,
    strokeHex: 0x6747a8,
    shape: 'box',
    density: 0.35,
    friction: 0.85,
    restitution: 0.04,
    linearDamping: 1.8,
    angularDamping: 1.5,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 500,
    velocityScaledImpact: false,
    shatterSpeedThreshold: 0,
    shatterEffect: 'none',
    shrapnelCount: 0,
    shrapnelDamage: 0,
  },
  rubber: {
    type: 'rubber',
    label: 'Bouncy Ball',
    icon: '⚽',
    colorHex: 0xff6b35,
    strokeHex: 0xa83209,
    shape: 'circle',
    density: 0.65,
    friction: 0.2,
    restitution: 0.9,
    linearDamping: 0.08,
    angularDamping: 0.15,
    bounceDecayFractionOfMax: 0.15,
    maxReferenceSpeedPx: 920,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 0,
    shatterEffect: 'none',
    shrapnelCount: 0,
    shrapnelDamage: 0,
  },
  heavy_box: {
    type: 'heavy_box',
    label: 'Toy Chest',
    icon: '📦',
    colorHex: 0x5c6b73,
    strokeHex: 0x253237,
    shape: 'box',
    density: 2.8,
    friction: 0.85,
    restitution: 0.08,
    linearDamping: 0.5,
    angularDamping: 0.8,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 650,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 0,
    shatterEffect: 'none',
    shrapnelCount: 0,
    shrapnelDamage: 0,
  },
  plastic: {
    type: 'plastic',
    label: 'Toy Cup',
    icon: '🥤',
    colorHex: 0x38bdf8,
    strokeHex: 0x0369a1,
    shape: 'box',
    density: 0.25,
    friction: 0.35,
    restitution: 0.45,
    linearDamping: 0.2,
    angularDamping: 0.25,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 800,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 0,
    shatterEffect: 'none',
    shrapnelCount: 0,
    shrapnelDamage: 0,
  },
  breakable: {
    type: 'breakable',
    label: 'Piggy Bank',
    icon: '🏺',
    colorHex: 0xf472b6,
    strokeHex: 0x9d174d,
    shape: 'box',
    density: 0.7,
    friction: 0.5,
    restitution: 0.15,
    linearDamping: 0.3,
    angularDamping: 0.4,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 750,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 4.5,
    shatterEffect: 'drop_powerup',
    shrapnelCount: 6,
    shrapnelDamage: 6,
  },
  lamp: {
    type: 'lamp',
    label: 'Bedroom Lamp',
    icon: '💡',
    colorHex: 0xfacc15,
    strokeHex: 0xa16207,
    shape: 'box',
    density: 0.65,
    friction: 0.45,
    restitution: 0.12,
    linearDamping: 0.3,
    angularDamping: 0.4,
    bounceDecayFractionOfMax: 0,
    maxReferenceSpeedPx: 750,
    velocityScaledImpact: true,
    shatterSpeedThreshold: 4.0,
    shatterEffect: 'electric_shock',
    shrapnelCount: 6,
    shrapnelDamage: 7,
  },
};

export function createDefaultTuningConfig(): GameTuningConfig {
  return {
    roomPreset: 'classic_bedroom',
    gravityY: -12.5,
    pixelsPerMeter: 40,

    aimControlMode: 'both',
    autoLaunchDelaySec: 1.0,
    powerUpCollectMode: 'auto',

    giraffeMaxHp: 100,

    stinky: {
      id: 'stinky',
      name: 'Stinky',
      icon: '🐊',
      launchVerb: 'Hammer Throw',
      counterMoveName: 'Tail Whip!',
      colorHex: 0x22c55e,
      cssColor: '#16a34a',
      maxHp: 45,
      shape: 'box',
      widthPx: 86,
      heightPx: 42,
      density: 1.1,
      friction: 0.85,
      restitution: 0.08,
      staticRestitution: 0.0,
      bounceDecayFractionOfMax: 0,
      maxLaunchSpeedPx: 1120,
      baseDamage: 14,
      scatterForceMultiplier: 0.55,
      linearDamping: 0.28,
    },

    pinky: {
      id: 'pinky',
      name: 'Pinky',
      icon: '🐷',
      launchVerb: 'Ball Kick',
      counterMoveName: 'Head Butt!',
      colorHex: 0xff70a6,
      cssColor: '#ec4899',
      maxHp: 35,
      shape: 'circle',
      widthPx: 44,
      heightPx: 44,
      density: 0.95,
      friction: 0.18,
      restitution: 0.92,
      staticRestitution: 0.92,
      bounceDecayFractionOfMax: 0.16,
      maxLaunchSpeedPx: 1020,
      baseDamage: 22,
      scatterForceMultiplier: 1.85,
      linearDamping: 0.06,
    },

    superStinkDurationSec: 3.5,
    superStinkSpeedPx: 880,
    superStinkDamagePerHit: 12,

    lampShockRadiusPx: 230,
    lampShockDamage: 18,
    lampShockStunTurns: 1,

    powerUpHealAmount: 25,
    powerUpReviveHpRatio: 0.7,

    maxActiveShrapnel: 40,
    shrapnelLifetimeSec: 2.0,

    drClawMaxHp: 120,
    drClawHairballSpeedPx: 680,
    drClawHairballDamage: 14,

    kittenMaxHp: 18,
    kittenSpawnPerTurn: 1,
    kittenMaxAlive: 4,
    kittenHopDistanceFraction: 0.34,
    kittenSwipeDamage: 8,
    companionReturnSpeedPx: 460,
    companionReturnArcHeightPx: 54,
    kittenKickSpeedPx: 980,
    kittenKickAngleDeg: 42,
    kittenKickSpinDegPerSec: 720,

    fanSlowMultiplier: 2.0,
    fanFastMultiplier: 5.0,
    fanMaxBoostedSpeedPx: 2400,
    randomizeRoomLayout: true,

    litterPoisonTurns: 2,
    litterPoisonVelocityMultiplier: 0.65,
    litterPoisonDamageMultiplier: 0.65,
    litterBitCount: 16,
    litterBitDamage: 6,
    litterBitEnemyHeal: 6,

    settleSpeedThresholdMps: 0.28,
    settleHoldSec: 0.42,
    maxSettleWatchdogSec: 8.5,

    materials: structuredClone(DEFAULT_MATERIALS),
  };
}

function buildChaosStressProps(): RoomPropDef[] {
  const props: RoomPropDef[] = [];
  let idx = 1;

  // 4x6 wooden block & plastic cup grid in the middle
  for (let col = 0; col < 6; col++) {
    for (let row = 0; row < 5; row++) {
      const mat: MaterialType =
        (col + row) % 3 === 0
          ? 'plastic'
          : (col + row) % 4 === 0
            ? 'pillow'
            : 'wood';
      props.push({
        id: `chaos_grid_${idx++}`,
        label: mat === 'plastic' ? 'Cup' : mat === 'pillow' ? 'Pillow' : 'Block',
        material: mat,
        x: 420 + col * 66,
        y: FLOOR_Y - 26 - row * 48,
        width: 48,
        height: 44,
      });
    }
  }

  // Bouncy balls on top
  for (let i = 0; i < 6; i++) {
    props.push({
      id: `chaos_ball_${i + 1}`,
      label: `Bouncy Ball ${i + 1}`,
      material: 'rubber',
      x: 450 + i * 78,
      y: 260,
      width: 40,
      height: 40,
    });
  }

  // Shatterables & Lamps on shelves + floor
  for (let i = 0; i < 4; i++) {
    props.push({
      id: `chaos_lamp_${i + 1}`,
      label: `Lamp ${i + 1}`,
      material: 'lamp',
      x: 780 + i * 64,
      y: FLOOR_Y - 34,
      width: 42,
      height: 58,
    });
  }
  for (let i = 0; i < 4; i++) {
    props.push({
      id: `chaos_bank_${i + 1}`,
      label: `Piggy Bank ${i + 1}`,
      material: 'breakable',
      x: 520 + i * 95,
      y: 190,
      width: 44,
      height: 42,
      powerUpDrop: i % 2 === 0 ? 'revive' : 'heal',
    });
  }

  // Extra plastic cups on the shelf
  for (let i = 0; i < 8; i++) {
    props.push({
      id: `chaos_cup_${i + 1}`,
      label: `Cup ${i + 1}`,
      material: 'plastic',
      x: 380 + i * 50,
      y: 355,
      width: 34,
      height: 36,
    });
  }

  // Heavy toy boxes
  props.push(
    {
      id: 'chaos_chest_1',
      label: 'Toy Chest 1',
      material: 'heavy_box',
      x: 345,
      y: FLOOR_Y - 40,
      width: 74,
      height: 70,
    },
    {
      id: 'chaos_chest_2',
      label: 'Toy Chest 2',
      material: 'heavy_box',
      x: 840,
      y: 420,
      width: 72,
      height: 64,
    },
  );

  return props;
}

export const ROOM_PRESETS: Record<RoomPresetId, RoomPresetDef> = {
  classic_bedroom: {
    id: 'classic_bedroom',
    name: 'Classic Kids Bedroom',
    description: 'Blocks, pillows, bouncy ball, piggy bank, and a shock lamp near Dr. Claw.',
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1115, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 98, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 268, width: 34, height: 56 },
    litterBox: { x: 925, y: FLOOR_Y - 17, width: 96, height: 34 },
    shelves: [
      { x: 640, y: 420, width: 210, height: 22 },
      { x: 985, y: 390, width: 170, height: 22 },
    ],
    props: [
      // Hairball cover near Giraffe / mid-left
      {
        id: 'pillow_shield',
        label: 'Fluffy Pillow',
        material: 'pillow',
        x: 350,
        y: FLOOR_Y - 30,
        width: 86,
        height: 46,
      },
      {
        id: 'toy_chest',
        label: 'Toy Chest',
        material: 'heavy_box',
        x: 465,
        y: FLOOR_Y - 38,
        width: 84,
        height: 70,
      },
      // Wooden block tower in center
      {
        id: 'wood_1',
        label: 'Wood Block',
        material: 'wood',
        x: 600,
        y: FLOOR_Y - 30,
        width: 58,
        height: 54,
      },
      {
        id: 'wood_2',
        label: 'Wood Block',
        material: 'wood',
        x: 668,
        y: FLOOR_Y - 30,
        width: 58,
        height: 54,
      },
      {
        id: 'wood_3',
        label: 'Wood Block',
        material: 'wood',
        x: 634,
        y: FLOOR_Y - 86,
        width: 110,
        height: 42,
      },
      // Plastic cups stacked on center shelf
      {
        id: 'cup_1',
        label: 'Toy Cup',
        material: 'plastic',
        x: 590,
        y: 388,
        width: 36,
        height: 42,
      },
      {
        id: 'cup_2',
        label: 'Toy Cup',
        material: 'plastic',
        x: 635,
        y: 388,
        width: 36,
        height: 42,
      },
      {
        id: 'cup_3',
        label: 'Toy Cup',
        material: 'plastic',
        x: 612,
        y: 344,
        width: 36,
        height: 40,
      },
      // Bouncy ball perched ready to pinball!
      {
        id: 'bouncy_ball',
        label: 'Bouncy Ball',
        material: 'rubber',
        x: 705,
        y: 386,
        width: 44,
        height: 44,
      },
      // Shatterable Piggy Bank (Revive / Heal drop!)
      {
        id: 'piggy_bank',
        label: 'Piggy Bank',
        material: 'breakable',
        x: 815,
        y: FLOOR_Y - 32,
        width: 54,
        height: 48,
        powerUpDrop: 'revive',
      },
      {
        id: 'toy_jar',
        label: 'Heart Jar',
        material: 'breakable',
        x: 465,
        y: FLOOR_Y - 96,
        width: 44,
        height: 44,
        powerUpDrop: 'heal',
      },
      // Shock Lamp on shelf right near Dr. Claw!
      {
        id: 'bedroom_lamp',
        label: 'Bedroom Lamp',
        material: 'lamp',
        x: 985,
        y: 348,
        width: 48,
        height: 64,
      },
    ],
  },

  super_stink_arena: {
    id: 'super_stink_arena',
    name: 'Super Stink Playground',
    description: 'Wide-open bouncy room built for testing Stinky + Pinky combos and lamp shocks.',
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1115, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 98, width: 180, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 256, width: 34, height: 56 },
    litterBox: { x: 880, y: FLOOR_Y - 17, width: 96, height: 34 },
    shelves: [{ x: 880, y: 420, width: 190, height: 22 }],
    props: [
      {
        id: 'arena_ball_1',
        label: 'Bouncy Ball 1',
        material: 'rubber',
        x: 520,
        y: FLOOR_Y - 30,
        width: 48,
        height: 48,
      },
      {
        id: 'arena_ball_2',
        label: 'Bouncy Ball 2',
        material: 'rubber',
        x: 720,
        y: FLOOR_Y - 30,
        width: 48,
        height: 48,
      },
      {
        id: 'arena_pillow',
        label: 'Beanbag Pillow',
        material: 'pillow',
        x: 375,
        y: FLOOR_Y - 30,
        width: 96,
        height: 48,
      },
      {
        id: 'arena_lamp_1',
        label: 'Shock Lamp',
        material: 'lamp',
        x: 880,
        y: 378,
        width: 48,
        height: 64,
      },
      {
        id: 'arena_bank',
        label: 'Revive Bank',
        material: 'breakable',
        x: 620,
        y: FLOOR_Y - 32,
        width: 54,
        height: 48,
        powerUpDrop: 'revive',
      },
      {
        id: 'arena_cup_1',
        label: 'Toy Cup',
        material: 'plastic',
        x: 830,
        y: 386,
        width: 36,
        height: 42,
      },
      {
        id: 'arena_cup_2',
        label: 'Toy Cup',
        material: 'plastic',
        x: 930,
        y: 386,
        width: 36,
        height: 42,
      },
    ],
  },

  chaos_stress_test: {
    id: 'chaos_stress_test',
    name: 'Chaos Stress Test (50+ Objects)',
    description: 'Heavy multi-object stress benchmark for 60 FPS Box2D v3 + Phaser 4 collision performance.',
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1125, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 94, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 248, width: 34, height: 56 },
    litterBox: { x: 985, y: FLOOR_Y - 17, width: 96, height: 34 },
    shelves: [
      { x: 560, y: 390, width: 420, height: 20 },
      { x: 660, y: 230, width: 380, height: 20 },
      { x: 860, y: 470, width: 140, height: 20 },
    ],
    props: buildChaosStressProps(),
  },
};

export function validateAllPresets(): void {
  for (const preset of Object.values(ROOM_PRESETS)) {
    RoomPresetSchema.parse(preset);
  }
}

export function getRoomPreset(id: RoomPresetId): RoomPresetDef {
  return ROOM_PRESETS[id];
}
