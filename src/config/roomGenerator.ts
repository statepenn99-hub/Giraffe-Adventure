import {
  FLOOR_Y,
  getRoomPreset,
  RoomPresetSchema,
  WALL_THICKNESS,
  WIDE_WORLD_WIDTH,
  WORLD_WIDTH,
} from './defaults.ts';
import { pickRandomPowerUpDrop } from '../game/rules.ts';
import type {
  BedroomDeskDef,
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
const ODIE_POS = { x: 1095, y: FLOOR_Y - 84 } as const;
const PINK_OOGI_POS = { x: 2350, y: FLOOR_Y - 121 } as const;
const KITCHEN_TABLE_X_MIN = 490;
const KITCHEN_TABLE_X_MAX = 740;
const KITCHEN_FLOOR_MAX_X = 965;
const FAMILY_TABLE_WIDTH = 340;
const FAMILY_TABLE_HEIGHT = 184;
const FAMILY_TABLE_TOP_THICKNESS = 42;
const FAMILY_TABLE_Y = FLOOR_Y - FAMILY_TABLE_HEIGHT * 0.5;
const FAMILY_TABLE_TOP_Y = FLOOR_Y - FAMILY_TABLE_HEIGHT;
const FAMILY_TABLE_X_MIN = 1080;
const FAMILY_TABLE_X_MAX = 1480;
const FAMILY_FLOOR_MIN_X = 380;
const FAMILY_FLOOR_MAX_X = 2110;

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

const FLOOR_MIN_X = 285;
const FLOOR_MAX_X = 1025;
const MIN_FLOOR_SLOT_GAP_PX = 12;
const STACK_CLEARANCE_PX = 1;

const LITTER_BOX_WIDTH = 96;
const LITTER_BOX_HEIGHT = 34;
const LITTER_BOX_Y = FLOOR_Y - LITTER_BOX_HEIGHT * 0.5;

const DESK_WIDTH = 320;
const DESK_HEIGHT = 200;
const DESK_TOP_THICKNESS = 44;
const DESK_Y = FLOOR_Y - DESK_HEIGHT * 0.5;
const DESK_TOP_Y = FLOOR_Y - DESK_HEIGHT;
const DESK_X_MIN = 510;
const DESK_X_MAX = 795;

interface ClusterSlot {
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
 * Distributes non-overlapping clusters left-to-right across [minX, maxX]
 * with guaranteed `>= minGapPx` horizontal clearance between adjacent clusters.
 */
function placeClustersInRange(
  clusters: readonly ClusterSlot[],
  minX: number,
  maxX: number,
  minGapPx: number,
  rng: () => number,
): RoomPropDef[] {
  if (clusters.length === 0) {
    return [];
  }
  const ordered = shuffle(clusters, rng);
  const totalWidth = ordered.reduce((sum, c) => sum + c.width, 0);
  const totalMinGaps = Math.max(0, ordered.length - 1) * minGapPx;
  const availableSlack = Math.max(0, maxX - minX - totalWidth - totalMinGaps);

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

function requiredWidth(clusters: readonly ClusterSlot[], minGapPx: number): number {
  if (clusters.length === 0) {
    return 0;
  }
  return (
    clusters.reduce((sum, c) => sum + c.width, 0) +
    Math.max(0, clusters.length - 1) * minGapPx
  );
}

/**
 * Assigns tall clusters (height > 85px) strictly outside the Desk span,
 * and distributes low clusters (height <= 56px) across the open Under-Desk tunnel
 * and any remaining open side-floor space with zero overlaps!
 */
function placeFloorAroundOpenDesk(
  deskX: number,
  tallClusters: readonly ClusterSlot[],
  lowClusters: readonly ClusterSlot[],
  rng: () => number,
): RoomPropDef[] {
  const leftZone = { minX: FLOOR_MIN_X, maxX: deskX - DESK_WIDTH * 0.5 - 8 };
  const underZone = {
    minX: deskX - DESK_WIDTH * 0.5 + 14,
    maxX: deskX + DESK_WIDTH * 0.5 - 14,
  };
  const rightZone = { minX: deskX + DESK_WIDTH * 0.5 + 8, maxX: FLOOR_MAX_X };

  const leftList: ClusterSlot[] = [];
  const underList: ClusterSlot[] = [];
  const rightList: ClusterSlot[] = [];

  const canFit = (
    zone: { minX: number; maxX: number },
    existing: readonly ClusterSlot[],
    candidate: ClusterSlot,
  ): boolean => {
    const span = zone.maxX - zone.minX;
    return requiredWidth([...existing, candidate], MIN_FLOOR_SLOT_GAP_PX) <= span;
  };

  // 1. Place tall clusters strictly outside the desk (LeftZone or RightZone)
  const shuffledTall = shuffle(tallClusters, rng);
  for (const cluster of shuffledTall) {
    const fitsLeft = canFit(leftZone, leftList, cluster);
    const fitsRight = canFit(rightZone, rightList, cluster);
    if (fitsLeft && fitsRight) {
      if (randBool(rng, 0.5)) {
        leftList.push(cluster);
      } else {
        rightList.push(cluster);
      }
    } else if (fitsLeft) {
      leftList.push(cluster);
    } else if (fitsRight) {
      rightList.push(cluster);
    }
  }

  // 2. Place low clusters in LeftZone, UnderDeskZone, or RightZone (preferring a nice spread!)
  const shuffledLow = shuffle(lowClusters, rng);
  for (const cluster of shuffledLow) {
    const candidates: Array<{
      zone: { minX: number; maxX: number };
      list: ClusterSlot[];
    }> = [];
    if (canFit(leftZone, leftList, cluster)) {
      candidates.push({ zone: leftZone, list: leftList });
    }
    if (canFit(underZone, underList, cluster)) {
      candidates.push({ zone: underZone, list: underList });
    }
    if (canFit(rightZone, rightList, cluster)) {
      candidates.push({ zone: rightZone, list: rightList });
    }
    if (candidates.length > 0) {
      const pick = candidates[randInt(0, candidates.length - 1, rng)];
      pick.list.push(cluster);
    }
  }

  return [
    ...placeClustersInRange(
      leftList,
      leftZone.minX,
      leftZone.maxX,
      MIN_FLOOR_SLOT_GAP_PX,
      rng,
    ),
    ...placeClustersInRange(
      underList,
      underZone.minX,
      underZone.maxX,
      MIN_FLOOR_SLOT_GAP_PX,
      rng,
    ),
    ...placeClustersInRange(
      rightList,
      rightZone.minX,
      rightZone.maxX,
      MIN_FLOOR_SLOT_GAP_PX,
      rng,
    ),
  ];
}

function buildClassicBedroom(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);
  const deskX = randInt(DESK_X_MIN, DESK_X_MAX, rng);

  const desk: BedroomDeskDef = {
    x: deskX,
    y: DESK_Y,
    width: DESK_WIDTH,
    height: DESK_HEIGHT,
    topThickness: DESK_TOP_THICKNESS,
  };

  let litterBoxX = deskX;

  const tallClusters: ClusterSlot[] = [
    {
      width: 82,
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
            width: 82,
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
      width: 112,
      build: (cx) => {
        const baseW = 50;
        const baseH = 54;
        const gap = 10;
        const baseY = FLOOR_Y - baseH * 0.5 - STACK_CLEARANCE_PX;
        const baseTop = baseY - baseH * 0.5;
        const topH = 40;
        const topY = baseTop - topH * 0.5 - STACK_CLEARANCE_PX;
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
            width: 104,
            height: topH,
          },
        ];
      },
    },
  ];

  const lowClusters: ClusterSlot[] = [
    {
      width: 82,
      build: (cx) => [
        {
          id: 'pillow_shield',
          label: 'Fluffy Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 23 - STACK_CLEARANCE_PX,
          width: 82,
          height: 46,
        },
      ],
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
  ];

  const floorProps = placeFloorAroundOpenDesk(
    deskX,
    tallClusters,
    lowClusters,
    rng,
  );

  // Wide 320px Desk tabletop stations (Lamp, Bouncy Ball, 3-Cup Pyramid, Gift Box)
  const deskStations: ClusterSlot[] = [
    {
      width: 48,
      build: (cx) => [
        {
          id: 'bedroom_lamp',
          label: 'Bedroom Lamp',
          material: 'lamp',
          x: cx,
          y: DESK_TOP_Y - 32 - STACK_CLEARANCE_PX,
          width: 48,
          height: 64,
        },
      ],
    },
    {
      width: 44,
      build: (cx) => [
        {
          id: 'bouncy_ball',
          label: 'Bouncy Ball',
          material: 'rubber',
          x: cx,
          y: DESK_TOP_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
        },
      ],
    },
    {
      width: 74,
      build: (cx) => {
        const cupW = 34;
        const cupH = 38;
        const topCupH = 36;
        const baseY = DESK_TOP_Y - cupH * 0.5 - STACK_CLEARANCE_PX;
        const topY = baseY - cupH * 0.5 - topCupH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'cup_1',
            label: 'Toy Cup',
            material: 'plastic',
            x: cx - 19,
            y: baseY,
            width: cupW,
            height: cupH,
          },
          {
            id: 'cup_2',
            label: 'Toy Cup',
            material: 'plastic',
            x: cx + 19,
            y: baseY,
            width: cupW,
            height: cupH,
          },
          {
            id: 'cup_3',
            label: 'Toy Cup',
            material: 'plastic',
            x: cx,
            y: topY,
            width: cupW,
            height: topCupH,
          },
        ];
      },
    },
    {
      width: 44,
      build: (cx) => [
        {
          id: 'gift_box',
          label: 'Gift Box',
          material: 'breakable',
          x: cx,
          y: DESK_TOP_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
          powerUpDrop: pickRandomPowerUpDrop(rng),
        },
      ],
    },
  ];

  const tabletopProps = placeClustersInRange(
    deskStations,
    deskX - DESK_WIDTH * 0.5 + 10,
    deskX + DESK_WIDTH * 0.5 - 10,
    12,
    rng,
  );

  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  return {
    id: 'classic_bedroom',
    name: 'Classic Kids Bedroom',
    description:
      'Open-underneath desk, blocks, pillows, bouncy ball, piggy bank, ceiling fan, litter box, and a shock lamp.',
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    desk,
    shelves: [],
    props: [...floorProps, ...tabletopProps],
  };
}

