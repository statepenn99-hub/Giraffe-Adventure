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
export const WIDE_WORLD_WIDTH = 2560;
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
  x: z.number().min(80).max(WIDE_WORLD_WIDTH - 80),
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

export const BedroomDeskSchema = z.object({
  x: z.number().min(240).max(WIDE_WORLD_WIDTH - 240),
  y: z.number().min(FLOOR_Y - 160).max(FLOOR_Y),
  width: z.number().min(200).max(400),
  height: z.number().min(120).max(220),
  topThickness: z.number().min(24).max(72),
});

export const RoomPresetSchema = z
  .object({
    id: z.enum([
      'classic_bedroom',
      'super_stink_arena',
      'chaos_stress_test',
      'kitchen',
      'family_room',
      'dining_room',
    ]),
    name: z.string().min(1),
    description: z.string().min(1),
    worldWidth: z.number().min(WORLD_WIDTH).max(WIDE_WORLD_WIDTH).optional(),
    theme: z.enum(['bedroom', 'kitchen', 'family_room', 'dining_room']).optional(),
    bossId: z.enum(['dr_claw', 'odie', 'pink_oogi', 'mrs_hass']).optional(),
    hasCeilingFan: z.boolean().optional(),
    hasLitterBox: z.boolean().optional(),
    hasBlowingCurtains: z.boolean().optional(),
    giraffePos: z.object({ x: z.number(), y: z.number() }),
    drClawPos: z.object({ x: z.number(), y: z.number() }),
    ceilingFan: z.object({
      x: z.number().min(200).max(WIDE_WORLD_WIDTH - 200),
      y: z.number().min(56).max(200),
      width: z.number().min(90).max(260),
      height: z.number().min(18).max(60),
    }),
    wallSwitch: z.object({
      x: z.number().min(56).max(WIDE_WORLD_WIDTH - 56),
      y: z.number().min(120).max(FLOOR_Y - 120),
      width: z.number().min(22).max(60),
      height: z.number().min(36).max(90),
    }),
    litterBox: z.object({
      x: z.number().min(220).max(WIDE_WORLD_WIDTH - 220),
      y: z.number().min(FLOOR_Y - 60).max(FLOOR_Y),
      width: z.number().min(68).max(140),
      height: z.number().min(22).max(52),
    }),
    desk: BedroomDeskSchema,
    shelves: z.array(
      z.object({
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
      }),
    ),
    props: z.array(RoomPropSchema),
  })
  .superRefine((preset, ctx) => {
    const maxWidth = preset.worldWidth ?? WORLD_WIDTH;
    for (let i = 0; i < preset.props.length; i += 1) {
      const p = preset.props[i];
      if (p.x > maxWidth - 80) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['props', i, 'x'],
          message: `Prop ${p.id} x=${p.x} exceeds room width ${maxWidth - 80}`,
        });
      }
    }
    if (preset.desk.x > maxWidth - 200) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['desk', 'x'],
        message: `Desk x=${preset.desk.x} exceeds room width ${maxWidth - 200}`,
      });
    }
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

    livliv: {
      id: 'livliv',
      name: 'Liv Liv',
      icon: '👶',
      launchVerb: 'Diaper Blast',
      counterMoveName: 'Diaper Toss!',
      colorHex: 0x06b6d4,
      cssColor: '#0891b2',
      maxHp: 40,
      shape: 'circle',
      widthPx: 42,
      heightPx: 42,
      density: 1.0,
      friction: 0.4,
      restitution: 0.25,
      staticRestitution: 0.15,
      bounceDecayFractionOfMax: 0,
      maxLaunchSpeedPx: 1320,
      baseDamage: 24,
      scatterForceMultiplier: 2.2,
      linearDamping: 0.05,
    },

    livLivDiaperChargeTurns: 2,
    livLivDiaperBlastRadiusPx: 215,
    livLivDiaperBlastForce: 780,
    livLivDiaperShrapnelCount: 10,
    livLivDiaperShrapnelDamage: 8,
    livLivBlowoutChargeTurns: 5,
    livLivBlowoutDamageMultiplier: 2.5,
    livLivBlowoutSpeedPx: 1500,
    livLivBlowoutFriendlyFireDamage: 30,

    odieMaxHp: 150,
    odieSonicBarkSpeedPx: 820,
    odieSonicBarkDamage: 14,
    odieSonicBarkKnockbackPx: 880,
    odieShakeRadiusPx: 220,
    odieShakeDamagePerHit: 7,

    wideRoomSpeedBoostMultiplier: 1.42,
    pinkOogiMaxHp: 300,
    pinkOogiPincushionPoisonTurns: 1,
    pinkOogiEyeWaveSpeedPx: 840,
    pinkOogiBellyFlopMinBalls: 2,
    pinkOogiBellyFlopLaunchSpeedPx: 1260,
    pinkOogiBellyFlopDamageMultiplier: 1.75,
    hairyBallMaxHp: 22,
    hairyBallRollDistanceFraction: 0.28,
    hairyBallDamage: 9,
    blueLizardMaxHp: 18,
    blueLizardCrawlDistanceFraction: 0.34,
    blueLizardDropDamage: 11,

    mrsHassMaxHp: 360,
    mrsHassBurpDamage: 15,
    mrsHassBurpPoisonTurns: 2,
    mrsHassBraDamage: 22,
    mrsHassBraSpeedPx: 1180,
    mrsHassSmokeTurns: 2,
    mrsHassLitterClumpCount: 3,
    mrsHassLitterClumpDamage: 12,
    mrsHassDuckChance: 0.45,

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
    litterBitCount: 12,
    litterBitDamage: 2,
    litterBitEnemyHeal: 6,

    settleSpeedThresholdMps: 0.28,
    settleHoldSec: 0.42,
    maxSettleWatchdogSec: 8.5,

    materials: structuredClone(DEFAULT_MATERIALS),
  };
}

