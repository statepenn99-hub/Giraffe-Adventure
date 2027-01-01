import {
  CONSUMABLE_CATALOG,
  DAMAGE_BONUS_PER_LEVEL,
  MAX_HP_BONUS_PER_LEVEL,
  PERSISTENT_UPGRADE_CATALOG,
  VELOCITY_BONUS_PER_LEVEL,
  WIDE_ROOM_SUPER_LAUNCH_MULTIPLIER,
} from '../config/powerUps.ts';
import {
  DEFAULT_ARC_VALUE,
  type CompanionAimPlan,
  type CompanionId,
  type ConsumableInventory,
  type ConsumableItemId,
  type EntityKind,
  type FanState,
  type LaunchDelayMode,
  type LitterBoxEffect,
  type LivLivAttackMode,
  type MinionVariant,
  type MrsHassAttackType,
  type PersistentUpgradeId,
  type PersistentUpgradesState,
  type PlanningStep,
  type PowerUpType,
  type RoomPresetId,
  type RoomTheme,
  type TargetInfo,
  type Vec2,
} from '../types/game.ts';

export const MAX_COMPANION_QUEUE_SIZE = 2;
export const MIN_KITTEN_HOP_FRACTION = 0.05;
export const MAX_KITTEN_HOP_FRACTION = 1.0;
export const DEFAULT_KITTEN_REACH_DISTANCE_PX = 58;
export const DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX = 72;
export const MIN_AIM_VALUE = 0;
export const MAX_AIM_VALUE = 100;
const FAN_STALL_KICK_BASE_SPEED_PX = 280;
const BOSS_HP_SCALE_PER_LEVEL = 0.2;
const PERSISTENT_UPGRADE_DROP_CHANCE = 0.45;
const MIN_POISON_STAT_MULTIPLIER = 0.2;
const MAX_POISON_STAT_MULTIPLIER = 1.0;

export const LITTER_BOX_EFFECTS: readonly LitterBoxEffect[] = [
  'spawn_kittens',
  'poison_toy',
  'kitty_litter_blast',
];

export type LitterBitHitClassification =
  | 'heal_enemy'
  | 'damage_hero'
  | 'bounce';

const YOLO_DELAY_MODES: readonly LaunchDelayMode[] = ['none', 'auto'];
const YOLO_ARC_MIN = 20;
const YOLO_ARC_MAX = 85;
const YOLO_POWER_MIN = 35;
const YOLO_POWER_MAX = 80;

export interface YoloPlan {
  queue: CompanionId[];
  aims: Partial<Record<CompanionId, CompanionAimPlan>>;
  targetIds: Partial<Record<CompanionId, string>>;
  delayMode: LaunchDelayMode;
  arcValue: number;
  powerValue: number;
}

export interface KittenHopResult {
  nextX: number;
  reachedGiraffe: boolean;
}

export interface BffKittenHopResult {
  nextX: number;
  reachedBoss: boolean;
}

export interface CompanionSpecialEligibility {
  allowed: boolean;
  reason?: string;
}

export interface DamageResult {
  nextHp: number;
  knockedOut: boolean;
}

export interface PowerUpCompanionState {
  id: CompanionId;
  hp: number;
  maxHp: number;
  sittingOut: boolean;
}

export interface PowerUpDecision {
  type: PowerUpType;
  targetId: 'giraffe' | CompanionId | null;
}

export type HairballHitClassification =
  | 'disintegrate_cover'
  | 'damage_ally'
  | 'damage_kitten'
  | 'ignore';

export type BattleOutcome = 'victory' | 'defeat' | 'ongoing';

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function nextRandomIndex(length: number, rng: () => number): number {
  if (length <= 1) {
    return 0;
  }
  const raw = rng();
  const safe = Number.isFinite(raw) ? clamp(raw, 0, 1 - Number.EPSILON) : 0;
  return Math.min(length - 1, Math.floor(safe * length));
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  return items[nextRandomIndex(items.length, rng)];
}