function buildSuperStinkArena(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);
  const deskX = randInt(DESK_X_MIN, DESK_X_MAX, rng);

  const desk: BedroomDeskDef = {
    x: deskX,
    y: DESK_Y,
    width: DESK_WIDTH,
    height: DESK_HEIGHT,
    topThickness: DESK_TOP_THICKNESS,
  };

  let litterBoxX = deskX;

  const lowClusters: ClusterSlot[] = [
    {
      width: 92,
      build: (cx) => [
        {
          id: 'arena_pillow',
          label: 'Beanbag Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 92,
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
      width: LITTER_BOX_WIDTH,
      build: (cx) => {
        litterBoxX = cx;
        return [];
      },
    },
  ];

  const floorProps = placeFloorAroundOpenDesk(deskX, [], lowClusters, rng);

  const deskStations: ClusterSlot[] = [
    {
      width: 48,
      build: (cx) => [
        {
          id: 'arena_lamp_1',
          label: 'Shock Lamp',
          material: 'lamp',
          x: cx,
          y: DESK_TOP_Y - 32 - STACK_CLEARANCE_PX,
          width: 48,
          height: 64,
        },
      ],
    },
    {
      width: 44,
      build: (cx) => [
        {
          id: 'arena_heart_jar',
          label: 'Heart Jar',
          material: 'breakable',
          x: cx,
          y: DESK_TOP_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
          powerUpDrop: 'heal',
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
          y: DESK_TOP_Y - 23 - STACK_CLEARANCE_PX,
          width: 46,
          height: 46,
          powerUpDrop: pickRandomPowerUpDrop(rng),
        },
      ],
    },
    {
      width: 36,
      build: (cx) => {
        const cupH = 38;
        const cup1Y = DESK_TOP_Y - cupH * 0.5 - STACK_CLEARANCE_PX;
        const cup2Y = cup1Y - cupH - STACK_CLEARANCE_PX;
        return [
          {
            id: 'arena_cup_1',
            label: 'Toy Cup',
            material: 'plastic',
            x: cx,
            y: cup1Y,
            width: 36,
            height: cupH,
          },
          {
            id: 'arena_cup_2',
            label: 'Toy Cup',
            material: 'plastic',
            x: cx,
            y: cup2Y,
            width: 36,
            height: cupH,
          },
        ];
      },
    },
  ];

  const tabletopProps = placeClustersInRange(
    deskStations,
    deskX - DESK_WIDTH * 0.5 + 12,
    deskX + DESK_WIDTH * 0.5 - 12,
    14,
    rng,
  );

  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  return {
    id: 'super_stink_arena',
    name: 'Super Stink Playground',
    description:
      'Wide-open bouncy room with fly-under desk built for Stinky + Pinky combos, fan boosts, litter box, and lamp shocks.',
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    desk,
    shelves: [],
    props: [...floorProps, ...tabletopProps],
  };
}

function buildChaosStressTest(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);

  const deskX = randInt(600, 650, rng);
  const litterOnLeftOfTunnel = randBool(rng, 0.5);
  const litterBoxX = litterOnLeftOfTunnel ? deskX - 74 : deskX + 74;

  const desk: BedroomDeskDef = {
    x: deskX,
    y: DESK_Y,
    width: DESK_WIDTH,
    height: DESK_HEIGHT,
    topThickness: DESK_TOP_THICKNESS,
  };
  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  const props: RoomPropDef[] = [];

  // Band 1 (Left of Desk, x = 306..406): 3 cols x 5 rows = 15 props
  const leftCols = [306, 356, 406];
  const leftRowH = 42;
  const leftMaterials: MaterialType[] = shuffle(
    Array.from({ length: 13 }, (_, i) =>
      i % 3 === 0 ? 'plastic' : i % 4 === 0 ? 'pillow' : 'wood',
    ),
    rng,
  );
  let leftMatIdx = 0;
  let gridSeq = 1;

  leftCols.forEach((colX, col) => {
    if (col === 0) {
      const chestH = 68;
      const chestY = FLOOR_Y - chestH * 0.5 - STACK_CLEARANCE_PX;
      const chestTop = chestY - chestH * 0.5;
      const blkY1 = chestTop - leftRowH * 0.5 - STACK_CLEARANCE_PX;
      const blkY2 = blkY1 - leftRowH - STACK_CLEARANCE_PX;
      const blkY3 = blkY2 - leftRowH - STACK_CLEARANCE_PX;
      const lampH = 58;
      const lampY = blkY3 - leftRowH * 0.5 - lampH * 0.5 - STACK_CLEARANCE_PX;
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
        ...[blkY1, blkY2, blkY3].map((by) => {
          const mat = leftMaterials[leftMatIdx++];
          return {
            id: `chaos_grid_${gridSeq++}`,
            label: mat === 'plastic' ? 'Cup' : mat === 'pillow' ? 'Pillow' : 'Block',
            material: mat,
            x: colX,
            y: by,
            width: 42,
            height: leftRowH,
          };
        }),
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
      const mat = leftMaterials[leftMatIdx++];
      props.push({
        id: `chaos_grid_${gridSeq++}`,
        label: mat === 'plastic' ? 'Cup' : mat === 'pillow' ? 'Pillow' : 'Block',
        material: mat,
        x: colX,
        y:
          FLOOR_Y -
          leftRowH * 0.5 -
          STACK_CLEARANCE_PX -
          row * (leftRowH + STACK_CLEARANCE_PX),
        width: 44,
        height: leftRowH,
      });
    }
  });

  // Band 2 (Wide 320px Desk tabletop): 6 cols x 4 rows = 24 props
  const deskCols = [
    deskX - 125,
    deskX - 75,
    deskX - 25,
    deskX + 25,
    deskX + 75,
    deskX + 125,
  ];
  const bankDrops = shuffle(['revive', 'heal', 'revive', 'heal'] as const, rng);
  const r1Slots = shuffle(
    ['breakable', 'breakable', 'breakable', 'breakable', 'wood', 'wood'] as const,
    rng,
  );
  const r2Slots = shuffle(
    ['rubber', 'rubber', 'rubber', 'rubber', 'wood', 'wood'] as const,
    rng,
  );

  const r0H = 36;
  const r1H = 38;
  const r2H = 40;
  const r3H = 36;
  const r0Y = DESK_TOP_Y - r0H * 0.5 - STACK_CLEARANCE_PX;
  const r1Y = r0Y - r0H * 0.5 - r1H * 0.5 - STACK_CLEARANCE_PX;
  const r2Y = r1Y - r1H * 0.5 - r2H * 0.5 - STACK_CLEARANCE_PX;
  const r3Y = r2Y - r2H * 0.5 - r3H * 0.5 - STACK_CLEARANCE_PX;

  let ballSeq = 1;
  let bankSeq = 1;
  let cupSeq = 1;
  let deskBlkSeq = 1;

  deskCols.forEach((cx, colIdx) => {
    const r1Mat = r1Slots[colIdx];
    const r2Mat = r2Slots[colIdx];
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
      r1Mat === 'breakable'
        ? {
            id: `chaos_bank_${bankSeq}`,
            label: `Piggy Bank ${bankSeq}`,
            material: 'breakable',
            x: cx,
            y: r1Y,
            width: 40,
            height: r1H,
            powerUpDrop: bankDrops[(bankSeq++ - 1) % bankDrops.length],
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
      r2Mat === 'rubber'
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

  // Band 3 (Underneath open 122px Desk tunnel, strictly below deskApronBottomY): 5 props
  const lowCols = litterOnLeftOfTunnel
    ? [deskX + 14, deskX + 68, deskX + 118]
    : [deskX - 118, deskX - 68, deskX - 14];
  props.push(
    {
      id: 'chaos_under_pillow_1',
      label: 'Pillow',
      material: 'pillow',
      x: lowCols[0],
      y: FLOOR_Y - 21 - STACK_CLEARANCE_PX,
      width: 44,
      height: 42,
    },
    {
      id: `chaos_ball_${ballSeq++}`,
      label: `Bouncy Ball ${ballSeq - 1}`,
      material: 'rubber',
      x: lowCols[0],
      y: FLOOR_Y - 42 - 20 - STACK_CLEARANCE_PX * 2,
      width: 40,
      height: 40,
    },
    {
      id: 'chaos_under_pillow_2',
      label: 'Pillow',
      material: 'pillow',
      x: lowCols[1],
      y: FLOOR_Y - 21 - STACK_CLEARANCE_PX,
      width: 44,
      height: 42,
    },
    {
      id: `chaos_ball_${ballSeq++}`,
      label: `Bouncy Ball ${ballSeq - 1}`,
      material: 'rubber',
      x: lowCols[1],
      y: FLOOR_Y - 42 - 20 - STACK_CLEARANCE_PX * 2,
      width: 40,
      height: 40,
    },
    {
      id: 'chaos_under_cup_1',
      label: 'Cup',
      material: 'plastic',
      x: lowCols[2],
      y: FLOOR_Y - 19 - STACK_CLEARANCE_PX,
      width: 36,
      height: 38,
    },
  );

  // Band 4 (Right of Desk, x = 844..1000): 4 cols x 3 rows = 12 props (56 total!)
  const rightCols = [844, 896, 948, 1000];
  const lampH = 58;
  const chest2H = 64;
  const chest2Y = FLOOR_Y - chest2H * 0.5 - STACK_CLEARANCE_PX;
  const chest2Top = chest2Y - chest2H * 0.5;
  const lamp1Y = chest2Top - lampH * 0.5 - STACK_CLEARANCE_PX;
  const cupTop1Y = lamp1Y - lampH * 0.5 - 18 - STACK_CLEARANCE_PX;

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
    const baseY = FLOOR_Y - 21 - STACK_CLEARANCE_PX;
    const midY = FLOOR_Y - 42 - 21 - STACK_CLEARANCE_PX * 2;
    const topY =
      FLOOR_Y - 84 - (i <= 2 ? lampH * 0.5 : 18) - STACK_CLEARANCE_PX * 3;
    props.push(
      {
        id: `chaos_grid_${gridSeq++}`,
        label: 'Block',
        material: 'wood',
        x: rx,
        y: baseY,
        width: 44,
        height: 42,
      },
      {
        id: `chaos_grid_${gridSeq++}`,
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

  return {
    id: 'chaos_stress_test',
    name: 'Chaos Stress Test (50+ Objects)',
    description:
      'Heavy multi-object stress benchmark for 60 FPS Box2D v3 + Phaser 4 collision performance.',
    theme: 'bedroom',
    bossId: 'dr_claw',
    hasCeilingFan: true,
    hasLitterBox: true,
    hasBlowingCurtains: true,
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...CHAOS_DR_CLAW_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    desk,
    shelves: [],
    props,
  };
}

function buildKitchenRoom(rng: () => number): RoomPresetDef {
  const ceilingFan = createRandomCeilingFan(rng);
  const wallSwitch = createRandomWallSwitch(rng);
  const tableX = randInt(KITCHEN_TABLE_X_MIN, KITCHEN_TABLE_X_MAX, rng);

  const desk: BedroomDeskDef = {
    x: tableX,
    y: DESK_Y,
    width: DESK_WIDTH,
    height: DESK_HEIGHT,
    topThickness: DESK_TOP_THICKNESS,
  };

  // Floor clusters around & underneath the open 320x200 Kitchen Table
  // (156px open tunnel height accommodates all kitchen floor props cleanly below apron!)
  let litterBoxX = tableX;
  const floorClusters: ClusterSlot[] = [
    {
      width: 78,
      build: (cx) => {
        const potH = 64;
        const potY = FLOOR_Y - potH * 0.5 - STACK_CLEARANCE_PX;
        const potTop = potY - potH * 0.5;
        const milkH = 48;
        const milkY = potTop - milkH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'kitchen_stockpot_1',
            label: 'Stock Pot',
            material: 'heavy_box',
            x: cx,
            y: potY,
            width: 76,
            height: potH,
          },
          {
            id: 'kitchen_milk_bottle',
            label: 'Milk Bottle',
            material: 'breakable',
            x: cx,
            y: milkY,
            width: 40,
            height: milkH,
            powerUpDrop: 'heal',
          },
        ];
      },
    },
    {
      width: 106,
      build: (cx) => {
        const baseW = 48;
        const baseH = 48;
        const gap = 8;
        const baseY = FLOOR_Y - baseH * 0.5 - STACK_CLEARANCE_PX;
        const baseTop = baseY - baseH * 0.5;
        const topH = 36;
        const topY = baseTop - topH * 0.5 - STACK_CLEARANCE_PX;
        const offset = baseW * 0.5 + gap * 0.5;
        return [
          {
            id: 'kitchen_cutting_board_1',
            label: 'Cutting Board',
            material: 'wood',
            x: cx - offset,
            y: baseY,
            width: baseW,
            height: baseH,
          },
          {
            id: 'kitchen_cutting_board_2',
            label: 'Cutting Board',
            material: 'wood',
            x: cx + offset,
            y: baseY,
            width: baseW,
            height: baseH,
          },
          {
            id: 'kitchen_cutting_board_3',
            label: 'Cutting Board',
            material: 'wood',
            x: cx,
            y: topY,
            width: 98,
            height: topH,
          },
        ];
      },
    },
    {
      width: 78,
      build: (cx) => [
        {
          id: 'kitchen_oven_mitt_1',
          label: 'Oven Mitt',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
          width: 78,
          height: 44,
        },
      ],
    },
    {
      width: 54,
      build: (cx) => [
        {
          id: 'kitchen_cookie_jar',
          label: 'Cookie Jar',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 26 - STACK_CLEARANCE_PX,
          width: 54,
          height: 52,
          powerUpDrop: 'revive',
        },
      ],
    },
    {
      width: 42,
      build: (cx) => [
        {
          id: 'kitchen_tennis_ball_2',
          label: "Odie's Tennis Ball",
          material: 'rubber',
          x: cx,
          y: FLOOR_Y - 21 - STACK_CLEARANCE_PX,
          width: 42,
          height: 42,
        },
      ],
    },
    // Placeholder non-overlapping slot for schema-compliant litterBox (not spawned in Kitchen)
    {
      width: LITTER_BOX_WIDTH,
      build: (cx) => {
        litterBoxX = cx;
        return [];
      },
    },
  ];

  // Distribute floor clusters across [FLOOR_MIN_X, KITCHEN_FLOOR_MAX_X] leaving Odie's Shake zone clear!
  const floorProps = placeClustersInRange(
    floorClusters,
    FLOOR_MIN_X,
    KITCHEN_FLOOR_MAX_X,
    MIN_FLOOR_SLOT_GAP_PX,
    rng,
  );

  // Wide 320px Kitchen Table tabletop stations (Shock Toaster, Tennis Ball, Cereal Pyramid, Treat Box)
  const tabletopStations: ClusterSlot[] = [
    {
      width: 52,
      build: (cx) => [
        {
          id: 'kitchen_toaster',
          label: 'Shock Toaster',
          material: 'lamp',
          x: cx,
          y: DESK_TOP_Y - 26 - STACK_CLEARANCE_PX,
          width: 52,
          height: 52,
        },
      ],
    },
    {
      width: 42,
      build: (cx) => [
        {
          id: 'kitchen_tennis_ball_1',
          label: "Odie's Tennis Ball",
          material: 'rubber',
          x: cx,
          y: DESK_TOP_Y - 21 - STACK_CLEARANCE_PX,
          width: 42,
          height: 42,
        },
      ],
    },
    {
      width: 74,
      build: (cx) => {
        const boxW = 34;
        const boxH = 42;
        const topBoxH = 40;
        const baseY = DESK_TOP_Y - boxH * 0.5 - STACK_CLEARANCE_PX;
        const topY = baseY - boxH * 0.5 - topBoxH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'kitchen_cereal_1',
            label: 'Cereal Box',
            material: 'plastic',
            x: cx - 19,
            y: baseY,
            width: boxW,
            height: boxH,
          },
          {
            id: 'kitchen_cereal_2',
            label: 'Cereal Box',
            material: 'plastic',
            x: cx + 19,
            y: baseY,
            width: boxW,
            height: boxH,
          },
          {
            id: 'kitchen_cereal_3',
            label: 'Cereal Box',
            material: 'plastic',
            x: cx,
            y: topY,
            width: boxW,
            height: topBoxH,
          },
        ];
      },
    },
    {
      width: 46,
      build: (cx) => [
        {
          id: 'kitchen_treat_box',
          label: 'Treat Box',
          material: 'breakable',
          x: cx,
          y: DESK_TOP_Y - 23 - STACK_CLEARANCE_PX,
          width: 46,
          height: 46,
          powerUpDrop: pickRandomPowerUpDrop(rng),
        },
      ],
    },
  ];

  const tabletopProps = placeClustersInRange(
    tabletopStations,
    tableX - DESK_WIDTH * 0.5 + 10,
    tableX + DESK_WIDTH * 0.5 - 10,
    12,
    rng,
  );

  const litterBox: LitterBoxDef = {
    x: litterBoxX,
    y: LITTER_BOX_Y,
    width: LITTER_BOX_WIDTH,
    height: LITTER_BOX_HEIGHT,
  };

  return {
    id: 'kitchen',
    name: 'Family Kitchen',
    description:
      'Open-underneath Kitchen Table, Shock Toaster, Cookie Jar, and Odie guarding the fridge!',
    theme: 'kitchen',
    bossId: 'odie',
    hasCeilingFan: false,
    hasLitterBox: false,
    hasBlowingCurtains: false,
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...ODIE_POS },
    ceilingFan,
    wallSwitch,
    litterBox,
    desk,
    shelves: [],
    props: [...floorProps, ...tabletopProps],
  };
}

