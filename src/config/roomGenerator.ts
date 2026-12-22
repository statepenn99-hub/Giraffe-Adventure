import {
  FLOOR_Y,
  RoomPresetSchema,
  WALL_THICKNESS,
  WORLD_WIDTH,
} from './defaults.ts';
import { pickRandomPowerUpDrop } from '../game/rules.ts';
import type {
  CeilingFanDef,
  LitterBoxDef,
  MaterialType,
  RoomPresetDef,
  RoomPresetId,
  RoomPropDef,
  WallSwitchDef,
} from '../types/game.ts';

const GIRAFFE_POS = { x: 145, y: FLOOR_Y - 78 } as const;
const DR_CLAW_POS = { x: 1115, y: FLOOR_Y - 68 } as const;
const CHAOS_DR_CLAW_POS = { x: 1125, y: FLOOR_Y - 68 } as const;

const FAN_X_MIN = 500;
const FAN_X_MAX = 760;
const FAN_Y_MIN = 92;
const FAN_Y_MAX = 106;
const FAN_WIDTH_MIN = 168;
const FAN_WIDTH_MAX = 184;
const FAN_HEIGHT = 28;

const SWITCH_X = WORLD_WIDTH - WALL_THICKNESS - 20;
const SWITCH_Y_MIN = 205;
const SWITCH_Y_MAX = 355;
const SWITCH_WIDTH = 34;
const SWITCH_HEIGHT = 56;

const SHELF_HEIGHT = 22;
const FLOOR_MIN_X = 305;
const FLOOR_MAX_X = 995;
const MIN_FLOOR_SLOT_GAP_PX = 16;
const STACK_CLEARANCE_PX = 1;
const LITTER_BOX_WIDTH = 96;
const LITTER_BOX_HEIGHT = 34;
const LITTER_BOX_Y = FLOOR_Y - LITTER_BOX_HEIGHT * 0.5;

interface FloorCluster {
  width: number;
  build: (centerX: number) => RoomPropDef[];
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1 - Number.EPSILON);
}

function randFloat(min: number, max: number, rng: () => number): number {
  return min + clampUnit(rng()) * (max - min);
}

function randInt(min: number, max: number, rng: () => number): number {
  const span = Math.max(1, max - min + 1);
  return min + Math.min(span - 1, Math.floor(clampUnit(rng()) * span));
}

function randBool(rng: () => number, probability = 0.5): boolean {
  return clampUnit(rng()) < probability;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randInt(0, i, rng);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function createRandomCeilingFan(rng: () => number): CeilingFanDef {
  return {
    x: randInt(FAN_X_MIN, FAN_X_MAX, rng),
    y: randInt(FAN_Y_MIN, FAN_Y_MAX, rng),
    width: randInt(FAN_WIDTH_MIN, FAN_WIDTH_MAX, rng),
    height: FAN_HEIGHT,
  };
}

function createRandomWallSwitch(rng: () => number): WallSwitchDef {
  return {
    x: SWITCH_X,
    y: randInt(SWITCH_Y_MIN, SWITCH_Y_MAX, rng),
    width: SWITCH_WIDTH,
    height: SWITCH_HEIGHT,
  };
}

/**
 * Distributes non-overlapping floor clusters left-to-right across [minX, maxX]
 * with guaranteed `>= minGapPx` horizontal clearance between adjacent clusters.
 */
function placeFloorClusters(
  clusters: readonly FloorCluster[],
  minX: number,
  maxX: number,
  minGapPx: number,
  rng: () => number,
): RoomPropDef[] {
  const ordered = shuffle(clusters, rng);
  const totalWidth = ordered.reduce((sum, c) => sum + c.width, 0);
  const totalMinGaps = Math.max(0, ordered.length - 1) * minGapPx;
  const availableSlack = Math.max(0, maxX - minX - totalWidth - totalMinGaps);

  // Split slack randomly across leading margin, internal gaps, and trailing margin
  const segmentCount = ordered.length + 1;
  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < segmentCount; i += 1) {
    const w = 0.25 + randFloat(0, 1, rng);
    weights.push(w);
    weightSum += w;
  }

  const props: RoomPropDef[] = [];
  let cursorX = minX + (availableSlack * weights[0]) / weightSum;

  for (let i = 0; i < ordered.length; i += 1) {
    const cluster = ordered[i];
    const centerX = Math.round(cursorX + cluster.width * 0.5);
    props.push(...cluster.build(centerX));
    cursorX += cluster.width;
    if (i < ordered.length - 1) {
      cursorX += minGapPx + (availableSlack * weights[i + 1]) / weightSum;
    }
  }

  return props;
}