function randomIntInRange(min: number, max: number, rng: () => number): number {
  const span = Math.max(1, max - min + 1);
  return min + nextRandomIndex(span, rng);
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = nextRandomIndex(i + 1, rng);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

function isPriorityTarget(target: TargetInfo): boolean {
  if (target.kind === 'boss' || target.kind === 'kitten') {
    return true;
  }
  return (
    target.kind === 'prop' &&
    (target.material === 'lamp' || target.material === 'breakable')
  );
}

function selectYoloTargetPool(targets: readonly TargetInfo[]): TargetInfo[] {
  const priorityTargets = targets.filter(isPriorityTarget);
  if (priorityTargets.length > 0) {
    return priorityTargets;
  }

  const propTargets = targets.filter((target) => target.kind === 'prop');
  if (propTargets.length > 0) {
    return propTargets;
  }

  return [...targets];
}

/**
 * Toggles a companion in the launch queue (max 2 unique companions).
 * Sitting-out companions cannot be added or modified.
 */
export function toggleCompanionQueue(
  queue: readonly CompanionId[],
  id: CompanionId,
  isSittingOut: boolean,
): CompanionId[] {
  if (isSittingOut) {
    return [...queue];
  }

  if (queue.includes(id)) {
    return queue.filter((existing) => existing !== id);
  }

  if (queue.length >= MAX_COMPANION_QUEUE_SIZE) {
    return [...queue];
  }

  return [...queue, id];
}

/**
 * Computes the next step in the kid-friendly turn-planning wizard, or `'launch'` when ready.
 */
export function getNextPlanningStep(
  current: PlanningStep,
  queueLength: number,
): PlanningStep | 'launch' {
  switch (current) {
    case 'pick_toys':
      return queueLength >= 1 ? 'aim_toy_1' : 'pick_toys';
    case 'aim_toy_1':
      return queueLength >= 2 ? 'aim_toy_2' : 'launch';
    case 'aim_toy_2':
      return 'launch_timing';
    case 'launch_timing':
      return 'launch';
  }
}

/**
 * Computes the previous step in the kid-friendly turn-planning wizard.
 */
export function getPrevPlanningStep(
  current: PlanningStep,
  queueLength: number,
): PlanningStep {
  switch (current) {
    case 'launch_timing':
      return queueLength >= 2 ? 'aim_toy_2' : 'aim_toy_1';
    case 'aim_toy_2':
      return 'aim_toy_1';
    case 'aim_toy_1':
      return 'pick_toys';
    case 'pick_toys':
      return 'pick_toys';
  }
}

/**
 * Builds a kid-friendly chaotic YOLO turn plan using available companions,
 * giving each companion its own target, arc, and strength while prioritizing
 * enemies, lamps, breakables, and props over allies.
 */
export function buildYoloPlan(
  availableCompanions: readonly CompanionId[],
  targets: readonly TargetInfo[],
  rng: () => number = Math.random,
): YoloPlan {
  const uniqueAvailable: CompanionId[] = [];
  for (const id of availableCompanions) {
    if (!uniqueAvailable.includes(id)) {
      uniqueAvailable.push(id);
    }
  }

  const queue = shuffle(uniqueAvailable, rng).slice(0, MAX_COMPANION_QUEUE_SIZE);
  const targetPool = selectYoloTargetPool(targets);
  const aims: Partial<Record<CompanionId, CompanionAimPlan>> = {};
  const targetIds: Partial<Record<CompanionId, string>> = {};

  for (const companionId of queue) {
    const chosenTargetId =
      targetPool.length > 0 ? pickRandom(targetPool, rng).id : null;
    const companionArc = randomIntInRange(YOLO_ARC_MIN, YOLO_ARC_MAX, rng);
    const companionPower = randomIntInRange(YOLO_POWER_MIN, YOLO_POWER_MAX, rng);

    aims[companionId] = {
      targetId: chosenTargetId,
      arcValue: companionArc,
      powerValue: companionPower,
    };
    if (chosenTargetId !== null) {
      targetIds[companionId] = chosenTargetId;
    }
  }

  const firstId = queue[0];
  const firstAim = firstId ? aims[firstId] : undefined;

  return {
    queue,
    aims,
    targetIds,
    delayMode: pickRandom(YOLO_DELAY_MODES, rng),
    arcValue:
      firstAim?.arcValue ?? randomIntInRange(YOLO_ARC_MIN, YOLO_ARC_MAX, rng),
    powerValue:
      firstAim?.powerValue ??
      randomIntInRange(YOLO_POWER_MIN, YOLO_POWER_MAX, rng),
  };
}

/**
 * Computes the next horizontal position for a hopping kitten moving toward Giraffe.
 * Snaps to reach distance and flags `reachedGiraffe` once within melee swipe range.
 */
export function computeKittenNextX(
  kittenX: number,
  giraffeX: number,
  hopFraction: number,
  reachDistancePx: number = DEFAULT_KITTEN_REACH_DISTANCE_PX,
): KittenHopResult {
  const clampedFraction = clamp(
    hopFraction,
    MIN_KITTEN_HOP_FRACTION,
    MAX_KITTEN_HOP_FRACTION,
  );
  const reach = Math.max(0, reachDistancePx);
  const nextRawX = kittenX + (giraffeX - kittenX) * clampedFraction;

  if (Math.abs(nextRawX - giraffeX) <= reach) {
    const approachSide = kittenX < giraffeX ? -1 : 1;
    return {
      nextX: giraffeX + approachSide * reach,
      reachedGiraffe: true,
    };
  }

  return {
    nextX: nextRawX,
    reachedGiraffe: false,
  };
}

/**
 * Computes the next horizontal position for an allied BFF Kitten hopping toward Dr. Claw.
 * Snaps to reach distance and flags `reachedBoss` once within pounce range.
 */
export function computeBffKittenNextX(
  kittenX: number,
  drClawX: number,
  hopFraction: number,
  reachDistancePx: number = DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX,
): BffKittenHopResult {
  const clampedFraction = clamp(
    hopFraction,
    MIN_KITTEN_HOP_FRACTION,
    MAX_KITTEN_HOP_FRACTION,
  );
  const reach = Math.max(0, reachDistancePx);
  const nextRawX = kittenX + (drClawX - kittenX) * clampedFraction;

  if (Math.abs(nextRawX - drClawX) <= reach) {
    const approachSide = kittenX > drClawX ? 1 : -1;
    return {
      nextX: drClawX + approachSide * reach,
      reachedBoss: true,
    };
  }

  return {
    nextX: nextRawX,
    reachedBoss: false,
  };
}

/**
 * Validates whether a companion-specific special consumable can currently be activated.
 */
export function canUseCompanionSpecial(
  id: ConsumableItemId,
  stinkySittingOut: boolean,
  pinkySittingOut: boolean,
  enemyKittenCount: number,
): CompanionSpecialEligibility {
  if (id === 'stinky_brick_boom') {
    if (stinkySittingOut) {
      return { allowed: false, reason: 'Stinky resting' };
    }
    return { allowed: true };
  }
  if (id === 'pinky_bff') {
    if (pinkySittingOut) {
      return { allowed: false, reason: 'Pinky resting' };
    }
    if (enemyKittenCount <= 0) {
      return { allowed: false, reason: 'Need minion' };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

/**
 * Returns the display label for an ally's counter-attack move.
 */
export function getCounterMoveLabel(defender: 'giraffe' | CompanionId): string {
  switch (defender) {
    case 'giraffe':
      return 'Giraffe Kick!';
    case 'stinky':
      return 'Stinky Tail Whip!';
    case 'pinky':
      return 'Pinky Head Butt!';
    case 'livliv':
      return 'Liv Liv Diaper Toss!';
  }
}

/**
 * Applies rounded positive damage, clamps HP at 0, and reports knockout status.
 */
export function applyDamage(currentHp: number, amount: number): DamageResult {
  const safeHp = Number.isFinite(currentHp) ? Math.max(0, currentHp) : 0;
  const roundedDamage =
    amount > 0 && Number.isFinite(amount) ? Math.round(amount) : 0;
  const nextHp = Math.max(0, safeHp - roundedDamage);
  return {
    nextHp,
    knockedOut: nextHp === 0,
  };
}

/**
 * Returns all candidate entities within `radiusPx` (inclusive) of `origin`.
 */
export function findTargetsInShockRadius<
  T extends { id: string; x: number; y: number },
>(origin: Vec2, radiusPx: number, candidates: readonly T[]): T[] {
  if (radiusPx < 0 || !Number.isFinite(radiusPx)) {
    return [];
  }

  return candidates.filter(
    (candidate) =>
      Math.hypot(candidate.x - origin.x, candidate.y - origin.y) <= radiusPx,
  );
}

/**
 * Checks whether a collision between two bodies triggers the Stinky + Pinky Super Stink combo.
 */
export function shouldTriggerSuperStink(
  bodyKindA: EntityKind,
  idA: string,
  bodyKindB: EntityKind,
  idB: string,
  alreadyActive: boolean,
): boolean {
  if (alreadyActive) {
    return false;
  }

  if (bodyKindA !== 'companion' || bodyKindB !== 'companion') {
    return false;
  }

  return (
    (idA === 'stinky' && idB === 'pinky') ||
    (idA === 'pinky' && idB === 'stinky')
  );
}

/**
 * Determines whether an impact speed meets a breakable prop's shatter threshold.
 */
export function shouldShatterProp(
  approachSpeedMps: number,
  shatterSpeedThreshold: number,
): boolean {
  return shatterSpeedThreshold > 0 && approachSpeedMps >= shatterSpeedThreshold;
}

/**
 * Resolves a collected power-up so revives never go to waste when all companions are active.
 */
export function choosePowerUpEffect(
  requested: PowerUpType | undefined,
  companions: readonly PowerUpCompanionState[],
  giraffeHp: number,
  giraffeMaxHp: number,
): PowerUpDecision {
  if (requested === 'revive') {
    const sittingOutCompanion = companions.find(
      (companion) => companion.sittingOut,
    );
    if (sittingOutCompanion) {
      return {
        type: 'revive',
        targetId: sittingOutCompanion.id,
      };
    }
  }

  const livingAllies: Array<{
    id: 'giraffe' | CompanionId;
    hp: number;
    maxHp: number;
  }> = [];

  if (giraffeHp > 0 && giraffeMaxHp > 0) {
    livingAllies.push({
      id: 'giraffe',
      hp: giraffeHp,
      maxHp: giraffeMaxHp,
    });
  }

  for (const companion of companions) {
    if (!companion.sittingOut && companion.hp > 0 && companion.maxHp > 0) {
      livingAllies.push({
        id: companion.id,
        hp: companion.hp,
        maxHp: companion.maxHp,
      });
    }
  }

  let bestTarget: 'giraffe' | CompanionId | null = null;
  let lowestRatio = Number.POSITIVE_INFINITY;

  for (const ally of livingAllies) {
    if (ally.hp < ally.maxHp) {
      const ratio = ally.hp / ally.maxHp;
      if (ratio < lowestRatio) {
        lowestRatio = ratio;
        bestTarget = ally.id;
      }
    }
  }

  if (bestTarget !== null) {
    return {
      type: 'heal',
      targetId: bestTarget,
    };
  }

  return {
    type: 'heal',
    targetId: giraffeHp > 0 ? 'giraffe' : livingAllies[0]?.id ?? null,
  };
}

/**
 * Computes revived HP from max HP and configured revive ratio (minimum 1 HP).
 */
export function computeReviveHp(maxHp: number, ratio: number): number {
  return Math.max(1, Math.round(maxHp * ratio));
}

/**
 * Classifies how Dr. Claw's hairball reacts when colliding with another entity kind.
 */
export function classifyHairballHit(
  otherKind: EntityKind,
): HairballHitClassification {
  switch (otherKind) {
    case 'prop':
    case 'wall':
    case 'fan':
    case 'switch':
    case 'litter_box':
      return 'disintegrate_cover';
    case 'giraffe':
    case 'companion':
      return 'damage_ally';
    case 'kitten':
      return 'damage_kitten';
    default:
      return 'ignore';
  }
}

/**
 * Evaluates win/loss state, prioritizing player victory on simultaneous knockouts.
 * Defeat occurs if Giraffe reaches 0 HP OR all companions (Stinky & Pinky) have 0 HP.
 */
export function evaluateBattleOutcome(
  giraffeHp: number,
  drClawHp: number,
  allCompanionsDown = false,
): BattleOutcome {
  if (drClawHp <= 0) {
    return 'victory';
  }
  if (giraffeHp <= 0 || allCompanionsDown) {
    return 'defeat';
  }
  return 'ongoing';
}

export interface HealthBarColor {
  hex: number;
  css: string;
  tier: 'high' | 'mid' | 'low';
}

/**
 * Maps any character's HP ratio to Green (>55%), Yellow (>25%..55%), or Red (<=25%).
 */
export function getHealthBarColor(hp: number, maxHp: number): HealthBarColor {
  const safeMax = Number.isFinite(maxHp) && maxHp > 0 ? maxHp : 1;
  const safeHp = Number.isFinite(hp) ? Math.max(0, hp) : 0;
  const ratio = Math.min(1, safeHp / safeMax);

  if (ratio > 0.55) {
    return { hex: 0x22c55e, css: '#22c55e', tier: 'high' };
  }
  if (ratio > 0.25) {
    return { hex: 0xfacc15, css: '#eab308', tier: 'mid' };
  }
  return { hex: 0xef4444, css: '#ef4444', tier: 'low' };
}

const ORDERED_DELAYS: readonly LaunchDelayMode[] = ['none', 'auto', 'manual'];

/**
 * Rounds and clamps a continuous aim value (arc or power) to [0, 100], returning 50 if non-finite.
 */
export function clampAimValue(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_ARC_VALUE;
  }
  return clamp(Math.round(value), MIN_AIM_VALUE, MAX_AIM_VALUE);
}

/**
 * Steps a continuous aim value by `delta` and clamps to [0, 100].
 */
export function stepAimValue(current: number, delta: number): number {
  return clampAimValue(current + delta);
}

/**
 * Cycles launch delay mode (none -> auto -> manual -> none).
 */
export function stepDelayMode(
  current: LaunchDelayMode,
  delta: 1 | -1,
): LaunchDelayMode {
  const idx = ORDERED_DELAYS.indexOf(current);
  const len = ORDERED_DELAYS.length;
  return ORDERED_DELAYS[((idx + delta) % len + len) % len];
}

/**
 * Cycles ceiling fan state: off -> slow -> fast -> off.
 */
export function cycleFanState(current: FanState): FanState {
  switch (current) {
    case 'off':
      return 'slow';
    case 'slow':
      return 'fast';
    case 'fast':
      return 'off';
  }
}

/**
 * Returns the speed multiplier for the active ceiling fan state.
 */
export function getFanSpeedMultiplier(
  state: FanState,
  slowMult: number,
  fastMult: number,
): number {
  switch (state) {
    case 'off':
      return 1;
    case 'slow':
      return Math.max(1, Number.isFinite(slowMult) ? slowMult : 1);
    case 'fast':
      return Math.max(1, Number.isFinite(fastMult) ? fastMult : 1);
  }
}

/**
 * Accelerates a velocity vector by `multiplier`, clamping speed to `maxSpeedPx`
 * while preserving direction (or applying a downward kick if nearly stationary).
 */
export function applyFanAcceleration(
  vx: number,
  vy: number,
  multiplier: number,
  maxSpeedPx: number,
): Vec2 {
  if (!Number.isFinite(multiplier) || multiplier <= 1) {
    return { x: vx, y: vy };
  }

  const safeCap = Math.max(0, Number.isFinite(maxSpeedPx) ? maxSpeedPx : 0);
  const speed = Math.hypot(vx, vy);

  if (speed < 1e-3) {
    return {
      x: 0,
      y: Math.min(safeCap, FAN_STALL_KICK_BASE_SPEED_PX * multiplier),
    };
  }

  const nextSpeed = Math.min(safeCap, speed * multiplier);
  const scale = nextSpeed / speed;
  return {
    x: vx * scale,
    y: vy * scale,
  };
}

export interface PersistentStatMultipliers {
  damageMultiplier: number;
  velocityMultiplier: number;
  maxHpBonus: number;
  damageBonusPct: number;
  velocityBonusPct: number;
  superLaunchMultiplier: number;
}

/**
 * Computes effective combat stat multipliers and HP bonuses from persistent cross-level upgrades.
 */
export function computePersistentStatMultipliers(
  upgrades: PersistentUpgradesState,
  superLaunchBoost = WIDE_ROOM_SUPER_LAUNCH_MULTIPLIER,
): PersistentStatMultipliers {
  const damageLevel = Math.max(
    0,
    Number.isFinite(upgrades.damageLevel) ? upgrades.damageLevel : 0,
  );
  const velocityLevel = Math.max(
    0,
    Number.isFinite(upgrades.velocityLevel) ? upgrades.velocityLevel : 0,
  );
  const maxHpLevel = Math.max(
    0,
    Number.isFinite(upgrades.maxHpLevel) ? upgrades.maxHpLevel : 0,
  );
  const superLaunchMultiplier = upgrades.superLaunchUnlocked
    ? Math.max(1, Number.isFinite(superLaunchBoost) ? superLaunchBoost : WIDE_ROOM_SUPER_LAUNCH_MULTIPLIER)
    : 1;
  const velocityMultiplier =
    (1 + velocityLevel * VELOCITY_BONUS_PER_LEVEL) * superLaunchMultiplier;

  return {
    damageMultiplier: 1 + damageLevel * DAMAGE_BONUS_PER_LEVEL,
    velocityMultiplier,
    maxHpBonus: maxHpLevel * MAX_HP_BONUS_PER_LEVEL,
    damageBonusPct: Math.round(damageLevel * DAMAGE_BONUS_PER_LEVEL * 100),
    velocityBonusPct: Math.round((velocityMultiplier - 1) * 100),
    superLaunchMultiplier,
  };
}

/**
 * Purely increments one persistent upgrade level.
 */
export function applyPersistentUpgrade(
  upgrades: PersistentUpgradesState,
  id: PersistentUpgradeId,
): PersistentUpgradesState {
  switch (id) {
    case 'damage_boost':
      return {
        ...upgrades,
        damageLevel: Math.max(0, upgrades.damageLevel) + 1,
      };
    case 'velocity_boost':
      return {
        ...upgrades,
        velocityLevel: Math.max(0, upgrades.velocityLevel) + 1,
      };
    case 'max_hp_boost':
      return {
        ...upgrades,
        maxHpLevel: Math.max(0, upgrades.maxHpLevel) + 1,
      };
  }
}

/**
 * Purely adds (or adjusts) a consumable item count in the player's backpack, clamping at >= 0.
 */
export function addConsumableItem(
  inventory: ConsumableInventory,
  id: ConsumableItemId,
  amount = 1,
): ConsumableInventory {
  const current = Math.max(
    0,
    Number.isFinite(inventory[id]) ? inventory[id] : 0,
  );
  const delta = Number.isFinite(amount) ? Math.round(amount) : 0;
  return {
    ...inventory,
    [id]: Math.max(0, current + delta),
  };
}

/**
 * Purely consumes one unit of a backpack item if available.
 */
export function consumeInventoryItem(
  inventory: ConsumableInventory,
  id: ConsumableItemId,
): { next: ConsumableInventory; consumed: boolean } {
  const current = Math.max(
    0,
    Number.isFinite(inventory[id]) ? inventory[id] : 0,
  );
  if (current <= 0) {
    return { next: { ...inventory }, consumed: false };
  }
  return {
    next: { ...inventory, [id]: current - 1 },
    consumed: true,
  };
}

/**
 * Returns total number of single-use items currently in the backpack.
 */
export function countTotalConsumables(inventory: ConsumableInventory): number {
  let total = 0;
  for (const val of Object.values(inventory)) {
    if (Number.isFinite(val) && val > 0) {
      total += Math.floor(val);
    }
  }
  return total;
}

/**
 * Scales Dr. Claw's max HP gently across levels (+20% per level past Level 1).
 */
export function computeLevelBossHp(baseHp: number, levelNumber: number): number {
  const safeBase = Math.max(1, Number.isFinite(baseHp) ? baseHp : 1);
  const safeLevel = Math.max(
    1,
    Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1,
  );
  return Math.round(safeBase * (1 + (safeLevel - 1) * BOSS_HP_SCALE_PER_LEVEL));
}

/**
 * Rolls a random power-up drop: 45% persistent stat upgrade, 55% single-use backpack item.
 */
export function pickRandomPowerUpDrop(
  rng: () => number = Math.random,
): PersistentUpgradeId | ConsumableItemId {
  const raw = rng();
  const roll = Number.isFinite(raw) ? clamp(raw, 0, 1 - Number.EPSILON) : 0;
  if (roll < PERSISTENT_UPGRADE_DROP_CHANCE) {
    return pickRandom(PERSISTENT_UPGRADE_CATALOG, rng).id;
  }
  return pickRandom(CONSUMABLE_CATALOG, rng).id;
}

/**
 * Uniformly picks one of the 3 negative Litter Box hazard effects.
 */
export function pickLitterBoxEffect(
  rng: () => number = Math.random,
): LitterBoxEffect {
  return pickRandom(LITTER_BOX_EFFECTS, rng);
}

/**
 * Classifies how a flying Kitty Litter Bit interacts with whatever it collides with.
 */
export function classifyLitterBitHit(
  otherKind: EntityKind,
  isBffKitten = false,
): LitterBitHitClassification {
  switch (otherKind) {
    case 'boss':
      return 'heal_enemy';
    case 'kitten':
      return isBffKitten ? 'damage_hero' : 'heal_enemy';
    case 'giraffe':
    case 'companion':
      return 'damage_hero';
    default:
      return 'bounce';
  }
}

/**
 * Returns the clamped poison weakening multiplier (0.2..1.0) while poisoned, or 1.0 otherwise.
 */
export function computePoisonedStatMultiplier(
  poisonTurnsLeft: number,
  poisonedMultiplier: number,
): number {
  if (!Number.isFinite(poisonTurnsLeft) || poisonTurnsLeft <= 0) {
    return MAX_POISON_STAT_MULTIPLIER;
  }
  const safeMult = Number.isFinite(poisonedMultiplier)
    ? poisonedMultiplier
    : MAX_POISON_STAT_MULTIPLIER;
  return clamp(safeMult, MIN_POISON_STAT_MULTIPLIER, MAX_POISON_STAT_MULTIPLIER);
}

const GUARD_MIN_PROJECTILE_VX = 120;
const GUARD_APPROACH_MIN_OFFSET_X = 440;
const GUARD_APPROACH_MAX_OFFSET_X = 36;
const GUARD_INTERCEPT_BOSS_OFFSET_X = 76;
const GUARD_LEAD_MIN_SEC = 0.14;
const GUARD_LEAD_MAX_SEC = 0.34;
const GUARD_MIN_TARGET_Y = 165;
const GUARD_MIN_JUMP_LIFT_PX = 26;
const GUARD_MAX_LEFT_REACH_PX = 115;
const GUARD_BOSS_FRONT_CLEARANCE_PX = 54;
const GUARD_MAX_ABS_VX = 260;
const GUARD_MIN_VY = -780;
const GUARD_MAX_VY = -340;

/**
 * Computes the ballistic leap velocity for a minion kitten jumping up to intercept
 * an incoming rightward attack headed toward Dr. Claw, or `null` if out of intercept range.
 */
export function computeKittenGuardJumpVelocity(
  kittenPos: Vec2,
  projectilePos: Vec2,
  projectileVel: Vec2,
  drClawX: number,
  gravityDownPxPerSec2: number,
): Vec2 | null {
  if (
    !Number.isFinite(projectileVel.x) ||
    !Number.isFinite(projectileVel.y) ||
    !Number.isFinite(projectilePos.x) ||
    !Number.isFinite(projectilePos.y) ||
    !Number.isFinite(kittenPos.x) ||
    !Number.isFinite(kittenPos.y) ||
    !Number.isFinite(drClawX) ||
    !Number.isFinite(gravityDownPxPerSec2)
  ) {
    return null;
  }

  if (projectileVel.x < GUARD_MIN_PROJECTILE_VX) {
    return null;
  }

  if (
    projectilePos.x < drClawX - GUARD_APPROACH_MIN_OFFSET_X ||
    projectilePos.x > drClawX - GUARD_APPROACH_MAX_OFFSET_X
  ) {
    return null;
  }

  const g = Math.max(0, gravityDownPxPerSec2);
  const leadSec = clamp(
    (drClawX - GUARD_INTERCEPT_BOSS_OFFSET_X - projectilePos.x) /
      Math.max(180, projectileVel.x),
    GUARD_LEAD_MIN_SEC,
    GUARD_LEAD_MAX_SEC,
  );

  const minTargetX = kittenPos.x - GUARD_MAX_LEFT_REACH_PX;
  const maxTargetX = Math.max(minTargetX, drClawX - GUARD_BOSS_FRONT_CLEARANCE_PX);
  const targetX = clamp(
    projectilePos.x + projectileVel.x * leadSec,
    minTargetX,
    maxTargetX,
  );

  const maxTargetY = Math.max(
    GUARD_MIN_TARGET_Y,
    kittenPos.y - GUARD_MIN_JUMP_LIFT_PX,
  );
  const targetY = clamp(
    projectilePos.y + projectileVel.y * leadSec + 0.5 * g * leadSec * leadSec,
    GUARD_MIN_TARGET_Y,
    maxTargetY,
  );

  const vx = clamp(
    (targetX - kittenPos.x) / leadSec,
    -GUARD_MAX_ABS_VX,
    GUARD_MAX_ABS_VX,
  );
  const vy = clamp(
    (targetY - kittenPos.y - 0.5 * g * leadSec * leadSec) / leadSec,
    GUARD_MIN_VY,
    GUARD_MAX_VY,
  );

  return { x: vx, y: vy };
}

export type CurtainWindPhase =
  | 'resting'
  | 'blowing_out'
  | 'billowing'
  | 'falling_back';

export interface CurtainWindState {
  phase: CurtainWindPhase;
  phaseElapsedSec: number;
  phaseDurationSec: number;
  /** 0 = resting flush on wall, 1 = fully blown out into playing field */
  billow: number;
  /** Peak gust intensity for the current blow-out cycle (0.76..1.0) */
  peakIntensity: number;
  /** Continuous traveling cloth wave phase (radians) */
  wavePhase: number;
  /** Decaying ripple impulse triggered when a projectile hits the curtain */
  impactRipple: number;
}

const CURTAIN_INITIAL_REST_MIN_SEC = 1.8;
const CURTAIN_INITIAL_REST_MAX_SEC = 4.2;
const CURTAIN_REST_MIN_SEC = 2.5;
const CURTAIN_REST_MAX_SEC = 6.5;
const CURTAIN_BLOW_OUT_MIN_SEC = 1.0;
const CURTAIN_BLOW_OUT_MAX_SEC = 1.45;
const CURTAIN_BILLOW_MIN_SEC = 3.0;
const CURTAIN_BILLOW_MAX_SEC = 7.0;
const CURTAIN_FALL_BACK_MIN_SEC = 1.2;
const CURTAIN_FALL_BACK_MAX_SEC = 1.75;
const CURTAIN_PEAK_MIN = 0.76;
const CURTAIN_PEAK_MAX = 1.0;

function randRange(min: number, max: number, rng: () => number): number {
  const raw = rng();
  const u = Number.isFinite(raw) ? clamp(raw, 0, 1 - Number.EPSILON) : 0;
  return min + u * (max - min);
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Creates the initial window curtain wind state: resting flush against the wall
 * with a short randomized wait before its first breeze cycle.
 */
export function createInitialCurtainWindState(
  rng: () => number = Math.random,
): CurtainWindState {
  return {
    phase: 'resting',
    phaseElapsedSec: 0,
    phaseDurationSec: randRange(
      CURTAIN_INITIAL_REST_MIN_SEC,
      CURTAIN_INITIAL_REST_MAX_SEC,
      rng,
    ),
    billow: 0,
    peakIntensity: randRange(CURTAIN_PEAK_MIN, CURTAIN_PEAK_MAX, rng),
    wavePhase: randRange(0, Math.PI * 2, rng),
    impactRipple: 0,
  };
}

/**
 * Advances the organic window-curtain wind cycle by `dt` seconds:
 * resting -> blowing_out -> billowing -> falling_back -> resting.
 */
export function stepCurtainWindState(
  state: CurtainWindState,
  dt: number,
  rng: () => number = Math.random,
): CurtainWindState {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
  const wavePhase = state.wavePhase + safeDt * (2.6 + state.billow * 5.4);
  const decayedRipple = state.impactRipple * Math.exp(-safeDt * 4.5);
  const impactRipple = decayedRipple < 0.002 ? 0 : decayedRipple;

  const elapsed = state.phaseElapsedSec + safeDt;
  const duration = Math.max(0.05, state.phaseDurationSec);

  switch (state.phase) {
    case 'resting': {
      if (elapsed >= duration) {
        return {
          phase: 'blowing_out',
          phaseElapsedSec: 0,
          phaseDurationSec: randRange(
            CURTAIN_BLOW_OUT_MIN_SEC,
            CURTAIN_BLOW_OUT_MAX_SEC,
            rng,
          ),
          billow: 0,
          peakIntensity: randRange(CURTAIN_PEAK_MIN, CURTAIN_PEAK_MAX, rng),
          wavePhase,
          impactRipple,
        };
      }
      return {
        ...state,
        phaseElapsedSec: elapsed,
        billow: 0,
        wavePhase,
        impactRipple,
      };
    }

    case 'blowing_out': {
      if (elapsed >= duration) {
        return {
          phase: 'billowing',
          phaseElapsedSec: 0,
          phaseDurationSec: randRange(
            CURTAIN_BILLOW_MIN_SEC,
            CURTAIN_BILLOW_MAX_SEC,
            rng,
          ),
          billow: state.peakIntensity,
          peakIntensity: state.peakIntensity,
          wavePhase,
          impactRipple,
        };
      }
      const p = clamp(elapsed / duration, 0, 1);
      return {
        ...state,
        phaseElapsedSec: elapsed,
        billow: state.peakIntensity * easeInOutCubic(p),
        wavePhase,
        impactRipple,
      };
    }

    case 'billowing': {
      if (elapsed >= duration) {
        return {
          phase: 'falling_back',
          phaseElapsedSec: 0,
          phaseDurationSec: randRange(
            CURTAIN_FALL_BACK_MIN_SEC,
            CURTAIN_FALL_BACK_MAX_SEC,
            rng,
          ),
          billow: state.billow,
          peakIntensity: state.peakIntensity,
          wavePhase,
          impactRipple,
        };
      }
      const breath = 0.9 + 0.1 * Math.sin(wavePhase * 0.42);
      return {
        ...state,
        phaseElapsedSec: elapsed,
        billow: clamp(state.peakIntensity * breath, 0, 1),
        wavePhase,
        impactRipple,
      };
    }

    case 'falling_back': {
      if (elapsed >= duration) {
        return {
          phase: 'resting',
          phaseElapsedSec: 0,
          phaseDurationSec: randRange(
            CURTAIN_REST_MIN_SEC,
            CURTAIN_REST_MAX_SEC,
            rng,
          ),
          billow: 0,
          peakIntensity: state.peakIntensity,
          wavePhase,
          impactRipple,
        };
      }
      const p = clamp(elapsed / duration, 0, 1);
      return {
        ...state,
        phaseElapsedSec: elapsed,
        billow: state.peakIntensity * (1 - easeInOutCubic(p)),
        wavePhase,
        impactRipple,
      };
    }
  }
}

/**
 * Cycles room themes across levels: 1=bedroom, 2=kitchen, 3=family_room, 4=dining_room, 5=bedroom, ...
 */
export function getLevelRoomTheme(levelNumber: number): RoomTheme {
  const safeLevel = Math.max(
    1,
    Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1,
  );
  const mod = (safeLevel - 1) % 4;
  if (mod === 1) {
    return 'kitchen';
  }
  if (mod === 2) {
    return 'family_room';
  }
  if (mod === 3) {
    return 'dining_room';
  }
  return 'bedroom';
}

/**
 * Returns the default room preset for a given level number
 * (1->classic_bedroom, 2->kitchen, 3->family_room, 4->dining_room, cycling cleanly on 5+).
 */
export function getLevelDefaultPreset(levelNumber: number): RoomPresetId {
  const theme = getLevelRoomTheme(levelNumber);
  if (theme === 'kitchen') {
    return 'kitchen';
  }
  if (theme === 'family_room') {
    return 'family_room';
  }
  if (theme === 'dining_room') {
    return 'dining_room';
  }
  return 'classic_bedroom';
}

/**
 * Liv Liv joins Giraffe's squad starting on Level 2 or whenever Kitchen / Family Room / Dining Room is active!
 */
export function isLivLivUnlocked(
  levelNumber: number,
  roomPreset: RoomPresetId,
): boolean {
  const safeLevel = Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1;
  return (
    safeLevel >= 2 ||
    roomPreset === 'kitchen' ||
    roomPreset === 'family_room' ||
    roomPreset === 'dining_room'
  );
}

/**
 * Liv Liv's Blowout special attack unlocks starting on Level 3 (Family Room & Dining Room).
 * On Level 2 (Kitchen), Liv Liv uses her Dirty Diaper Bomb only.
 */
export function isLivLivBlowoutUnlocked(
  levelNumber: number,
  roomPreset: RoomPresetId,
): boolean {
  if (roomPreset === 'classic_bedroom' || roomPreset === 'kitchen') {
    return false;
  }
  const safeLevel = Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1;
  return (
    safeLevel >= 3 ||
    roomPreset === 'family_room' ||
    roomPreset === 'dining_room'
  );
}

/**
 * Permanent Super Launch Range Boost (~1.42x) unlocks upon reaching Level 3 or Family Room / Dining Room!
 */
export function shouldUnlockSuperLaunch(
  levelNumber: number,
  roomPreset: RoomPresetId,
  alreadyUnlocked: boolean,
): boolean {
  if (alreadyUnlocked) {
    return false;
  }
  const safeLevel = Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1;
  return (
    safeLevel >= 3 ||
    roomPreset === 'family_room' ||
    roomPreset === 'dining_room'
  );
}

export type BlindableHeroId = 'giraffe' | 'livliv';

/**
 * Picks an unblinded target ('giraffe' or 'livliv') for Pink Oogi's Eye Surgery attack,
 * returning null if all eligible heroes are already blinded.
 */
export function pickBlindTarget(
  giraffeBlind: boolean,
  livLivBlind: boolean,
  livLivUnlocked: boolean,
  rng: () => number = Math.random,
): BlindableHeroId | null {
  const candidates: BlindableHeroId[] = [];
  if (!giraffeBlind) {
    candidates.push('giraffe');
  }
  if (livLivUnlocked && !livLivBlind) {
    candidates.push('livliv');
  }
  if (candidates.length === 0) {
    return null;
  }
  return pickRandom(candidates, rng);
}

/**
 * Returns true if launching `compId` is currently affected by Pink Oogi's Blind status.
 * Giraffe launches Stinky & Pinky; Liv Liv launches her own Diaper Blast.
 */
export function isCompanionBlinded(
  compId: CompanionId,
  giraffeBlind: boolean,
  livLivBlind: boolean,
): boolean {
  if (compId === 'livliv') {
    return livLivBlind;
  }
  return giraffeBlind;
}

/**
 * Builds a chaotic random aim plan when a blinded hero/companion fires without their eyes!
 */
export function buildBlindRandomAim(
  targets: readonly TargetInfo[],
  rng: () => number = Math.random,
): CompanionAimPlan {
  const nonAlly = targets.filter((t) => t.kind !== 'companion');
  const pool = nonAlly.length > 0 ? nonAlly : targets;
  const chosenTargetId = pool.length > 0 ? pickRandom(pool, rng).id : null;
  return {
    targetId: chosenTargetId,
    arcValue: randomIntInRange(15, 92, rng),
    powerValue: randomIntInRange(28, 95, rng),
  };
}

export type PinkOogiAttackChoice = 'belly_flop' | 'eye_surgery' | 'minion_march';

/**
 * Returns true once enough Hairy Balls are active on the field for Pink Oogi's Belly Flop barrage.
 */
export function shouldOogiBellyFlop(
  activeHairyBallCount: number,
  minBalls: number,
): boolean {
  const safeMin = Math.max(1, Number.isFinite(minBalls) ? Math.floor(minBalls) : 2);
  return activeHairyBallCount >= safeMin;
}

/**
 * Chooses Pink Oogi's turn attack: prioritizes Belly Flop whenever enough Hairy Balls are out,
 * otherwise fires Eye Surgery when a hero can be blinded.
 */
export function computeOogiAttackChoice(
  activeHairyBallCount: number,
  minBalls: number,
  canBlindSomeone: boolean,
): PinkOogiAttackChoice {
  if (shouldOogiBellyFlop(activeHairyBallCount, minBalls)) {
    return 'belly_flop';
  }
  if (canBlindSomeone) {
    return 'eye_surgery';
  }
  return 'minion_march';
}

/**
 * Clamps horizontal camera scrollX for wide rooms (e.g. 2560px Family Room on 1280px viewport).
 */
export function computeWideCameraScrollX(
  focusX: number,
  worldWidth: number,
  viewportWidth: number,
): number {
  const maxScroll = Math.max(0, worldWidth - viewportWidth);
  if (maxScroll <= 0 || !Number.isFinite(focusX)) {
    return 0;
  }
  return clamp(focusX - viewportWidth * 0.5, 0, maxScroll);
}

/**
 * Returns true if an environmental room prop collision can damage a minion variant.
 * Hairy Balls are bouncy rubber puffs and only take damage from heroes or shrapnel!
 */
export function canPropDamageMinion(variant: MinionVariant): boolean {
  return variant !== 'hairy_ball';
}

export interface EyeWaveBlockerCandidate {
  id: CompanionId;
  x: number;
  y: number;
  radiusPx: number;
  sittingOut: boolean;
}

/**
 * Checks whether Pink Oogi's Eye Surgery gravity wave collides with Stinky or Pinky,
 * returning the blocking companion's ID so they intercept it before it reaches Giraffe or Liv Liv.
 */
export function findEyeWaveBlocker(
  wavePos: Vec2,
  waveRadiusPx: number,
  candidates: readonly EyeWaveBlockerCandidate[],
): 'stinky' | 'pinky' | null {
  if (!Number.isFinite(wavePos.x) || !Number.isFinite(wavePos.y)) {
    return null;
  }
  const safeWaveR = Math.max(0, Number.isFinite(waveRadiusPx) ? waveRadiusPx : 0);
  let closest: 'stinky' | 'pinky' | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const c of candidates) {
    if (c.sittingOut || (c.id !== 'stinky' && c.id !== 'pinky')) {
      continue;
    }
    const hitDist = safeWaveR + Math.max(0, c.radiusPx);
    const d = Math.hypot(c.x - wavePos.x, c.y - wavePos.y);
    if (d <= hitDist && d < bestDist) {
      bestDist = d;
      closest = c.id;
    }
  }
  return closest;
}

export interface CameraTrackedToy {
  id: CompanionId;
  x: number;
  speedPx: number;
}

const CAMERA_ACTIVE_MOTION_SPEED_PX = 140;

/**
 * Picks the horizontal focus X for camera tracking during multi-toy launches:
 * prioritizes the most recently launched toy while it's actively flying, otherwise
 * the fastest moving toy (never averaging two opposite-side toys into empty middle space!).
 */
export function pickCameraLaunchFocusX(
  activeToys: readonly CameraTrackedToy[],
  lastLaunchedId: CompanionId | null,
): number | null {
  if (activeToys.length === 0) {
    return null;
  }

  const fastToys = activeToys.filter(
    (toy) => Number.isFinite(toy.speedPx) && toy.speedPx > CAMERA_ACTIVE_MOTION_SPEED_PX,
  );

  if (fastToys.length > 0) {
    if (lastLaunchedId) {
      const recentFast = fastToys.find((toy) => toy.id === lastLaunchedId);
      if (recentFast) {
        return recentFast.x;
      }
    }
    let best = fastToys[0];
    for (let i = 1; i < fastToys.length; i += 1) {
      const candidate = fastToys[i];
      if (
        candidate.speedPx > best.speedPx + 10 ||
        (Math.abs(candidate.speedPx - best.speedPx) <= 10 && candidate.x > best.x)
      ) {
        best = candidate;
      }
    }
    return best.x;
  }

  if (lastLaunchedId) {
    const recent = activeToys.find((toy) => toy.id === lastLaunchedId);
    if (recent) {
      return recent.x;
    }
  }

  let rightmost = activeToys[0];
  for (let i = 1; i < activeToys.length; i += 1) {
    if (activeToys[i].x > rightmost.x) {
      rightmost = activeToys[i];
    }
  }
  return rightmost.x;
}

export interface BlueLizardCrawlResult {
  nextX: number;
  shouldDrop: boolean;
}

/**
 * Advances a ceiling-crawling Blue Lizard leftward toward the hero/target X,
 * flagging `shouldDrop` once positioned overhead within drop range.
 */
export function computeBlueLizardNextCeilingX(
  lizardX: number,
  targetX: number,
  crawlFraction: number,
  dropAlignTolerancePx = 95,
): BlueLizardCrawlResult {
  const frac = clamp(crawlFraction, MIN_KITTEN_HOP_FRACTION, MAX_KITTEN_HOP_FRACTION);
  const nextX = lizardX + (targetX - lizardX) * frac;
  const tol = Math.max(20, dropAlignTolerancePx);
  if (Math.abs(nextX - targetX) <= tol || nextX <= targetX + tol) {
    return {
      nextX: Math.max(targetX, nextX),
      shouldDrop: true,
    };
  }
  return {
    nextX,
    shouldDrop: false,
  };
}

/**
 * Increments Liv Liv's Dirty Diaper charge by 1 turn, clamped cleanly to [0, maxTurns].
 */
export function advanceDiaperCharge(current: number, maxTurns: number): number {
  const safeMax = Math.max(
    1,
    Number.isFinite(maxTurns) ? Math.floor(maxTurns) : 1,
  );
  const safeCurrent = Number.isFinite(current) ? Math.floor(current) : 0;
  return clamp(safeCurrent + 1, 0, safeMax);
}

/**
 * Returns true when Liv Liv's Dirty Diaper blast is fully charged and ready to fire.
 */
export function isDiaperReady(current: number, maxTurns: number): boolean {
  const safeMax = Math.max(
    1,
    Number.isFinite(maxTurns) ? Math.floor(maxTurns) : 1,
  );
  const safeCurrent = Number.isFinite(current) ? Math.floor(current) : 0;
  return safeCurrent >= safeMax;
}

/**
 * Increments Liv Liv's 5-turn Blowout special charge, clamped cleanly to [0, maxTurns].
 */
export function advanceBlowoutCharge(current: number, maxTurns: number): number {
  return advanceDiaperCharge(current, maxTurns);
}

/**
 * Returns true when Liv Liv's Blowout special attack is fully charged (default 5 turns).
 */
export function isBlowoutReady(current: number, maxTurns: number): boolean {
  return isDiaperReady(current, maxTurns);
}

/**
 * Liv Liv can be selected for her turn whenever she is awake AND either Diaper Bomb OR Blowout is ready!
 */
export function canSelectLivLiv(
  diaperReady: boolean,
  blowoutReady: boolean,
  sittingOut: boolean,
): boolean {
  if (sittingOut) {
    return false;
  }
  return diaperReady || blowoutReady;
}

/**
 * Resolves which attack Liv Liv will execute on her turn:
 * ALWAYS executes Blowout when Blowout is ready (including when both are ready),
 * otherwise executes Diaper Bomb!
 */
export function resolveLivLivAttackMode(
  diaperReady: boolean,
  blowoutReady: boolean,
): LivLivAttackMode {
  if (blowoutReady) {
    return 'blowout';
  }
  return diaperReady ? 'diaper_bomb' : 'diaper_bomb';
}

/**
 * Selects which horizontal direction Liv Liv's Blowout fires:
 * always 'right' (toward enemies) when sighted, or randomly 'right' / 'left' when Blind!
 */
export function pickBlowoutDirection(
  isBlind: boolean,
  rng: () => number = Math.random,
): 'right' | 'left' {
  if (!isBlind) {
    return 'right';
  }
  const raw = rng();
  const safe = Number.isFinite(raw) ? clamp(raw, 0, 1 - Number.EPSILON) : 0;
  return safe < 0.5 ? 'left' : 'right';
}

/**
 * Computes Liv Liv's Blowout damage (default 2.5x) with persistent upgrades & double-damage buff.
 */
export function computeBlowoutDamage(
  baseDamage: number,
  blowoutMultiplier = 2.5,
  damageStatMult = 1,
  doubleDamageActive = false,
): number {
  const safeBase = Math.max(1, Number.isFinite(baseDamage) ? baseDamage : 1);
  const safeMult = Math.max(1, Number.isFinite(blowoutMultiplier) ? blowoutMultiplier : 2.5);
  const safeStat = Math.max(0.1, Number.isFinite(damageStatMult) ? damageStatMult : 1);
  return Math.max(
    1,
    Math.round(safeBase * safeMult * safeStat * (doubleDamageActive ? 2 : 1)),
  );
}

/**
 * Returns true when a companion is resting on Odie's Kitchen Mat Shake Zone.
 */
export function isInsideOdieShakeZone(
  toyPos: Vec2,
  odiePos: Vec2,
  radiusPx: number,
): boolean {
  if (!Number.isFinite(radiusPx) || radiusPx < 0) {
    return false;
  }
  if (
    !Number.isFinite(toyPos.x) ||
    !Number.isFinite(toyPos.y) ||
    !Number.isFinite(odiePos.x) ||
    !Number.isFinite(odiePos.y)
  ) {
    return false;
  }
  const onMatHorizontally =
    toyPos.x >= odiePos.x - radiusPx && toyPos.x <= odiePos.x + 36;
  const nearFloorLevel =
    Math.abs(toyPos.y - odiePos.y) <= Math.max(120, radiusPx);
  return onMatHorizontally && nearFloorLevel;
}

/**
 * Computes radial knockback + upward pop velocity for Liv Liv's Dirty Diaper Explosion,
 * returning `null` if `targetPos` is outside `radiusPx`.
 */
export function computeDiaperBlastVelocity(
  blastOrigin: Vec2,
  targetPos: Vec2,
  radiusPx: number,
  maxBlastForce: number,
): Vec2 | null {
  if (
    !Number.isFinite(radiusPx) ||
    radiusPx <= 0 ||
    !Number.isFinite(maxBlastForce) ||
    maxBlastForce <= 0 ||
    !Number.isFinite(blastOrigin.x) ||
    !Number.isFinite(blastOrigin.y) ||
    !Number.isFinite(targetPos.x) ||
    !Number.isFinite(targetPos.y)
  ) {
    return null;
  }

  const dx = targetPos.x - blastOrigin.x;
  const dy = targetPos.y - blastOrigin.y;
  const dist = Math.hypot(dx, dy);
  if (dist > radiusPx) {
    return null;
  }

  // Smooth falloff from 1.0 at blast center down to 0.25 at outer rim
  const falloff = clamp(1 - (dist / radiusPx) * 0.75, 0.25, 1);
  const mag = maxBlastForce * falloff;

  let dirX: number;
  let dirY: number;
  if (dist < 1e-3) {
    dirX = 0;
    dirY = -1;
  } else {
    dirX = dx / dist;
    dirY = dy / dist;
  }

  return {
    x: dirX * mag,
    y: dirY * mag - maxBlastForce * 0.35 * falloff,
  };
}

// ---------------------------------------------------------------------------
// Brief Reaction Slow-Motion Controller
// ---------------------------------------------------------------------------

export interface ReactionSlowMoState {
  /** Slow-motion multiplier during hold (e.g. 0.35 = 35% speed) */
  targetScale: number;
  /** Remaining real-time seconds at full slow-mo before smoothly easing back */
  holdRemainingSec: number;
  /** Remaining real-time seconds of smooth ramp-back to 1.0x */
  easeOutRemainingSec: number;
  /** Total ease-out window duration */
  easeOutDurationSec: number;
  /** Current active timeScale in [0.2, 1.0] */
  currentScale: number;
}

const MIN_REACTION_SLOW_MO_SCALE = 0.2;

export function createInitialSlowMoState(): ReactionSlowMoState {
  return {
    targetScale: 1,
    holdRemainingSec: 0,
    easeOutRemainingSec: 0,
    easeOutDurationSec: 0.24,
    currentScale: 1,
  };
}

/**
 * Triggers or extends a brief slow-motion spotlight window for a hero/enemy reaction
 * (e.g., kitten paw swipe, counter tail whip / head butt / kick, bodyguard leap, or hairball spit).
 */
export function triggerReactionSlowMo(
  state: ReactionSlowMoState,
  targetScale = 0.35,
  holdSec = 0.72,
  easeOutSec = 0.24,
): ReactionSlowMoState {
  const safeScale = Number.isFinite(targetScale)
    ? clamp(targetScale, MIN_REACTION_SLOW_MO_SCALE, 1)
    : 0.35;
  const safeHold = Number.isFinite(holdSec) ? Math.max(0.05, holdSec) : 0.72;
  const safeEase = Number.isFinite(easeOutSec) ? Math.max(0.05, easeOutSec) : 0.24;

  const isAlreadySlow =
    state.holdRemainingSec > 0 || state.easeOutRemainingSec > 0;
  const nextTarget = isAlreadySlow
    ? Math.min(state.targetScale, safeScale)
    : safeScale;

  return {
    targetScale: nextTarget,
    holdRemainingSec: Math.max(state.holdRemainingSec, safeHold),
    easeOutRemainingSec: Math.max(state.easeOutRemainingSec, safeEase),
    easeOutDurationSec: Math.max(state.easeOutDurationSec, safeEase),
    currentScale: Math.min(state.currentScale, nextTarget),
  };
}

/**
 * Advances slow-motion on REAL (unscaled) delta time so it always eases cleanly back to 1.0x.
 */
export function stepReactionSlowMo(
  state: ReactionSlowMoState,
  rawDtSec: number,
): ReactionSlowMoState {
  const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? rawDtSec : 0;
  if (
    dt === 0 ||
    (state.holdRemainingSec <= 0 && state.easeOutRemainingSec <= 0)
  ) {
    return state.currentScale === 1
      ? state
      : createInitialSlowMoState();
  }

  let holdLeft = state.holdRemainingSec;
  let easeLeft = state.easeOutRemainingSec;
  let remainingDt = dt;

  if (holdLeft > 0) {
    const used = Math.min(holdLeft, remainingDt);
    holdLeft -= used;
    remainingDt -= used;
    if (holdLeft > 0) {
      return {
        ...state,
        holdRemainingSec: holdLeft,
        currentScale: state.targetScale,
      };
    }
  }

  if (easeLeft > 0 && remainingDt > 0) {
    easeLeft = Math.max(0, easeLeft - remainingDt);
  }

  if (easeLeft <= 0) {
    return createInitialSlowMoState();
  }

  const easeDur = Math.max(0.05, state.easeOutDurationSec);
  const progress = clamp(1 - easeLeft / easeDur, 0, 1);
  const eased = easeInOutCubic(progress);
  const nextScale = clamp(
    state.targetScale + (1 - state.targetScale) * eased,
    MIN_REACTION_SLOW_MO_SCALE,
    1,
  );

  return {
    ...state,
    holdRemainingSec: 0,
    easeOutRemainingSec: easeLeft,
    currentScale: nextScale,
  };
}

// ---------------------------------------------------------------------------
// Final Boss Mrs. Hass & Level 4 Third-Person Dining Room Rules
// ---------------------------------------------------------------------------

export const MRS_HASS_LANES = [-340, 0, 340] as const;

export const MRS_HASS_ATTACKS: readonly MrsHassAttackType[] = [
  'cat_food_burp',
  'bra_slingshot',
  'smoke_screen',
  'litter_clumps',
];

/**
 * Picks Mrs. Hass's next strafing X lane behind the dining table, always moving
 * to a different lane than her current position so she visibly strafes side to side.
 */
export function pickMrsHassNextLane(
  currentX: number,
  rng: () => number = Math.random,
): number {
  const candidates = MRS_HASS_LANES.filter((lane) => Math.abs(lane - currentX) > 40);
  if (candidates.length === 0) {
    return 0;
  }
  return pickRandom(candidates, rng);
}

/**
 * Returns true if Mrs. Hass ducks down behind the dining table for cover.
 * She can only duck behind the table when positioned behind the center table span!
 */
export function shouldMrsHassDuck(
  laneX: number,
  duckChance: number,
  rng: () => number = Math.random,
): boolean {
  if (Math.abs(laneX) > 220) {
    return false;
  }
  const safeChance = Number.isFinite(duckChance) ? clamp(duckChance, 0, 1) : 0.45;
  return rng() < safeChance;
}

/**
 * Determines whether a low incoming projectile is blocked by the dining table
 * while Mrs. Hass is ducking behind it (high lobs and Blowout blasts still connect!).
 */
export function isShotBlockedByTableDuck(
  mrsHassDucking: boolean,
  projectileY: number,
  tableTopY: number,
  isBlowout = false,
): boolean {
  if (!mrsHassDucking || isBlowout) {
    return false;
  }
  return projectileY < tableTopY + 34;
}

/**
 * Returns true when Mrs. Hass should strafe AFTER performing her attack rather
 * than before it. For `smoke_screen`, she puffs the smoke cloud first and only
 * moves to a new lane once the smoke conceals her so the player cannot track
 * where she went.
 */
export function shouldMrsHassMoveAfterAttack(
  attack: MrsHassAttackType,
): boolean {
  return attack === 'smoke_screen';
}

/**
 * Chooses Mrs. Hass's next attack among her 4 signature moves.
 * Avoids picking Smoke Screen while a smoke screen is already active.
 */
export function pickMrsHassAttack(
  smokeScreenTurnsLeft: number,
  lastAttack: MrsHassAttackType | null = null,
  rng: () => number = Math.random,
): MrsHassAttackType {
  let pool = MRS_HASS_ATTACKS.filter(
    (atk) => !(atk === 'smoke_screen' && smokeScreenTurnsLeft > 0),
  );
  if (lastAttack && pool.length > 1) {
    pool = pool.filter((atk) => atk !== lastAttack);
  }
  return pickRandom(pool, rng);
}

/**
 * Generates a genuinely chaotic YOLO aim `(x, z)` for the 3rd-person Dining Room.
 * - During Smoke Screen: completely blind across the entire room (NEVER peeks at `mrsHassX`!).
 * - When clear: mixes wild room-wide throws, tabletop prop shots, and wide-spread shots
 *   around the back lanes so YOLO is fun and unpredictable instead of auto-locking Mrs. Hass.
 */
export function buildDiningYoloAim(
  smokeScreenTurnsLeft: number,
  mrsHassX: number,
  rng: () => number = Math.random,
): { aimX: number; aimZ: number } {
  const safeRng = (): number => {
    const v = rng();
    return Number.isFinite(v) ? clamp(v, 0, 1 - Number.EPSILON) : 0.5;
  };

  if (smokeScreenTurnsLeft > 0) {
    return {
      aimX: -440 + safeRng() * 880,
      aimZ: 440 + safeRng() * 520,
    };
  }

  // 45% chance: totally wild room/tabletop shot; 55% chance: wide imprecise lob toward far half
  if (safeRng() < 0.45) {
    return {
      aimX: -380 + safeRng() * 760,
      aimZ: 450 + safeRng() * 440,
    };
  }

  const spreadX = (safeRng() * 2 - 1) * 320;
  return {
    aimX: clamp(mrsHassX + spreadX, -440, 440),
    aimZ: 680 + safeRng() * 280,
  };
}

export interface PlayableTurnCompanionState {
  id: CompanionId;
  unlocked: boolean;
  sittingOut: boolean;
  hp: number;
  canAct: boolean;
}

/**
 * Returns true when at least one unlocked companion is still alive (so the battle
 * is not lost), yet zero companions can currently act on the player's turn
 * (e.g., Stinky & Pinky are resting while Liv Liv has no charged attack yet).
 */
export function shouldSkipPlayerTurnNoActions(
  companions: readonly PlayableTurnCompanionState[],
): boolean {
  const unlocked = companions.filter((c) => c.unlocked);
  if (unlocked.length === 0) {
    return false;
  }
  const anyAlive = unlocked.some((c) => !c.sittingOut && c.hp > 0);
  if (!anyAlive) {
    return false;
  }
  const anyCanAct = unlocked.some((c) => !c.sittingOut && c.hp > 0 && c.canAct);
  return !anyCanAct;
}