function buildFamilyRoom(rng: () => number): RoomPresetDef {
  const tableX = randInt(FAMILY_TABLE_X_MIN, FAMILY_TABLE_X_MAX, rng);
  const desk: BedroomDeskDef = {
    x: tableX,
    y: FAMILY_TABLE_Y,
    width: FAMILY_TABLE_WIDTH,
    height: FAMILY_TABLE_HEIGHT,
    topThickness: FAMILY_TABLE_TOP_THICKNESS,
  };

  const leftZoneMin = FAMILY_FLOOR_MIN_X;
  const leftZoneMax = tableX - FAMILY_TABLE_WIDTH * 0.5 - 24;
  const underZoneMin = tableX - FAMILY_TABLE_WIDTH * 0.5 + 18;
  const underZoneMax = tableX + FAMILY_TABLE_WIDTH * 0.5 - 18;
  const rightZoneMin = tableX + FAMILY_TABLE_WIDTH * 0.5 + 24;
  const rightZoneMax = FAMILY_FLOOR_MAX_X;

  const leftClusters: ClusterSlot[] = [
    {
      width: 82,
      build: (cx) => {
        const basketH = 68;
        const basketY = FLOOR_Y - basketH * 0.5 - STACK_CLEARANCE_PX;
        const snowH = 52;
        const snowY = basketY - basketH * 0.5 - snowH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'family_basket_1',
            label: 'Toy Basket',
            material: 'heavy_box',
            x: cx,
            y: basketY,
            width: 82,
            height: basketH,
          },
          {
            id: 'family_snowman_1',
            label: 'Ceramic Snowman',
            material: 'breakable',
            x: cx,
            y: snowY,
            width: 44,
            height: snowH,
            powerUpDrop: 'heal',
          },
        ];
      },
    },
    {
      width: 84,
      build: (cx) => [
        {
          id: 'family_pillow_1',
          label: 'Throw Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 82,
          height: 48,
        },
      ],
    },
    {
      width: 126,
      build: (cx) => {
        const bW = 58;
        const bH = 52;
        const gap = 8;
        const baseY = FLOOR_Y - bH * 0.5 - STACK_CLEARANCE_PX;
        const topH = 42;
        const topY = baseY - bH * 0.5 - topH * 0.5 - STACK_CLEARANCE_PX;
        const off = bW * 0.5 + gap * 0.5;
        return [
          {
            id: 'family_boardgame_1',
            label: 'Board Games',
            material: 'wood',
            x: cx - off,
            y: baseY,
            width: bW,
            height: bH,
          },
          {
            id: 'family_boardgame_2',
            label: 'Board Games',
            material: 'wood',
            x: cx + off,
            y: baseY,
            width: bW,
            height: bH,
          },
          {
            id: 'family_boardgame_3',
            label: 'Board Games',
            material: 'wood',
            x: cx,
            y: topY,
            width: 96,
            height: topH,
          },
        ];
      },
    },
  ];

  const underClusters: ClusterSlot[] = [
    {
      width: 50,
      build: (cx) => [
        {
          id: 'family_snowman_2',
          label: 'Ceramic Snowman',
          material: 'breakable',
          x: cx,
          y: FLOOR_Y - 26 - STACK_CLEARANCE_PX,
          width: 46,
          height: 52,
          powerUpDrop: 'revive',
        },
      ],
    },
    {
      width: 46,
      build: (cx) => [
        {
          id: 'family_ball_1',
          label: 'Bouncy Ball',
          material: 'rubber',
          x: cx,
          y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
        },
      ],
    },
  ];

  let litterBoxX = Math.round((rightZoneMin + rightZoneMax) * 0.5);
  const rightClusters: ClusterSlot[] = [
    {
      width: 84,
      build: (cx) => [
        {
          id: 'family_pillow_2',
          label: 'Throw Pillow',
          material: 'pillow',
          x: cx,
          y: FLOOR_Y - 24 - STACK_CLEARANCE_PX,
          width: 82,
          height: 48,
        },
      ],
    },
    {
      width: 84,
      build: (cx) => {
        const basketH = 68;
        const basketY = FLOOR_Y - basketH * 0.5 - STACK_CLEARANCE_PX;
        const lampH = 64;
        const lampY = basketY - basketH * 0.5 - lampH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'family_basket_2',
            label: 'Toy Basket',
            material: 'heavy_box',
            x: cx,
            y: basketY,
            width: 82,
            height: basketH,
          },
          {
            id: 'family_lamp_2',
            label: 'Shock Lamp',
            material: 'lamp',
            x: cx,
            y: lampY,
            width: 48,
            height: lampH,
          },
        ];
      },
    },
    {
      width: 46,
      build: (cx) => [
        {
          id: 'family_ball_2',
          label: 'Bouncy Ball',
          material: 'rubber',
          x: cx,
          y: FLOOR_Y - 22 - STACK_CLEARANCE_PX,
          width: 44,
          height: 44,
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

  const tabletopStations: ClusterSlot[] = [
    {
      width: 78,
      build: (cx) => {
        const cupW = 36;
        const cupH = 44;
        const topH = 42;
        const baseY = FAMILY_TABLE_TOP_Y - cupH * 0.5 - STACK_CLEARANCE_PX;
        const topY = baseY - cupH * 0.5 - topH * 0.5 - STACK_CLEARANCE_PX;
        return [
          {
            id: 'family_marker_cup_1',
            label: 'Marker Cup',
            material: 'plastic',
            x: cx - 20,
            y: baseY,
            width: cupW,
            height: cupH,
          },
          {
            id: 'family_marker_cup_2',
            label: 'Marker Cup',
            material: 'plastic',
            x: cx + 20,
            y: baseY,
            width: cupW,
            height: cupH,
          },
          {
            id: 'family_marker_cup_3',
            label: 'Marker Cup',
            material: 'plastic',
            x: cx,
            y: topY,
            width: cupW,
            height: topH,
          },
        ];
      },
    },
    {
      width: 48,
      build: (cx) => [
        {
          id: 'family_gift_box',
          label: 'Gift Box',
          material: 'breakable',
          x: cx,
          y: FAMILY_TABLE_TOP_Y - 23 - STACK_CLEARANCE_PX,
          width: 46,
          height: 46,
          powerUpDrop: pickRandomPowerUpDrop(rng),
        },
      ],
    },
    {
      width: 50,
      build: (cx) => [
        {
          id: 'family_lamp_1',
          label: 'Shock Lamp',
          material: 'lamp',
          x: cx,
          y: FAMILY_TABLE_TOP_Y - 32 - STACK_CLEARANCE_PX,
          width: 48,
          height: 64,
        },
      ],
    },
  ];

  const props = [
    ...placeClustersInRange(leftClusters, leftZoneMin, leftZoneMax, 26, rng),
    ...placeClustersInRange(underClusters, underZoneMin, underZoneMax, 18, rng),
    ...placeClustersInRange(rightClusters, rightZoneMin, rightZoneMax, 28, rng),
    ...placeClustersInRange(
      tabletopStations,
      tableX - FAMILY_TABLE_WIDTH * 0.5 + 14,
      tableX + FAMILY_TABLE_WIDTH * 0.5 - 14,
      16,
      rng,
    ),
  ];

  return {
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
    giraffePos: { ...GIRAFFE_POS },
    drClawPos: { ...PINK_OOGI_POS },
    ceilingFan: {
      x: randInt(980, 1580, rng),
      y: randInt(FAN_Y_MIN, FAN_Y_MAX, rng),
      width: randInt(FAN_WIDTH_MIN, FAN_WIDTH_MAX, rng),
      height: FAN_HEIGHT,
    },
    wallSwitch: {
      x: WIDE_WORLD_WIDTH - WALL_THICKNESS - 20,
      y: randInt(SWITCH_Y_MIN, SWITCH_Y_MAX, rng),
      width: SWITCH_WIDTH,
      height: SWITCH_HEIGHT,
    },
    litterBox: {
      x: litterBoxX,
      y: LITTER_BOX_Y,
      width: LITTER_BOX_WIDTH,
      height: LITTER_BOX_HEIGHT,
    },
    desk,
    shelves: [],
    props,
  };
}

/**
 * Procedurally generates a fresh, non-overlapping, Zod-validated bedroom/kitchen/family_room layout
 * for the given preset using `rng` (deterministic when given a seeded PRNG).
 */
export function generateRandomizedRoomPreset(
  presetId: RoomPresetId,
  rng: () => number = Math.random,
): RoomPresetDef {
  let raw: RoomPresetDef;
  switch (presetId) {
    case 'classic_bedroom':
      raw = buildClassicBedroom(rng);
      break;
    case 'super_stink_arena':
      raw = buildSuperStinkArena(rng);
      break;
    case 'chaos_stress_test':
      raw = buildChaosStressTest(rng);
      break;
    case 'kitchen':
      raw = buildKitchenRoom(rng);
      break;
    case 'family_room':
      raw = buildFamilyRoom(rng);
      break;
    case 'dining_room':
      raw = getRoomPreset('dining_room');
      break;
  }

  return RoomPresetSchema.parse(raw);
}