function buildClassicBedroom(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);

  // 2 non-overlapping shelves: center-left & right-side near Dr. Claw (clear of wall switch)
  const centerWidth = randInt(178, 218, rng);
  const centerX = randInt(505, 655, rng);
  const centerY = randInt(368, 448, rng);

  const rightWidth = randInt(154, 188, rng);
  const centerRightEdge = centerX + centerWidth * 0.5;
  const minRightX = Math.max(
    880,
    Math.ceil(centerRightEdge + 36 + rightWidth * 0.5),
  );
  const maxRightX = Math.min(
    1015,
    Math.floor(SWITCH_X - SWITCH_WIDTH * 0.5 - 48 - rightWidth * 0.5),
  );
  const rightX = randInt(minRightX, Math.max(minRightX, maxRightX), rng);
  const rightY = randInt(338, 428, rng);

  const shelves = [
    { x: centerX, y: centerY, width: centerWidth, height: SHELF_HEIGHT },
    { x: rightX, y: rightY, width: rightWidth, height: SHELF_HEIGHT },
  ];

  // Floor clusters (guaranteed non-overlapping)
  const includeSecondPillow = randBool(rng, 0.55);
  const extraFloorCluster: FloorCluster = includeSecondPillow
    ? {
        width: 82,
        build: (cx) => [
          {
            id: 'pillow_extra',
            label: 'Beanbag Pillow',
            material: 'pillow',
            x: cx,
            y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
            width: 82,
            height: 44,
          },
        ],
      }
    : {
        width: 44,
        build: (cx) => [
          {
            id: 'bouncy_ball_floor',
            label: 'Bouncy Ball',
            material: 'rubber',
            x: cx,
            y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
            width: 44,
            height: 44,
          },
        ],
      };

  let litterBoxX = 760;
  const floorClusters: FloorCluster[] = [
    {
      width: 86,
      build: (cx) => [
        {
          id: 'pillow_shield',
          label: 'Fluffy Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 23 - STACK_CLEARANCE_PX,
          width: 86,
          height: 46,
        },
      ],
    },
    {
      width: 84,
      build: (cx) => {
        const chestH = 70;
        const chestY = FLOOR_Y - chestH * 0.5 - STACK_CLEARANCE_PX;
        const chestTop = chestY - chestH * 0.5;
        const jarH = 44;
        const jarY = chestTop - jarH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'toy_chest',
            label: 'Toy Chest',
            material: 'heavy_box',
            x: cx,
            y: chestY,
            width: 84,
            height: chestH,
          },
          {
            id: 'toy_jar',
            label: 'Heart Jar',
            material: 'breakable',
            x: cx,
            y: jarY,
            width: 44,
            height: jarH,
            powerUpDrop: 'heal',
          },
        ];
      },
    },
    {
      width: 124,
      build: (cx) => {
        const baseW = 56;
        const baseH = 54;
        const gap = 12;
        const baseY = FLOOR_Y - baseH * 0.5 - STACK_CLEARANCE_PX;
        const baseTop = baseY - baseH * 0.5;
        const topH = 40;
        const topY = baseTop - topH * 0.5 - STACK_CLEARANCE_PX;
        const topSurface = topY - topH * 0.5;
        const giftH = 44;
        const giftY = topSurface - giftH * 0.5 - STACK_CLEARANCE_PX;
        const offset = baseW * 0.5 + gap * 0.5;
        return [
          {
            id: 'wood_1',
            label: 'Wood Block',
            material: 'wood',
            x: cx - offset,
            y: baseY,
            width: baseW,
            height: baseH,
          },
          {
            id: 'wood_2',
            label: 'Wood Block',
            material: 'wood',
            x: cx + offset,
            y: baseY,
            width: baseW,
            height: baseH,
          },
          {
            id: 'wood_3',
            label: 'Wood Block',
            material: 'wood',
            x: cx,
            y: topY,
            width: 112,
            height: topH,
          },
          {
            id: 'gift_box',
            label: 'Gift Box',
            material: 'breakable',
            x: cx,
            y: giftY,
            width: 44,
            height: giftH,
            powerUpDrop: pickRandomPowerUpDrop(rng),
          },
        ];
      },
    },
    {
      width: 54,
      build: (cx) => [
        {
          id: 'piggy_bank',
          label: 'Piggy Bank',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 54,
          height: 48,
          powerUpDrop: 'revive',
        },
      ],
    },
    {
      width: LITTER_BOX_WIDTH,
      build: (cx) => {
        litterBoxX = cx;
        return [];
      },
    },
    extraFloorCluster,
  ];

  const props = placeFloorClusters(
    floorClusters,
    FLOOR_MIN_X,
    FLOOR_MAX_X,
    MIN_FLOOR_SLOT_GAP_PX,
    rng,
  );
  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  // Center shelf props: 3 stacked Plastic Cups + 1 Bouncy Ball (swappable left/right)
  const centerShelfTop = centerY - SHELF_HEIGHT * 0.5;
  const cupsOnLeft = randBool(rng, 0.5);
  const cupW = 36;
  const cupH = 40;
  const cupGap = 10;
  const cupBaseY = centerShelfTop - cupH * 0.5 - STACK_CLEARANCE_PX;
  const cupTopY = cupBaseY - cupH * 0.5 - 38 * 0.5 - STACK_CLEARANCE_PX;
  const ballSize = 44;
  const ballY = centerShelfTop - ballSize * 0.5 - STACK_CLEARANCE_PX;

  const cupGroupCenter = cupsOnLeft ? centerX - 34 : centerX + 34;
  const ballCenter = cupsOnLeft ? centerX + 52 : centerX - 52;
  const cupHalfOffset = cupW * 0.5 + cupGap * 0.5;

  props.push(
    {
      id: 'cup_1',
      label: 'Toy Cup',
      material: 'plastic',
      x: cupGroupCenter - cupHalfOffset,
      y: cupBaseY,
      width: cupW,
      height: cupH,
    },
    {
      id: 'cup_2',
      label: 'Toy Cup',
      material: 'plastic',
      x: cupGroupCenter + cupHalfOffset,
      y: cupBaseY,
      width: cupW,
      height: cupH,
    },
    {
      id: 'cup_3',
      label: 'Toy Cup',
      material: 'plastic',
      x: cupGroupCenter,
      y: cupTopY,
      width: cupW,
      height: 38,
    },
    {
      id: 'bouncy_ball',
      label: 'Bouncy Ball',
      material: 'rubber',
      x: ballCenter,
      y: ballY,
      width: ballSize,
      height: ballSize,
    },
  );

  // Right shelf props: Bedroom Lamp near Dr. Claw + bonus Plastic Cup
  const rightShelfTop = rightY - SHELF_HEIGHT * 0.5;
  const lampOnRight = randBool(rng, 0.65);
  const lampW = 48;
  const lampH = 64;
  const lampX = lampOnRight ? rightX + 26 : rightX - 26;
  const cup4X = lampOnRight ? rightX - 36 : rightX + 36;

  props.push(
    {
      id: 'bedroom_lamp',
      label: 'Bedroom Lamp',
      material: 'lamp',
      x: lampX,
      y: rightShelfTop - lampH * 0.5 - STACK_CLEARANCE_PX,
      width: lampW,
      height: lampH,
    },
    {
      id: 'cup_4',
      label: 'Toy Cup',
      material: 'plastic',
      x: cup4X,
      y: rightShelfTop - 19 - STACK_CLEARANCE_PX,
      width: 34,
      height: 38,
    },
  );

  return {
    id: 'classic_bedroom',
    name: 'Classic Kids Bedroom',
    description:
      'Blocks, pillows, bouncy ball, piggy bank, ceiling fan, litter box, and a shock lamp near Dr. Claw.',
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    shelves,
    props,
  };
}