function buildChaosStressProps(deskX: number): RoomPropDef[] {
  const props: RoomPropDef[] = [];
  const deskHeight = 200;
  const deskTopY = FLOOR_Y - deskHeight;
  const clear = 1;

  // Band 1 (Left of Desk): 3 grounded columns x 5 rows = 15 props
  const leftCols = [306, 356, 406];
  const leftRowH = 42;
  let gridIdx = 1;
  leftCols.forEach((colX, col) => {
    if (col === 0) {
      const chestH = 68;
      const chestY = FLOOR_Y - chestH * 0.5 - clear;
      const chestTop = chestY - chestH * 0.5;
      const blkY1 = chestTop - leftRowH * 0.5 - clear;
      const blkY2 = blkY1 - leftRowH - clear;
      const blkY3 = blkY2 - leftRowH - clear;
      const lampH = 58;
      const lampY = blkY3 - leftRowH * 0.5 - lampH * 0.5 - clear;
      props.push(
        {
          id: 'chaos_chest_1',
          label: 'Toy Chest 1',
          material: 'heavy_box',
          x: colX,
          y: chestY,
          width: 48,
          height: chestH,
        },
        {
          id: `chaos_grid_${gridIdx++}`,
          label: 'Block',
          material: 'wood',
          x: colX,
          y: blkY1,
          width: 44,
          height: leftRowH,
        },
        {
          id: `chaos_grid_${gridIdx++}`,
          label: 'Cup',
          material: 'plastic',
          x: colX,
          y: blkY2,
          width: 40,
          height: leftRowH,
        },
        {
          id: `chaos_grid_${gridIdx++}`,
          label: 'Pillow',
          material: 'pillow',
          x: colX,
          y: blkY3,
          width: 44,
          height: leftRowH,
        },
        {
          id: 'chaos_lamp_4',
          label: 'Lamp 4',
          material: 'lamp',
          x: colX,
          y: lampY,
          width: 42,
          height: lampH,
        },
      );
      return;
    }

    for (let row = 0; row < 5; row += 1) {
      const mat: MaterialType =
        (col + row) % 3 === 0
          ? 'plastic'
          : (col + row) % 4 === 0
            ? 'pillow'
            : 'wood';
      props.push({
        id: `chaos_grid_${gridIdx++}`,
        label: mat === 'plastic' ? 'Cup' : mat === 'pillow' ? 'Pillow' : 'Block',
        material: mat,
        x: colX,
        y: FLOOR_Y - leftRowH * 0.5 - clear - row * (leftRowH + clear),
        width: 44,
        height: leftRowH,
      });
    }
  });

  // Band 2 (On top of wide 320px Desk): 6 columns x 4 rows = 24 props
  const deskCols = [
    deskX - 125,
    deskX - 75,
    deskX - 25,
    deskX + 25,
    deskX + 75,
    deskX + 125,
  ];
  const r0H = 36;
  const r1H = 38;
  const r2H = 40;
  const r3H = 36;
  const r0Y = deskTopY - r0H * 0.5 - clear;
  const r1Y = r0Y - r0H * 0.5 - r1H * 0.5 - clear;
  const r2Y = r1Y - r1H * 0.5 - r2H * 0.5 - clear;
  const r3Y = r2Y - r2H * 0.5 - r3H * 0.5 - clear;

  let ballSeq = 1;
  let bankSeq = 1;
  let cupSeq = 1;
  let deskBlkSeq = 1;
  deskCols.forEach((cx, colIdx) => {
    props.push(
      {
        id: `chaos_cup_${cupSeq++}`,
        label: `Cup ${cupSeq - 1}`,
        material: 'plastic',
        x: cx,
        y: r0Y,
        width: 34,
        height: r0H,
      },
      colIdx < 4
        ? {
            id: `chaos_bank_${bankSeq++}`,
            label: `Piggy Bank ${bankSeq - 1}`,
            material: 'breakable',
            x: cx,
            y: r1Y,
            width: 40,
            height: r1H,
            powerUpDrop: colIdx % 2 === 0 ? 'revive' : 'heal',
          }
        : {
            id: `chaos_desk_blk_${deskBlkSeq++}`,
            label: 'Block',
            material: 'wood',
            x: cx,
            y: r1Y,
            width: 40,
            height: r1H,
          },
      colIdx % 2 === 0 || colIdx === 5
        ? {
            id: `chaos_ball_${ballSeq++}`,
            label: `Bouncy Ball ${ballSeq - 1}`,
            material: 'rubber',
            x: cx,
            y: r2Y,
            width: 40,
            height: r2H,
          }
        : {
            id: `chaos_desk_blk_${deskBlkSeq++}`,
            label: 'Block',
            material: 'wood',
            x: cx,
            y: r2Y,
            width: 40,
            height: r2H,
          },
      {
        id: `chaos_cup_${cupSeq++}`,
        label: `Cup ${cupSeq - 1}`,
        material: 'plastic',
        x: cx,
        y: r3Y,
        width: 34,
        height: r3H,
      },
    );
  });

  // Band 3 (Underneath open 122px Desk tunnel, strictly below deskApronBottomY):
  // Litter Box sits at deskX - 74 (width 96 -> [deskX - 122 .. deskX - 26]);
  // 3 low stacks sit cleanly right of Litter Box inside [deskX - 12 .. deskX + 136] = 5 props
  const lowCols = [deskX + 14, deskX + 68, deskX + 118];
  props.push(
    {
      id: 'chaos_under_pillow_1',
      label: 'Pillow',
      material: 'pillow',
      x: lowCols[0],
      y: FLOOR_Y - 21 - clear,
      width: 44,
      height: 42,
    },
    {
      id: `chaos_ball_${ballSeq++}`,
      label: `Bouncy Ball ${ballSeq - 1}`,
      material: 'rubber',
      x: lowCols[0],
      y: FLOOR_Y - 42 - 20 - clear * 2,
      width: 40,
      height: 40,
    },
    {
      id: 'chaos_under_pillow_2',
      label: 'Pillow',
      material: 'pillow',
      x: lowCols[1],
      y: FLOOR_Y - 21 - clear,
      width: 44,
      height: 42,
    },
    {
      id: `chaos_ball_${ballSeq++}`,
      label: `Bouncy Ball ${ballSeq - 1}`,
      material: 'rubber',
      x: lowCols[1],
      y: FLOOR_Y - 42 - 20 - clear * 2,
      width: 40,
      height: 40,
    },
    {
      id: `chaos_under_cup_1`,
      label: 'Cup',
      material: 'plastic',
      x: lowCols[2],
      y: FLOOR_Y - 19 - clear,
      width: 36,
      height: 38,
    },
  );

  // Band 4 (Right of Desk, x = 844..1000): 4 columns x 3 rows = 12 props (56 total!)
  const rightCols = [844, 896, 948, 1000];
  const lampH = 58;
  const chest2H = 64;
  const chest2Y = FLOOR_Y - chest2H * 0.5 - clear;
  const chest2Top = chest2Y - chest2H * 0.5;
  const lamp1Y = chest2Top - lampH * 0.5 - clear;
  const cupTop1Y = lamp1Y - lampH * 0.5 - 18 - clear;

  props.push(
    {
      id: 'chaos_chest_2',
      label: 'Toy Chest 2',
      material: 'heavy_box',
      x: rightCols[0],
      y: chest2Y,
      width: 46,
      height: chest2H,
    },
    {
      id: 'chaos_lamp_1',
      label: 'Lamp 1',
      material: 'lamp',
      x: rightCols[0],
      y: lamp1Y,
      width: 42,
      height: lampH,
    },
    {
      id: `chaos_cup_${cupSeq++}`,
      label: `Cup ${cupSeq - 1}`,
      material: 'plastic',
      x: rightCols[0],
      y: cupTop1Y,
      width: 34,
      height: 36,
    },
  );

  for (let i = 1; i < rightCols.length; i += 1) {
    const rx = rightCols[i];
    const baseY = FLOOR_Y - 21 - clear;
    const midY = FLOOR_Y - 42 - 21 - clear * 2;
    const topY = FLOOR_Y - 84 - (i <= 2 ? lampH * 0.5 : 18) - clear * 3;
    props.push(
      {
        id: `chaos_grid_${gridIdx++}`,
        label: 'Block',
        material: 'wood',
        x: rx,
        y: baseY,
        width: 44,
        height: 42,
      },
      {
        id: `chaos_grid_${gridIdx++}`,
        label: i % 2 === 0 ? 'Pillow' : 'Block',
        material: i % 2 === 0 ? 'pillow' : 'wood',
        x: rx,
        y: midY,
        width: 44,
        height: 42,
      },
      i <= 2
        ? {
            id: `chaos_lamp_${i + 1}`,
            label: `Lamp ${i + 1}`,
            material: 'lamp',
            x: rx,
            y: topY,
            width: 42,
            height: lampH,
          }
        : {
            id: `chaos_cup_${cupSeq++}`,
            label: `Cup ${cupSeq - 1}`,
            material: 'plastic',
            x: rx,
            y: topY,
            width: 34,
            height: 36,
          },
    );
  }

  return props;
}

