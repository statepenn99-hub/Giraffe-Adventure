import {
  CONSUMABLE_CATALOG,
  DAMAGE_BONUS_PER_LEVEL,
  MAX_HP_BONUS_PER_LEVEL,
  PERSISTENT_UPGRADE_CATALOG,
  VELOCITY_BONUS_PER_LEVEL,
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
  type PersistentUpgradeId,
  type PersistentUpgradesState,
  type PlanningStep,
  type PowerUpType,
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
      return { allowed: false, reason: 'Need kitten' };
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
}

/**
 * Computes effective combat stat multipliers and HP bonuses from persistent cross-level upgrades.
 */
export function computePersistentStatMultipliers(
  upgrades: PersistentUpgradesState,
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

  return {
    damageMultiplier: 1 + damageLevel * DAMAGE_BONUS_PER_LEVEL,
    velocityMultiplier: 1 + velocityLevel * VELOCITY_BONUS_PER_LEVEL,
    maxHpBonus: maxHpLevel * MAX_HP_BONUS_PER_LEVEL,
    damageBonusPct: Math.round(damageLevel * DAMAGE_BONUS_PER_LEVEL * 100),
    velocityBonusPct: Math.round(velocityLevel * VELOCITY_BONUS_PER_LEVEL * 100),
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