function buildSuperStinkArena(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);

  const twoShelves = randBool(rng, 0.55);
  const rightWidth = randInt(174, 206, rng);
  const maxRightX = Math.min(
    995,
    Math.floor(SWITCH_X - SWITCH_WIDTH * 0.5 - 48 - rightWidth * 0.5),
  );
  const rightX = randInt(860, Math.max(860, maxRightX), rng);
  const rightY = randInt(355, 435, rng);

  const shelves: Array<{ x: number; y: number; width: number; height: number }> = [
    { x: rightX, y: rightY, width: rightWidth, height: SHELF_HEIGHT },
  ];

  let leftShelf: { x: number; y: number; width: number; height: number } | null = null;
  if (twoShelves) {
    const leftWidth = randInt(156, 186, rng);
    const maxLeftX = Math.min(
      620,
      Math.floor(rightX - rightWidth * 0.5 - 42 - leftWidth * 0.5),
    );
    const leftX = randInt(460, Math.max(460, maxLeftX), rng);
    const leftY = randInt(385, 450, rng);
    leftShelf = { x: leftX, y: leftY, width: leftWidth, height: SHELF_HEIGHT };
    shelves.unshift(leftShelf);
  }

  let litterBoxX = 820;
  const floorClusters: FloorCluster[] = [
    {
      width: 96,
      build: (cx) => [
        {
          id: 'arena_pillow',
          label: 'Beanbag Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 96,
          height: 48,
        },
      ],
    },
    {
      width: 48,
      build: (cx) => [
        {
          id: 'arena_ball_1',
          label: 'Bouncy Ball 1',
          material: 'rubber',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 48,
          height: 48,
        },
      ],
    },
    {
      width: 48,
      build: (cx) => [
        {
          id: 'arena_ball_2',
          label: 'Bouncy Ball 2',
          material: 'rubber',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 48,
          height: 48,
        },
      ],
    },
    {
      width: 54,
      build: (cx) => [
        {
          id: 'arena_bank',
          label: 'Revive Bank',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 54,
          height: 48,
          powerUpDrop: 'revive',
        },
      ],
    },
    {
      width: 46,
      build: (cx) => [
        {
          id: 'arena_gift_box',
          label: 'Gift Box',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 23 - STACK_CLEARANCE_PX,
          width: 46,
          height: 46,
          powerUpDrop: pickRandomPowerUpDrop(rng),
        },
      ],
    },
    {
      width: LITTER_BOX_WIDTH,
      build: (cx) => {
        litterBoxX = cx;
        return [];
      },
    },
  ];

  if (!leftShelf) {
    floorClusters.push({
      width: 44,
      build: (cx) => [
        {
          id: 'arena_heart_jar',
          label: 'Heart Jar',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
          powerUpDrop: 'heal',
        },
      ],
    });
  }

  const props = placeFloorClusters(
    floorClusters,
    FLOOR_MIN_X,
    FLOOR_MAX_X,
    MIN_FLOOR_SLOT_GAP_PX,
    rng,
  );
  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  // Right shelf: Shock Lamp flanked by 2 Toy Cups
  const rightTop = rightY - SHELF_HEIGHT * 0.5;
  props.push(
    {
      id: 'arena_lamp_1',
      label: 'Shock Lamp',
      material: 'lamp',
      x: rightX,
      y: rightTop - 32 - STACK_CLEARANCE_PX,
      width: 48,
      height: 64,
    },
    {
      id: 'arena_cup_1',
      label: 'Toy Cup',
      material: 'plastic',
      x: rightX - 56,
      y: rightTop - 21 - STACK_CLEARANCE_PX,
      width: 36,
      height: 42,
    },
    {
      id: 'arena_cup_2',
      label: 'Toy Cup',
      material: 'plastic',
      x: rightX + 56,
      y: rightTop - 21 - STACK_CLEARANCE_PX,
      width: 36,
      height: 42,
    },
  );

  // Optional left shelf: 3rd Bouncy Ball + Heart Jar
  if (leftShelf) {
    const leftTop = leftShelf.y - SHELF_HEIGHT * 0.5;
    const swap = randBool(rng, 0.5);
    props.push(
      {
        id: 'arena_ball_3',
        label: 'Bouncy Ball 3',
        material: 'rubber',
        x: leftShelf.x + (swap ? -36 : 36),
        y: leftTop - 22 - STACK_CLEARANCE_PX,
        width: 44,
        height: 44,
      },
      {
        id: 'arena_heart_jar',
        label: 'Heart Jar',
        material: 'breakable',
        x: leftShelf.x + (swap ? 36 : -36),
        y: leftTop - 22 - STACK_CLEARANCE_PX,
        width: 44,
        height: 44,
        powerUpDrop: 'heal',
      },
    );
  }

  return {
    id: 'super_stink_arena',
    name: 'Super Stink Playground',
    description:
      'Wide-open bouncy room built for testing Stinky + Pinky combos, fan boosts, litter box, and lamp shocks.',
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    shelves,
    props,
  };
}