export const ROOM_PRESETS: Record<RoomPresetId, RoomPresetDef> = {
  classic_bedroom: {
    id: 'classic_bedroom',
    name: 'Classic Kids Bedroom',
    description: 'Open-underneath desk, blocks, pillows, bouncy ball, piggy bank, and a shock lamp near Dr. Claw.',
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1115, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 98, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 268, width: 34, height: 56 },
    litterBox: { x: 740, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 675, y: FLOOR_Y - 100, width: 320, height: 200, topThickness: 44 },
    shelves: [],
    props: [
      // Left of Desk (tall floor clusters cleanly outside [515..835])
      {
        id: 'toy_chest',
        label: 'Toy Chest',
        material: 'heavy_box',
        x: 342,
        y: FLOOR_Y - 36,
        width: 82,
        height: 70,
      },
      {
        id: 'toy_jar',
        label: 'Heart Jar',
        material: 'breakable',
        x: 342,
        y: FLOOR_Y - 94,
        width: 44,
        height: 44,
        powerUpDrop: 'heal',
      },
      // Right of Desk (tall wood block tower outside [515..835])
      {
        id: 'wood_1',
        label: 'Wood Block',
        material: 'wood',
        x: 896,
        y: FLOOR_Y - 28,
        width: 52,
        height: 54,
      },
      {
        id: 'wood_2',
        label: 'Wood Block',
        material: 'wood',
        x: 958,
        y: FLOOR_Y - 28,
        width: 52,
        height: 54,
      },
      {
        id: 'wood_3',
        label: 'Wood Block',
        material: 'wood',
        x: 927,
        y: FLOOR_Y - 76,
        width: 106,
        height: 40,
      },
      // Low floor props cleanly underneath the wide open 320x170 desk (plenty of fly-under room above!)
      {
        id: 'pillow_shield',
        label: 'Fluffy Pillow',
        material: 'pillow',
        x: 454,
        y: FLOOR_Y - 24,
        width: 82,
        height: 46,
      },
      {
        id: 'piggy_bank',
        label: 'Piggy Bank',
        material: 'breakable',
        x: 615,
        y: FLOOR_Y - 25,
        width: 54,
        height: 48,
        powerUpDrop: 'revive',
      },
      // Props perched right on top of the wide 320px Desk (deskTopY = FLOOR_Y - 200 = 460)
      {
        id: 'bouncy_ball',
        label: 'Bouncy Ball',
        material: 'rubber',
        x: 562,
        y: FLOOR_Y - 200 - 23,
        width: 44,
        height: 44,
      },
      {
        id: 'cup_1',
        label: 'Toy Cup',
        material: 'plastic',
        x: 642,
        y: FLOOR_Y - 200 - 20,
        width: 34,
        height: 38,
      },
      {
        id: 'cup_2',
        label: 'Toy Cup',
        material: 'plastic',
        x: 682,
        y: FLOOR_Y - 200 - 20,
        width: 34,
        height: 38,
      },
      {
        id: 'cup_3',
        label: 'Toy Cup',
        material: 'plastic',
        x: 662,
        y: FLOOR_Y - 200 - 58,
        width: 34,
        height: 36,
      },
      {
        id: 'bedroom_lamp',
        label: 'Bedroom Lamp',
        material: 'lamp',
        x: 782,
        y: FLOOR_Y - 200 - 33,
        width: 48,
        height: 64,
      },
    ],
  },

  super_stink_arena: {
    id: 'super_stink_arena',
    name: 'Super Stink Playground',
    description: 'Wide-open bouncy room with fly-under desk built for Stinky + Pinky combos and lamp shocks.',
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1115, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 98, width: 180, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 256, width: 34, height: 56 },
    litterBox: { x: 932, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 660, y: FLOOR_Y - 100, width: 320, height: 200, topThickness: 44 },
    shelves: [],
    props: [
      {
        id: 'arena_pillow',
        label: 'Beanbag Pillow',
        material: 'pillow',
        x: 360,
        y: FLOOR_Y - 25,
        width: 92,
        height: 48,
      },
      {
        id: 'arena_ball_1',
        label: 'Bouncy Ball 1',
        material: 'rubber',
        x: 575,
        y: FLOOR_Y - 25,
        width: 48,
        height: 48,
      },
      {
        id: 'arena_bank',
        label: 'Revive Bank',
        material: 'breakable',
        x: 668,
        y: FLOOR_Y - 25,
        width: 54,
        height: 48,
        powerUpDrop: 'revive',
      },
      {
        id: 'arena_ball_2',
        label: 'Bouncy Ball 2',
        material: 'rubber',
        x: 758,
        y: FLOOR_Y - 25,
        width: 48,
        height: 48,
      },
      // Grounded wide 320px Desk tabletop props (deskTopY = FLOOR_Y - 200)
      {
        id: 'arena_cup_1',
        label: 'Toy Cup',
        material: 'plastic',
        x: 560,
        y: FLOOR_Y - 200 - 20,
        width: 36,
        height: 38,
      },
      {
        id: 'arena_lamp_1',
        label: 'Shock Lamp',
        material: 'lamp',
        x: 660,
        y: FLOOR_Y - 200 - 33,
        width: 48,
        height: 64,
      },
      {
        id: 'arena_cup_2',
        label: 'Toy Cup',
        material: 'plastic',
        x: 760,
        y: FLOOR_Y - 200 - 20,
        width: 36,
        height: 38,
      },
    ],
  },

  chaos_stress_test: {
    id: 'chaos_stress_test',
    name: 'Chaos Stress Test (50+ Objects)',
    description: 'Heavy multi-object stress benchmark for 60 FPS Box2D v3 + Phaser 4 collision performance.',
    theme: 'bedroom',
    bossId: 'dr_claw',
    hasCeilingFan: true,
    hasLitterBox: true,
    hasBlowingCurtains: true,
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1125, y: FLOOR_Y - 68 },
    ceilingFan: { x: 640, y: 94, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 248, width: 34, height: 56 },
    litterBox: { x: 551, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 625, y: FLOOR_Y - 100, width: 320, height: 200, topThickness: 44 },
    shelves: [],
    props: buildChaosStressProps(625),
  },

  kitchen: {
    id: 'kitchen',
    name: 'Family Kitchen',
    description:
      'Open-underneath Kitchen Table, toaster shock trap, cookie jar, and Odie guarding the fridge!',
    theme: 'kitchen',
    bossId: 'odie',
    hasCeilingFan: false,
    hasLitterBox: false,
    hasBlowingCurtains: false,
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 1095, y: FLOOR_Y - 84 },
    ceilingFan: { x: 640, y: 98, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 268, width: 34, height: 56 },
    litterBox: { x: 910, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 640, y: FLOOR_Y - 100, width: 320, height: 200, topThickness: 44 },
    shelves: [],
    props: [
      // Left floor (outside Kitchen Table [480..800])
      {
        id: 'kitchen_stockpot_1',
        label: 'Stock Pot',
        material: 'heavy_box',
        x: 344,
        y: FLOOR_Y - 33,
        width: 76,
        height: 64,
      },
      {
        id: 'kitchen_milk_bottle',
        label: 'Milk Bottle',
        material: 'breakable',
        x: 344,
        y: FLOOR_Y - 90,
        width: 40,
        height: 48,
        powerUpDrop: 'heal',
      },
      {
        id: 'kitchen_oven_mitt_1',
        label: 'Oven Mitt',
        material: 'pillow',
        x: 434,
        y: FLOOR_Y - 23,
        width: 78,
        height: 44,
      },
      // Underneath the open 320x200 Kitchen Table (tableApronBottomY = FLOOR_Y - 156)
      {
        id: 'kitchen_cutting_board_1',
        label: 'Cutting Board',
        material: 'wood',
        x: 540,
        y: FLOOR_Y - 25,
        width: 48,
        height: 48,
      },
      {
        id: 'kitchen_cutting_board_2',
        label: 'Cutting Board',
        material: 'wood',
        x: 598,
        y: FLOOR_Y - 25,
        width: 48,
        height: 48,
      },
      {
        id: 'kitchen_cutting_board_3',
        label: 'Cutting Board',
        material: 'wood',
        x: 569,
        y: FLOOR_Y - 68,
        width: 98,
        height: 36,
      },
      {
        id: 'kitchen_cookie_jar',
        label: 'Cookie Jar',
        material: 'breakable',
        x: 668,
        y: FLOOR_Y - 27,
        width: 54,
        height: 52,
        powerUpDrop: 'revive',
      },
      {
        id: 'kitchen_tennis_ball_2',
        label: "Odie's Tennis Ball",
        material: 'rubber',
        x: 742,
        y: FLOOR_Y - 22,
        width: 42,
        height: 42,
      },
      // On top of the wide 320x200 Kitchen Table (tableTopY = FLOOR_Y - 200)
      {
        id: 'kitchen_tennis_ball_1',
        label: "Odie's Tennis Ball",
        material: 'rubber',
        x: 526,
        y: FLOOR_Y - 200 - 22,
        width: 42,
        height: 42,
      },
      {
        id: 'kitchen_cereal_1',
        label: 'Cereal Box',
        material: 'plastic',
        x: 594,
        y: FLOOR_Y - 200 - 22,
        width: 34,
        height: 42,
      },
      {
        id: 'kitchen_cereal_2',
        label: 'Cereal Box',
        material: 'plastic',
        x: 634,
        y: FLOOR_Y - 200 - 22,
        width: 34,
        height: 42,
      },
      {
        id: 'kitchen_cereal_3',
        label: 'Cereal Box',
        material: 'plastic',
        x: 614,
        y: FLOOR_Y - 200 - 64,
        width: 34,
        height: 40,
      },
      {
        id: 'kitchen_treat_box',
        label: 'Treat Box',
        material: 'breakable',
        x: 696,
        y: FLOOR_Y - 200 - 24,
        width: 46,
        height: 46,
        powerUpDrop: 'double_damage',
      },
      {
        id: 'kitchen_toaster',
        label: 'Shock Toaster',
        material: 'lamp',
        x: 760,
        y: FLOOR_Y - 200 - 27,
        width: 52,
        height: 52,
      },
    ],
  },

  family_room: {
    id: 'family_room',
    name: 'Family Room (Pink Oogi — 2× Wide)',
    description:
      'Double-wide Family Room! Pan across the couch, fireplace, and coffee table to battle Boss Pink Oogi, Hairy Balls, and ceiling-crawling Blue Lizards!',
    worldWidth: WIDE_WORLD_WIDTH,
    theme: 'family_room',
    bossId: 'pink_oogi',
    hasCeilingFan: false,
    hasLitterBox: false,
    hasBlowingCurtains: false,
    giraffePos: { x: 145, y: FLOOR_Y - 78 },
    drClawPos: { x: 2350, y: FLOOR_Y - 121 },
    ceilingFan: { x: 1280, y: 98, width: 170, height: 28 },
    wallSwitch: { x: WIDE_WORLD_WIDTH - WALL_THICKNESS - 20, y: 268, width: 34, height: 56 },
    litterBox: { x: 1760, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 1280, y: FLOOR_Y - 92, width: 340, height: 184, topThickness: 42 },
    shelves: [],
    props: [
      // Left half of Family Room (near couch & fireplace)
      {
        id: 'family_basket_1',
        label: 'Toy Basket',
        material: 'heavy_box',
        x: 520,
        y: FLOOR_Y - 35,
        width: 82,
        height: 68,
      },
      {
        id: 'family_snowman_1',
        label: 'Ceramic Snowman',
        material: 'breakable',
        x: 520,
        y: FLOOR_Y - 96,
        width: 44,
        height: 52,
        powerUpDrop: 'heal',
      },
      {
        id: 'family_pillow_1',
        label: 'Throw Pillow',
        material: 'pillow',
        x: 780,
        y: FLOOR_Y - 25,
        width: 82,
        height: 48,
      },
      {
        id: 'family_boardgame_1',
        label: 'Board Games',
        material: 'wood',
        x: 960,
        y: FLOOR_Y - 27,
        width: 58,
        height: 52,
      },
      {
        id: 'family_boardgame_2',
        label: 'Board Games',
        material: 'wood',
        x: 1028,
        y: FLOOR_Y - 27,
        width: 58,
        height: 52,
      },
      {
        id: 'family_boardgame_3',
        label: 'Board Games',
        material: 'wood',
        x: 994,
        y: FLOOR_Y - 76,
        width: 96,
        height: 42,
      },
      // Underneath the open-underneath 340x184 Coffee Table ([1110..1450])
      {
        id: 'family_snowman_2',
        label: 'Ceramic Snowman',
        material: 'breakable',
        x: 1230,
        y: FLOOR_Y - 27,
        width: 46,
        height: 52,
        powerUpDrop: 'revive',
      },
      {
        id: 'family_ball_1',
        label: 'Bouncy Ball',
        material: 'rubber',
        x: 1350,
        y: FLOOR_Y - 23,
        width: 44,
        height: 44,
      },
      // On top of the open Coffee Table (tableTopY = FLOOR_Y - 184)
      {
        id: 'family_marker_cup_1',
        label: 'Marker Cup',
        material: 'plastic',
        x: 1175,
        y: FLOOR_Y - 184 - 23,
        width: 36,
        height: 44,
      },
      {
        id: 'family_marker_cup_2',
        label: 'Marker Cup',
        material: 'plastic',
        x: 1217,
        y: FLOOR_Y - 184 - 23,
        width: 36,
        height: 44,
      },
      {
        id: 'family_marker_cup_3',
        label: 'Marker Cup',
        material: 'plastic',
        x: 1196,
        y: FLOOR_Y - 184 - 67,
        width: 36,
        height: 42,
      },
      {
        id: 'family_gift_box',
        label: 'Gift Box',
        material: 'breakable',
        x: 1296,
        y: FLOOR_Y - 184 - 24,
        width: 46,
        height: 46,
        powerUpDrop: 'double_damage',
      },
      {
        id: 'family_lamp_1',
        label: 'Shock Lamp',
        material: 'lamp',
        x: 1388,
        y: FLOOR_Y - 184 - 33,
        width: 48,
        height: 64,
      },
      // Right half of Family Room (near TV console & Pink Oogi!)
      {
        id: 'family_pillow_2',
        label: 'Throw Pillow',
        material: 'pillow',
        x: 1620,
        y: FLOOR_Y - 25,
        width: 82,
        height: 48,
      },
      {
        id: 'family_basket_2',
        label: 'Toy Basket',
        material: 'heavy_box',
        x: 1860,
        y: FLOOR_Y - 35,
        width: 82,
        height: 68,
      },
      {
        id: 'family_lamp_2',
        label: 'Shock Lamp',
        material: 'lamp',
        x: 1860,
        y: FLOOR_Y - 102,
        width: 48,
        height: 64,
      },
      {
        id: 'family_ball_2',
        label: 'Bouncy Ball',
        material: 'rubber',
        x: 2040,
        y: FLOOR_Y - 23,
        width: 44,
        height: 44,
      },
    ],
  },

  dining_room: {
    id: 'dining_room',
    name: 'Dining Room (Mrs. Hass — 3rd Person 2.5D)',
    description:
      'Final Level! Third-person 2.5D perspective down the Dining Room to defeat Mrs. Hass and rescue Cecilia from her corner stool!',
    worldWidth: WORLD_WIDTH,
    theme: 'dining_room',
    bossId: 'mrs_hass',
    hasCeilingFan: false,
    hasLitterBox: false,
    hasBlowingCurtains: false,
    giraffePos: { x: 300, y: FLOOR_Y - 60 },
    drClawPos: { x: 640, y: 315 },
    ceilingFan: { x: 640, y: 98, width: 170, height: 28 },
    wallSwitch: { x: WORLD_WIDTH - WALL_THICKNESS - 20, y: 268, width: 34, height: 56 },
    litterBox: { x: 640, y: FLOOR_Y - 17, width: 96, height: 34 },
    desk: { x: 640, y: FLOOR_Y - 100, width: 340, height: 180, topThickness: 36 },
    shelves: [],
    props: [
      {
        id: 'dining_cup_1',
        label: 'Turquoise Cup',
        material: 'plastic',
        x: 520,
        y: 390,
        width: 42,
        height: 54,
      },
      {
        id: 'dining_tray',
        label: 'Tiered Tray',
        material: 'heavy_box',
        x: 640,
        y: 375,
        width: 70,
        height: 76,
      },
      {
        id: 'dining_gingerbread',
        label: 'Gingerbread House',
        material: 'breakable',
        x: 755,
        y: 390,
        width: 68,
        height: 58,
        powerUpDrop: 'heal',
      },
      {
        id: 'dining_lamp',
        label: 'Dining Lamp',
        material: 'lamp',
        x: 840,
        y: 365,
        width: 52,
        height: 76,
      },
    ],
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