function buildChaosStressTest(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);
  const litterBox: LitterBoxDef = {
    x: randInt(768, 780, rng),
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  const shelves = [
    { x: 560, y: 390, width: 420, height: 20 },
    { x: 660, y: 230, width: 380, height: 20 },
    { x: 860, y: 470, width: 140, height: 20 },
  ];

  const props: RoomPropDef[] = [];
  const gridMaterials: MaterialType[] = shuffle(
    Array.from({ length: 30 }, (_, idx) =>
      idx % 3 === 0 ? 'plastic' : idx % 4 === 0 ? 'pillow' : 'wood',
    ),
    rng,
  );

  let idx = 0;
  for (let col = 0; col < 6; col += 1) {
    for (let row = 0; row < 5; row += 1) {
      const mat = gridMaterials[idx];
      idx += 1;
      props.push({
        id: `chaos_grid_${idx}`,
        label: mat === 'plastic' ? 'Cup' : mat === 'pillow' ? 'Pillow' : 'Block',
        material: mat,
        x: 394 + col * 58,
        y: FLOOR_Y - 23 - row * 46,
        width: 48,
        height: 44,
      });
    }
  }

  // 6 Bouncy balls perched along upper mid-air/shelf band
  const upperShelfTop = shelves[1].y - shelves[1].height * 0.5;
  for (let i = 0; i < 6; i += 1) {
    props.push({
      id: `chaos_ball_${i + 1}`,
      label: `Bouncy Ball ${i + 1}`,
      material: 'rubber',
      x: 495 + i * 64,
      y: upperShelfTop - 20 - STACK_CLEARANCE_PX,
      width: 40,
      height: 40,
    });
  }

  // 4 Shock Lamps on the right floor (cleanly right of the Litter Box)
  for (let i = 0; i < 4; i += 1) {
    props.push({
      id: `chaos_lamp_${i + 1}`,
      label: `Lamp ${i + 1}`,
      material: 'lamp',
      x: 862 + i * 56,
      y: FLOOR_Y - 29 - STACK_CLEARANCE_PX,
      width: 42,
      height: 58,
    });
  }

  // 4 Piggy Banks above upper shelf with shuffled revive/heal drops
  const bankDrops = shuffle(['revive', 'heal', 'revive', 'heal'] as const, rng);
  for (let i = 0; i < 4; i += 1) {
    props.push({
      id: `chaos_bank_${i + 1}`,
      label: `Piggy Bank ${i + 1}`,
      material: 'breakable',
      x: 525 + i * 90,
      y: upperShelfTop - 66 - STACK_CLEARANCE_PX,
      width: 44,
      height: 42,
      powerUpDrop: bankDrops[i],
    });
  }

  // 8 Plastic cups on lower center shelf
  const lowerShelfTop = shelves[0].y - shelves[0].height * 0.5;
  for (let i = 0; i < 8; i += 1) {
    props.push({
      id: `chaos_cup_${i + 1}`,
      label: `Cup ${i + 1}`,
      material: 'plastic',
      x: 385 + i * 48,
      y: lowerShelfTop - 18 - STACK_CLEARANCE_PX,
      width: 34,
      height: 36,
    });
  }

  // 2 Heavy toy chests (floor left + right shelf)
  const rightShelfTop = shelves[2].y - shelves[2].height * 0.5;
  props.push(
    {
      id: 'chaos_chest_1',
      label: 'Toy Chest 1',
      material: 'heavy_box',
      x: 316,
      y: FLOOR_Y - 35 - STACK_CLEARANCE_PX,
      width: 70,
      height: 70,
    },
    {
      id: 'chaos_chest_2',
      label: 'Toy Chest 2',
      material: 'heavy_box',
      x: shelves[2].x,
      y: rightShelfTop - 32 - STACK_CLEARANCE_PX,
      width: 72,
      height: 64,
    },
  );

  return {
    id: 'chaos_stress_test',
    name: 'Chaos Stress Test (50+ Objects)',
    description:
      'Heavy multi-object stress benchmark for 60 FPS Box2D v3 + Phaser 4 collision performance.',
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...CHAOS_DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    shelves,
    props,
  };
}

/**
 * Procedurally generates a fresh, non-overlapping, Zod-validated bedroom layout
 * for the given preset using `rng` (deterministic when given a seeded PRNG).
 */
export function generateRandomizedRoomPreset(
  presetId: RoomPresetId,
  rng: () => number = Math.random,
): RoomPresetDef {
  let preset: RoomPresetDef;
  switch (presetId) {
    case 'classic_bedroom':
      preset = buildClassicBedroom(rng);
      break;
    case 'super_stink_arena':
      preset = buildSuperStinkArena(rng);
      break;
    case 'chaos_stress_test':
      preset = buildChaosStressTest(rng);
      break;
  }

  return RoomPresetSchema.parse(preset);
}
