import Phaser from 'phaser';
import { SynthSfx } from '../audio/synthSfx.ts';
import { assetUrl } from '../config/assetUrl.ts';
import { ThirdPersonRoomScene } from './ThirdPersonRoomScene.ts';
import {
  clearSavedProgress,
  loadSavedProgress,
  saveProgress,
  type PlayableGameScene,
  type SceneBridgeHost,
} from './sceneTypes.ts';
import {
  createDefaultTuningConfig,
  FLOOR_Y,
  getRoomPreset,
  validateAllPresets,
  WALL_THICKNESS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../config/defaults.ts';
import {
  CONSUMABLE_BY_ID,
  CONSUMABLE_CATALOG,
  createInitialUpgrades,
  createStarterConsumables,
  MAX_HP_BONUS_PER_LEVEL,
  UPGRADE_BY_ID,
} from '../config/powerUps.ts';
import { generateRandomizedRoomPreset } from '../config/roomGenerator.ts';
import { COLLISION_CATEGORY, COLLISION_MASK } from '../physics/collisionLayers.ts';
import {
  PhysicsWorld,
  type PhysicsBodyMeta,
  type PhysicsContactEvent,
} from '../physics/physicsWorld.ts';
import {
  applyLinearBounceDecay,
  computeLaunchVelocity,
  computeVelocityScaledImpact,
  sampleTrajectoryPoints,
} from '../physics/trajectory.ts';
import {
  DEFAULT_ARC_VALUE,
  DEFAULT_POWER_VALUE,
  type ActiveTurnModifiers,
  type AimControlMode,
  type CompanionAimPlan,
  type CompanionConfig,
  type CompanionId,
  type CompanionSnapshot,
  type ConsumableInventory,
  type ConsumableItemId,
  type FanState,
  type GameCommandBridge,
  type GameSnapshot,
  type GameTuningConfig,
  type InventorySnapshot,
  type LastTurnMemory,
  type LaunchDelayMode,
  type LivLivAttackMode,
  type MaterialConfig,
  type MaterialType,
  type MinionVariant,
  type PersistentUpgradeId,
  type PersistentUpgradesState,
  type PlanningStep,
  type PowerUpType,
  type RoomPresetDef,
  type RoomPresetId,
  type RoomPropDef,
  type TargetInfo,
  type TurnPhase,
  type Vec2,
} from '../types/game.ts';
import {
  addConsumableItem,
  advanceBlowoutCharge,
  advanceDiaperCharge,
  applyDamage,
  applyFanAcceleration,
  applyPersistentUpgrade,
  buildBlindRandomAim,
  buildYoloPlan,
  canPropDamageMinion,
  canSelectLivLiv,
  canUseCompanionSpecial,
  choosePowerUpEffect,
  clampAimValue,
  classifyHairballHit,
  classifyLitterBitHit,
  computeBffKittenNextX,
  computeBlowoutDamage,
  computeBlueLizardNextCeilingX,
  computeDiaperBlastVelocity,
  computeKittenGuardJumpVelocity,
  computeKittenNextX,
  computeLevelBossHp,
  computeOogiAttackChoice,
  computePersistentStatMultipliers,
  computePoisonedStatMultiplier,
  computeReviveHp,
  computeWideCameraScrollX,
  consumeInventoryItem,
  countTotalConsumables,
  createInitialCurtainWindState,
  createInitialSlowMoState,
  cycleFanState,
  evaluateBattleOutcome,
  findEyeWaveBlocker,
  findTargetsInShockRadius,
  getCounterMoveLabel,
  getFanSpeedMultiplier,
  getHealthBarColor,
  getLevelDefaultPreset,
  getNextPlanningStep,
  getPrevPlanningStep,
  isBlowoutReady,
  isCompanionBlinded,
  isDiaperReady,
  isInsideOdieShakeZone,
  isLivLivBlowoutUnlocked,
  isLivLivUnlocked,
  pickBlindTarget,
  pickBlowoutDirection,
  pickCameraLaunchFocusX,
  pickLitterBoxEffect,
  pickRandomPowerUpDrop,
  resolveLivLivAttackMode,
  shouldShatterProp,
  shouldSkipPlayerTurnNoActions,
  shouldTriggerSuperStink,
  shouldUnlockSuperLaunch,
  stepAimValue,
  stepCurtainWindState,
  stepReactionSlowMo,
  toggleCompanionQueue,
  triggerReactionSlowMo,
  type BlindableHeroId,
  type CurtainWindState,
  type PlayableTurnCompanionState,
  type ReactionSlowMoState,
} from './rules.ts';

const DEPTH_BG = 0;
const DEPTH_EFFECTS_BACK = 10;
const DEPTH_ENTITIES = 20;
const DEPTH_TARGET_RING = 35;
const DEPTH_EFFECTS_FRONT = 45;
const DEPTH_FLOATING_TEXT = 60;

const LAUNCH_ORIGIN_OFFSET_X = 42;
const LAUNCH_ORIGIN_OFFSET_Y = 0;
const NO_DELAY_SECOND_LAUNCH_GAP_SEC = 0.25;
const SUPER_STINK_RESTITUTION = 0.95;
const SUPER_STINK_GRAVITY_SCALE = 0.25;
const SUPER_STINK_SPEED_FLOOR_RATIO = 0.82;
const SUPER_STINK_HIT_COOLDOWN_SEC = 0.28;
const SUPER_STINK_EXIT_DAMPING = 0.45;
const BOUNCE_DECAY_COOLDOWN_SEC = 0.045;
const DAMAGE_HIT_COOLDOWN_SEC = 0.14;
const ROOM_SHATTER_GRACE_SEC = 1.1;
const HAIRBALL_WINDUP_SEC = 1.2;
const HAIRBALL_LIFETIME_SEC = 3.2;
const HAIRBALL_RADIUS_PX = 16;
const HAIRBALL_GRAVITY_SCALE = 0.16;
const KITTEN_WIDTH_PX = 42;
const KITTEN_HEIGHT_PX = 40;
const KITTEN_HOP_DURATION_SEC = 0.68;
const KITTEN_HOP_ARC_HEIGHT_PX = 62;
const GIRAFFE_DISPLAY_HEIGHT_PX = 156;
const DR_CLAW_DISPLAY_HEIGHT_PX = 146;
const ODIE_DISPLAY_HEIGHT_PX = 176;
const PINK_OOGI_DISPLAY_HEIGHT_PX = 242;
const HAIRY_BALL_DISPLAY_HEIGHT_PX = 54;
const BLUE_LIZARD_DISPLAY_HEIGHT_PX = 42;
const BLUE_LIZARD_CEILING_Y = 34;
const BLUE_LIZARD_CLIMB_SEC = 0.72;
const BLUE_LIZARD_CRAWL_SEC = 0.78;
const BLUE_LIZARD_DROP_TELEGRAPH_SEC = 0.62;
const BLUE_LIZARD_DROP_FALL_SEC = 1.05;
const BLUE_LIZARD_LICK_MIN_SEC = 2.2;
const BLUE_LIZARD_LICK_MAX_SEC = 4.8;
const BLUE_LIZARD_LICK_DURATION_SEC = 0.9;
const HAIRY_BALL_IDLE_TOGGLE_SEC = 0.24;
const PINK_OOGI_COBRA_FIDGET_DURATION_SEC = 2.4;
const PINK_OOGI_PINCUSHION_HOLD_SEC = 0.88;
const PINK_OOGI_EYE_WINDUP_SEC = 0.56;
const EYE_WAVE_RADIUS_PX = 28;
const EYE_WAVE_LIFETIME_SEC = 4.6;
const PINK_OOGI_BELLY_LEAP_SEC = 0.34;
const PINK_OOGI_BELLY_WAGGLE_END_SEC = 1.18;
const PINK_OOGI_BELLY_SLAM_END_SEC = 1.4;
const PINK_OOGI_BELLY_SPLAT_HOLD_SEC = 1.78;
const PINK_OOGI_INCHWORM_CAM_WAIT_SEC = 0.72;
const PINK_OOGI_INCHWORM_DURATION_SEC = 1.65;
const PINK_OOGI_INCHWORM_POST_HOLD_SEC = 0.65;
const CAMERA_OPENING_HOLD_SEC = 0.85;
const CAMERA_OPENING_PAN_SEC = 1.65;
const CAMERA_SMOOTH_LERP_RATE = 5.4;
const CAMERA_DAMAGE_LERP_RATE = 9.2;
const CAMERA_BLOWOUT_LERP_RATE = 18.0;
const CAMERA_DAMAGE_SPOTLIGHT_SEC = 0.9;
const LIVLIV_DISPLAY_HEIGHT_PX = 94;
const LIVLIV_ACTION_DISPLAY_HEIGHT_PX = 102;
const LIVLIV_DIAPER_PULL_SEC = 0.95;
const LIVLIV_DIAPER_THROW_SEC = 1.18;
const LIVLIV_DIAPER_RELEASE_SEC = 1.32;
const LIVLIV_DIAPER_THROW_HOLD_SEC = 0.62;
const LIVLIV_BLOWOUT_BEND_SEC = 0.85;
const LIVLIV_BLOWOUT_HOLD_SEC = 0.68;
const LIVLIV_BLOWOUT_PROJECTILE_LIFETIME_SEC = 3.2;
const IDLE_FIDGET_MIN_COOLDOWN_SEC = 3.2;
const IDLE_FIDGET_MAX_COOLDOWN_SEC = 6.8;
const ODIE_WAG_FIDGET_DURATION_SEC = 1.4;
const PINKY_SNIFF_TOGGLE_SEC = 0.18;
const ODIE_WAG_TOGGLE_SEC = 0.14;
const DIAPER_PROJECTILE_ID = 'livliv_diaper';
const DIAPER_PROJECTILE_RADIUS_PX = 20;
const DIAPER_PROJECTILE_WIDTH_PX = 52;
const DIAPER_PROJECTILE_HEIGHT_PX = 36;
const DIAPER_PROJECTILE_SPIN_RAD_PER_SEC = 18;
const DIAPER_PROJECTILE_LIFETIME_SEC = 4.0;
const ODIE_BARK_WINDUP_SEC = 0.55;
const ODIE_BARK_HOLD_SEC = 0.36;
const SONIC_BARK_RADIUS_PX = 30;
const SONIC_BARK_LIFETIME_SEC = 2.4;
const ODIE_SHAKE_GRAB_SEC = 0.24;
const ODIE_SHAKE_HIT_TIMES = [0.45, 0.95, 1.45] as const;
const ODIE_SHAKE_DROP_SEC = 1.85;
const ODIE_SHAKE_END_SEC = 2.05;
const KITTEN_DISPLAY_HEIGHT_PX = 48;
const KITTEN_SWIPE_DISPLAY_HEIGHT_PX = 58;
const KITTEN_BFF_DISPLAY_HEIGHT_PX = 54;
const PINKY_CURL_DISPLAY_HEIGHT_PX = 56;
const PINKY_KICK_PHASE_A_SEC = 0.3;
const PINKY_KICK_PHASE_B_SEC = 0.58;
const PINKY_KICK_RELEASE_SEC = 0.64;
const STINKY_HAMMER_GRAB_SEC = 0.22;
const STINKY_HAMMER_SPIN_END_SEC = 1.02;
const STINKY_HAMMER_RELEASE_SEC = 1.1;
const STINKY_HAMMER_ORBIT_RADIUS_PX = 62;
const STINKY_HAMMER_REVOLUTIONS = 2.5;
const KITTEN_SWIPE_REAR_END_SEC = 0.22;
const KITTEN_SWIPE_LUNGE_END_SEC = 0.34;
const KITTEN_SWIPE_HIT_SEC = 0.34;
const KITTEN_SWIPE_COUNTER_SEC = 0.72;
const GIRAFFE_KICK_HOLD_SEC = 0.52;
const GIRAFFE_HAMMER_HOLD_SEC = 0.48;
const GIRAFFE_COUNTER_KICK_HOLD_SEC = 0.65;
const DR_CLAW_SPIT_HOLD_SEC = 0.56;
const DR_CLAW_MOUTH_OFFSET_X = -66;
const DR_CLAW_MOUTH_OFFSET_Y = -6;
const PINKY_FLIGHT_SPIN_RAD_PER_SEC = 18;
const STINKY_FLIGHT_SPIN_RAD_PER_SEC = 11;
const ENEMY_TURN_MIN_SEC = 0.7;
const ENEMY_TURN_WATCHDOG_SEC = 6.5;
const SNAPSHOT_POLL_INTERVAL_SEC = 0.15;
const MAX_EVENT_LOG_ENTRIES = 8;
const PROP_ENEMY_HIT_MIN_SPEED_MPS = 1.8;
const STINKY_STATIC_VX_RETENTION = 0.35;
const STINKY_STATIC_VY_WALL_RETENTION = 0.2;
const SHRAPNEL_SIZE_PX = 12;
const POWERUP_RADIUS_PX = 20;
const DRAG_AIM_THRESHOLD_PX = 8;
const DRAG_AIM_SENSITIVITY = 0.24;
const FAN_BOOST_COOLDOWN_SEC = 0.18;
const SWITCH_TOGGLE_COOLDOWN_SEC = 0.35;
const FAN_SLOW_SPIN_RAD_PER_SEC = 7.5;
const FAN_FAST_SPIN_RAD_PER_SEC = 26.0;
const FAN_REST_ANGLE_RAD = 0.42;
const FAN_MIN_REFLECT_SPEED_PX = 260;
const PLAYER_TURN_SKIP_DELAY_SEC = 1.65;
const REVIVE_KIT_FALLBACK_HEAL = 30;
const WEAK_ENEMIES_SCALE = 0.5;
const BRICK_BOOM_COUNT = 18;
const BRICK_BOOM_BASE_DAMAGE = 8;
const BRICK_BOOM_WIDTH_PX = 18;
const BRICK_BOOM_HEIGHT_PX = 12;
const BRICK_BOOM_LIFETIME_SEC = 3.2;
const BRICK_BOOM_TOWER_OFFSET_X = 88;
const BRICK_BOOM_COLORS = [
  0xef4444,
  0xfacc15,
  0x3b82f6,
  0x22c55e,
  0xf97316,
  0xa855f7,
] as const;
const BFF_POUNCE_BASE_DAMAGE = 22;
const BFF_HIGH_FIVE_HEAL = 12;
const LITTER_BOX_SPAWN_KITTEN_COUNT = 3;
const LITTER_BIT_SIZE_PX = 10;
const LITTER_BIT_LIFETIME_SEC = 3.0;
const FLOATING_TEXT_DURATION_MS = 1900;
const FLOATING_TEXT_HOLD_MS = 1050;
const FLOATING_TEXT_FADE_MS = 850;
const FLOATING_TEXT_RISE_PX = 86;
const FLOATING_TEXT_RECENT_WINDOW_SEC = 1.2;
const FLOATING_TEXT_OVERLAP_X_PX = 115;
const FLOATING_TEXT_OVERLAP_Y_PX = 34;
const CURTAIN_ROD_Y = 158;
const CURTAIN_HANG_LEN = 192;
const CURTAIN_LEFT_ANCHOR_X = 374;
const CURTAIN_RIGHT_ANCHOR_X = 526;
const CURTAIN_LEFT_MAX_REACH_PX = 265;
const CURTAIN_RIGHT_MAX_REACH_PX = 345;
const CURTAIN_REST_HALF_WIDTH_PX = 22;
const CURTAIN_SEGMENT_COUNT = 12;
const CURTAIN_BOUNCE_COOLDOWN_SEC = 0.28;
const CURTAIN_WIND_NUDGE_VX = 85;
const CURTAIN_COLLIDER_SHOW_BILLOW = 0.28;
const CURTAIN_COLLIDER_HIDE_BILLOW = 0.24;
const KITTEN_GUARD_JUMP_DURATION_SEC = 1.15;
const KITTEN_GUARD_DEFLECT_DAMP = 0.68;
const KITTEN_GUARD_DEFLECT_LEFT_VX = -110;

function createEmptyTurnModifiers(): ActiveTurnModifiers {
  return {
    cozyShieldActive: false,
    doubleDamageActive: false,
    enemiesWeakenedActive: false,
  };
}

function isPersistentUpgradeId(
  value: PowerUpType | undefined,
): value is PersistentUpgradeId {
  return (
    value === 'damage_boost' ||
    value === 'velocity_boost' ||
    value === 'max_hp_boost'
  );
}

function isConsumableItemId(
  value: PowerUpType | undefined,
): value is ConsumableItemId {
  return (
    value === 'cozy_shield' ||
    value === 'double_damage' ||
    value === 'revive_kit' ||
    value === 'freeze_enemies' ||
    value === 'weak_enemies' ||
    value === 'stinky_brick_boom' ||
    value === 'pinky_bff'
  );
}

function buildInventorySnapshot(
  levelNumber: number,
  upgrades: PersistentUpgradesState,
  consumables: ConsumableInventory,
  activeModifiers: ActiveTurnModifiers,
  superLaunchBoost?: number,
): InventorySnapshot {
  const stats = computePersistentStatMultipliers(upgrades, superLaunchBoost);
  return {
    levelNumber,
    upgrades: { ...upgrades },
    consumables: { ...consumables },
    activeModifiers: { ...activeModifiers },
    totalConsumables: countTotalConsumables(consumables),
    damageBonusPct: stats.damageBonusPct,
    velocityBonusPct: stats.velocityBonusPct,
    maxHpBonus: stats.maxHpBonus,
    superLaunchUnlocked: Boolean(upgrades.superLaunchUnlocked),
  };
}

interface HpBarVisual {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  fill: Phaser.GameObjects.Graphics;
  width: number;
  height: number;
}

type GiraffePose = 'idle' | 'kick' | 'hammer';
type DrClawPose = 'idle' | 'cough' | 'spit';
type OdiePose = 'idle' | 'bark' | 'shake_stinky' | 'shake_pinky' | 'shake_livliv';
type PinkOogiPose =
  | 'idle'
  | 'cobra'
  | 'pincushion'
  | 'eye_surgery'
  | 'belly_air'
  | 'belly_splat'
  | 'inchworm';
type LivLivPose = 'idle' | 'diaper_pull' | 'throw' | 'blowout';

interface ActiveBlowoutAnim {
  elapsed: number;
  direction: 'right' | 'left';
  fartPlayed: boolean;
  fired: boolean;
  puffCount: number;
}

interface BlowoutProjectileRuntime {
  direction: 'right' | 'left';
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image | null;
  x: number;
  y: number;
  vx: number;
  lifeLeft: number;
  done: boolean;
  hitIds: Set<string>;
}

interface EyeWaveRuntime {
  id: string;
  targetHero: BlindableHeroId;
  container: Phaser.GameObjects.Container;
  graphics: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  elapsed: number;
  lifeLeft: number;
  hit: boolean;
}

interface PinkOogiBellyFlopRuntime {
  elapsed: number;
  homePos: Vec2;
  slamPos: Vec2;
  waggleSoundCount: number;
  slammed: boolean;
  inchwormStarted: boolean;
  cameraPanWaitSec: number;
  inchwormElapsed: number;
  postStandHoldSec: number;
}

interface StolenEyesVisual {
  hero: BlindableHeroId;
  sprite: Phaser.GameObjects.Image;
  orbitPhase: number;
}

type IdleFidgetId = 'giraffe' | 'stinky' | 'pinky' | 'livliv' | 'boss';

interface IdleFidgetState {
  active: boolean;
  cooldownSec: number;
  activeElapsedSec: number;
  durationSec: number;
  lastToggleStep: number;
}

const IDLE_FIDGET_DURATIONS_SEC: Record<IdleFidgetId, number> = {
  giraffe: 1.45,
  stinky: 1.55,
  pinky: 1.3,
  livliv: 1.75,
  boss: 1.75,
};

function randomIdleFidgetCooldownSec(): number {
  return (
    IDLE_FIDGET_MIN_COOLDOWN_SEC +
    Math.random() * (IDLE_FIDGET_MAX_COOLDOWN_SEC - IDLE_FIDGET_MIN_COOLDOWN_SEC)
  );
}

function createInitialIdleFidgets(): Record<IdleFidgetId, IdleFidgetState> {
  // Staggered initial cooldowns (1.2s..4.5s) so characters naturally animate one after another
  const jitter = () => Math.random() * 0.45;
  return {
    giraffe: {
      active: false,
      cooldownSec: 1.25 + jitter(),
      activeElapsedSec: 0,
      durationSec: IDLE_FIDGET_DURATIONS_SEC.giraffe,
      lastToggleStep: -1,
    },
    boss: {
      active: false,
      cooldownSec: 1.95 + jitter(),
      activeElapsedSec: 0,
      durationSec: IDLE_FIDGET_DURATIONS_SEC.boss,
      lastToggleStep: -1,
    },
    stinky: {
      active: false,
      cooldownSec: 2.65 + jitter(),
      activeElapsedSec: 0,
      durationSec: IDLE_FIDGET_DURATIONS_SEC.stinky,
      lastToggleStep: -1,
    },
    pinky: {
      active: false,
      cooldownSec: 3.35 + jitter(),
      activeElapsedSec: 0,
      durationSec: IDLE_FIDGET_DURATIONS_SEC.pinky,
      lastToggleStep: -1,
    },
    livliv: {
      active: false,
      cooldownSec: 4.0 + jitter(),
      activeElapsedSec: 0,
      durationSec: IDLE_FIDGET_DURATIONS_SEC.livliv,
      lastToggleStep: -1,
    },
  };
}

interface ActiveLaunchAnim {
  kind: 'pinky_kick' | 'stinky_hammer' | 'livliv_diaper';
  compId: CompanionId;
  elapsed: number;
  startPos: Vec2;
  released: boolean;
  kickTriggered: boolean;
  curled: boolean;
  balled: boolean;
  spinSwooshCount: number;
  diaperPulled?: boolean;
  diaperThrowTriggered?: boolean;
  diaperPuffCount?: number;
}

interface DiaperProjectileRuntime {
  id: string;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image | null;
  exploded: boolean;
  lifeLeft: number;
}

interface SonicBarkRuntime {
  id: string;
  container: Phaser.GameObjects.Container;
  graphics: Phaser.GameObjects.Graphics;
  elapsed: number;
  lifeLeft: number;
  destroyed: boolean;
}

interface OdieShakeRuntime {
  compId: CompanionId;
  elapsed: number;
  grabbed: boolean;
  shakesApplied: number;
  dropped: boolean;
}

interface CompanionRuntime {
  id: CompanionId;
  hp: number;
  maxHp: number;
  sittingOut: boolean;
  poisonTurnsLeft: number;
  poisonedThisTurn: boolean;
  activeOnField: boolean;
  hoppingBack: boolean;
  pausedForSwipe: boolean;
  flightSpinRadPerSec: number;
  targetId: string | null;
  arcValue: number;
  powerValue: number;
  restPos: Vec2;
  container: Phaser.GameObjects.Container;
  poisonGlow: Phaser.GameObjects.Graphics;
  sprite: Phaser.GameObjects.Image | null;
  baseSpriteScaleX: number;
  baseSpriteScaleY: number;
  bodyGraphics: Phaser.GameObjects.Graphics | null;
  hpBar: HpBarVisual;
  statusTag: Phaser.GameObjects.Text;
  poisonBadge: Phaser.GameObjects.Text;
  hopStart: Vec2;
  hopProgress: number;
  lastBounceAtSec: number;
  lastHitEnemyAtSec: Map<string, number>;
}

interface PropRuntime {
  def: RoomPropDef;
  material: MaterialConfig;
  container: Phaser.GameObjects.Container;
  shattered: boolean;
  lastBounceAtSec: number;
  lastHitEnemyAtSec: Map<string, number>;
}

interface KittenRuntime {
  id: string;
  variant: MinionVariant;
  label: string;
  hp: number;
  maxHp: number;
  stunnedTurns: number;
  justSpawned: boolean;
  removed: boolean;
  isBff: boolean;
  befriending: boolean;
  highFivedThisTurn: boolean;
  swiping: boolean;
  swipeElapsed: number;
  swipeDefender: 'giraffe' | CompanionId | null;
  swipeHitApplied: boolean;
  swipeStartPos: Vec2;
  swipeTargetPos: Vec2;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image | null;
  baseSpriteScaleX: number;
  baseSpriteScaleY: number;
  bodyGraphics: Phaser.GameObjects.Graphics | null;
  hpBar: HpBarVisual;
  stunText: Phaser.GameObjects.Text;
  bffBadge: Phaser.GameObjects.Text;
  hopping: boolean;
  hopStartX: number;
  hopStartY: number;
  hopTargetX: number;
  hopBaseY: number;
  hopProgress: number;
  hopReachesGiraffe: boolean;
  hopReachesBoss: boolean;
  guardJumpedThisTurn: boolean;
  guardJumping: boolean;
  guardJumpTimeLeft: number;
  lizardStage?:
    | 'climbing_wall'
    | 'ceiling_idle'
    | 'ceiling_crawling'
    | 'drop_telegraph'
    | 'dropping'
    | 'grounded';
  lizardClimbProgress?: number;
  lizardStartY?: number;
  lizardDropTelegraphLeft?: number;
  lizardDropElapsed?: number;
  lizardDropStartX?: number;
  lizardDropTarget?: 'giraffe' | CompanionId;
  bellyFlopLaunched?: boolean;
  bellyFlopLaunchLife?: number;
  idleAnimTimer?: number;
  idleAnimActive?: boolean;
  idleAnimElapsed?: number;
}

interface ShrapnelRuntime {
  id: string;
  damage: number;
  lifeLeft: number;
  container: Phaser.GameObjects.Container;
  sourceLabel?: string;
}

interface LitterBitRuntime {
  id: string;
  lifeLeft: number;
  container: Phaser.GameObjects.Container;
}

interface PowerUpRuntime {
  id: string;
  requestedType: PowerUpType | undefined;
  container: Phaser.GameObjects.Container;
  collected: boolean;
}

interface HairballRuntime {
  id: string;
  lifeLeft: number;
  container: Phaser.GameObjects.Container;
  destroyed: boolean;
}

interface TrailPoint {
  x: number;
  y: number;
  life: number;
  color: number;
}

interface KickedKittenVisual {
  container: Phaser.GameObjects.Container;
  vx: number;
  vy: number;
  spinRadPerSec: number;
  lifeLeft: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

function mergeTuning(
  base: GameTuningConfig,
  patch: Partial<GameTuningConfig>,
): GameTuningConfig {
  const nextMaterials: Record<MaterialType, MaterialConfig> = {
    ...base.materials,
  };
  if (patch.materials) {
    for (const key of Object.keys(patch.materials) as MaterialType[]) {
      const matPatch = patch.materials[key];
      if (matPatch) {
        nextMaterials[key] = { ...base.materials[key], ...matPatch };
      }
    }
  }

  return {
    ...base,
    ...patch,
    stinky: patch.stinky ? { ...base.stinky, ...patch.stinky } : { ...base.stinky },
    pinky: patch.pinky ? { ...base.pinky, ...patch.pinky } : { ...base.pinky },
    livliv: patch.livliv ? { ...base.livliv, ...patch.livliv } : { ...base.livliv },
    materials: nextMaterials,
  };
}

function buildInitialSnapshot(tuning: GameTuningConfig): GameSnapshot {
  const preset = getRoomPreset(tuning.roomPreset);
  const saved = loadSavedProgress();
  const stats = computePersistentStatMultipliers(saved.upgrades);
  const giraffeMaxHp = tuning.giraffeMaxHp + stats.maxHpBonus;
  const stinkyMaxHp = tuning.stinky.maxHp + stats.maxHpBonus;
  const pinkyMaxHp = tuning.pinky.maxHp + stats.maxHpBonus;
  const livlivMaxHp = tuning.livliv.maxHp + stats.maxHpBonus;
  const roomTheme = preset.theme ?? 'bedroom';
  const bossId = preset.bossId ?? 'dr_claw';
  const bossName =
    bossId === 'mrs_hass'
      ? 'Mrs. Hass'
      : bossId === 'pink_oogi'
        ? 'Pink Oogi'
        : bossId === 'odie'
          ? 'Odie'
          : 'Dr. Claw';
  const baseBossHp =
    bossId === 'mrs_hass'
      ? tuning.mrsHassMaxHp
      : bossId === 'pink_oogi'
        ? tuning.pinkOogiMaxHp
        : bossId === 'odie'
          ? tuning.odieMaxHp
          : tuning.drClawMaxHp;
  const bossMaxHp = computeLevelBossHp(
    baseBossHp,
    bossId === 'mrs_hass' ? Math.max(1, saved.levelNumber - 3) : saved.levelNumber,
  );
  const livLivUnlocked = isLivLivUnlocked(saved.levelNumber, tuning.roomPreset);
  const livLivBlowoutUnlocked = isLivLivBlowoutUnlocked(
    saved.levelNumber,
    tuning.roomPreset,
  );
  const worldWidth = preset.worldWidth ?? WORLD_WIDTH;

  const targets: TargetInfo[] = [
    {
      id: 'dr_claw',
      label: bossName,
      icon: bossId === 'pink_oogi' ? '🎀' : bossId === 'odie' ? '🐶' : '😼',
      kind: 'boss',
      x: preset.drClawPos.x,
      y: preset.drClawPos.y,
      hp: bossMaxHp,
      maxHp: bossMaxHp,
      stunnedTurns: 0,
    },
    {
      id: 'wall_switch',
      label: 'Wall Switch',
      icon: '🔌',
      kind: 'switch',
      x: preset.wallSwitch.x,
      y: preset.wallSwitch.y,
    },
    {
      id: 'ceiling_fan',
      label: 'Ceiling Fan',
      icon: '🌀',
      kind: 'fan',
      x: preset.ceilingFan.x,
      y: preset.ceilingFan.y,
    },
    {
      id: 'litter_box',
      label: 'Litter Box',
      icon: '🚽',
      kind: 'litter_box',
      x: preset.litterBox.x,
      y: preset.litterBox.y,
    },
    ...preset.props.map((prop) => {
      const mat = tuning.materials[prop.material];
      return {
        id: prop.id,
        label: prop.label,
        icon: mat.icon,
        kind: 'prop' as const,
        x: prop.x,
        y: prop.y,
        material: prop.material,
      };
    }),
  ];

  const companions: CompanionSnapshot[] = [
    {
      id: 'stinky',
      name: tuning.stinky.name,
      icon: tuning.stinky.icon,
      cssColor: tuning.stinky.cssColor,
      hp: stinkyMaxHp,
      maxHp: stinkyMaxHp,
      unlocked: true,
      sittingOut: false,
      poisonTurnsLeft: 0,
      activeOnField: false,
      hoppingBack: false,
      queuedIndex: -1,
      targetId: 'dr_claw',
      arcValue: DEFAULT_ARC_VALUE,
      powerValue: DEFAULT_POWER_VALUE,
    },
    {
      id: 'pinky',
      name: tuning.pinky.name,
      icon: tuning.pinky.icon,
      cssColor: tuning.pinky.cssColor,
      hp: pinkyMaxHp,
      maxHp: pinkyMaxHp,
      unlocked: true,
      sittingOut: false,
      poisonTurnsLeft: 0,
      activeOnField: false,
      hoppingBack: false,
      queuedIndex: -1,
      targetId: 'dr_claw',
      arcValue: DEFAULT_ARC_VALUE,
      powerValue: DEFAULT_POWER_VALUE,
    },
    {
      id: 'livliv',
      name: tuning.livliv.name,
      icon: tuning.livliv.icon,
      cssColor: tuning.livliv.cssColor,
      hp: livlivMaxHp,
      maxHp: livlivMaxHp,
      unlocked: livLivUnlocked,
      isArtillery: true,
      diaperCharge: 0,
      diaperMaxCharge: tuning.livLivDiaperChargeTurns,
      diaperReady: false,
      blowoutUnlocked: livLivBlowoutUnlocked,
      blowoutCharge: 0,
      blowoutMaxCharge: tuning.livLivBlowoutChargeTurns,
      blowoutReady: false,
      selectedAttackMode: 'diaper_bomb',
      sittingOut: false,
      poisonTurnsLeft: 0,
      activeOnField: false,
      hoppingBack: false,
      queuedIndex: -1,
      targetId: 'dr_claw',
      arcValue: DEFAULT_ARC_VALUE,
      powerValue: DEFAULT_POWER_VALUE,
    },
  ];

  return {
    phase: 'player_setup',
    planningStep: 'pick_toys',
    turnNumber: 1,
    statusBanner: 'Step 1: Pick 1 or 2 toys to launch!',
    statusIcon: '🦒',
    giraffeHp: giraffeMaxHp,
    giraffeMaxHp,
    bossId,
    bossName,
    roomTheme,
    worldWidth,
    giraffeBlind: false,
    livLivBlind: false,
    drClawHp: bossMaxHp,
    drClawMaxHp: bossMaxHp,
    drClawStunnedTurns: 0,
    kittenCount: 0,
    enemyKittenCount: 0,
    bffKittenCount: 0,
    companions,
    launchQueue: [],
    activeAimCompanion: null,
    delayMode: 'auto',
    aimControlMode: tuning.aimControlMode,
    arcValue: DEFAULT_ARC_VALUE,
    powerValue: DEFAULT_POWER_VALUE,
    selectedTargetId: 'dr_claw',
    targets,
    canLaunch: false,
    waitingManualSecondLaunch: false,
    manualSecondCompanionId: null,
    canRepeatLastTurn: false,
    superStinkTimeLeft: 0,
    fanState: 'off',
    inventory: buildInventorySnapshot(
      saved.levelNumber,
      saved.upgrades,
      saved.consumables,
      createEmptyTurnModifiers(),
    ),
    activeBodyCount: preset.props.length,
    fps: 60,
    roomPreset: tuning.roomPreset,
    eventLog: ['Welcome to Giraffe Adventure! Pick Stinky or Pinky to begin!'],
  };
}

export class GiraffeGameController implements GameCommandBridge, SceneBridgeHost {
  private readonly listeners = new Set<(snapshot: GameSnapshot) => void>();
  private scene: PlayableGameScene | null = null;
  private gameRef: Phaser.Game | null = null;
  private tuning: GameTuningConfig;
  private snapshot: GameSnapshot;

  constructor(initialTuning?: GameTuningConfig) {
    validateAllPresets();
    if (initialTuning) {
      this.tuning = structuredClone(initialTuning);
    } else {
      const saved = loadSavedProgress();
      const defaults = createDefaultTuningConfig();
      defaults.roomPreset = getLevelDefaultPreset(saved.levelNumber);
      this.tuning = defaults;
    }
    this.snapshot = buildInitialSnapshot(this.tuning);
  }

  public setGame(game: Phaser.Game): void {
    this.gameRef = game;
  }

  public attachScene(scene: PlayableGameScene): void {
    this.scene = scene;
  }

  public detachScene(scene: PlayableGameScene): void {
    if (this.scene === scene) {
      this.scene = null;
    }
  }

  public requestPresetSwitch(
    presetId: RoomPresetId,
    levelNumberOverride?: number,
  ): void {
    this.tuning = { ...this.tuning, roomPreset: presetId };
    if (!this.gameRef) {
      this.publishSnapshot(buildInitialSnapshot(this.tuning));
      return;
    }

    const mgr = this.gameRef.scene;
    if (presetId === 'dining_room') {
      if (mgr.isActive('SideViewRoomScene')) {
        mgr.stop('SideViewRoomScene');
      }
      mgr.start('ThirdPersonRoomScene', { levelNumber: levelNumberOverride });
    } else {
      if (mgr.isActive('ThirdPersonRoomScene')) {
        mgr.stop('ThirdPersonRoomScene');
      }
      if (mgr.isActive('SideViewRoomScene')) {
        const sideView = mgr.getScene('SideViewRoomScene') as SideViewRoomScene | null;
        sideView?.applyPreset(presetId, levelNumberOverride);
      } else {
        mgr.start('SideViewRoomScene', { levelNumber: levelNumberOverride });
      }
    }
  }

  public publishSnapshot(snapshot: GameSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  public syncTuningFromScene(tuning: GameTuningConfig): void {
    this.tuning = structuredClone(tuning);
  }

  public subscribe(listener: (snapshot: GameSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): GameSnapshot {
    return this.snapshot;
  }

  public toggleCompanionInQueue(id: CompanionId): void {
    this.scene?.toggleCompanionInQueue(id);
  }

  public setActiveAimCompanion(id: CompanionId): void {
    this.scene?.setActiveAimCompanion(id);
  }

  public nextPlanningStep(): void {
    this.scene?.nextPlanningStep();
  }

  public prevPlanningStep(): void {
    this.scene?.prevPlanningStep();
  }

  public setPlanningStep(step: PlanningStep): void {
    this.scene?.setPlanningStep(step);
  }

  public selectTarget(targetId: string): void {
    this.scene?.selectTarget(targetId);
  }

  public cycleTarget(delta: 1 | -1): void {
    this.scene?.cycleTarget(delta);
  }

  public setArcValue(value: number, companionId?: CompanionId): void {
    this.scene?.setArcValue(value, companionId);
  }

  public setPowerValue(value: number, companionId?: CompanionId): void {
    this.scene?.setPowerValue(value, companionId);
  }

  public nudgeAim(
    deltaArc: number,
    deltaPower: number,
    companionId?: CompanionId,
  ): void {
    this.scene?.nudgeAim(deltaArc, deltaPower, companionId);
  }

  public setDelayMode(mode: LaunchDelayMode): void {
    this.scene?.setDelayMode(mode);
  }

  public clearQueue(): void {
    this.scene?.clearQueue();
  }

  public launch(): void {
    this.scene?.launch();
  }

  public launchManualNext(): void {
    this.scene?.launchManualNext();
  }

  public repeatLastTurn(): void {
    this.scene?.repeatLastTurn();
  }

  public yoloLaunch(): void {
    this.scene?.yoloLaunch();
  }

  public resetRoom(): void {
    this.scene?.resetRoom();
  }

  public restartBattle(): void {
    this.scene?.restartBattle();
  }

  public nextLevel(): void {
    this.scene?.nextLevel();
  }

  public applyPreset(presetId: RoomPresetId): void {
    if (this.scene) {
      this.scene.applyPreset(presetId);
    } else {
      this.tuning = { ...this.tuning, roomPreset: presetId };
      this.publishSnapshot(buildInitialSnapshot(this.tuning));
    }
  }

  public setFanState(state: FanState): void {
    if (this.scene) {
      this.scene.setFanState(state);
    } else {
      this.publishSnapshot({ ...this.snapshot, fanState: state });
    }
  }

  public useConsumable(id: ConsumableItemId): void {
    this.scene?.useConsumable(id);
  }

  public fillLivLivDiaper(): void {
    this.scene?.fillLivLivDiaper();
  }

  public fillLivLivBlowout(): void {
    this.scene?.fillLivLivBlowout();
  }

  public grantTestInventory(): void {
    this.scene?.grantTestInventory();
  }

  public resetProgress(): void {
    clearSavedProgress();
    this.tuning = { ...this.tuning, roomPreset: 'classic_bedroom' };
    if (this.scene) {
      this.scene.resetProgress();
    } else {
      this.publishSnapshot(buildInitialSnapshot(this.tuning));
    }
  }

  public updateTuning(patch: Partial<GameTuningConfig>): void {
    if (this.scene) {
      this.scene.updateTuning(patch);
    } else {
      this.tuning = mergeTuning(this.tuning, patch);
      this.publishSnapshot(buildInitialSnapshot(this.tuning));
    }
  }

  public getTuning(): GameTuningConfig {
    return structuredClone(this.tuning);
  }
}

export class SideViewRoomScene extends Phaser.Scene implements PlayableGameScene {
  public readonly bridge: GiraffeGameController;
  public readonly sfx: SynthSfx;

  private tuning: GameTuningConfig;
  private preset: RoomPresetDef;
  private physicsWorld: PhysicsWorld | null = null;

  private phase: TurnPhase = 'player_setup';
  private planningStep: PlanningStep = 'pick_toys';
  private turnNumber = 1;
  private statusBanner = 'Step 1: Pick 1 or 2 toys to launch!';
  private statusIcon = '🦒';
  private eventLog: string[] = [];

  private giraffeHp = 100;
  private drClawHp = 120;
  private drClawStunnedTurns = 0;

  private launchQueue: CompanionId[] = [];
  private activeAimCompanion: CompanionId | null = null;
  private delayMode: LaunchDelayMode = 'auto';
  private fallbackSelectedTargetId: string | null = 'dr_claw';
  private lastTurnMemory: LastTurnMemory | null = null;

  private pendingLaunchOrder: CompanionId[] = [];
  private pendingLaunchIndex = 0;
  private secondLaunchCountdown = 0;
  private waitingManualSecondLaunch = false;

  private superStinkTimeLeft = 0;
  private fanState: FanState = 'off';
  private fanSpinAngle = FAN_REST_ANGLE_RAD;
  private lastSwitchToggleAtSec = -10;
  private readonly lastFanBoostAtSec = new Map<string, number>();
  private readonly fanBoostByBodyId = new Map<string, number>();

  private levelNumber = 1;
  private upgrades: PersistentUpgradesState = createInitialUpgrades();
  private consumables: ConsumableInventory = createStarterConsumables();
  private activeModifiers: ActiveTurnModifiers = createEmptyTurnModifiers();

  private settleHoldElapsed = 0;
  private settleWatchdogElapsed = 0;
  private enemyTurnElapsed = 0;
  private skippingPlayerTurn = false;
  private playerTurnSkipTimer = 0;
  private hairballWindupLeft = 0;
  private hairballPendingFire = false;
  private hairballCoughStage: 0 | 1 | 2 | 3 = 0;
  private roomElapsedSec = 0;
  private sceneElapsedSec = 0;
  private snapshotEmitCooldown = 0;
  private nextEntitySeq = 1;

  private bgImage: Phaser.GameObjects.Image | null = null;
  private bgGraphics: Phaser.GameObjects.Graphics | null = null;
  private trajectoryGraphics: Phaser.GameObjects.Graphics | null = null;
  private targetRingGraphics: Phaser.GameObjects.Graphics | null = null;
  private trailGraphics: Phaser.GameObjects.Graphics | null = null;
  private actionFxGraphics: Phaser.GameObjects.Graphics | null = null;

  private giraffeContainer: Phaser.GameObjects.Container | null = null;
  private giraffeSprite: Phaser.GameObjects.Image | null = null;
  private giraffeBaseScaleX = 1;
  private giraffeBaseScaleY = 1;
  private giraffePose: GiraffePose = 'idle';
  private giraffePoseTimer = 0;
  private giraffeHpBar: HpBarVisual | null = null;
  private drClawContainer: Phaser.GameObjects.Container | null = null;
  private drClawSprite: Phaser.GameObjects.Image | null = null;
  private drClawBaseScaleX = 1;
  private drClawBaseScaleY = 1;
  private drClawPose: DrClawPose = 'idle';
  private odiePose: OdiePose = 'idle';
  private pinkOogiPose: PinkOogiPose = 'idle';
  private drClawPoseTimer = 0;
  private drClawHpBar: HpBarVisual | null = null;
  private drClawStunBadge: Phaser.GameObjects.Text | null = null;
  private odieMatSprite: Phaser.GameObjects.Image | null = null;
  private odieMatFallback: Phaser.GameObjects.Graphics | null = null;
  private odieShakeFxGraphics: Phaser.GameObjects.Graphics | null = null;
  private idleFidgets: Record<IdleFidgetId, IdleFidgetState> =
    createInitialIdleFidgets();
  private odieBarkPendingFire = false;
  private odieBarkWindupLeft = 0;
  private activeSonicBark: SonicBarkRuntime | null = null;
  private activeOdieShake: OdieShakeRuntime | null = null;
  private activeLaunchAnim: ActiveLaunchAnim | null = null;

  // Level 3 (2x-Wide Family Room & Boss Pink Oogi) runtime state
  private currentWorldWidth = WORLD_WIDTH;
  private openingPanActive = false;
  private openingPanElapsed = 0;
  private cameraTargetScrollX = 0;
  private cameraSpotlightX: number | null = null;
  private cameraSpotlightLeft = 0;
  private lastLaunchedCompanionId: CompanionId | null = null;
  private giraffeBlind = false;
  private livLivBlind = false;
  private oogiEyeWindupPending = false;
  private oogiEyeWindupLeft = 0;
  private oogiEyeTargetHero: BlindableHeroId | null = null;
  private activeEyeWave: EyeWaveRuntime | null = null;
  private activePinkOogiBellyFlop: PinkOogiBellyFlopRuntime | null = null;
  private readonly stolenEyesVisuals: StolenEyesVisual[] = [];
  private oogiMinionSpawnToggle = 0;
  private blindAimBadgeText: Phaser.GameObjects.Text | null = null;

  private livLivDiaperCharge = 0;
  private livLivBlowoutCharge = 0;
  private livLivPose: LivLivPose = 'idle';
  private livLivPoseTimer = 0;
  private livLivStinkWavesGraphics: Phaser.GameObjects.Graphics | null = null;
  private livLivReadyBadge: Phaser.GameObjects.Text | null = null;
  private activeDiaperProjectile: DiaperProjectileRuntime | null = null;
  private activeBlowoutAnim: ActiveBlowoutAnim | null = null;
  private activeBlowoutProjectile: BlowoutProjectileRuntime | null = null;

  private fanContainer: Phaser.GameObjects.Container | null = null;
  private fanAuraGraphics: Phaser.GameObjects.Graphics | null = null;
  private fanBladesGraphics: Phaser.GameObjects.Graphics | null = null;
  private fanLabelText: Phaser.GameObjects.Text | null = null;
  private switchContainer: Phaser.GameObjects.Container | null = null;
  private switchGraphics: Phaser.GameObjects.Graphics | null = null;
  private litterBoxContainer: Phaser.GameObjects.Container | null = null;
  private litterBoxStinkGraphics: Phaser.GameObjects.Graphics | null = null;
  private deskContainer: Phaser.GameObjects.Container | null = null;

  private curtainWind: CurtainWindState = createInitialCurtainWindState();
  private curtainClothGraphics: Phaser.GameObjects.Graphics | null = null;
  private curtainWindGraphics: Phaser.GameObjects.Graphics | null = null;
  private reactionSlowMo: ReactionSlowMoState = createInitialSlowMoState();
  private readonly activePowerUpPuffs = new Set<Phaser.GameObjects.Container>();
  private readonly activeFloatingTexts: Array<{
    label: Phaser.GameObjects.Text;
    startY: number;
    targetY: number;
    elapsedMs: number;
  }> = [];
  private readonly transientEffects = new Set<Phaser.GameObjects.GameObject>();
  private curtainColliderActive = false;
  private curtainColliderSize: { w: number; h: number } | null = null;
  private curtainColliderBounds: { x: number; y: number; width: number; height: number } | null =
    null;
  private readonly lastCurtainBounceAtSec = new Map<string, number>();
  private recentFloatingTexts: Array<{ x: number; y: number; timeSec: number }> = [];

  private readonly companions = new Map<CompanionId, CompanionRuntime>();
  private readonly props = new Map<string, PropRuntime>();
  private readonly kittens = new Map<string, KittenRuntime>();
  private readonly shrapnel = new Map<string, ShrapnelRuntime>();
  private readonly litterBits = new Map<string, LitterBitRuntime>();
  private readonly litterBoxTriggeredThisTurn = new Set<CompanionId>();
  private readonly powerUps = new Map<string, PowerUpRuntime>();
  private activeHairball: HairballRuntime | null = null;
  private readonly stinkTrails: TrailPoint[] = [];
  private readonly kickedKittens: KickedKittenVisual[] = [];

  private dragAimActive = false;
  private didDragAim = false;
  private dragAimCompanionId: CompanionId | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragStartArc = DEFAULT_ARC_VALUE;
  private dragStartPower = DEFAULT_POWER_VALUE;

  constructor(bridge?: GiraffeGameController, sfx?: SynthSfx) {
    super({ key: 'SideViewRoomScene' });
    this.bridge = bridge ?? new GiraffeGameController();
    this.sfx = sfx ?? new SynthSfx();
    this.tuning = this.bridge.getTuning();
    this.preset = getRoomPreset(this.tuning.roomPreset);

    const saved = loadSavedProgress();
    this.levelNumber = saved.levelNumber;
    this.upgrades = saved.upgrades;
    this.consumables = saved.consumables;
  }

  public preload(): void {
    this.sfx.preloadCustomClips();
    const loadImage = (key: string, path: string): void => {
      this.load.image(key, assetUrl(path));
    };
    loadImage('bg_bedroom', 'assets/bg-bedroom.jpg');
    loadImage('bg_kitchen', 'assets/bg-kitchen.jpg');
    loadImage('bg_family_room', 'assets/bg-family-room.jpg');
    loadImage('giraffe', 'assets/sprites/giraffe.png');
    loadImage('giraffe_kick', 'assets/sprites/giraffe_kick.png');
    loadImage('giraffe_kick_blind', 'assets/sprites/giraffe_kick_blind.png');
    loadImage('giraffe_hammer', 'assets/sprites/giraffe_hammer.png');
    loadImage('giraffe_hammer_blind', 'assets/sprites/giraffe_hammer_blind.png');
    loadImage('giraffe_idle_scratch', 'assets/sprites/giraffe_idle_scratch.png');
    loadImage('giraffe_blind', 'assets/sprites/giraffe_blind.png');
    loadImage('stinky', 'assets/sprites/stinky.png');
    loadImage('stinky_idle_yawn', 'assets/sprites/stinky_idle_yawn.png');
    loadImage('pinky', 'assets/sprites/pinky.png');
    loadImage('pinky_curl', 'assets/sprites/pinky_curl.png');
    loadImage('pinky_ball', 'assets/sprites/pinky_ball.png');
    loadImage('pinky_idle_sniff', 'assets/sprites/pinky_idle_sniff.png');
    loadImage('livliv', 'assets/sprites/livliv.png');
    loadImage('livliv_diaper_pull', 'assets/sprites/livliv_diaper_pull.png');
    loadImage('livliv_diaper_pull_blind', 'assets/sprites/livliv_diaper_pull_blind.png');
    loadImage('livliv_throw', 'assets/sprites/livliv_throw.png');
    loadImage('livliv_throw_blind', 'assets/sprites/livliv_throw_blind.png');
    loadImage('livliv_blowout', 'assets/sprites/livliv_blowout.png');
    loadImage('livliv_blowout_blind', 'assets/sprites/livliv_blowout_blind.png');
    loadImage('livliv_idle_thumb', 'assets/sprites/livliv_idle_thumb.png');
    loadImage('livliv_blind', 'assets/sprites/livliv_blind.png');
    loadImage('stolen_eyes', 'assets/sprites/stolen_eyes.png');
    loadImage('diaper_projectile', 'assets/sprites/diaper_projectile.png');
    loadImage('dr_claw', 'assets/sprites/dr_claw.png');
    loadImage('dr_claw_cough', 'assets/sprites/dr_claw_cough.png');
    loadImage('dr_claw_spit', 'assets/sprites/dr_claw_spit.png');
    loadImage('dr_claw_idle_lick', 'assets/sprites/dr_claw_idle_lick.png');
    loadImage('odie', 'assets/sprites/odie.png');
    loadImage('odie_bark', 'assets/sprites/odie_bark.png');
    loadImage('odie_idle_wag', 'assets/sprites/odie_idle_wag.png');
    loadImage('odie_shake_stinky', 'assets/sprites/odie_shake_stinky.png');
    loadImage('odie_shake_pinky', 'assets/sprites/odie_shake_pinky.png');
    loadImage('odie_shake_livliv', 'assets/sprites/odie_shake_livliv.png');
    loadImage('pink_oogi', 'assets/sprites/pink_oogi.png');
    loadImage('pink_oogi_idle_cobra', 'assets/sprites/pink_oogi_idle_cobra.png');
    loadImage('pink_oogi_pincushion', 'assets/sprites/pink_oogi_pincushion.png');
    loadImage('pink_oogi_eye_surgery', 'assets/sprites/pink_oogi_eye_surgery.png');
    loadImage('pink_oogi_belly_air', 'assets/sprites/pink_oogi_belly_air.png');
    loadImage('pink_oogi_belly_splat', 'assets/sprites/pink_oogi_belly_splat.png');
    loadImage('pink_oogi_inchworm', 'assets/sprites/pink_oogi_inchworm.png');
    loadImage('hairy_ball', 'assets/sprites/hairy_ball.png');
    loadImage('hairy_ball_idle_wave', 'assets/sprites/hairy_ball_idle_wave.png');
    loadImage('blue_lizard', 'assets/sprites/blue_lizard.png');
    loadImage('blue_lizard_idle_lick', 'assets/sprites/blue_lizard_idle_lick.png');
    loadImage('kitten', 'assets/sprites/kitten.png');
    loadImage('kitten_swipe', 'assets/sprites/kitten_swipe.png');
    loadImage('kitten_bff', 'assets/sprites/kitten_bff.png');
    loadImage('hairball', 'assets/sprites/hairball.png');
    loadImage('prop_wood', 'assets/sprites/prop_wood.png');
    loadImage('prop_pillow', 'assets/sprites/prop_pillow.png');
    loadImage('prop_rubber', 'assets/sprites/prop_rubber.png');
    loadImage('prop_heavy_box', 'assets/sprites/prop_heavy_box.png');
    loadImage('prop_plastic', 'assets/sprites/prop_plastic.png');
    loadImage('prop_breakable', 'assets/sprites/prop_breakable.png');
    loadImage('prop_heart_jar', 'assets/sprites/prop_heart_jar.png');
    loadImage('prop_gift_box', 'assets/sprites/prop_gift_box.png');
    loadImage('prop_lamp', 'assets/sprites/prop_lamp.png');
    loadImage('prop_kitchen_toaster', 'assets/sprites/prop_kitchen_toaster.png');
    loadImage('prop_kitchen_cookie_jar', 'assets/sprites/prop_kitchen_cookie_jar.png');
    loadImage('prop_kitchen_milk', 'assets/sprites/prop_kitchen_milk.png');
    loadImage('prop_kitchen_stockpot', 'assets/sprites/prop_kitchen_stockpot.png');
    loadImage('prop_kitchen_cutting_board', 'assets/sprites/prop_kitchen_cutting_board.png');
    loadImage('prop_kitchen_oven_mitt', 'assets/sprites/prop_kitchen_oven_mitt.png');
    loadImage('prop_kitchen_tennis_ball', 'assets/sprites/prop_kitchen_tennis_ball.png');
    loadImage('prop_kitchen_cereal', 'assets/sprites/prop_kitchen_cereal.png');
    loadImage('prop_family_boardgame', 'assets/sprites/prop_family_boardgame.png');
    loadImage('prop_family_pillow', 'assets/sprites/prop_family_pillow.png');
    loadImage('prop_family_basket', 'assets/sprites/prop_family_basket.png');
    loadImage('prop_family_marker_cup', 'assets/sprites/prop_family_marker_cup.png');
    loadImage('prop_family_snowman', 'assets/sprites/prop_family_snowman.png');
    loadImage('prop_family_floor_lamp', 'assets/sprites/prop_family_floor_lamp.png');
    loadImage('fixture_fan', 'assets/sprites/fixture_fan.png');
    loadImage('fixture_switch', 'assets/sprites/fixture_switch.png');
    loadImage('fixture_litter_box', 'assets/sprites/fixture_litter_box.png');
    loadImage('fixture_desk', 'assets/sprites/fixture_desk.png');
    loadImage('kitchen_table', 'assets/sprites/kitchen_table.png');
    loadImage('family_coffee_table', 'assets/sprites/family_coffee_table.png');
    loadImage('fixture_kitchen_mat', 'assets/sprites/fixture_kitchen_mat.png');
  }

  public create(data?: { levelNumber?: number }): void {
    const saved = loadSavedProgress();
    const overrideLevel =
      typeof data?.levelNumber === 'number' &&
      Number.isFinite(data.levelNumber) &&
      data.levelNumber >= 1
        ? Math.floor(data.levelNumber)
        : null;
    this.levelNumber = overrideLevel ?? saved.levelNumber;
    this.upgrades = saved.upgrades;
    this.consumables = saved.consumables;
    this.tuning = this.bridge.getTuning();
    if (this.tuning.roomPreset === 'dining_room') {
      this.bridge.requestPresetSwitch('dining_room', this.levelNumber);
      return;
    }

    this.bridge.attachScene(this);

    this.bgGraphics = this.add.graphics().setDepth(DEPTH_BG + 1);
    this.trailGraphics = this.add.graphics().setDepth(DEPTH_EFFECTS_BACK);
    this.trajectoryGraphics = this.add.graphics().setDepth(DEPTH_ENTITIES + 3);
    this.targetRingGraphics = this.add.graphics().setDepth(DEPTH_TARGET_RING);
    this.actionFxGraphics = this.add.graphics().setDepth(DEPTH_EFFECTS_FRONT);

    this.setupDragAimInput();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownWorld();
      this.bridge.detachScene(this);
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.teardownWorld();
      this.bridge.detachScene(this);
    });

    this.rebuildBattle(true);
  }

  public override update(_time: number, deltaMs: number): void {
    const rawDt = clamp(deltaMs / 1000, 0, 0.05);
    this.reactionSlowMo = stepReactionSlowMo(this.reactionSlowMo, rawDt);
    const timeScale = this.reactionSlowMo.currentScale;
    const dt = rawDt * timeScale;
    if (this.tweens) {
      this.tweens.timeScale = clamp(timeScale, 0.36, 1);
    }

    this.sceneElapsedSec += rawDt;
    this.roomElapsedSec += dt;

    if (this.physicsWorld) {
      const contacts = this.physicsWorld.step(dt);
      this.handleContactEvents(contacts);
    }

    this.syncVisualsFromPhysics(dt);
    this.updatePoseTimers(rawDt);
    this.updateFloatingTexts(rawDt);
    this.updateShrapnel(dt);
    this.updateLitterBits(dt);
    this.updateStinkTrails(dt);
    this.updateKickedKittens(dt);
    this.updateFanAnimation(dt);
    this.updateCurtainAnimation(dt);
    this.updateLitterBoxStinkVisuals();
    this.updateLivLivStinkWaves();
    this.updateActiveDiaperProjectile(dt);
    this.updateActiveBlowoutAnim(rawDt);
    this.updateActiveBlowoutProjectile(dt);

    switch (this.phase) {
      case 'player_setup':
        if (this.skippingPlayerTurn) {
          if (!this.shouldAutoSkipPlayerTurn()) {
            this.skippingPlayerTurn = false;
            this.playerTurnSkipTimer = 0;
            this.updateSetupBanner();
            this.emitSnapshot();
          } else {
            this.playerTurnSkipTimer = Math.max(0, this.playerTurnSkipTimer - rawDt);
            if (this.playerTurnSkipTimer <= 0) {
              this.skippingPlayerTurn = false;
              this.playerTurnSkipTimer = 0;
              this.startEnemyTurn();
            }
          }
        }
        break;
      case 'player_launching':
        this.updateLaunchingPhase(rawDt);
        this.updateKittenBodyguards(dt);
        break;
      case 'super_stink':
        this.updateSuperStinkPhase(dt);
        this.updateKittenBodyguards(dt);
        break;
      case 'settling':
        this.updateSettlingPhase(dt);
        this.updateKittenBodyguards(dt);
        break;
      case 'enemy_turn':
        this.updateEnemyTurnPhase(dt, rawDt);
        break;
      case 'victory':
      case 'defeat':
        break;
    }

    this.updateIdleFidgets(rawDt);
    this.updateMinionIdles(rawDt);
    this.updateStolenEyesOrbit(rawDt);
    this.updateCameraPanning(rawDt);
    this.drawAimOverlays();

    this.snapshotEmitCooldown -= rawDt;
    if (this.snapshotEmitCooldown <= 0) {
      this.snapshotEmitCooldown = SNAPSHOT_POLL_INTERVAL_SEC;
      this.emitSnapshot();
    }
  }

  private triggerSlowMo(
    targetScale = 0.36,
    holdSec = 0.72,
    easeOutSec = 0.25,
  ): void {
    this.reactionSlowMo = triggerReactionSlowMo(
      this.reactionSlowMo,
      targetScale,
      holdSec,
      easeOutSec,
    );
  }

  // ---------------------------------------------------------------------------
  // Command Bridge Methods
  // ---------------------------------------------------------------------------

  public toggleCompanionInQueue(id: CompanionId): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn) {
      return;
    }
    const comp = this.companions.get(id);
    if (!comp) {
      return;
    }
    if (id === 'livliv' && !this.isLivLivSelectable()) {
      return;
    }

    const nextQueue = toggleCompanionQueue(this.launchQueue, id, comp.sittingOut);
    const wasInQueue = this.launchQueue.includes(id);
    const nowInQueue = nextQueue.includes(id);
    this.launchQueue = nextQueue;

    if (!wasInQueue && nowInQueue) {
      this.ensureCompanionHasValidTarget(comp);
      if (this.planningStep === 'pick_toys') {
        this.activeAimCompanion = this.launchQueue[0] ?? null;
      }
    } else if (wasInQueue && !nowInQueue) {
      if (this.launchQueue.length === 0) {
        this.planningStep = 'pick_toys';
        this.activeAimCompanion = null;
      } else if (
        (this.planningStep === 'aim_toy_2' ||
          this.planningStep === 'launch_timing') &&
        this.launchQueue.length < 2
      ) {
        this.planningStep = 'aim_toy_1';
        this.activeAimCompanion = this.launchQueue[0] ?? null;
      } else if (this.activeAimCompanion === id) {
        this.activeAimCompanion = this.launchQueue[0] ?? null;
      }
    }

    this.updateSetupBanner();
    this.emitSnapshot();
  }

  public setActiveAimCompanion(id: CompanionId): void {
    if (!this.canAdjustAim()) {
      return;
    }
    if (!this.launchQueue.includes(id)) {
      return;
    }
    this.activeAimCompanion = id;
    if (this.phase === 'player_setup') {
      if (id === this.launchQueue[0]) {
        this.planningStep = 'aim_toy_1';
      } else if (id === this.launchQueue[1]) {
        this.planningStep = 'aim_toy_2';
      }
    }
    const comp = this.companions.get(id);
    if (comp) {
      this.ensureCompanionHasValidTarget(comp);
    }
    this.updateSetupBanner();
    this.emitSnapshot();
  }

  public nextPlanningStep(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn) {
      return;
    }
    const next = getNextPlanningStep(this.planningStep, this.launchQueue.length);
    if (next === 'launch') {
      this.launch();
      return;
    }
    this.applyPlanningStep(next);
    this.emitSnapshot();
  }

  public prevPlanningStep(): void {
    if (this.phase !== 'player_setup') {
      return;
    }
    const prev = getPrevPlanningStep(this.planningStep, this.launchQueue.length);
    this.applyPlanningStep(prev);
    this.emitSnapshot();
  }

  public setPlanningStep(step: PlanningStep): void {
    if (this.phase !== 'player_setup') {
      return;
    }
    let targetStep: PlanningStep = step;
    if (this.launchQueue.length === 0) {
      targetStep = 'pick_toys';
    } else if (
      this.launchQueue.length < 2 &&
      (targetStep === 'aim_toy_2' || targetStep === 'launch_timing')
    ) {
      targetStep = 'aim_toy_1';
    }
    this.applyPlanningStep(targetStep);
    this.emitSnapshot();
  }

  private applyPlanningStep(step: PlanningStep): void {
    this.planningStep = step;
    if (step === 'pick_toys') {
      this.activeAimCompanion = this.launchQueue[0] ?? null;
    } else if (step === 'aim_toy_1') {
      this.activeAimCompanion = this.launchQueue[0] ?? null;
      const comp = this.activeAimCompanion
        ? this.companions.get(this.activeAimCompanion)
        : undefined;
      if (comp) {
        this.ensureCompanionHasValidTarget(comp);
      }
    } else if (step === 'aim_toy_2') {
      this.activeAimCompanion = this.launchQueue[1] ?? null;
      const comp = this.activeAimCompanion
        ? this.companions.get(this.activeAimCompanion)
        : undefined;
      if (comp) {
        this.ensureCompanionHasValidTarget(comp);
      }
    } else if (step === 'launch_timing') {
      for (const id of this.launchQueue) {
        const comp = this.companions.get(id);
        if (comp) {
          this.ensureCompanionHasValidTarget(comp);
        }
      }
      this.activeAimCompanion = this.launchQueue[0] ?? null;
    }
    this.updateSetupBanner();
  }

  public selectTarget(targetId: string): void {
    if (!this.canAdjustAim()) {
      return;
    }
    const targets = this.collectTargets();
    const chosen = targets.find((t) => t.id === targetId);
    if (!chosen) {
      return;
    }

    const aimCompId = this.getEffectiveAimCompanionId();
    if (aimCompId && chosen.kind === 'companion' && chosen.id === aimCompId) {
      return;
    }

    this.fallbackSelectedTargetId = chosen.id;
    if (aimCompId) {
      const comp = this.companions.get(aimCompId);
      if (comp) {
        comp.targetId = chosen.id;
      }
    }

    this.updateSetupBanner();
    this.emitSnapshot();
  }

  public cycleTarget(delta: 1 | -1): void {
    if (!this.canAdjustAim()) {
      return;
    }
    const targets = this.collectTargets();
    if (targets.length === 0) {
      return;
    }
    const currentId = this.getSelectedTargetId();
    const currentIdx = targets.findIndex((t) => t.id === currentId);
    const nextIdx =
      currentIdx < 0
        ? 0
        : (currentIdx + delta + targets.length) % targets.length;
    this.selectTarget(targets[nextIdx].id);
  }

  public setArcValue(value: number, companionId?: CompanionId): void {
    if (!this.canAdjustAim()) {
      return;
    }
    const targetCompId =
      companionId ??
      this.getEffectiveAimCompanionId() ??
      this.launchQueue[0] ??
      null;
    if (!targetCompId) {
      return;
    }
    const comp = this.companions.get(targetCompId);
    if (!comp) {
      return;
    }
    const clamped = clampAimValue(value);
    if (comp.arcValue !== clamped) {
      comp.arcValue = clamped;
      this.drawAimOverlays();
      this.emitSnapshot();
    }
  }

  public setPowerValue(value: number, companionId?: CompanionId): void {
    if (!this.canAdjustAim()) {
      return;
    }
    const targetCompId =
      companionId ??
      this.getEffectiveAimCompanionId() ??
      this.launchQueue[0] ??
      null;
    if (!targetCompId) {
      return;
    }
    const comp = this.companions.get(targetCompId);
    if (!comp) {
      return;
    }
    const clamped = clampAimValue(value);
    if (comp.powerValue !== clamped) {
      comp.powerValue = clamped;
      this.drawAimOverlays();
      this.emitSnapshot();
    }
  }

  public nudgeAim(
    deltaArc: number,
    deltaPower: number,
    companionId?: CompanionId,
  ): void {
    if (!this.canAdjustAim()) {
      return;
    }
    const targetCompId =
      companionId ??
      this.getEffectiveAimCompanionId() ??
      this.launchQueue[0] ??
      null;
    if (!targetCompId) {
      return;
    }
    const comp = this.companions.get(targetCompId);
    if (!comp) {
      return;
    }

    let changed = false;
    if (deltaArc !== 0 && this.tuning.aimControlMode !== 'strength') {
      const nextArc = stepAimValue(comp.arcValue, deltaArc);
      if (nextArc !== comp.arcValue) {
        comp.arcValue = nextArc;
        changed = true;
      }
    }
    if (deltaPower !== 0 && this.tuning.aimControlMode !== 'arc') {
      const nextPower = stepAimValue(comp.powerValue, deltaPower);
      if (nextPower !== comp.powerValue) {
        comp.powerValue = nextPower;
        changed = true;
      }
    }

    if (changed) {
      this.drawAimOverlays();
      this.emitSnapshot();
    }
  }

  public setDelayMode(mode: LaunchDelayMode): void {
    if (this.phase !== 'player_setup') {
      return;
    }
    this.delayMode = mode;
    this.emitSnapshot();
  }

  public clearQueue(): void {
    if (this.phase !== 'player_setup') {
      return;
    }
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.planningStep = 'pick_toys';
    this.updateSetupBanner();
    this.emitSnapshot();
  }

  public launch(): void {
    if (this.phase !== 'player_setup') {
      return;
    }
    const validQueue = this.launchQueue.filter((id) => {
      const comp = this.companions.get(id);
      if (!comp || comp.sittingOut) {
        return false;
      }
      if (id === 'livliv' && !this.isLivLivSelectable()) {
        return false;
      }
      return true;
    });
    if (validQueue.length === 0) {
      return;
    }

    const rememberedAims: Partial<Record<CompanionId, CompanionAimPlan>> = {};
    for (const id of validQueue) {
      const comp = this.companions.get(id);
      if (comp) {
        this.ensureCompanionHasValidTarget(comp);
        rememberedAims[id] = {
          targetId: comp.targetId,
          arcValue: comp.arcValue,
          powerValue: comp.powerValue,
        };
      }
    }

    this.lastTurnMemory = {
      queue: [...validQueue],
      aims: rememberedAims,
      delayMode: this.delayMode,
    };

    this.pendingLaunchOrder = [...validQueue];
    this.pendingLaunchIndex = 0;
    this.waitingManualSecondLaunch = false;
    this.secondLaunchCountdown = 0;
    this.phase = 'player_launching';

    this.fireNextQueuedCompanion();
    this.emitSnapshot();
  }

  public launchManualNext(): void {
    if (this.phase !== 'player_launching' || !this.waitingManualSecondLaunch) {
      return;
    }
    this.waitingManualSecondLaunch = false;
    this.fireNextQueuedCompanion();
    this.emitSnapshot();
  }

  public repeatLastTurn(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn || !this.lastTurnMemory) {
      return;
    }

    const availableQueue = this.lastTurnMemory.queue.filter((id) => {
      const comp = this.companions.get(id);
      if (!comp || comp.sittingOut) {
        return false;
      }
      if (id === 'livliv' && !this.isLivLivSelectable()) {
        return false;
      }
      return true;
    });
    if (availableQueue.length === 0) {
      return;
    }

    this.delayMode = this.lastTurnMemory.delayMode;
    this.launchQueue = [...availableQueue];
    this.activeAimCompanion = availableQueue[0] ?? null;

    const targets = this.collectTargets();
    const targetIds = new Set(targets.map((t) => t.id));
    const defaultTarget = targets[0]?.id ?? 'dr_claw';

    for (const id of availableQueue) {
      const comp = this.companions.get(id);
      if (!comp) {
        continue;
      }
      const prevAim = this.lastTurnMemory.aims[id];
      comp.targetId =
        prevAim?.targetId && targetIds.has(prevAim.targetId)
          ? prevAim.targetId
          : defaultTarget;
      comp.arcValue = prevAim?.arcValue ?? DEFAULT_ARC_VALUE;
      comp.powerValue = prevAim?.powerValue ?? DEFAULT_POWER_VALUE;
    }

    this.pushLog('🔁 Repeating last turn!');
    this.launch();
  }

  public yoloLaunch(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn) {
      return;
    }

    const available: CompanionId[] = [];
    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const comp = this.companions.get(id);
      if (!comp || comp.sittingOut) {
        continue;
      }
      if (id === 'livliv' && !this.isLivLivSelectable()) {
        continue;
      }
      available.push(id);
    }
    if (available.length === 0) {
      return;
    }

    const plan = buildYoloPlan(available, this.collectTargets());
    if (plan.queue.length === 0) {
      return;
    }

    this.launchQueue = [...plan.queue];
    this.activeAimCompanion = plan.queue[0] ?? null;
    this.delayMode = plan.delayMode;

    for (const id of plan.queue) {
      const comp = this.companions.get(id);
      const aim = plan.aims[id];
      if (comp && aim) {
        comp.targetId = aim.targetId;
        comp.arcValue = clampAimValue(aim.arcValue);
        comp.powerValue = clampAimValue(aim.powerValue);
      }
    }

    this.pushLog('🎲 YOLO LAUNCH!');
    this.spawnFloatingText(
      this.preset.giraffePos.x + 24,
      this.preset.giraffePos.y - 76,
      '🎲 YOLO!',
      '#f59e0b',
    );
    this.launch();
  }

  public resetRoom(): void {
    this.rebuildBattle(false);
  }

  public restartBattle(): void {
    this.rebuildBattle(true);
  }

  public nextLevel(): void {
    if (this.phase !== 'victory') {
      return;
    }
    this.levelNumber += 1;

    const reward = pickRandomPowerUpDrop();
    let rewardIcon = '🎁';
    let rewardHeadline = `LEVEL ${this.levelNumber}!`;
    let rewardAccent = 0xca8a04;
    let rewardGlow = 0xfef08a;

    if (isPersistentUpgradeId(reward)) {
      const meta = UPGRADE_BY_ID[reward];
      this.upgrades = applyPersistentUpgrade(this.upgrades, reward);
      rewardIcon = meta.icon;
      rewardHeadline = `LVL ${this.levelNumber} BONUS: ${meta.name.toUpperCase()}!`;
      rewardAccent = meta.accentHex;
      rewardGlow = meta.glowHex;
    } else {
      const meta = CONSUMABLE_BY_ID[reward];
      this.consumables = addConsumableItem(this.consumables, reward, 1);
      rewardIcon = meta.icon;
      rewardHeadline = `LVL ${this.levelNumber} GIFT: +1 ${meta.name.toUpperCase()}!`;
      rewardAccent = meta.accentHex;
      rewardGlow = meta.glowHex;
    }

    this.activeModifiers = createEmptyTurnModifiers();
    const nextPreset = getLevelDefaultPreset(this.levelNumber);
    this.tuning = {
      ...this.tuning,
      roomPreset: nextPreset,
    };
    this.bridge.syncTuningFromScene(this.tuning);
    this.persistProgress();
    if (nextPreset === 'dining_room') {
      this.bridge.requestPresetSwitch('dining_room', this.levelNumber);
      return;
    }
    this.rebuildBattle(true);
    this.sfx.playPowerUp();
    this.spawnPowerUpFloatAndPuff(
      WORLD_WIDTH * 0.5,
      FLOOR_Y - 24,
      rewardIcon,
      rewardHeadline,
      rewardAccent,
      rewardGlow,
      'bottom',
    );
    this.pushLog(`🌟 Advanced to Level ${this.levelNumber}! (${rewardHeadline})`);
    this.emitSnapshot();
  }

  public applyPreset(presetId: RoomPresetId, levelNumberOverride?: number): void {
    if (
      typeof levelNumberOverride === 'number' &&
      Number.isFinite(levelNumberOverride) &&
      levelNumberOverride >= 1
    ) {
      this.levelNumber = Math.floor(levelNumberOverride);
    }
    if (presetId === 'dining_room') {
      this.tuning = { ...this.tuning, roomPreset: presetId };
      this.bridge.syncTuningFromScene(this.tuning);
      this.bridge.requestPresetSwitch('dining_room', this.levelNumber);
      return;
    }
    this.tuning = { ...this.tuning, roomPreset: presetId };
    this.bridge.syncTuningFromScene(this.tuning);
    this.rebuildBattle(true);
  }

  public setFanState(state: FanState): void {
    this.fanState = state;
    this.redrawFanVisuals();
    this.redrawSwitchVisuals();
    this.emitSnapshot();
  }

  public useConsumable(id: ConsumableItemId): void {
    if (this.phase !== 'player_setup') {
      return;
    }

    // Prevent duplicate activation when the turn modifier is already active
    if (
      (id === 'cozy_shield' && this.activeModifiers.cozyShieldActive) ||
      (id === 'double_damage' && this.activeModifiers.doubleDamageActive) ||
      (id === 'weak_enemies' && this.activeModifiers.enemiesWeakenedActive)
    ) {
      return;
    }

    const stinkySittingOut = this.companions.get('stinky')?.sittingOut ?? true;
    const pinkySittingOut = this.companions.get('pinky')?.sittingOut ?? true;
    const eligibility = canUseCompanionSpecial(
      id,
      stinkySittingOut,
      pinkySittingOut,
      this.countEnemyKittens(),
    );
    if (!eligibility.allowed) {
      return;
    }

    const { next, consumed } = consumeInventoryItem(this.consumables, id);
    if (!consumed) {
      return;
    }

    this.consumables = next;
    this.persistProgress();

    const meta = CONSUMABLE_BY_ID[id];
    const giraffePos = this.preset.giraffePos;
    const clawPos = this.preset.drClawPos;
    this.sfx.playPowerUp();

    switch (id) {
      case 'cozy_shield':
        this.activeModifiers.cozyShieldActive = true;
        this.spawnBurstRing(giraffePos.x, giraffePos.y, 72, meta.glowHex, meta.accentHex);
        this.spawnPowerUpFloatAndPuff(
          giraffePos.x,
          giraffePos.y - 30,
          meta.icon,
          'COZY SHIELD READY!',
          meta.accentHex,
          meta.glowHex,
        );
        this.pushLog('🛡️ Cozy Shield active! Next enemy hit will be blocked!');
        break;

      case 'double_damage':
        this.activeModifiers.doubleDamageActive = true;
        this.spawnBurstRing(giraffePos.x, giraffePos.y, 72, meta.glowHex, meta.accentHex);
        this.spawnPowerUpFloatAndPuff(
          giraffePos.x,
          giraffePos.y - 30,
          meta.icon,
          '2X DAMAGE THIS TURN!',
          meta.accentHex,
          meta.glowHex,
        );
        this.pushLog('🔥 Super Juice active! Toys deal 2× damage this turn!');
        break;

      case 'revive_kit': {
        const compStates = Array.from(this.companions.values()).map((c) => ({
          id: c.id,
          hp: c.hp,
          maxHp: c.maxHp,
          sittingOut: c.sittingOut,
        }));
        const decision = choosePowerUpEffect(
          'revive',
          compStates,
          this.giraffeHp,
          this.getEffectiveGiraffeMaxHp(),
        );

        if (
          decision.type === 'revive' &&
          decision.targetId &&
          decision.targetId !== 'giraffe'
        ) {
          const comp = this.companions.get(decision.targetId);
          if (comp) {
            const cfg = this.getCompanionConfig(comp.id);
            const revivedHp = computeReviveHp(
              comp.maxHp,
              this.tuning.powerUpReviveHpRatio,
            );
            this.reviveCompanion(
              comp,
              revivedHp,
              `🩹 Magic Patch revived ${cfg.name} (+${revivedHp} HP)!`,
            );
            this.spawnPowerUpFloatAndPuff(
              comp.restPos.x,
              comp.restPos.y - 20,
              meta.icon,
              `${cfg.icon} ${cfg.name.toUpperCase()} REVIVED!`,
              meta.accentHex,
              meta.glowHex,
            );
          }
        } else if (decision.targetId === 'giraffe') {
          const maxHp = this.getEffectiveGiraffeMaxHp();
          const prev = this.giraffeHp;
          this.giraffeHp = Math.min(maxHp, this.giraffeHp + REVIVE_KIT_FALLBACK_HEAL);
          const gained = this.giraffeHp - prev;
          this.updateGiraffeHpBar();
          this.spawnPowerUpFloatAndPuff(
            giraffePos.x,
            giraffePos.y - 24,
            meta.icon,
            gained > 0 ? `🦒 +${gained} HP!` : '🦒 FULL HP!',
            meta.accentHex,
            meta.glowHex,
          );
          this.pushLog(`🩹 Magic Patch healed Giraffe (+${gained} HP)!`);
        } else if (decision.targetId) {
          const comp = this.companions.get(decision.targetId);
          if (comp) {
            const cfg = this.getCompanionConfig(comp.id);
            const prev = comp.hp;
            comp.hp = Math.min(comp.maxHp, comp.hp + REVIVE_KIT_FALLBACK_HEAL);
            const gained = comp.hp - prev;
            this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);
            this.spawnPowerUpFloatAndPuff(
              comp.container.x,
              comp.container.y - 24,
              meta.icon,
              gained > 0 ? `${cfg.icon} +${gained} HP!` : `${cfg.icon} FULL HP!`,
              meta.accentHex,
              meta.glowHex,
            );
            this.pushLog(`🩹 Magic Patch healed ${cfg.name} (+${gained} HP)!`);
          }
        }
        break;
      }

      case 'freeze_enemies':
        this.drClawStunnedTurns += 1;
        this.drClawStunBadge?.setVisible(true);
        if (!this.isOdieBoss() && !this.isPinkOogiBoss() && this.drClawHp > 0) {
          this.sfx.playDrClawNeutralMeow();
        }
        if (this.drClawContainer) {
          this.spawnBurstRing(
            this.drClawContainer.x,
            this.drClawContainer.y,
            78,
            meta.glowHex,
            meta.accentHex,
          );
        }
        for (const kitten of this.kittens.values()) {
          if (!kitten.removed && !kitten.isBff) {
            kitten.stunnedTurns += 1;
            kitten.stunText.setVisible(true);
            this.spawnBurstRing(
              kitten.container.x,
              kitten.container.y,
              46,
              meta.glowHex,
              meta.accentHex,
            );
          }
        }
        this.spawnPowerUpFloatAndPuff(
          clawPos.x,
          clawPos.y - 40,
          meta.icon,
          'ENEMIES FROZEN!',
          meta.accentHex,
          meta.glowHex,
        );
        this.pushLog(`❄️ Freeze Ray froze ${this.getBossName()} & all minions!`);
        break;

      case 'weak_enemies':
        this.activeModifiers.enemiesWeakenedActive = true;
        this.spawnBurstRing(clawPos.x, clawPos.y, 78, meta.glowHex, meta.accentHex);
        this.spawnPowerUpFloatAndPuff(
          clawPos.x,
          clawPos.y - 40,
          meta.icon,
          'STINK CLOUD! ENEMIES WEAK!',
          meta.accentHex,
          meta.glowHex,
        );
        this.pushLog('💨 Stink Cloud weakened enemies for the next turn!');
        break;

      case 'stinky_brick_boom':
        this.triggerStinkyBrickBoom();
        break;

      case 'pinky_bff':
        this.triggerPinkyBff();
        break;
    }

    this.emitSnapshot();
  }

  private triggerStinkyBrickBoom(): void {
    const stinky = this.companions.get('stinky');
    if (!stinky || stinky.sittingOut) {
      return;
    }

    const towerX = clamp(
      stinky.restPos.x + BRICK_BOOM_TOWER_OFFSET_X,
      180,
      WORLD_WIDTH - 240,
    );
    const towerBaseY = FLOOR_Y - 4;

    this.spawnPowerUpFloatAndPuff(
      towerX,
      towerBaseY - 70,
      '🧱',
      "🐊 STINKY'S BRICK BOOM!",
      0x16a34a,
      0xbbf7d0,
    );
    this.pushLog("🧱 Stinky built a Snap-Brick Tower for TAIL WHIP!!");

    // 1. Pop up a colorful stacked Snap-Brick Tower in front of Stinky
    const towerContainer = this.add
      .container(towerX, towerBaseY)
      .setDepth(DEPTH_ENTITIES + 3)
      .setScale(1, 0.05);

    const towerG = this.add.graphics();
    const rowCount = 7;
    const brickH = 16;
    for (let row = 0; row < rowCount; row += 1) {
      const color = BRICK_BOOM_COLORS[row % BRICK_BOOM_COLORS.length];
      const brickW = row < 2 ? 54 : row < 5 ? 44 : 34;
      const topY = -(row + 1) * brickH;
      towerG.fillStyle(color, 1);
      towerG.lineStyle(2, 0x0f172a, 0.85);
      towerG.fillRoundedRect(-brickW * 0.5, topY, brickW, brickH - 1, 3);
      towerG.strokeRoundedRect(-brickW * 0.5, topY, brickW, brickH - 1, 3);
      // Plastic studs on top of each brick
      const studCount = Math.max(2, Math.floor(brickW / 14));
      for (let s = 0; s < studCount; s += 1) {
        const sx =
          -brickW * 0.5 + 8 + (s / Math.max(1, studCount - 1)) * (brickW - 16);
        towerG.fillStyle(color, 1);
        towerG.fillRoundedRect(sx - 3, topY - 4, 6, 4, 2);
        towerG.strokeRoundedRect(sx - 3, topY - 4, 6, 4, 2);
      }
    }
    towerContainer.add(towerG);

    this.tweens.add({
      targets: towerContainer,
      scaleY: 1,
      duration: 220,
      ease: 'Back.easeOut',
    });

    // 2. Stinky Tail Whip lunge & 360-degree spin animation
    const lungeX = towerX - 30;
    this.tweens.add({
      targets: stinky.container,
      x: lungeX,
      y: stinky.restPos.y - 16,
      angle: 360,
      duration: 260,
      ease: 'Cubic.easeInOut',
      onComplete: () => {
        if (!stinky.container.scene) {
          return;
        }
        stinky.container.setRotation(0);
        if (!stinky.activeOnField) {
          this.tweens.add({
            targets: stinky.container,
            x: stinky.restPos.x,
            y: stinky.restPos.y,
            duration: 240,
            ease: 'Back.easeOut',
          });
        }
      },
    });

    // 3. Tail Whip impact & Brick Explosion right as Stinky hits the tower
    this.time.delayedCall(220, () => {
      if (towerContainer.scene) {
        towerContainer.destroy(true);
      }
      if (!this.physicsWorld) {
        return;
      }

      // Glowing green tail-whip arc flash
      const whipArc = this.add
        .graphics()
        .setPosition(towerX - 18, towerBaseY - 42)
        .setDepth(DEPTH_EFFECTS_FRONT);
      whipArc.lineStyle(10, 0x22c55e, 0.95);
      whipArc.beginPath();
      whipArc.arc(0, 0, 52, -Math.PI * 0.65, Math.PI * 0.45, false);
      whipArc.strokePath();
      whipArc.lineStyle(4, 0xbbf7d0, 1);
      whipArc.beginPath();
      whipArc.arc(0, 0, 44, -Math.PI * 0.55, Math.PI * 0.35, false);
      whipArc.strokePath();
      this.tweens.add({
        targets: whipArc,
        scaleX: 1.5,
        scaleY: 1.5,
        alpha: 0,
        duration: 300,
        ease: 'Cubic.easeOut',
        onComplete: () => whipArc.destroy(),
      });

      this.sfx.playCounterMove();
      this.sfx.playShatter();
      this.spawnBurstRing(towerX, towerBaseY - 44, 96, 0x22c55e, 0xfacc15);
      this.spawnFloatingText(
        towerX,
        towerBaseY - 96,
        '🐊 TAIL WHIP!!',
        '#16a34a',
        26,
      );

      const stats = this.getStatMultipliers();
      const brickDamage = Math.max(
        1,
        Math.round(
          BRICK_BOOM_BASE_DAMAGE *
            stats.damageMultiplier *
            (this.activeModifiers.doubleDamageActive ? 2 : 1),
        ),
      );

      for (let i = 0; i < BRICK_BOOM_COUNT; i += 1) {
        const t = i / Math.max(1, BRICK_BOOM_COUNT - 1);
        const angleDeg = -12 - t * 46 + ((i % 3) - 1) * 3.5;
        const angleRad = (angleDeg * Math.PI) / 180;
        const speed = 560 + ((i * 137) % 621);
        const color = BRICK_BOOM_COLORS[i % BRICK_BOOM_COLORS.length];
        const bx = towerX + ((i % 3) - 1) * 14;
        const by = towerBaseY - 22 - (i % 6) * 16;

        this.spawnSnapBrick(
          bx,
          by,
          Math.cos(angleRad) * speed,
          Math.sin(angleRad) * speed,
          color,
          brickDamage,
        );
      }

      this.pushLog(`🧱 ${BRICK_BOOM_COUNT} Snap-Bricks exploded across the bedroom!`);
      this.emitSnapshot();
    });
  }

  private spawnSnapBrick(
    x: number,
    y: number,
    vx: number,
    vy: number,
    colorHex: number,
    damage: number,
  ): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const id = `brick_${this.nextEntitySeq++}`;
    pw.createDynamicBox(
      { id, kind: 'shrapnel', isStatic: false, tag: 'snap_brick' },
      x,
      y,
      BRICK_BOOM_WIDTH_PX,
      BRICK_BOOM_HEIGHT_PX,
      {
        density: 0.45,
        friction: 0.35,
        restitution: 0.52,
        linearDamping: 0.05,
        isBullet: true,
        categoryBits: COLLISION_CATEGORY.SHRAPNEL,
        maskBits: COLLISION_MASK.SHRAPNEL,
      },
    );
    pw.setBodyVelocityScreen(id, vx, vy);

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 2);
    const g = this.add.graphics();
    const hw = BRICK_BOOM_WIDTH_PX * 0.5;
    const hh = BRICK_BOOM_HEIGHT_PX * 0.5;
    g.fillStyle(colorHex, 1);
    g.lineStyle(1.8, 0x0f172a, 0.9);
    g.fillRoundedRect(-hw, -hh, BRICK_BOOM_WIDTH_PX, BRICK_BOOM_HEIGHT_PX, 3);
    g.strokeRoundedRect(-hw, -hh, BRICK_BOOM_WIDTH_PX, BRICK_BOOM_HEIGHT_PX, 3);
    // 3 little studded knobs on top
    for (const sx of [-5, 0, 5]) {
      g.fillStyle(colorHex, 1);
      g.fillRect(sx - 1.5, -hh - 3, 3, 3);
    }
    container.add(g);

    this.shrapnel.set(id, {
      id,
      damage,
      lifeLeft: BRICK_BOOM_LIFETIME_SEC,
      container,
      sourceLabel: '🧱 Snap-Brick',
    });
  }

  private triggerPinkyBff(): void {
    const pinky = this.companions.get('pinky');
    if (!pinky || pinky.sittingOut) {
      return;
    }

    // Pick the closest enemy kitten to Pinky
    let closest: KittenRuntime | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const kitten of this.kittens.values()) {
      if (kitten.removed || kitten.isBff) {
        continue;
      }
      const d = Math.hypot(
        kitten.container.x - pinky.restPos.x,
        kitten.container.y - pinky.restPos.y,
      );
      if (d < bestDist) {
        bestDist = d;
        closest = kitten;
      }
    }

    if (!closest) {
      return;
    }

    const bffKitten = closest;
    const minionKindName =
      bffKitten.variant === 'hairy_ball'
        ? 'Hairy Ball'
        : bffKitten.variant === 'blue_lizard'
          ? 'Blue Lizard'
          : 'Kitten';
    bffKitten.isBff = true;
    bffKitten.befriending = true;
    bffKitten.highFivedThisTurn = false;
    bffKitten.stunnedTurns = 0;
    bffKitten.bellyFlopLaunched = false;
    if (bffKitten.variant === 'blue_lizard') {
      bffKitten.lizardStage = 'grounded';
      bffKitten.sprite?.setFlipY(false);
      bffKitten.sprite?.setRotation(0);
    }
    bffKitten.stunText.setVisible(false);
    bffKitten.label = `BFF ${minionKindName}`;
    bffKitten.container.disableInteractive();
    this.physicsWorld?.destroyBody(bffKitten.id);

    this.ensureDefaultTargetSelected();

    this.spawnPowerUpFloatAndPuff(
      pinky.restPos.x + 60,
      pinky.restPos.y - 40,
      '💖',
      '🐷 PINKY MADE A BFF!',
      0xec4899,
      0xfbcfe8,
    );
    this.pushLog(`💖 Pinky called over a ${minionKindName} to become BFFs!`);

    // Step 1 (760ms): Minion trots happily right over to Pinky and turns its butt toward her!
    const meetX = pinky.restPos.x + 68;
    const meetY = FLOOR_Y - KITTEN_HEIGHT_PX * 0.5 - 4;
    this.cancelIdleFidget('pinky', true);
    this.tweens.add({
      targets: bffKitten.container,
      x: meetX,
      y: meetY - 38,
      duration: 380,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (!bffKitten.container.scene || bffKitten.removed) {
          return;
        }
        this.tweens.add({
          targets: bffKitten.container,
          y: meetY,
          duration: 380,
          ease: 'Bounce.easeOut',
          onComplete: () => {
            if (!bffKitten.container.scene || bffKitten.removed) {
              return;
            }
            // Minion turns around so its butt faces Pinky!
            bffKitten.sprite?.setFlipX(true);

            // Step 2 (1500ms): Slow, unmistakable 3-sniff Butt Sniff animation!
            const setPinkySniffPose = (sniffing: boolean): void => {
              if (!pinky.sprite || !pinky.container.scene) {
                return;
              }
              const key =
                sniffing && this.textures.exists('pinky_idle_sniff')
                  ? 'pinky_idle_sniff'
                  : 'pinky';
              if (this.textures.exists(key)) {
                pinky.sprite.setTexture(key);
                this.scaleImageToHeight(pinky.sprite, 64);
                pinky.baseSpriteScaleX = pinky.sprite.scaleX;
                pinky.baseSpriteScaleY = pinky.sprite.scaleY;
              }
            };

            if (!pinky.activeOnField) {
              setPinkySniffPose(true);
              // Lean right up behind the minion's butt and perform 3 slow, clear sniffs!
              this.tweens.add({
                targets: pinky.container,
                x: pinky.restPos.x + 30,
                y: pinky.restPos.y - 4,
                duration: 240,
                ease: 'Sine.easeOut',
                onComplete: () => {
                  if (!pinky.container.scene) {
                    return;
                  }
                  this.tweens.add({
                    targets: pinky.container,
                    x: pinky.restPos.x + 40,
                    y: pinky.restPos.y - 10,
                    duration: 200,
                    yoyo: true,
                    repeat: 2,
                    ease: 'Sine.easeInOut',
                  });
                },
              });
            }

            // Toggle Pinky's wiggling nose sniff sprite & float hearts across the 1.5s sniff
            this.spawnFloatingText(
              pinky.restPos.x + 48,
              meetY - 58,
              '👃 *SNIFF...*',
              '#ec4899',
              22,
            );
            this.time.delayedCall(260, () => setPinkySniffPose(false));
            this.time.delayedCall(460, () => {
              setPinkySniffPose(true);
              this.spawnFloatingText(meetX - 6, meetY - 40, '💕', '#ec4899', 24);
            });
            this.time.delayedCall(720, () => setPinkySniffPose(false));
            this.time.delayedCall(920, () => {
              setPinkySniffPose(true);
              this.spawnFloatingText(
                pinky.restPos.x + 52,
                meetY - 72,
                '👃 *SNIFF SNIFF!*',
                '#ec4899',
                23,
              );
              this.spawnFloatingText(meetX + 12, meetY - 46, '💖', '#ec4899', 24);
            });
            this.time.delayedCall(1220, () => {
              setPinkySniffPose(false);
              this.spawnFloatingText(meetX, meetY - 52, '✨', '#f59e0b', 24);
            });

            // Step 3 (1500ms later): Pinky hops back & BFF Transformation completes!
            this.time.delayedCall(1500, () => {
              setPinkySniffPose(false);
              if (pinky.container.scene && !pinky.activeOnField) {
                this.tweens.add({
                  targets: pinky.container,
                  x: pinky.restPos.x,
                  y: pinky.restPos.y,
                  duration: 280,
                  ease: 'Back.easeOut',
                });
              }
              if (!bffKitten.container.scene || bffKitten.removed) {
                return;
              }
              const finalX = pinky.restPos.x + 82;
              const finalY = FLOOR_Y - KITTEN_HEIGHT_PX * 0.5 - 4;
              bffKitten.hp = bffKitten.maxHp;
              bffKitten.befriending = false;
              if (
                bffKitten.variant === 'kitten' &&
                bffKitten.sprite &&
                this.textures.exists('kitten_bff')
              ) {
                bffKitten.sprite.setTexture('kitten_bff');
                this.scaleImageToHeight(bffKitten.sprite, KITTEN_BFF_DISPLAY_HEIGHT_PX);
                bffKitten.baseSpriteScaleX = bffKitten.sprite.scaleX;
                bffKitten.baseSpriteScaleY = bffKitten.sprite.scaleY;
                bffKitten.sprite.setFlipX(false);
              } else if (bffKitten.sprite) {
                // Keep Hairy Ball / Blue Lizard's own marker sprite facing right with a bright BFF glow!
                bffKitten.sprite.setFlipX(true);
                bffKitten.sprite.setFlipY(false);
                bffKitten.sprite.setRotation(0);
                bffKitten.sprite.setTint(0xfbcfe8);
              } else if (bffKitten.bodyGraphics) {
                this.drawKittenShape(bffKitten.bodyGraphics, true);
              }
              bffKitten.bffBadge.setVisible(true);
              this.updateHpBar(
                bffKitten.hpBar,
                bffKitten.hp,
                bffKitten.maxHp,
                0xec4899,
              );
              bffKitten.container.setPosition(finalX, finalY);

              this.physicsWorld?.createDynamicBox(
                { id: bffKitten.id, kind: 'kitten', isStatic: false, tag: 'bff' },
                finalX,
                finalY,
                KITTEN_WIDTH_PX,
                KITTEN_HEIGHT_PX,
                {
                  density: 0.7,
                  friction: 0.75,
                  restitution: 0.12,
                  linearDamping: 0.35,
                  fixedRotation: true,
                  categoryBits: COLLISION_CATEGORY.KITTEN,
                  maskBits: COLLISION_MASK.KITTEN,
                },
              );

              this.sfx.playPowerUp();
              this.spawnBurstRing(finalX, finalY, 64, 0xfbcfe8, 0xec4899);
              this.spawnFloatingText(finalX, finalY - 56, '💖 NEW BFF!', '#ec4899', 22);
              this.pushLog(`💖 ${bffKitten.label} joined your team! Ready to high-five & pounce!`);
              this.emitSnapshot();
            });
          },
        });
      },
    });
  }

  public fillLivLivDiaper(): void {
    this.livLivDiaperCharge = Math.max(
      1,
      Math.floor(this.tuning.livLivDiaperChargeTurns),
    );
    const livliv = this.companions.get('livliv');
    if (livliv) {
      this.spawnBurstRing(
        livliv.container.x,
        livliv.container.y - 16,
        56,
        0xbef264,
        0x65a30d,
      );
      this.spawnFloatingText(
        livliv.container.x,
        livliv.container.y - 68,
        '💨 DIAPER FULL!',
        '#65a30d',
        22,
      );
    }
    this.sfx.playDiaperPull();
    this.pushLog("👶 Liv Liv's Dirty Diaper is FULL and ready to blast!");
    this.cancelPlayerTurnAutoSkipIfActionable();
    this.emitSnapshot();
  }

  public fillLivLivBlowout(): void {
    if (!this.isLivLivBlowoutCurrentlyUnlocked()) {
      this.pushLog('💥 Liv Liv Blowout unlocks on Level 3 (Family Room)!');
      this.emitSnapshot();
      return;
    }
    this.livLivBlowoutCharge = Math.max(
      1,
      Math.floor(this.tuning.livLivBlowoutChargeTurns),
    );
    const livliv = this.companions.get('livliv');
    if (livliv) {
      this.spawnBurstRing(
        livliv.container.x,
        livliv.container.y - 16,
        72,
        0xfef08a,
        0xf97316,
      );
      this.spawnFloatingText(
        livliv.container.x,
        livliv.container.y - 84,
        '💥 BLOWOUT READY!!',
        '#ea580c',
        24,
      );
    }
    this.sfx.playPowerUp();
    this.pushLog(
      `💥 Liv Liv's ${this.tuning.livLivBlowoutDamageMultiplier}× BLOWOUT special is FULLY CHARGED!`,
    );
    this.cancelPlayerTurnAutoSkipIfActionable();
    this.emitSnapshot();
  }

  private beginLivLivBlowoutLaunch(livliv: CompanionRuntime): void {
    const direction = pickBlowoutDirection(this.livLivBlind);
    // Firing either Liv Liv move resets BOTH cooldowns!
    this.livLivDiaperCharge = 0;
    this.livLivBlowoutCharge = 0;
    this.livLivReadyBadge?.setVisible(false);
    this.livLivStinkWavesGraphics?.clear();

    this.cancelIdleFidget('livliv', false);
    this.setLivLivPose('blowout');
    if (livliv.sprite) {
      livliv.sprite.setFlipX(direction === 'left');
    }

    this.activeBlowoutAnim = {
      elapsed: 0,
      direction,
      fartPlayed: false,
      fired: false,
      puffCount: 0,
    };

    this.statusIcon = '💥';
    this.statusBanner =
      direction === 'left'
        ? '🙈 OH NO! BLIND WRONG-WAY BLOWOUT!!'
        : `💥 LIV LIV BLOWOUT!! (${this.tuning.livLivBlowoutDamageMultiplier}× DAMAGE!)`;

    this.spawnFloatingText(
      livliv.restPos.x,
      livliv.restPos.y - 88,
      direction === 'left' ? '🙈 WRONG WAY BLOWOUT!!' : '💥 BLOWOUT!!',
      direction === 'left' ? '#9333ea' : '#ea580c',
      26,
    );
    this.pushLog(
      direction === 'left'
        ? '🙈 Blind Liv Liv turned the WRONG WAY for BLOWOUT!!'
        : `💥 Liv Liv bent over and charged up a ${this.tuning.livLivBlowoutDamageMultiplier}× BLOWOUT!`,
    );
    this.emitSnapshot();
  }

  public grantTestInventory(): void {
    this.upgrades = applyPersistentUpgrade(this.upgrades, 'damage_boost');
    this.upgrades = applyPersistentUpgrade(this.upgrades, 'velocity_boost');
    this.upgrades = applyPersistentUpgrade(this.upgrades, 'max_hp_boost');

    for (const item of CONSUMABLE_CATALOG) {
      this.consumables = addConsumableItem(this.consumables, item.id, 2);
    }

    this.persistProgress();
    this.applyMaxHpBonusIncrease(MAX_HP_BONUS_PER_LEVEL);

    this.sfx.playPowerUp();
    this.spawnPowerUpFloatAndPuff(
      WORLD_WIDTH * 0.5,
      WORLD_HEIGHT * 0.5,
      '🎁',
      'SANDBOX TEST PACK +UPGRADES!',
      0xca8a04,
      0xfef08a,
    );
    this.pushLog('🎁 Granted +1 to all Upgrades & +2 of all Backpack items!');
    this.emitSnapshot();
  }

  public resetProgress(): void {
    this.levelNumber = 1;
    this.upgrades = createInitialUpgrades();
    this.consumables = createStarterConsumables();
    this.activeModifiers = createEmptyTurnModifiers();
    clearSavedProgress();
    this.tuning = {
      ...this.tuning,
      roomPreset: 'classic_bedroom',
    };
    this.bridge.syncTuningFromScene(this.tuning);
    this.rebuildBattle(true);
    this.pushLog('🔄 Progress reset to Level 1!');
    this.emitSnapshot();
  }

  public updateTuning(patch: Partial<GameTuningConfig>): void {
    const prevPreset = this.tuning.roomPreset;
    const prevGravity = this.tuning.gravityY;
    const prevGiraffeMax = this.tuning.giraffeMaxHp;
    const prevClawMax = this.tuning.drClawMaxHp;
    const prevOdieMax = this.tuning.odieMaxHp;
    const prevOdieRadius = this.tuning.odieShakeRadiusPx;

    this.tuning = mergeTuning(this.tuning, patch);
    this.bridge.syncTuningFromScene(this.tuning);

    if (this.tuning.roomPreset !== prevPreset) {
      this.rebuildBattle(true);
      return;
    }

    if (this.physicsWorld && this.tuning.gravityY !== prevGravity) {
      this.physicsWorld.setGravity(this.tuning.gravityY);
    }

    if (this.tuning.giraffeMaxHp !== prevGiraffeMax) {
      this.giraffeHp = clamp(this.giraffeHp, 0, this.getEffectiveGiraffeMaxHp());
      this.updateGiraffeHpBar();
    }
    if (
      this.tuning.drClawMaxHp !== prevClawMax ||
      this.tuning.odieMaxHp !== prevOdieMax
    ) {
      this.drClawHp = clamp(this.drClawHp, 0, this.getEffectiveDrClawMaxHp());
      this.updateDrClawHpBar();
    }
    if (this.isOdieBoss() && this.tuning.odieShakeRadiusPx !== prevOdieRadius) {
      this.updateOdieKitchenMat();
    }

    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const comp = this.companions.get(id);
      const cfg = this.getCompanionConfig(id);
      if (comp) {
        comp.maxHp = this.getEffectiveCompanionMaxHp(id);
        comp.hp = clamp(comp.hp, 0, comp.maxHp);
        this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);
      }
    }

    for (const prop of this.props.values()) {
      prop.material = this.tuning.materials[prop.def.material];
    }

    this.redrawFanVisuals();
    this.emitSnapshot();
  }

  // ---------------------------------------------------------------------------
  // World Build / Teardown
  // ---------------------------------------------------------------------------

  private teardownWorld(): void {
    this.time?.removeAllEvents();
    this.tweens?.killAll();
    if (this.tweens) {
      this.tweens.timeScale = 1;
    }
    this.reactionSlowMo = createInitialSlowMoState();

    if (this.physicsWorld) {
      this.physicsWorld.destroy();
      this.physicsWorld = null;
    }

    this.bgImage?.destroy();
    this.bgImage = null;

    this.giraffeContainer?.destroy(true);
    this.giraffeContainer = null;
    this.giraffeSprite = null;
    this.giraffeBaseScaleX = 1;
    this.giraffeBaseScaleY = 1;
    this.giraffePose = 'idle';
    this.giraffePoseTimer = 0;
    this.giraffeHpBar = null;

    this.drClawContainer?.destroy(true);
    this.drClawContainer = null;
    this.drClawSprite = null;
    this.drClawBaseScaleX = 1;
    this.drClawBaseScaleY = 1;
    this.drClawPose = 'idle';
    this.odiePose = 'idle';
    this.pinkOogiPose = 'idle';
    this.drClawPoseTimer = 0;
    this.drClawHpBar = null;
    this.drClawStunBadge = null;

    this.odieMatSprite?.destroy();
    this.odieMatSprite = null;
    this.odieMatFallback?.destroy();
    this.odieMatFallback = null;
    this.odieShakeFxGraphics?.destroy();
    this.odieShakeFxGraphics = null;
    this.idleFidgets = createInitialIdleFidgets();
    this.odieBarkPendingFire = false;
    this.odieBarkWindupLeft = 0;
    this.activeOdieShake = null;
    this.openingPanActive = false;
    this.openingPanElapsed = 0;
    this.cameraSpotlightX = null;
    this.cameraSpotlightLeft = 0;
    this.lastLaunchedCompanionId = null;
    this.giraffeBlind = false;
    this.livLivBlind = false;
    this.oogiEyeWindupPending = false;
    this.oogiEyeWindupLeft = 0;
    this.oogiEyeTargetHero = null;
    this.activePinkOogiBellyFlop = null;
    if (this.activeEyeWave) {
      this.activeEyeWave.container.destroy(true);
      this.activeEyeWave = null;
    }
    for (const se of this.stolenEyesVisuals) {
      se.sprite.destroy();
    }
    this.stolenEyesVisuals.length = 0;
    this.blindAimBadgeText?.destroy();
    this.blindAimBadgeText = null;

    if (this.activeSonicBark) {
      this.activeSonicBark.container.destroy(true);
      this.activeSonicBark = null;
    }

    if (this.activeDiaperProjectile) {
      this.activeDiaperProjectile.container.destroy(true);
      this.activeDiaperProjectile = null;
    }
    this.activeBlowoutAnim = null;
    this.destroyBlowoutProjectile();

    this.livLivPose = 'idle';
    this.livLivPoseTimer = 0;
    this.livLivStinkWavesGraphics = null;
    this.livLivReadyBadge = null;

    this.activeLaunchAnim = null;
    this.hairballCoughStage = 0;

    this.fanContainer?.destroy(true);
    this.fanContainer = null;
    this.fanAuraGraphics = null;
    this.fanBladesGraphics = null;
    this.fanLabelText = null;

    this.switchContainer?.destroy(true);
    this.switchContainer = null;
    this.switchGraphics = null;

    this.litterBoxContainer?.destroy(true);
    this.litterBoxContainer = null;
    this.litterBoxStinkGraphics = null;

    this.deskContainer?.destroy(true);
    this.deskContainer = null;

    this.curtainClothGraphics?.destroy();
    this.curtainClothGraphics = null;
    this.curtainWindGraphics?.destroy();
    this.curtainWindGraphics = null;
    this.curtainColliderActive = false;
    this.curtainColliderSize = null;
    this.curtainColliderBounds = null;
    this.lastCurtainBounceAtSec.clear();
    this.recentFloatingTexts.length = 0;

    this.lastFanBoostAtSec.clear();
    this.fanBoostByBodyId.clear();
    this.litterBoxTriggeredThisTurn.clear();

    for (const comp of this.companions.values()) {
      comp.container.destroy(true);
    }
    this.companions.clear();

    for (const prop of this.props.values()) {
      prop.container.destroy(true);
    }
    this.props.clear();

    for (const kitten of this.kittens.values()) {
      kitten.container.destroy(true);
    }
    this.kittens.clear();

    for (const shard of this.shrapnel.values()) {
      shard.container.destroy(true);
    }
    this.shrapnel.clear();

    for (const bit of this.litterBits.values()) {
      bit.container.destroy(true);
    }
    this.litterBits.clear();

    for (const pu of this.powerUps.values()) {
      pu.container.destroy(true);
    }
    this.powerUps.clear();

    for (const puff of this.activePowerUpPuffs) {
      if (puff.scene) {
        puff.destroy(true);
      }
    }
    this.activePowerUpPuffs.clear();

    for (const entry of this.activeFloatingTexts) {
      if (entry.label.scene) {
        entry.label.destroy();
      }
    }
    this.activeFloatingTexts.length = 0;

    for (const fx of this.transientEffects) {
      if (fx.scene) {
        fx.destroy();
      }
    }
    this.transientEffects.clear();

    if (this.activeHairball) {
      this.activeHairball.container.destroy(true);
      this.activeHairball = null;
    }

    this.stinkTrails.length = 0;
    for (const kicked of this.kickedKittens) {
      kicked.container.destroy(true);
    }
    this.kickedKittens.length = 0;
    this.dragAimActive = false;
    this.didDragAim = false;
    this.dragAimCompanionId = null;
    this.trailGraphics?.clear();
    this.trajectoryGraphics?.clear();
    this.targetRingGraphics?.clear();
    this.actionFxGraphics?.clear();
  }

  private rebuildBattle(fullReset: boolean): void {
    const effectiveGiraffeMax = this.getEffectiveGiraffeMaxHp();
    const effectiveClawMax = this.getEffectiveDrClawMaxHp();
    const effectiveStinkyMax = this.getEffectiveCompanionMaxHp('stinky');
    const effectivePinkyMax = this.getEffectiveCompanionMaxHp('pinky');
    const effectiveLivLivMax = this.getEffectiveCompanionMaxHp('livliv');

    const preservedGiraffeHp = fullReset ? effectiveGiraffeMax : this.giraffeHp;
    const preservedClawHp = fullReset ? effectiveClawMax : this.drClawHp;
    const preservedCompHp: Record<
      CompanionId,
      { hp: number; sittingOut: boolean; poisonTurnsLeft: number }
    > = {
      stinky: {
        hp: fullReset
          ? effectiveStinkyMax
          : (this.companions.get('stinky')?.hp ?? effectiveStinkyMax),
        sittingOut: fullReset ? false : (this.companions.get('stinky')?.sittingOut ?? false),
        poisonTurnsLeft: fullReset
          ? 0
          : (this.companions.get('stinky')?.poisonTurnsLeft ?? 0),
      },
      pinky: {
        hp: fullReset
          ? effectivePinkyMax
          : (this.companions.get('pinky')?.hp ?? effectivePinkyMax),
        sittingOut: fullReset ? false : (this.companions.get('pinky')?.sittingOut ?? false),
        poisonTurnsLeft: fullReset
          ? 0
          : (this.companions.get('pinky')?.poisonTurnsLeft ?? 0),
      },
      livliv: {
        hp: fullReset
          ? effectiveLivLivMax
          : (this.companions.get('livliv')?.hp ?? effectiveLivLivMax),
        sittingOut: fullReset ? false : (this.companions.get('livliv')?.sittingOut ?? false),
        poisonTurnsLeft: fullReset
          ? 0
          : (this.companions.get('livliv')?.poisonTurnsLeft ?? 0),
      },
    };

    this.teardownWorld();

    this.preset = this.tuning.randomizeRoomLayout
      ? generateRandomizedRoomPreset(this.tuning.roomPreset)
      : getRoomPreset(this.tuning.roomPreset);
    this.currentWorldWidth = this.preset.worldWidth ?? WORLD_WIDTH;
    this.cameras?.main?.setBounds(0, 0, this.currentWorldWidth, WORLD_HEIGHT);

    // Unlock Permanent Super Launch Range Boost (~1.42x) upon reaching Level 3 / Family Room!
    let superLaunchJustUnlocked = false;
    if (
      shouldUnlockSuperLaunch(
        this.levelNumber,
        this.tuning.roomPreset,
        Boolean(this.upgrades.superLaunchUnlocked),
      )
    ) {
      this.upgrades = {
        ...this.upgrades,
        superLaunchUnlocked: true,
      };
      this.persistProgress();
      superLaunchJustUnlocked = true;
    }

    const effectiveBossMax = this.getEffectiveDrClawMaxHp();
    const nextBossHp = fullReset ? effectiveBossMax : preservedClawHp;
    this.physicsWorld = new PhysicsWorld(
      this.tuning.gravityY,
      this.tuning.pixelsPerMeter,
    );

    this.phase = 'player_setup';
    this.planningStep = 'pick_toys';
    this.fanState = 'off';
    this.fanSpinAngle = FAN_REST_ANGLE_RAD;
    this.lastSwitchToggleAtSec = -10;
    this.roomElapsedSec = 0;
    this.settleHoldElapsed = 0;
    this.settleWatchdogElapsed = 0;
    this.enemyTurnElapsed = 0;
    this.superStinkTimeLeft = 0;
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.pendingLaunchOrder = [];
    this.pendingLaunchIndex = 0;
    this.secondLaunchCountdown = 0;
    this.waitingManualSecondLaunch = false;
    this.hairballPendingFire = false;
    this.hairballWindupLeft = 0;
    this.hairballCoughStage = 0;
    this.odieBarkPendingFire = false;
    this.odieBarkWindupLeft = 0;
    this.activeOdieShake = null;
    this.activeLaunchAnim = null;
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.fallbackSelectedTargetId = 'dr_claw';

    if (fullReset) {
      this.turnNumber = 1;
      this.drClawStunnedTurns = 0;
      this.livLivDiaperCharge = 0;
      this.livLivBlowoutCharge = 0;
      this.lastTurnMemory = null;
      this.activeModifiers = createEmptyTurnModifiers();
      this.oogiMinionSpawnToggle = 0;
      this.eventLog = [];
      this.pushLog(`🏠 Level ${this.levelNumber} — ${this.preset.name}!`);
    } else {
      this.pushLog(
        this.isFamilyRoomTheme()
          ? '🧹 Reset family room props!'
          : this.isKitchenTheme()
            ? '🧹 Reset kitchen props!'
            : '🧹 Reset bedroom props!',
      );
    }

    this.giraffeHp = clamp(preservedGiraffeHp, 1, effectiveGiraffeMax);
    this.drClawHp = clamp(nextBossHp, 1, effectiveBossMax);

    this.drawBedroomBackground();
    this.createRoomBoundsAndShelves();
    this.createBedroomDesk();
    if (this.preset.hasBlowingCurtains !== false) {
      this.createWindowCurtain();
    }
    if (this.preset.hasCeilingFan !== false) {
      this.createCeilingFanAndSwitch();
    }
    if (this.preset.hasLitterBox !== false) {
      this.createLitterBox();
    }
    this.createGiraffe();
    this.createDrClaw();
    this.createCompanions(preservedCompHp);
    this.createRoomProps();

    // Charge Liv Liv's Diaper Blast (+1 per completed turn when unlocked & awake!)
    if (this.isLivLivCurrentlyUnlocked()) {
      const livliv = this.companions.get('livliv');
      if (livliv && !livliv.sittingOut) {
        const wasReady = this.isLivLivDiaperReady();
        this.livLivDiaperCharge = advanceDiaperCharge(
          this.livLivDiaperCharge,
          this.tuning.livLivDiaperChargeTurns,
        );
        if (!wasReady && this.isLivLivDiaperReady()) {
          this.spawnFloatingText(
            livliv.restPos.x,
            livliv.restPos.y - 78,
            '💨 DIAPER READY!',
            '#65a30d',
            22,
          );
          this.pushLog('💨 Liv Liv\'s Dirty Diaper is fully charged and READY!');
        }
      }
    }

    this.ensureDefaultTargetSelected();
    this.updateSetupBanner();

    // Opening camera pan in 2x-wide rooms: show Boss Pink Oogi on far right, then pan smoothly to heroes!
    if (this.currentWorldWidth > WORLD_WIDTH && this.cameras?.main) {
      const maxScroll = this.currentWorldWidth - WORLD_WIDTH;
      this.cameras.main.scrollX = maxScroll;
      this.cameraTargetScrollX = maxScroll;
      this.openingPanActive = true;
      this.openingPanElapsed = 0;
      if (this.isPinkOogiBoss()) {
        this.spawnFloatingText(
          this.preset.drClawPos.x - 40,
          this.preset.drClawPos.y - 165,
          '🎀 BOSS PINK OOGI!',
          '#db2777',
          26,
        );
      }
    } else if (this.cameras?.main) {
      this.cameras.main.scrollX = 0;
      this.cameraTargetScrollX = 0;
      this.openingPanActive = false;
    }

    // Announce Permanent Super Launch Level-Up on Level 3 / Family Room load!
    if (superLaunchJustUnlocked || (fullReset && this.isFamilyRoomTheme())) {
      const pct = Math.round((this.tuning.wideRoomSpeedBoostMultiplier - 1) * 100);
      this.sfx.playLevelUp();
      this.spawnPowerUpFloatAndPuff(
        WORLD_WIDTH * 0.5,
        FLOOR_Y - 24,
        '🚀',
        superLaunchJustUnlocked
          ? `PERMANENT LEVEL UP! +${pct}% THROW RANGE!`
          : `SUPER LAUNCH ACTIVE! (+${pct}% RANGE)`,
        0xdb2777,
        0xfbcfe8,
        'bottom',
      );
      this.pushLog(
        `⭐ PERMANENT LEVEL UP! Super Launch unlocked (+${pct}% throw range across all levels)!`,
      );
    }

    this.emitSnapshot();
  }

  private drawBedroomBackground(): void {
    this.bgImage?.destroy();
    this.bgImage = null;

    const g = this.bgGraphics;
    if (!g) {
      return;
    }
    g.clear();

    const bgKey = this.isFamilyRoomTheme()
      ? 'bg_family_room'
      : this.isKitchenTheme()
        ? 'bg_kitchen'
        : 'bg_bedroom';
    if (this.textures.exists(bgKey)) {
      this.bgImage = this.add
        .image(this.currentWorldWidth * 0.5, WORLD_HEIGHT * 0.5, bgKey)
        .setDisplaySize(this.currentWorldWidth, WORLD_HEIGHT)
        .setDepth(DEPTH_BG);
    } else {
      // Safe fallback room fill if texture ever fails to load
      g.fillStyle(
        this.isFamilyRoomTheme()
          ? 0xfef3c7
          : this.isKitchenTheme()
            ? 0xfef9c3
            : 0xdff2ff,
        1,
      );
      g.fillRect(0, 0, this.currentWorldWidth, FLOOR_Y);
      g.fillStyle(this.isKitchenTheme() ? 0xe2e8f0 : 0xd6a676, 1);
      g.fillRect(0, FLOOR_Y, this.currentWorldWidth, WORLD_HEIGHT - FLOOR_Y);
    }

    // Hand-drawn Sharpie & marker wooden shelves from active preset
    for (const shelf of this.preset.shelves) {
      const left = shelf.x - shelf.width * 0.5;
      const top = shelf.y - shelf.height * 0.5;

      // Brackets with thick black Sharpie outlines
      g.fillStyle(0x7c4a21, 1);
      g.lineStyle(3.5, 0x111827, 1);
      g.fillRoundedRect(left + 16, top + shelf.height - 2, 12, 20, 3);
      g.strokeRoundedRect(left + 16, top + shelf.height - 2, 12, 20, 3);
      g.fillRoundedRect(left + shelf.width - 28, top + shelf.height - 2, 12, 20, 3);
      g.strokeRoundedRect(left + shelf.width - 28, top + shelf.height - 2, 12, 20, 3);

      // Warm marker brown shelf plank + super-thick Sharpie outline
      g.fillStyle(0xc07a3d, 1);
      g.fillRoundedRect(left, top, shelf.width, shelf.height, 7);
      // Light wood grain marker streak
      g.lineStyle(2, 0x925420, 0.55);
      g.lineBetween(left + 12, top + shelf.height * 0.5, left + shelf.width - 12, top + shelf.height * 0.5);
      g.lineStyle(4, 0x111827, 1);
      g.strokeRoundedRect(left, top, shelf.width, shelf.height, 7);
    }

    // Thick hand-drawn Sharpie dashed conduit wire from Wall Switch along ceiling to Ceiling Fan
    if (this.preset.hasCeilingFan === false) {
      return;
    }
    const fan = this.preset.ceilingFan;
    const sw = this.preset.wallSwitch;
    const wireY = 18;
    const drawDashedSegment = (x1: number, y1: number, x2: number, y2: number): void => {
      const dist = Math.hypot(x2 - x1, y2 - y1);
      const dashLen = 12;
      const gapLen = 8;
      const steps = Math.max(1, Math.floor(dist / (dashLen + gapLen)));
      g.lineStyle(4, 0x111827, 0.92);
      for (let i = 0; i <= steps; i += 1) {
        const t0 = Math.min(1, (i * (dashLen + gapLen)) / Math.max(1, dist));
        const t1 = Math.min(1, (i * (dashLen + gapLen) + dashLen) / Math.max(1, dist));
        g.lineBetween(
          Phaser.Math.Linear(x1, x2, t0),
          Phaser.Math.Linear(y1, y2, t0),
          Phaser.Math.Linear(x1, x2, t1),
          Phaser.Math.Linear(y1, y2, t1),
        );
      }
    };
    drawDashedSegment(sw.x, sw.y - sw.height * 0.5, sw.x, wireY);
    drawDashedSegment(sw.x, wireY, fan.x, wireY);
    drawDashedSegment(fan.x, wireY, fan.x, fan.y - fan.height * 0.5);

    // Solid Sharpie-outlined ceiling fan downrod mount
    g.fillStyle(0x475569, 1);
    g.lineStyle(3.5, 0x111827, 1);
    const rodH = Math.max(16, fan.y - fan.height * 0.5);
    g.fillRect(fan.x - 5, 0, 10, rodH);
    g.strokeRect(fan.x - 5, 0, 10, rodH);
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(fan.x - 18, 0, 36, 12, 4);
    g.strokeRoundedRect(fan.x - 18, 0, 36, 12, 4);
  }

  private createRoomBoundsAndShelves(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const wallOpts = {
      friction: 0.75,
      restitution: 0.15,
      categoryBits: COLLISION_CATEGORY.WALL,
      maskBits: COLLISION_MASK.WALL,
    };

    // Floor
    pw.createStaticBox(
      { id: 'wall_floor', kind: 'wall', isStatic: true, tag: 'floor' },
      this.currentWorldWidth * 0.5,
      FLOOR_Y + WALL_THICKNESS * 0.5,
      this.currentWorldWidth + WALL_THICKNESS * 2,
      WALL_THICKNESS,
      wallOpts,
    );
    // Ceiling
    pw.createStaticBox(
      { id: 'wall_ceiling', kind: 'wall', isStatic: true, tag: 'ceiling' },
      this.currentWorldWidth * 0.5,
      -WALL_THICKNESS * 0.5,
      this.currentWorldWidth + WALL_THICKNESS * 2,
      WALL_THICKNESS,
      wallOpts,
    );
    // Left wall
    pw.createStaticBox(
      { id: 'wall_left', kind: 'wall', isStatic: true, tag: 'left' },
      -WALL_THICKNESS * 0.5 + 12,
      WORLD_HEIGHT * 0.5,
      WALL_THICKNESS,
      WORLD_HEIGHT + WALL_THICKNESS * 2,
      wallOpts,
    );
    // Right wall
    pw.createStaticBox(
      { id: 'wall_right', kind: 'wall', isStatic: true, tag: 'right' },
      this.currentWorldWidth + WALL_THICKNESS * 0.5 - 12,
      WORLD_HEIGHT * 0.5,
      WALL_THICKNESS,
      WORLD_HEIGHT + WALL_THICKNESS * 2,
      wallOpts,
    );

    // Shelves (if any custom preset includes them)
    this.preset.shelves.forEach((shelf, idx) => {
      pw.createStaticBox(
        { id: `shelf_${idx + 1}`, kind: 'wall', isStatic: true, tag: 'shelf' },
        shelf.x,
        shelf.y,
        shelf.width,
        shelf.height,
        wallOpts,
      );
    });
  }

  private createBedroomDesk(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const desk = this.preset.desk;
    const deskTopY = desk.y - desk.height * 0.5;
    const apronCenterY = deskTopY + desk.topThickness * 0.5;

    // Solid Box2D collider ONLY for the tabletop + top drawer apron slab
    // so toys & kittens can genuinely fly/walk cleanly UNDERNEATH between the legs!
    pw.createStaticBox(
      { id: 'bedroom_desk', kind: 'wall', isStatic: true, tag: 'desk' },
      desk.x,
      apronCenterY,
      desk.width,
      desk.topThickness,
      {
        friction: 0.65,
        restitution: 0.25,
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    const container = this.add
      .container(desk.x, desk.y)
      .setDepth(DEPTH_ENTITIES - 1);

    const tableKey = this.isFamilyRoomTheme()
      ? 'family_coffee_table'
      : this.isKitchenTheme()
        ? 'kitchen_table'
        : 'fixture_desk';
    if (this.textures.exists(tableKey)) {
      const sprite = this.add
        .image(0, 0, tableKey)
        .setOrigin(0.5, 0.5)
        .setDisplaySize(desk.width + 6, desk.height + 6);
      container.add(sprite);
    } else {
      const g = this.add.graphics();
      const hw = desk.width * 0.5;
      const hh = desk.height * 0.5;
      // Fallback Sharpie-outlined open-underneath bubblegum-pink kid's desk
      g.fillStyle(0xf472b6, 1);
      g.lineStyle(4, 0x111827, 1);
      g.fillRoundedRect(-hw, -hh, desk.width, desk.topThickness, 6);
      g.strokeRoundedRect(-hw, -hh, desk.width, desk.topThickness, 6);
      g.fillRoundedRect(-hw + 8, -hh + desk.topThickness - 2, 16, desk.height - desk.topThickness + 2, 4);
      g.strokeRoundedRect(-hw + 8, -hh + desk.topThickness - 2, 16, desk.height - desk.topThickness + 2, 4);
      g.fillRoundedRect(hw - 24, -hh + desk.topThickness - 2, 16, desk.height - desk.topThickness + 2, 4);
      g.strokeRoundedRect(hw - 24, -hh + desk.topThickness - 2, 16, desk.height - desk.topThickness + 2, 4);
      container.add(g);
    }

    this.deskContainer = container;
  }

  private createWindowCurtain(): void {
    this.curtainWind = createInitialCurtainWindState();
    this.curtainColliderActive = false;
    this.curtainColliderSize = null;
    this.curtainColliderBounds = null;

    this.curtainWindGraphics = this.add
      .graphics()
      .setDepth(DEPTH_ENTITIES + 1);
    this.curtainClothGraphics = this.add
      .graphics()
      .setDepth(DEPTH_ENTITIES + 2);

    this.drawAnimatedCurtains();
  }

  private computeCurtainRibbon(
    anchorX: number,
    maxReach: number,
    phaseOffset: number,
  ): {
    spine: Vec2[];
    leftEdge: Vec2[];
    rightEdge: Vec2[];
    normals: Vec2[];
    halfWidths: number[];
    endTangent: Vec2;
  } {
    const { billow, wavePhase, impactRipple } = this.curtainWind;
    const localPhase = wavePhase + phaseOffset;
    const spine: Vec2[] = [];

    for (let i = 0; i < CURTAIN_SEGMENT_COUNT; i += 1) {
      const u = i / (CURTAIN_SEGMENT_COUNT - 1);
      if (billow <= 0.0001) {
        const ambientSway = Math.sin(localPhase * 0.7 - u * 2.1) * 1.1 * u;
        spine.push({
          x: anchorX + ambientSway,
          y: CURTAIN_ROD_Y + u * CURTAIN_HANG_LEN,
        });
      } else {
        const sweep = Math.pow(u, 1.22) * billow * maxReach;
        const travelWave =
          Math.sin(localPhase - u * 4.8) *
          (7 + 16 * billow) *
          u *
          Math.min(1, billow * 2.2);
        const impactWave = impactRipple * Math.sin(u * Math.PI) * 28;
        const px = anchorX + sweep + travelWave * 0.4;
        const py =
          CURTAIN_ROD_Y +
          u * (CURTAIN_HANG_LEN - billow * 52) -
          Math.sin(u * Math.PI) * billow * 26 +
          travelWave +
          impactWave;
        spine.push({ x: px, y: py });
      }
    }

    const leftEdge: Vec2[] = [];
    const rightEdge: Vec2[] = [];
    const normals: Vec2[] = [];
    const halfWidths: number[] = [];
    let endTangent: Vec2 = { x: 0, y: 1 };

    for (let i = 0; i < CURTAIN_SEGMENT_COUNT; i += 1) {
      const u = i / (CURTAIN_SEGMENT_COUNT - 1);
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(CURTAIN_SEGMENT_COUNT - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.max(1e-3, Math.hypot(dx, dy));
      const tx = dx / len;
      const ty = dy / len;
      if (i === CURTAIN_SEGMENT_COUNT - 1) {
        endTangent = { x: tx, y: ty };
      }

      // Continuous perpendicular normal: (1,0) when hanging down, (0,-1) when blowing right
      const nx = ty;
      const ny = -tx;
      const hw =
        CURTAIN_REST_HALF_WIDTH_PX +
        billow * 11 * u +
        Math.sin(localPhase * 0.65 - u * 3.1) * 3.5 * u * billow;

      normals.push({ x: nx, y: ny });
      halfWidths.push(hw);
      leftEdge.push({ x: spine[i].x - nx * hw, y: spine[i].y - ny * hw });
      rightEdge.push({ x: spine[i].x + nx * hw, y: spine[i].y + ny * hw });
    }

    return { spine, leftEdge, rightEdge, normals, halfWidths, endTangent };
  }

  private drawCurtainPanel(
    g: Phaser.GameObjects.Graphics,
    anchorX: number,
    maxReach: number,
    phaseOffset: number,
    fillHex: number,
    highlightHex: number,
    shadowHex: number,
  ): Vec2[] {
    const ribbon = this.computeCurtainRibbon(anchorX, maxReach, phaseOffset);
    const { spine, leftEdge, rightEdge, normals, halfWidths, endTangent } = ribbon;
    const lastIdx = CURTAIN_SEGMENT_COUNT - 1;

    // Scalloped 3-bump bottom hem from leftEdge[last] to rightEdge[last]
    const hemPoints: Vec2[] = [];
    const hemSamples = 12;
    for (let k = 1; k < hemSamples; k += 1) {
      const s = k / hemSamples;
      const bx = Phaser.Math.Linear(leftEdge[lastIdx].x, rightEdge[lastIdx].x, s);
      const by = Phaser.Math.Linear(leftEdge[lastIdx].y, rightEdge[lastIdx].y, s);
      const scallop = Math.abs(Math.sin(s * Math.PI * 3)) * 8;
      hemPoints.push({
        x: bx + endTangent.x * scallop,
        y: by + endTangent.y * scallop,
      });
    }

    const outlinePoints: Vec2[] = [
      ...leftEdge,
      ...hemPoints,
      ...[...rightEdge].reverse(),
    ];

    // 1. Base marker fill
    g.fillStyle(fillHex, 0.98);
    g.beginPath();
    g.moveTo(outlinePoints[0].x, outlinePoints[0].y);
    for (let i = 1; i < outlinePoints.length; i += 1) {
      g.lineTo(outlinePoints[i].x, outlinePoints[i].y);
    }
    g.closePath();
    g.fillPath();

    // 2. Two translucent streaky marker highlight/shadow bands following the cloth spline
    const drawMarkerBand = (
      fracStart: number,
      fracEnd: number,
      colorHex: number,
      alpha: number,
    ): void => {
      const bandPts: Vec2[] = [];
      for (let i = 0; i < CURTAIN_SEGMENT_COUNT; i += 1) {
        bandPts.push({
          x: spine[i].x + normals[i].x * halfWidths[i] * fracStart,
          y: spine[i].y + normals[i].y * halfWidths[i] * fracStart,
        });
      }
      for (let i = CURTAIN_SEGMENT_COUNT - 1; i >= 0; i -= 1) {
        bandPts.push({
          x: spine[i].x + normals[i].x * halfWidths[i] * fracEnd,
          y: spine[i].y + normals[i].y * halfWidths[i] * fracEnd,
        });
      }
      g.fillStyle(colorHex, alpha);
      g.beginPath();
      g.moveTo(bandPts[0].x, bandPts[0].y);
      for (let i = 1; i < bandPts.length; i += 1) {
        g.lineTo(bandPts[i].x, bandPts[i].y);
      }
      g.closePath();
      g.fillPath();
    };

    drawMarkerBand(-0.74, -0.24, highlightHex, 0.56);
    drawMarkerBand(0.24, 0.76, shadowHex, 0.44);

    // 3. Two curved interior Sharpie fabric fold lines from header pleats to hem
    g.lineStyle(2, 0x111827, 0.5);
    for (const frac of [-0.36, 0.34]) {
      g.beginPath();
      for (let i = 0; i < CURTAIN_SEGMENT_COUNT; i += 1) {
        const fx = spine[i].x + normals[i].x * halfWidths[i] * frac;
        const fy = spine[i].y + normals[i].y * halfWidths[i] * frac;
        if (i === 0) {
          g.moveTo(fx, fy);
        } else {
          g.lineTo(fx, fy);
        }
      }
      g.strokePath();
    }

    // 4. Bold 4px black Sharpie outline around the entire curtain + scalloped hem
    g.lineStyle(4, 0x111827, 1);
    g.beginPath();
    g.moveTo(outlinePoints[0].x, outlinePoints[0].y);
    for (let i = 1; i < outlinePoints.length; i += 1) {
      g.lineTo(outlinePoints[i].x, outlinePoints[i].y);
    }
    g.closePath();
    g.strokePath();

    // 5. Top gathered curtain header pleats & crisp Sharpie rings gripping the rod at y = 158
    const ringOffsets = [-16, -5, 6, 16];
    for (const rxOff of ringOffsets) {
      const rx = anchorX + rxOff;
      g.fillStyle(0xf8fafc, 1);
      g.lineStyle(2.5, 0x111827, 1);
      g.fillCircle(rx, CURTAIN_ROD_Y, 4.2);
      g.strokeCircle(rx, CURTAIN_ROD_Y, 4.2);
    }
    g.lineStyle(3, 0x111827, 0.9);
    g.lineBetween(anchorX - 22, CURTAIN_ROD_Y + 7, anchorX + 22, CURTAIN_ROD_Y + 7);

    return spine;
  }

  private drawAnimatedCurtains(): { leftSpine: Vec2[]; rightSpine: Vec2[] } {
    const g = this.curtainClothGraphics;
    if (!g) {
      return { leftSpine: [], rightSpine: [] };
    }
    g.clear();

    // Draw Left Peach panel first, then Right Mint panel in front so overlapping billow reads cleanly
    const leftSpine = this.drawCurtainPanel(
      g,
      CURTAIN_LEFT_ANCHOR_X,
      CURTAIN_LEFT_MAX_REACH_PX,
      0,
      0xf5a984,
      0xfcd5be,
      0xe08d67,
    );
    const rightSpine = this.drawCurtainPanel(
      g,
      CURTAIN_RIGHT_ANCHOR_X,
      CURTAIN_RIGHT_MAX_REACH_PX,
      0.7,
      0x8fd6b0,
      0xc1eed5,
      0x68b88e,
    );

    return { leftSpine, rightSpine };
  }

  private drawCurtainWindStreaks(): void {
    const g = this.curtainWindGraphics;
    if (!g) {
      return;
    }
    g.clear();

    const { billow } = this.curtainWind;
    if (billow <= 0.12) {
      return;
    }

    const t = this.sceneElapsedSec;
    const spanX = 140 + billow * 270;
    const streakCount = billow > 0.65 ? 5 : 3;
    const speed = 1.2 + billow * 1.4;

    for (let i = 0; i < streakCount; i += 1) {
      const progress = (t * speed + i * (1 / streakCount)) % 1;
      const startX = CURTAIN_LEFT_ANCHOR_X + 10 + progress * Math.max(40, spanX - 46);
      const baseY =
        CURTAIN_ROD_Y +
        32 +
        ((i * 38) % 150) +
        Math.sin(t * 5.2 + i * 1.4) * 8;
      const len = (36 + billow * 28) * (0.7 + 0.3 * Math.sin(progress * Math.PI));
      const alpha = Math.sin(progress * Math.PI) * clamp(billow * 0.95, 0.18, 0.85);

      const midX = startX + len * 0.5;
      const midY = baseY - Math.sin(t * 7 + i) * 7;
      const endX = startX + len;
      const endY = baseY + Math.cos(t * 6 + i) * 6;

      g.lineStyle(5, 0x0284c7, alpha * 0.48);
      g.lineBetween(startX, baseY, midX, midY);
      g.lineBetween(midX, midY, endX, endY);

      g.lineStyle(2.5, i % 2 === 0 ? 0xffffff : 0xbae6fd, alpha);
      g.lineBetween(startX, baseY, midX, midY);
      g.lineBetween(midX, midY, endX, endY);

      if (i % 2 === 0) {
        g.lineStyle(2.2, 0xe0f2fe, alpha * 0.9);
        g.beginPath();
        g.arc(endX + 4, endY - 5, 5.5, 0.2, Math.PI * 1.45, false);
        g.strokePath();
      }
    }
  }

  private syncCurtainPhysicsBody(
    leftSpine: readonly Vec2[],
    rightSpine: readonly Vec2[],
  ): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const { billow } = this.curtainWind;

    if (billow < CURTAIN_COLLIDER_HIDE_BILLOW) {
      if (this.curtainColliderActive) {
        pw.destroyBody('window_curtain');
        this.curtainColliderActive = false;
        this.curtainColliderSize = null;
        this.curtainColliderBounds = null;
      }
      return;
    }

    if (
      billow < CURTAIN_COLLIDER_SHOW_BILLOW &&
      !this.curtainColliderActive
    ) {
      return;
    }

    if (leftSpine.length < CURTAIN_SEGMENT_COUNT || rightSpine.length < CURTAIN_SEGMENT_COUNT) {
      return;
    }

    // Live cloth mass extending rightward from the window into the playing field
    const midLeft = leftSpine[7];
    const midRight = rightSpine[7];
    const upperRight = rightSpine[3];
    const hemRight = rightSpine[CURTAIN_SEGMENT_COUNT - 1];
    const midUpperLeft = leftSpine[4];

    const cx = (midLeft.x + midRight.x) * 0.5 + 14;
    const cy = (midLeft.y + midRight.y) * 0.5;
    const tiltRad = Math.atan2(hemRight.y - upperRight.y, hemRight.x - upperRight.x);
    const bw = clamp(
      Math.hypot(hemRight.x - midUpperLeft.x, hemRight.y - midUpperLeft.y) * 0.7,
      105,
      280,
    );
    const bh = clamp(62 + billow * 42, 62, 108);

    const needsCreate =
      !this.curtainColliderActive ||
      !this.curtainColliderSize ||
      Math.abs(bw - this.curtainColliderSize.w) > 36 ||
      Math.abs(bh - this.curtainColliderSize.h) > 28;

    if (needsCreate) {
      pw.createStaticBox(
        { id: 'window_curtain', kind: 'wall', isStatic: true, tag: 'curtain' },
        cx,
        cy,
        bw,
        bh,
        {
          restitution: 0.45,
          friction: 0.2,
          categoryBits: COLLISION_CATEGORY.WALL,
          maskBits:
            COLLISION_CATEGORY.COMPANION |
            COLLISION_CATEGORY.PROP |
            COLLISION_CATEGORY.HAIRBALL |
            COLLISION_CATEGORY.SHRAPNEL,
        },
      );
      this.curtainColliderActive = true;
      this.curtainColliderSize = { w: bw, h: bh };
    }

    pw.setBodyPositionScreen('window_curtain', cx, cy, tiltRad);
    this.curtainColliderBounds = { x: cx, y: cy, width: bw, height: bh };
  }

  private updateCurtainAnimation(dt: number): void {
    if (this.preset.hasBlowingCurtains === false) {
      return;
    }
    const prevPhase = this.curtainWind.phase;
    this.curtainWind = stepCurtainWindState(this.curtainWind, dt);

    if (prevPhase === 'resting' && this.curtainWind.phase === 'blowing_out') {
      this.spawnFloatingText(460, 196, '💨 Breeze!', '#0284c7', 18);
    }

    const { leftSpine, rightSpine } = this.drawAnimatedCurtains();
    this.drawCurtainWindStreaks();
    this.syncCurtainPhysicsBody(leftSpine, rightSpine);
  }

  private handleCurtainContact(other: PhysicsBodyMeta): void {
    if (
      !this.curtainColliderActive ||
      !this.physicsWorld ||
      (other.kind !== 'companion' &&
        other.kind !== 'prop' &&
        other.kind !== 'shrapnel')
    ) {
      return;
    }

    const lastAt = this.lastCurtainBounceAtSec.get(other.id) ?? -10;
    if (this.sceneElapsedSec - lastAt < CURTAIN_BOUNCE_COOLDOWN_SEC) {
      return;
    }
    this.lastCurtainBounceAtSec.set(other.id, this.sceneElapsedSec);

    // Trigger visible traveling cloth impact ripple!
    this.curtainWind = { ...this.curtainWind, impactRipple: 1.0 };

    const vel = this.physicsWorld.getBodyVelocityScreen(other.id);
    if (vel) {
      this.physicsWorld.setBodyVelocityScreen(
        other.id,
        vel.x + CURTAIN_WIND_NUDGE_VX,
        vel.y,
      );
    }

    const pos = this.physicsWorld.getBodyTransformScreen(other.id);
    this.sfx.playBounce();
    this.spawnFloatingText(
      pos?.x ?? this.curtainColliderBounds?.x ?? CURTAIN_RIGHT_ANCHOR_X + 60,
      (pos?.y ?? this.curtainColliderBounds?.y ?? CURTAIN_ROD_Y + 90) - 24,
      '💨 Curtain Bounce!',
      '#0284c7',
      20,
    );
  }

  private createCeilingFanAndSwitch(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    // 1. Ceiling Fan static Box2D collider & Phaser container
    const fan = this.preset.ceilingFan;
    pw.createStaticBox(
      { id: 'ceiling_fan', kind: 'fan', isStatic: true, tag: 'ceiling_fan' },
      fan.x,
      fan.y,
      fan.width,
      fan.height,
      {
        friction: 0.2,
        restitution: 0.55,
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    const fanContainer = this.add
      .container(fan.x, fan.y)
      .setDepth(DEPTH_ENTITIES + 1);
    const fanAuraGraphics = this.add.graphics();
    const fanBladesGraphics = this.add.graphics();

    const fanChildren: Phaser.GameObjects.GameObject[] = [
      fanAuraGraphics,
      fanBladesGraphics,
    ];

    const fanLabelText = this.add
      .text(0, fan.height * 0.5 + 22, 'OFF', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#f8fafc',
        backgroundColor: '#475569',
        padding: { x: 6, y: 2 },
      })
      .setOrigin(0.5);
    fanChildren.push(fanLabelText);

    fanContainer.add(fanChildren);
    fanContainer.setSize(fan.width + 26, fan.height + 36);
    fanContainer.setInteractive({ useHandCursor: true });
    fanContainer.on('pointerup', () => {
      if (!this.didDragAim) {
        this.selectTarget('ceiling_fan');
      }
    });

    this.fanContainer = fanContainer;
    this.fanAuraGraphics = fanAuraGraphics;
    this.fanBladesGraphics = fanBladesGraphics;
    this.fanLabelText = fanLabelText;

    // 2. Wall Switch static Box2D collider & Phaser container
    const sw = this.preset.wallSwitch;
    pw.createStaticBox(
      { id: 'wall_switch', kind: 'switch', isStatic: true, tag: 'wall_switch' },
      sw.x,
      sw.y,
      sw.width,
      sw.height,
      {
        friction: 0.4,
        restitution: 0.35,
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    const switchContainer = this.add
      .container(sw.x, sw.y)
      .setDepth(DEPTH_ENTITIES + 1);
    const switchGraphics = this.add.graphics();
    const switchChildren: Phaser.GameObjects.GameObject[] = [];
    if (this.textures.exists('fixture_switch')) {
      const switchSprite = this.add
        .image(0, 0, 'fixture_switch')
        .setDisplaySize(sw.width + 10, sw.height + 10);
      switchChildren.push(switchSprite, switchGraphics);
    } else {
      switchChildren.push(switchGraphics);
    }

    switchContainer.add(switchChildren);
    switchContainer.setSize(sw.width + 20, sw.height + 24);
    switchContainer.setInteractive({ useHandCursor: true });
    switchContainer.on('pointerup', () => {
      if (!this.didDragAim) {
        this.selectTarget('wall_switch');
      }
    });

    this.switchContainer = switchContainer;
    this.switchGraphics = switchGraphics;

    this.redrawFanVisuals();
    this.redrawSwitchVisuals();
  }

  private updateFanAnimation(dt: number): void {
    if (!this.fanAuraGraphics) {
      return;
    }

    if (this.fanState === 'slow') {
      this.fanSpinAngle += FAN_SLOW_SPIN_RAD_PER_SEC * dt;
      this.redrawFanVisuals();
    } else if (this.fanState === 'fast') {
      this.fanSpinAngle += FAN_FAST_SPIN_RAD_PER_SEC * dt;
      this.redrawFanVisuals();
    }
  }

  private redrawFanVisuals(): void {
    const bladesG = this.fanBladesGraphics;
    const auraG = this.fanAuraGraphics;
    const label = this.fanLabelText;
    if (!auraG || !label) {
      return;
    }

    const fan = this.preset.ceilingFan;
    const halfW = fan.width * 0.5;
    const isSlow = this.fanState === 'slow';
    const isFast = this.fanState === 'fast';

    auraG.clear();
    bladesG?.clear();

    // Soft glow, elliptical orbital spin streaks & animated downward breeze lines when spinning
    if (isSlow || isFast) {
      const glowColor = isFast ? 0xfacc15 : 0x38bdf8;
      const windColor = isFast ? 0x22d3ee : 0x7dd3fc;
      const pulse = 0.2 + Math.sin(this.sceneElapsedSec * (isFast ? 14 : 6)) * 0.06;
      auraG.fillStyle(glowColor, pulse);
      auraG.fillEllipse(0, 4, fan.width + 38, fan.height + 26);

      // Hand-drawn elliptical spin motion trails orbiting the blade tips
      const arcRx = halfW + 6;
      const arcRy = 18;
      const arcCount = isFast ? 3 : 2;
      for (let k = 0; k < arcCount; k += 1) {
        const baseA = this.fanSpinAngle + k * ((Math.PI * 2) / arcCount);
        const sweep = isFast ? 1.15 : 0.72;
        const steps = 10;
        auraG.lineStyle(isFast ? 3.5 : 2.5, isFast ? 0xfef08a : 0xbae6fd, isFast ? 0.85 : 0.65);
        auraG.beginPath();
        for (let s = 0; s <= steps; s += 1) {
          const a = baseA - (s / steps) * sweep;
          const ax = Math.cos(a) * arcRx;
          const ay = 4 + Math.sin(a) * arcRy;
          if (s === 0) {
            auraG.moveTo(ax, ay);
          } else {
            auraG.lineTo(ax, ay);
          }
        }
        auraG.strokePath();
      }

      const streakCount = isFast ? 5 : 3;
      auraG.lineStyle(isFast ? 3.5 : 2.5, windColor, isFast ? 0.85 : 0.6);
      for (let i = 0; i < streakCount; i += 1) {
        const sx =
          -halfW * 0.68 + (i / Math.max(1, streakCount - 1)) * (halfW * 1.36);
        const phase = (this.sceneElapsedSec * (isFast ? 5.5 : 2.5) + i * 0.37) % 1;
        const sy = fan.height * 0.5 + 8 + phase * (isFast ? 38 : 24);
        const len = isFast ? 18 : 11;
        auraG.lineBetween(sx, sy, sx + (isFast ? 4 : 2), sy + len);
      }
    }

    if (bladesG) {
      // Stationary Sharpie-marker ceiling canopy & downrod (up to ceiling y = 0)
      const rodTopY = -fan.y + 4;
      bladesG.fillStyle(0x94a3b8, 1);
      bladesG.lineStyle(3.5, 0x111827, 1);
      // Ceiling mount plate
      bladesG.fillRoundedRect(-20, rodTopY, 40, 14, 5);
      bladesG.strokeRoundedRect(-20, rodTopY, 40, 14, 5);
      // Vertical downrod
      bladesG.fillRect(-5, rodTopY + 12, 10, Math.max(12, fan.y - 28));
      bladesG.strokeRect(-5, rodTopY + 12, 10, Math.max(12, fan.y - 28));

      // Compute all 4 blades in true 3D side-view perspective around the motor hub
      const bladeRadiusX = halfW + 8;
      const bladeRadiusY = 15;
      const hubY = 4;
      const bladeSpecs: Array<{
        angle: number;
        cosA: number;
        sinA: number;
      }> = [];
      for (let i = 0; i < 4; i += 1) {
        const angle = this.fanSpinAngle + i * (Math.PI * 0.5);
        bladeSpecs.push({
          angle,
          cosA: Math.cos(angle),
          sinA: Math.sin(angle),
        });
      }

      const drawBlade = (cosA: number, sinA: number): void => {
        // Depth scale: blades sweeping in front (sinA > 0) look slightly closer & brighter
        const depth = 0.5 + 0.5 * sinA; // 0 (back) .. 1 (front)
        const innerR = 13;
        const outerR = bladeRadiusX;
        const ix = cosA * innerR;
        const iy = hubY + sinA * 4;
        const tx = cosA * outerR;
        const ty = hubY + sinA * bladeRadiusY;

        // Blade apparent thickness widens when sweeping across front/back face-on
        const baseHalfH = 5.5 + depth * 2.5;
        const tipHalfH = 8.5 + depth * 3.5;
        const dirX = cosA >= 0 ? 1 : -1;
        const perpX = -sinA * 0.16;
        const fillHex =
          depth > 0.62 ? 0xd0925c : depth > 0.35 ? 0xb57743 : 0x8d572c;

        // Tapered rounded paddle quad
        const p1x = ix + perpX * baseHalfH;
        const p1y = iy - baseHalfH;
        const p2x = tx - dirX * 5 + perpX * tipHalfH;
        const p2y = ty - tipHalfH;
        const p3x = tx + dirX * 3;
        const p3y = ty;
        const p4x = tx - dirX * 5 - perpX * tipHalfH;
        const p4y = ty + tipHalfH;
        const p5x = ix - perpX * baseHalfH;
        const p5y = iy + baseHalfH;

        bladesG.fillStyle(fillHex, 1);
        bladesG.beginPath();
        bladesG.moveTo(p1x, p1y);
        bladesG.lineTo(p2x, p2y);
        bladesG.lineTo(p3x, p3y);
        bladesG.lineTo(p4x, p4y);
        bladesG.lineTo(p5x, p5y);
        bladesG.closePath();
        bladesG.fillPath();

        // Subtle marker wood-grain line down the center of each blade
        bladesG.lineStyle(1.8, 0x5c3416, 0.55);
        bladesG.lineBetween(ix, iy, tx - dirX * 8, ty);

        // Super-thick black Sharpie outline
        bladesG.lineStyle(3.2, 0x111827, 1);
        bladesG.beginPath();
        bladesG.moveTo(p1x, p1y);
        bladesG.lineTo(p2x, p2y);
        bladesG.lineTo(p3x, p3y);
        bladesG.lineTo(p4x, p4y);
        bladesG.lineTo(p5x, p5y);
        bladesG.closePath();
        bladesG.strokePath();
      };

      // 1. Draw back blades (sinA < 0) behind the motor hub
      const backBlades = bladeSpecs
        .filter((b) => b.sinA < 0)
        .sort((a, b) => a.sinA - b.sinA);
      for (const b of backBlades) {
        drawBlade(b.cosA, b.sinA);
      }

      // 2. Draw stationary metallic motor housing & bottom dome cap
      bladesG.fillStyle(0xcbd5e1, 1);
      bladesG.lineStyle(3.5, 0x111827, 1);
      bladesG.fillEllipse(0, hubY, 34, 22);
      bladesG.strokeEllipse(0, hubY, 34, 22);
      // Warm light-fixture / finial cap underneath motor
      bladesG.fillStyle(isFast ? 0xfde047 : isSlow ? 0xbae6fd : 0xfef3c7, 1);
      bladesG.fillCircle(0, hubY + 10, 8.5);
      bladesG.strokeCircle(0, hubY + 10, 8.5);

      // 3. Draw front blades (sinA >= 0) sweeping cleanly IN FRONT of the motor hub!
      const frontBlades = bladeSpecs
        .filter((b) => b.sinA >= 0)
        .sort((a, b) => a.sinA - b.sinA);
      for (const b of frontBlades) {
        drawBlade(b.cosA, b.sinA);
      }
    }

    const slowMult = getFanSpeedMultiplier(
      'slow',
      this.tuning.fanSlowMultiplier,
      this.tuning.fanFastMultiplier,
    );
    const fastMult = getFanSpeedMultiplier(
      'fast',
      this.tuning.fanSlowMultiplier,
      this.tuning.fanFastMultiplier,
    );
    const fmt = (m: number) => (Number.isInteger(m) ? `${m}×` : `${m.toFixed(1)}×`);

    if (isFast) {
      label.setText(fmt(fastMult));
      label.setStyle({ backgroundColor: '#d97706', color: '#ffffff' });
    } else if (isSlow) {
      label.setText(fmt(slowMult));
      label.setStyle({ backgroundColor: '#0284c7', color: '#ffffff' });
    } else {
      label.setText('OFF');
      label.setStyle({ backgroundColor: '#475569', color: '#f8fafc' });
    }
  }

  private redrawSwitchVisuals(): void {
    const g = this.switchGraphics;
    if (!g) {
      return;
    }

    const sw = this.preset.wallSwitch;
    const hw = sw.width * 0.5;
    const hh = sw.height * 0.5;
    const isSlow = this.fanState === 'slow';
    const isFast = this.fanState === 'fast';

    g.clear();

    const ledColor = isFast ? 0xf59e0b : isSlow ? 0x06b6d4 : 0x94a3b8;
    if (this.textures.exists('fixture_switch')) {
      // Crisp glowing state indicator dot on top of the hand-drawn wall switch
      const dotY = -hh - 6;
      if (isSlow || isFast) {
        g.fillStyle(ledColor, 0.38);
        g.fillCircle(0, dotY, 10);
      }
      g.fillStyle(ledColor, 1);
      g.lineStyle(2.5, 0x111827, 1);
      g.fillCircle(0, dotY, 5.5);
      g.strokeCircle(0, dotY, 5.5);
      return;
    }

    // Fallback switch plate if texture is unavailable
    g.fillStyle(0xf8fafc, 1);
    g.lineStyle(3, 0x334155, 1);
    g.fillRoundedRect(-hw, -hh, sw.width, sw.height, 8);
    g.strokeRoundedRect(-hw, -hh, sw.width, sw.height, 8);
    g.fillStyle(ledColor, 1);
    g.fillCircle(0, -hh + 11, 4.5);
  }

  private createLitterBox(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const box = this.preset.litterBox;
    pw.createStaticBox(
      { id: 'litter_box', kind: 'litter_box', isStatic: true, tag: 'litter_box' },
      box.x,
      box.y,
      box.width,
      box.height,
      {
        friction: 0.9,
        restitution: 0.12,
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    const container = this.add
      .container(box.x, box.y)
      .setDepth(DEPTH_ENTITIES + 1);

    const stinkG = this.add.graphics();
    const children: Phaser.GameObjects.GameObject[] = [stinkG];

    if (this.textures.exists('fixture_litter_box')) {
      const sprite = this.add.image(0, 0, 'fixture_litter_box');
      this.scaleImageToWidth(sprite, box.width + 18);
      // Anchor neatly on the floor line
      const bottomOffset = box.height * 0.5 - sprite.displayHeight * 0.5;
      sprite.setY(bottomOffset);
      children.push(sprite);
    } else {
      const trayG = this.add.graphics();
      const hw = box.width * 0.5;
      const hh = box.height * 0.5;
      trayG.fillStyle(0xd6c7a1, 1);
      trayG.fillRoundedRect(-hw, -hh, box.width, box.height, 6);
      trayG.lineStyle(3, 0x1e293b, 1);
      trayG.strokeRoundedRect(-hw, -hh, box.width, box.height, 6);
      children.push(trayG);
    }

    container.add(children);
    container.setSize(box.width + 18, box.height + 24);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerup', () => {
      if (!this.didDragAim) {
        this.selectTarget('litter_box');
      }
    });

    this.litterBoxContainer = container;
    this.litterBoxStinkGraphics = stinkG;
    this.updateLitterBoxStinkVisuals();
  }

  private updateLitterBoxStinkVisuals(): void {
    const g = this.litterBoxStinkGraphics;
    if (!g) {
      return;
    }
    const hh = this.preset.litterBox.height * 0.5;
    g.clear();
    g.lineStyle(2.5, 0x84cc16, 0.72);
    const t = this.sceneElapsedSec * 3.2;
    for (const baseX of [-24, 0, 24]) {
      const rise = ((t + (baseX + 30) * 0.04) % 1) * 10;
      const startY = -hh - 4 - rise;
      const w1 = Math.sin(t + baseX) * 5;
      const w2 = Math.cos(t + baseX) * 5;
      g.lineBetween(baseX, startY, baseX + w1, startY - 9);
      g.lineBetween(baseX + w1, startY - 9, baseX - w2, startY - 18);
    }
  }

  private createHpBar(width: number, yOffset: number): HpBarVisual {
    const height = 9;
    const container = this.add.container(0, yOffset);
    const bg = this.add.graphics();
    const fill = this.add.graphics();
    container.add([bg, fill]);

    bg.fillStyle(0x0f172a, 0.78);
    bg.fillRoundedRect(-width * 0.5 - 2, -height * 0.5 - 2, width + 4, height + 4, 5);

    const bar: HpBarVisual = { container, bg, fill, width, height };
    this.updateHpBar(bar, 1, 1, 0x22c55e);
    return bar;
  }

  private updateHpBar(
    bar: HpBarVisual,
    hp: number,
    maxHp: number,
    _colorHex?: number,
  ): void {
    const ratio = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 0;
    const fillColor = getHealthBarColor(hp, maxHp).hex;
    bar.fill.clear();
    if (ratio > 0) {
      bar.fill.fillStyle(fillColor, 1);
      bar.fill.fillRoundedRect(
        -bar.width * 0.5,
        -bar.height * 0.5,
        Math.max(4, bar.width * ratio),
        bar.height,
        4,
      );
    }
  }

  private createGiraffe(): void {
    const { x, y } = this.preset.giraffePos;
    this.physicsWorld?.createStaticBox(
      { id: 'giraffe', kind: 'giraffe', isStatic: true },
      x,
      y,
      78,
      144,
      {
        friction: 0.6,
        restitution: 0.1,
        categoryBits: COLLISION_CATEGORY.GIRAFFE,
        maskBits: COLLISION_MASK.GIRAFFE,
      },
    );

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES);
    const children: Phaser.GameObjects.GameObject[] = [];
    let sprite: Phaser.GameObjects.Image | null = null;

    if (this.textures.exists('giraffe')) {
      sprite = this.add.image(0, 0, 'giraffe').setOrigin(0.5, 0.5);
      this.scaleImageToHeight(sprite, GIRAFFE_DISPLAY_HEIGHT_PX);
      this.giraffeBaseScaleX = sprite.scaleX;
      this.giraffeBaseScaleY = sprite.scaleY;
      children.push(sprite);
    } else {
      const g = this.add.graphics();
      g.fillStyle(0xfbbf24, 1);
      g.fillRoundedRect(-36, -66, 72, 134, 22);
      g.lineStyle(4, 0xb45309, 1);
      g.strokeRoundedRect(-36, -66, 72, 134, 22);
      children.push(g);
    }

    const hpBar = this.createHpBar(78, -90);
    children.push(hpBar.container);
    container.add(children);

    this.giraffeContainer = container;
    this.giraffeSprite = sprite;
    this.giraffePose = 'idle';
    this.giraffePoseTimer = 0;
    this.giraffeHpBar = hpBar;
    this.updateGiraffeHpBar();
  }

  private setGiraffePose(pose: GiraffePose): void {
    this.giraffePose = pose;
    if (pose !== 'idle') {
      this.cancelIdleFidget('giraffe', false);
    }
    if (!this.giraffeSprite) {
      return;
    }
    const key =
      pose === 'kick'
        ? this.giraffeBlind
          ? 'giraffe_kick_blind'
          : 'giraffe_kick'
        : pose === 'hammer'
          ? this.giraffeBlind
            ? 'giraffe_hammer_blind'
            : 'giraffe_hammer'
          : this.giraffeBlind
            ? 'giraffe_blind'
            : 'giraffe';
    if (this.textures.exists(key)) {
      this.giraffeSprite.setTexture(key);
      this.scaleImageToHeight(this.giraffeSprite, GIRAFFE_DISPLAY_HEIGHT_PX);
      this.giraffeBaseScaleX = this.giraffeSprite.scaleX;
      this.giraffeBaseScaleY = this.giraffeSprite.scaleY;
    }
    this.giraffeSprite.setRotation(0);
    this.giraffeSprite.setPosition(0, 0);
    if (pose === 'idle') {
      this.giraffeSprite.setFlipX(false);
      this.giraffeSprite.setScale(this.giraffeBaseScaleX, this.giraffeBaseScaleY);
      if (this.giraffeContainer) {
        this.giraffeContainer.setPosition(
          this.preset.giraffePos.x,
          this.preset.giraffePos.y,
        );
        this.giraffeContainer.setRotation(0);
      }
    }
  }

  private createDrClaw(): void {
    const { x, y } = this.preset.drClawPos;
    const isOdie = this.isOdieBoss();
    const isPinkOogi = this.isPinkOogiBoss();
    const width = isPinkOogi ? 128 : isOdie ? 110 : 94;
    const height = isPinkOogi ? 216 : isOdie ? 154 : 128;

    this.physicsWorld?.createStaticBox(
      { id: 'dr_claw', kind: 'boss', isStatic: true },
      x,
      y,
      width,
      height,
      {
        friction: 0.5,
        restitution: 0.25,
        categoryBits: COLLISION_CATEGORY.BOSS,
        maskBits: COLLISION_MASK.BOSS,
      },
    );

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES);
    const children: Phaser.GameObjects.GameObject[] = [];
    let sprite: Phaser.GameObjects.Image | null = null;

    const bossKey = isPinkOogi ? 'pink_oogi' : isOdie ? 'odie' : 'dr_claw';
    const bossDisplayH = isPinkOogi
      ? PINK_OOGI_DISPLAY_HEIGHT_PX
      : isOdie
        ? ODIE_DISPLAY_HEIGHT_PX
        : DR_CLAW_DISPLAY_HEIGHT_PX;

    if (this.textures.exists(bossKey)) {
      sprite = this.add.image(0, 0, bossKey).setOrigin(0.5, 0.5);
      this.scaleImageToHeight(sprite, bossDisplayH);
      this.drClawBaseScaleX = sprite.scaleX;
      this.drClawBaseScaleY = sprite.scaleY;
      children.push(sprite);
    } else {
      const g = this.add.graphics();
      g.fillStyle(isPinkOogi ? 0xec4899 : isOdie ? 0xb45309 : 0x7c3aed, 1);
      g.fillRoundedRect(-width * 0.5, -height * 0.5, width, height, 24);
      g.lineStyle(4, isPinkOogi ? 0x831843 : isOdie ? 0x451a03 : 0x3b0764, 1);
      g.strokeRoundedRect(-width * 0.5, -height * 0.5, width, height, 24);
      children.push(g);
    }

    const hpBarY = isPinkOogi ? -144 : isOdie ? -104 : -88;
    const hpBar = this.createHpBar(isPinkOogi ? 124 : isOdie ? 110 : 96, hpBarY);
    const stunBadge = this.add
      .text(0, hpBarY - 20, '⚡ STUNNED!', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#713f12',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setVisible(this.drClawStunnedTurns > 0);

    children.push(hpBar.container, stunBadge);
    container.add(children);
    container.setSize(width + 20, height + 20);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerup', () => {
      if (!this.didDragAim) {
        this.selectTarget('dr_claw');
      }
    });

    this.drClawContainer = container;
    this.drClawSprite = sprite;
    this.drClawPose = 'idle';
    this.odiePose = 'idle';
    this.pinkOogiPose = 'idle';
    this.drClawPoseTimer = 0;
    this.drClawHpBar = hpBar;
    this.drClawStunBadge = stunBadge;
    this.updateDrClawHpBar();

    if (isOdie) {
      this.updateOdieKitchenMat();
      this.odieShakeFxGraphics = this.add
        .graphics()
        .setDepth(DEPTH_EFFECTS_FRONT + 2);
    }
  }

  private updateOdieKitchenMat(): void {
    this.odieMatSprite?.destroy();
    this.odieMatSprite = null;
    this.odieMatFallback?.destroy();
    this.odieMatFallback = null;

    if (!this.isOdieBoss()) {
      return;
    }

    const odiePos = this.preset.drClawPos;
    const matLeftX = clamp(
      odiePos.x - this.tuning.odieShakeRadiusPx,
      420,
      odiePos.x - 100,
    );
    const matRightX = Math.min(WORLD_WIDTH - 32, odiePos.x + 36);
    const matWidth = Math.max(140, matRightX - matLeftX);
    const matCenterX = (matLeftX + matRightX) * 0.5;
    const matY = FLOOR_Y - 6;

    if (this.textures.exists('fixture_kitchen_mat')) {
      this.odieMatSprite = this.add
        .image(matCenterX, matY, 'fixture_kitchen_mat')
        .setOrigin(0.5, 0.5)
        .setDisplaySize(matWidth, 62)
        .setDepth(DEPTH_BG + 2);
    } else {
      const g = this.add.graphics().setDepth(DEPTH_BG + 2);
      g.fillStyle(0xfdba74, 0.92);
      g.fillRoundedRect(matLeftX, matY - 20, matWidth, 40, 10);
      g.lineStyle(4, 0x111827, 1);
      g.strokeRoundedRect(matLeftX, matY - 20, matWidth, 40, 10);
      this.odieMatFallback = g;
    }
  }

  private setOdiePose(pose: OdiePose): void {
    this.odiePose = pose;
    if (pose !== 'idle') {
      this.cancelIdleFidget('boss', false);
    }
    if (!this.drClawSprite || !this.isOdieBoss()) {
      return;
    }
    const key =
      pose === 'bark'
        ? 'odie_bark'
        : pose === 'shake_stinky'
          ? 'odie_shake_stinky'
          : pose === 'shake_pinky'
            ? 'odie_shake_pinky'
            : pose === 'shake_livliv'
              ? 'odie_shake_livliv'
              : 'odie';
    if (this.textures.exists(key)) {
      this.drClawSprite.setTexture(key);
      this.scaleImageToHeight(this.drClawSprite, ODIE_DISPLAY_HEIGHT_PX);
      this.drClawBaseScaleX = this.drClawSprite.scaleX;
      this.drClawBaseScaleY = this.drClawSprite.scaleY;
    }
    this.drClawSprite.setPosition(0, 0);
    if (pose === 'idle') {
      this.drClawSprite.setFlipX(false);
      this.drClawSprite.setRotation(0);
      this.drClawSprite.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(
          this.preset.drClawPos.x,
          this.preset.drClawPos.y,
        );
        this.drClawContainer.setRotation(0);
      }
    }
  }

  private setPinkOogiPose(pose: PinkOogiPose): void {
    this.pinkOogiPose = pose;
    if (pose !== 'idle' && pose !== 'cobra') {
      this.cancelIdleFidget('boss', false);
    }
    if (!this.drClawSprite || !this.isPinkOogiBoss()) {
      return;
    }
    const key =
      pose === 'cobra'
        ? 'pink_oogi_idle_cobra'
        : pose === 'pincushion'
          ? 'pink_oogi_pincushion'
          : pose === 'eye_surgery'
            ? 'pink_oogi_eye_surgery'
            : pose === 'belly_air'
              ? 'pink_oogi_belly_air'
              : pose === 'belly_splat'
                ? 'pink_oogi_belly_splat'
                : pose === 'inchworm'
                  ? 'pink_oogi_inchworm'
                  : 'pink_oogi';
    const targetH =
      pose === 'belly_splat'
        ? 112
        : pose === 'inchworm'
          ? 148
          : pose === 'belly_air'
            ? 190
            : PINK_OOGI_DISPLAY_HEIGHT_PX;
    if (this.textures.exists(key)) {
      this.drClawSprite.setTexture(key);
      this.scaleImageToHeight(this.drClawSprite, targetH);
      this.drClawBaseScaleX = this.drClawSprite.scaleX;
      this.drClawBaseScaleY = this.drClawSprite.scaleY;
    }
    this.drClawSprite.setPosition(0, 0);
    if (pose === 'idle') {
      this.drClawSprite.setFlipX(false);
      this.drClawSprite.setRotation(0);
      this.drClawSprite.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(
          this.preset.drClawPos.x,
          this.preset.drClawPos.y,
        );
        this.drClawContainer.setRotation(0);
      }
    }
  }

  private setDrClawPose(pose: DrClawPose): void {
    if (this.isPinkOogiBoss()) {
      if (pose === 'idle') {
        this.setPinkOogiPose('idle');
      }
      return;
    }
    if (this.isOdieBoss()) {
      if (pose === 'idle') {
        this.setOdiePose('idle');
      }
      return;
    }
    this.drClawPose = pose;
    if (pose !== 'idle') {
      this.cancelIdleFidget('boss', false);
    }
    if (!this.drClawSprite) {
      return;
    }
    const key =
      pose === 'cough'
        ? 'dr_claw_cough'
        : pose === 'spit'
          ? 'dr_claw_spit'
          : 'dr_claw';
    if (this.textures.exists(key)) {
      this.drClawSprite.setTexture(key);
      this.scaleImageToHeight(this.drClawSprite, DR_CLAW_DISPLAY_HEIGHT_PX);
      this.drClawBaseScaleX = this.drClawSprite.scaleX;
      this.drClawBaseScaleY = this.drClawSprite.scaleY;
    }
    this.drClawSprite.setRotation(0);
    this.drClawSprite.setPosition(0, 0);
    if (pose === 'idle') {
      this.drClawSprite.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(
          this.preset.drClawPos.x,
          this.preset.drClawPos.y,
        );
        this.drClawContainer.setRotation(0);
      }
    }
  }

  private setLivLivPose(pose: LivLivPose): void {
    this.livLivPose = pose;
    if (pose !== 'idle') {
      this.cancelIdleFidget('livliv', false);
    }
    const livliv = this.companions.get('livliv');
    if (!livliv || !livliv.sprite) {
      return;
    }
    const key =
      pose === 'blowout'
        ? this.livLivBlind
          ? 'livliv_blowout_blind'
          : 'livliv_blowout'
        : pose === 'diaper_pull'
          ? this.livLivBlind
            ? 'livliv_diaper_pull_blind'
            : 'livliv_diaper_pull'
          : pose === 'throw'
            ? this.livLivBlind
              ? 'livliv_throw_blind'
              : 'livliv_throw'
            : this.livLivBlind
              ? 'livliv_blind'
              : 'livliv';
    const targetH =
      pose === 'idle'
        ? LIVLIV_DISPLAY_HEIGHT_PX
        : LIVLIV_ACTION_DISPLAY_HEIGHT_PX;
    if (this.textures.exists(key)) {
      livliv.sprite.setTexture(key);
      this.scaleImageToHeight(livliv.sprite, targetH);
      livliv.baseSpriteScaleX = livliv.sprite.scaleX;
      livliv.baseSpriteScaleY = livliv.sprite.scaleY;
    }
    livliv.sprite.setRotation(0);
    livliv.sprite.setPosition(0, 0);
    if (pose === 'idle') {
      livliv.sprite.setFlipX(false);
      livliv.sprite.setScale(livliv.baseSpriteScaleX, livliv.baseSpriteScaleY);
      livliv.container.setPosition(livliv.restPos.x, livliv.restPos.y);
      livliv.container.setRotation(0);
    }
  }

  private updateLivLivStinkWaves(): void {
    const g = this.livLivStinkWavesGraphics;
    const badge = this.livLivReadyBadge;
    const livliv = this.companions.get('livliv');
    if (!g || !badge || !livliv) {
      return;
    }

    g.clear();
    const diaperReady = this.isLivLivDiaperReady();
    const blowoutReady = this.isLivLivBlowoutReady();
    const ready =
      (diaperReady || blowoutReady) &&
      !livliv.sittingOut &&
      this.activeLaunchAnim?.compId !== 'livliv' &&
      !this.activeBlowoutAnim;

    badge.setVisible(ready);
    if (!ready) {
      return;
    }
    badge.setText(
      blowoutReady && this.getResolvedLivLivAttackMode() === 'blowout'
        ? '💥 BLOWOUT!'
        : '💨 READY!',
    );

    const t = this.sceneElapsedSec;
    const pulse = 1 + Math.sin(t * 6.2) * 0.08;
    badge.setScale(pulse);

    // 3 rising wavy lime-green/chartreuse Sharpie stink waves wafting upward from Liv Liv
    const baseOffsets = [-22, 0, 22];
    for (const [idx, bx] of baseOffsets.entries()) {
      const cycle = (t * 1.35 + idx * 0.34) % 1;
      const startY = 8 - cycle * 44;
      const alpha = Math.sin(cycle * Math.PI) * 0.92;
      const w1 = Math.sin(t * 5.5 + idx * 2.1) * 7;
      const w2 = Math.cos(t * 5.2 + idx * 1.7) * 7;

      // Dark Sharpie edge + bright lime-green marker wave
      g.lineStyle(5, 0x111827, alpha * 0.55);
      g.lineBetween(bx, startY, bx + w1, startY - 14);
      g.lineBetween(bx + w1, startY - 14, bx - w2, startY - 28);

      g.lineStyle(3, idx === 1 ? 0xbef264 : 0x84cc16, alpha);
      g.lineBetween(bx, startY, bx + w1, startY - 14);
      g.lineBetween(bx + w1, startY - 14, bx - w2, startY - 28);
    }
  }

  private updatePoseTimers(dt: number): void {
    if (this.giraffePoseTimer > 0 && !this.activeLaunchAnim) {
      this.giraffePoseTimer = Math.max(0, this.giraffePoseTimer - dt);
      if (this.giraffeContainer) {
        const settleT = clamp(1 - this.giraffePoseTimer / 0.16, 0, 1);
        if (this.giraffePoseTimer < 0.16) {
          this.giraffeContainer.x = Phaser.Math.Linear(
            this.giraffeContainer.x,
            this.preset.giraffePos.x,
            settleT * 0.45,
          );
          this.giraffeContainer.rotation = Phaser.Math.Linear(
            this.giraffeContainer.rotation,
            0,
            settleT * 0.45,
          );
        }
      }
      if (this.giraffePoseTimer <= 0 && this.giraffePose !== 'idle') {
        this.setGiraffePose('idle');
      }
    }

    if (
      this.drClawPoseTimer > 0 &&
      !this.hairballPendingFire &&
      !this.odieBarkPendingFire &&
      !this.activeOdieShake &&
      !this.oogiEyeWindupPending &&
      !this.activePinkOogiBellyFlop
    ) {
      this.drClawPoseTimer = Math.max(0, this.drClawPoseTimer - dt);
      if (this.drClawContainer && this.drClawPoseTimer < 0.16) {
        const settleT = clamp(1 - this.drClawPoseTimer / 0.16, 0, 1);
        this.drClawContainer.x = Phaser.Math.Linear(
          this.drClawContainer.x,
          this.preset.drClawPos.x,
          settleT * 0.45,
        );
      }
      if (this.drClawPoseTimer <= 0) {
        if (this.isPinkOogiBoss() && this.pinkOogiPose !== 'idle') {
          this.setPinkOogiPose('idle');
        } else if (this.isOdieBoss() && this.odiePose !== 'idle') {
          this.setOdiePose('idle');
        } else if (!this.isOdieBoss() && !this.isPinkOogiBoss() && this.drClawPose !== 'idle') {
          this.setDrClawPose('idle');
        }
      }
    }

    if (
      this.livLivPoseTimer > 0 &&
      this.activeLaunchAnim?.compId !== 'livliv' &&
      !this.activeBlowoutAnim
    ) {
      this.livLivPoseTimer = Math.max(0, this.livLivPoseTimer - dt);
      if (this.livLivPoseTimer <= 0 && this.livLivPose !== 'idle') {
        this.setLivLivPose('idle');
      }
    }
  }

  private createCompanions(
    preserved: Record<
      CompanionId,
      { hp: number; sittingOut: boolean; poisonTurnsLeft: number }
    >,
  ): void {
    const restPositions: Record<CompanionId, Vec2> = {
      stinky: {
        x: Math.max(58, this.preset.giraffePos.x - 62),
        y: FLOOR_Y - this.tuning.stinky.heightPx * 0.5 - 4,
      },
      pinky: {
        x: this.preset.giraffePos.x + 68,
        y: FLOOR_Y - 32,
      },
      livliv: {
        x: this.preset.giraffePos.x + 124,
        y: FLOOR_Y - 46,
      },
    };

    const spawnIds: CompanionId[] = this.isLivLivCurrentlyUnlocked()
      ? ['stinky', 'pinky', 'livliv']
      : ['stinky', 'pinky'];

    for (const id of spawnIds) {
      const cfg = this.getCompanionConfig(id);
      const restPos = restPositions[id];
      const state = preserved[id];

      const container = this.add
        .container(restPos.x, restPos.y)
        .setDepth(DEPTH_ENTITIES + 2);
      const poisonGlow = this.add.graphics();
      let sprite: Phaser.GameObjects.Image | null = null;
      let bodyGraphics: Phaser.GameObjects.Graphics | null = null;

      const children: Phaser.GameObjects.GameObject[] = [poisonGlow];
      if (id === 'livliv') {
        this.livLivStinkWavesGraphics = this.add.graphics();
        children.push(this.livLivStinkWavesGraphics);
      }

      if (this.textures.exists(id)) {
        sprite = this.add.image(0, 0, id).setOrigin(0.5, 0.5);
        if (id === 'stinky') {
          sprite.setDisplaySize(104, 46);
        } else if (id === 'livliv') {
          this.scaleImageToHeight(sprite, LIVLIV_DISPLAY_HEIGHT_PX);
        } else {
          this.scaleImageToHeight(sprite, 64);
        }
        children.push(sprite);
      } else {
        bodyGraphics = this.add.graphics();
        this.drawCompanionShape(bodyGraphics, cfg, state.sittingOut);
        children.push(bodyGraphics);
      }

      const barOffsetY =
        id === 'livliv' ? -58 : id === 'pinky' ? -42 : -cfg.heightPx * 0.5 - 16;
      const hpBar = this.createHpBar(
        Math.max(48, cfg.widthPx * 0.72),
        barOffsetY,
      );
      const effectiveMaxHp = this.getEffectiveCompanionMaxHp(id);
      this.updateHpBar(hpBar, state.hp, effectiveMaxHp, cfg.colorHex);

      const statusTag = this.add
        .text(0, barOffsetY - 16, '💤', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#e2e8f0',
          stroke: '#0f172a',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setVisible(state.sittingOut);

      const poisonBadge = this.add
        .text(0, barOffsetY - 18, `🤢 Poison (${state.poisonTurnsLeft})`, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#ecfccb',
          backgroundColor: '#4d7c0f',
          padding: { x: 5, y: 1 },
        })
        .setOrigin(0.5)
        .setVisible(state.poisonTurnsLeft > 0 && !state.sittingOut);

      children.push(hpBar.container, statusTag, poisonBadge);

      if (id === 'livliv') {
        const readyBadge = this.add
          .text(0, barOffsetY - 20, '💨 READY!', {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ecfccb',
            backgroundColor: '#4d7c0f',
            padding: { x: 5, y: 2 },
          })
          .setOrigin(0.5)
          .setVisible(false);
        this.livLivReadyBadge = readyBadge;
        children.push(readyBadge);
      }

      container.add(children);
      container.setSize(
        Math.max(cfg.widthPx + 16, id === 'stinky' ? 104 : id === 'livliv' ? 76 : 64),
        Math.max(cfg.heightPx + 16, id === 'livliv' ? 96 : id === 'pinky' ? 66 : 50),
      );
      container.setInteractive({ useHandCursor: true });
      container.on('pointerup', () => {
        if (this.didDragAim) {
          return;
        }
        const runtime = this.companions.get(id);
        if (!runtime) {
          return;
        }
        if (runtime.activeOnField && this.canAdjustAim()) {
          this.selectTarget(id);
        } else if (this.phase === 'player_setup') {
          this.toggleCompanionInQueue(id);
        }
      });

      const runtime: CompanionRuntime = {
        id,
        hp: clamp(state.hp, 0, effectiveMaxHp),
        maxHp: effectiveMaxHp,
        sittingOut: state.sittingOut,
        poisonTurnsLeft: state.poisonTurnsLeft,
        poisonedThisTurn: false,
        activeOnField: false,
        hoppingBack: false,
        pausedForSwipe: false,
        flightSpinRadPerSec: 0,
        targetId: 'dr_claw',
        arcValue: DEFAULT_ARC_VALUE,
        powerValue: DEFAULT_POWER_VALUE,
        restPos,
        container,
        poisonGlow,
        sprite,
        baseSpriteScaleX: sprite?.scaleX ?? 1,
        baseSpriteScaleY: sprite?.scaleY ?? 1,
        bodyGraphics,
        hpBar,
        statusTag,
        poisonBadge,
        hopStart: { ...restPos },
        hopProgress: 0,
        lastBounceAtSec: -10,
        lastHitEnemyAtSec: new Map(),
      };

      this.companions.set(id, runtime);
      this.updateCompanionPoisonVisuals(runtime);
    }
  }

  private setCompanionVisualMode(
    comp: CompanionRuntime,
    mode: boolean | 'rest' | 'curl' | 'ball',
  ): void {
    if (!comp.sprite) {
      return;
    }
    const resolvedMode: 'rest' | 'curl' | 'ball' =
      typeof mode === 'boolean' ? (mode ? 'ball' : 'rest') : mode;

    if (comp.id === 'livliv') {
      const livKey = this.livLivBlind ? 'livliv_blind' : 'livliv';
      if (this.textures.exists(livKey)) {
        comp.sprite.setTexture(livKey);
        this.scaleImageToHeight(comp.sprite, LIVLIV_DISPLAY_HEIGHT_PX);
        comp.baseSpriteScaleX = comp.sprite.scaleX;
        comp.baseSpriteScaleY = comp.sprite.scaleY;
      }
      if (resolvedMode === 'rest') {
        comp.sprite.setRotation(0);
      }
      return;
    }

    if (comp.id === 'stinky') {
      if (this.textures.exists('stinky')) {
        comp.sprite.setTexture('stinky').setDisplaySize(104, 46);
        comp.baseSpriteScaleX = comp.sprite.scaleX;
        comp.baseSpriteScaleY = comp.sprite.scaleY;
      }
      if (resolvedMode === 'rest') {
        comp.sprite.setRotation(0);
      }
      return;
    }

    // Pinky swaps cleanly between sitting plush ('pinky'), curling ('pinky_curl'), and rolled ball ('pinky_ball')!
    if (resolvedMode === 'ball' && this.textures.exists('pinky_ball')) {
      comp.sprite.setTexture('pinky_ball').setDisplaySize(54, 54);
    } else if (resolvedMode === 'curl' && this.textures.exists('pinky_curl')) {
      comp.sprite.setTexture('pinky_curl');
      this.scaleImageToHeight(comp.sprite, PINKY_CURL_DISPLAY_HEIGHT_PX);
    } else if (this.textures.exists('pinky')) {
      comp.sprite.setTexture('pinky');
      this.scaleImageToHeight(comp.sprite, 64);
      comp.sprite.setRotation(0);
    }
    comp.baseSpriteScaleX = comp.sprite.scaleX;
    comp.baseSpriteScaleY = comp.sprite.scaleY;
  }

  private updateCompanionPoisonVisuals(comp: CompanionRuntime): void {
    const cfg = this.getCompanionConfig(comp.id);
    comp.poisonGlow.clear();
    comp.container.setAlpha(comp.sittingOut ? 0.55 : 1);
    comp.statusTag.setVisible(comp.sittingOut);

    if (comp.bodyGraphics) {
      this.drawCompanionShape(comp.bodyGraphics, cfg, comp.sittingOut);
    }

    if (comp.sittingOut) {
      comp.sprite?.setTint(0x94a3b8);
      comp.poisonBadge.setVisible(false);
      return;
    }

    if (comp.poisonTurnsLeft > 0) {
      const rx = cfg.widthPx * 0.5 + 8;
      const ry = cfg.heightPx * 0.5 + 8;
      comp.poisonGlow.fillStyle(0x84cc16, 0.28);
      comp.poisonGlow.fillEllipse(0, 0, rx * 2, ry * 2);
      comp.poisonGlow.lineStyle(3, 0xa855f7, 0.78);
      comp.poisonGlow.strokeEllipse(0, 0, rx * 2, ry * 2);
      comp.sprite?.setTint(0xbef264);
      comp.poisonBadge.setText(`🤢 Poison (${comp.poisonTurnsLeft})`);
      comp.poisonBadge.setVisible(true);
    } else {
      comp.sprite?.clearTint();
      comp.poisonBadge.setVisible(false);
    }
  }

  private drawCompanionShape(
    g: Phaser.GameObjects.Graphics,
    cfg: CompanionConfig,
    sittingOut: boolean,
  ): void {
    g.clear();
    const fill = sittingOut ? 0x94a3b8 : cfg.colorHex;
    const stroke = sittingOut ? 0x475569 : 0x0f172a;
    g.fillStyle(fill, 1);
    g.lineStyle(3, stroke, 1);

    if (cfg.shape === 'circle') {
      const r = cfg.widthPx * 0.5;
      g.fillCircle(0, 0, r);
      g.strokeCircle(0, 0, r);
    } else {
      g.fillRoundedRect(
        -cfg.widthPx * 0.5,
        -cfg.heightPx * 0.5,
        cfg.widthPx,
        cfg.heightPx,
        14,
      );
      g.strokeRoundedRect(
        -cfg.widthPx * 0.5,
        -cfg.heightPx * 0.5,
        cfg.widthPx,
        cfg.heightPx,
        14,
      );
    }
  }

  private getPropTextureKey(def: RoomPropDef): string {
    const isFamilyProp = this.isFamilyRoomTheme() || def.id.startsWith('family_');
    if (isFamilyProp) {
      switch (def.material) {
        case 'wood':
          return 'prop_family_boardgame';
        case 'pillow':
          return 'prop_family_pillow';
        case 'rubber':
          return 'prop_rubber';
        case 'heavy_box':
          return 'prop_family_basket';
        case 'plastic':
          return 'prop_family_marker_cup';
        case 'lamp':
          return 'prop_family_floor_lamp';
        case 'breakable':
          if (def.label.toLowerCase().includes('gift')) {
            return 'prop_gift_box';
          }
          return 'prop_family_snowman';
      }
    }

    const isKitchenProp = this.isKitchenTheme() || def.id.startsWith('kitchen_');
    if (isKitchenProp) {
      switch (def.material) {
        case 'wood':
          return 'prop_kitchen_cutting_board';
        case 'pillow':
          return 'prop_kitchen_oven_mitt';
        case 'rubber':
          return 'prop_kitchen_tennis_ball';
        case 'heavy_box':
          return 'prop_kitchen_stockpot';
        case 'plastic':
          return 'prop_kitchen_cereal';
        case 'lamp':
          return 'prop_kitchen_toaster';
        case 'breakable':
          if (def.powerUpDrop === 'heal' || def.id.includes('milk')) {
            return 'prop_kitchen_milk';
          }
          if (def.powerUpDrop === 'revive' || def.id.includes('cookie')) {
            return 'prop_kitchen_cookie_jar';
          }
          if (
            def.label.toLowerCase().includes('gift') ||
            def.label.toLowerCase().includes('treat')
          ) {
            return 'prop_gift_box';
          }
          return 'prop_kitchen_cookie_jar';
      }
    }

    switch (def.material) {
      case 'wood':
        return 'prop_wood';
      case 'pillow':
        return 'prop_pillow';
      case 'rubber':
        return 'prop_rubber';
      case 'heavy_box':
        return 'prop_heavy_box';
      case 'plastic':
        return 'prop_plastic';
      case 'lamp':
        return 'prop_lamp';
      case 'breakable':
        if (
          def.label.toLowerCase().includes('gift') ||
          (def.powerUpDrop !== undefined &&
            def.powerUpDrop !== 'revive' &&
            def.powerUpDrop !== 'heal')
        ) {
          return 'prop_gift_box';
        }
        if (def.powerUpDrop === 'heal') {
          return 'prop_heart_jar';
        }
        return 'prop_breakable';
    }
  }

  private scaleImageToHeight(
    img: Phaser.GameObjects.Image,
    targetHeight: number,
  ): void {
    const natW = Math.max(1, img.width);
    const natH = Math.max(1, img.height);
    img.setDisplaySize((targetHeight * natW) / natH, targetHeight);
  }

  private scaleImageToWidth(
    img: Phaser.GameObjects.Image,
    targetWidth: number,
  ): void {
    const natW = Math.max(1, img.width);
    const natH = Math.max(1, img.height);
    img.setDisplaySize(targetWidth, (targetWidth * natH) / natW);
  }

  private createRoomProps(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    for (const def of this.preset.props) {
      const mat = this.tuning.materials[def.material];
      const meta: PhysicsBodyMeta = {
        id: def.id,
        kind: 'prop',
        isStatic: false,
        tag: def.material,
      };
      const bodyOpts = {
        density: mat.density,
        friction: mat.friction,
        restitution: mat.restitution,
        linearDamping: mat.linearDamping,
        angularDamping: mat.angularDamping,
        isBullet: def.material === 'rubber',
        categoryBits: COLLISION_CATEGORY.PROP,
        maskBits: COLLISION_MASK.PROP,
      };

      if (mat.shape === 'circle') {
        pw.createDynamicCircle(meta, def.x, def.y, def.width * 0.5, bodyOpts);
      } else {
        pw.createDynamicBox(meta, def.x, def.y, def.width, def.height, bodyOpts);
      }

      const container = this.add
        .container(def.x, def.y)
        .setDepth(DEPTH_ENTITIES);
      const texKey = this.getPropTextureKey(def);

      if (this.textures.exists(texKey)) {
        const sprite = this.add.image(0, 0, texKey).setOrigin(0.5, 0.5);
        if (def.material === 'lamp' || def.material === 'breakable') {
          // Preserve neat hand-drawn proportions for Lamp, Piggy Bank, Heart Jar, Gift Box
          const natW = Math.max(1, sprite.width);
          const natH = Math.max(1, sprite.height);
          const fitScale = Math.min(
            (def.width + 10) / natW,
            (def.height + 10) / natH,
          );
          sprite.setDisplaySize(natW * fitScale, natH * fitScale);
        } else {
          sprite.setDisplaySize(def.width + 6, def.height + 6);
        }
        container.add(sprite);
      } else {
        const g = this.add.graphics();
        g.fillStyle(mat.colorHex, 1);
        g.lineStyle(3, mat.strokeHex, 1);
        if (mat.shape === 'circle') {
          const r = def.width * 0.5;
          g.fillCircle(0, 0, r);
          g.strokeCircle(0, 0, r);
        } else {
          g.fillRoundedRect(
            -def.width * 0.5,
            -def.height * 0.5,
            def.width,
            def.height,
            8,
          );
          g.strokeRoundedRect(
            -def.width * 0.5,
            -def.height * 0.5,
            def.width,
            def.height,
            8,
          );
        }
        container.add(g);
      }

      container.setSize(Math.max(36, def.width + 10), Math.max(36, def.height + 10));
      container.setInteractive({ useHandCursor: true });
      container.on('pointerup', () => {
        if (!this.didDragAim) {
          this.selectTarget(def.id);
        }
      });

      this.props.set(def.id, {
        def,
        material: mat,
        container,
        shattered: false,
        lastBounceAtSec: -10,
        lastHitEnemyAtSec: new Map(),
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Launch & Turn State Machine
  // ---------------------------------------------------------------------------

  private fireNextQueuedCompanion(): void {
    const id = this.pendingLaunchOrder[this.pendingLaunchIndex];
    this.pendingLaunchIndex += 1;

    if (!id) {
      this.enterSettlingPhase();
      return;
    }

    const comp = this.companions.get(id);
    if (!comp || comp.sittingOut) {
      this.advanceLaunchQueueState();
      return;
    }

    this.startCompanionLaunchAnimation(comp);
  }

  private startCompanionLaunchAnimation(comp: CompanionRuntime): void {
    const cfg = this.getCompanionConfig(comp.id);
    this.actionFxGraphics?.clear();
    this.giraffePoseTimer = 0;
    if (this.giraffeSprite) {
      this.giraffeSprite.setFlipX(false);
    }

    // If Liv Liv is firing her 5-turn Blowout special on her turn, execute Blowout directly!
    if (comp.id === 'livliv' && this.getResolvedLivLivAttackMode() === 'blowout') {
      this.beginLivLivBlowoutLaunch(comp);
      return;
    }

    this.activeLaunchAnim = {
      kind:
        comp.id === 'livliv'
          ? 'livliv_diaper'
          : comp.id === 'pinky'
            ? 'pinky_kick'
            : 'stinky_hammer',
      compId: comp.id,
      elapsed: 0,
      startPos: { x: comp.container.x, y: comp.container.y },
      released: false,
      kickTriggered: false,
      curled: false,
      balled: false,
      spinSwooshCount: 0,
      diaperPulled: false,
      diaperThrowTriggered: false,
    };

    this.statusIcon = cfg.icon;
    this.statusBanner =
      comp.id === 'livliv'
        ? 'Liv Liv pulling off a DIRTY DIAPER!'
        : comp.id === 'pinky'
          ? 'Pinky curling up for Giraffe Kick!'
          : 'Giraffe spinning Stinky Hammer Throw!';
    comp.hpBar.container.setVisible(false);

    this.cancelIdleFidget(comp.id, true);
    if (comp.id !== 'livliv') {
      this.cancelIdleFidget('giraffe', true);
    }

    if (comp.id === 'stinky') {
      this.setGiraffePose('hammer');
    } else if (comp.id === 'pinky') {
      this.setGiraffePose('idle');
    }
  }

  private updateCompanionLaunchAnimation(dt: number): void {
    const anim = this.activeLaunchAnim;
    if (!anim) {
      return;
    }

    const comp = this.companions.get(anim.compId);
    if (!comp || comp.sittingOut) {
      this.activeLaunchAnim = null;
      this.actionFxGraphics?.clear();
      this.setGiraffePose('idle');
      this.advanceLaunchQueueState();
      return;
    }

    anim.elapsed += dt;
    const t = anim.elapsed;
    const giraffePos = this.preset.giraffePos;
    const origin = this.getLaunchOrigin();

    if (anim.kind === 'livliv_diaper') {
      // Phase A (0.00s -> 0.95s): Expressive, hilarious Diaper Removal!
      if (t < LIVLIV_DIAPER_PULL_SEC) {
        if (!anim.diaperPulled) {
          anim.diaperPulled = true;
          anim.diaperPuffCount = 0;
          this.setLivLivPose('diaper_pull');
          this.sfx.playDiaperPull();
          this.spawnFloatingText(
            comp.restPos.x,
            comp.restPos.y - 74,
            '👶 DIAPER OFF!',
            '#0891b2',
            24,
          );
        }
        const puffStage = Math.floor(t / 0.31) + 1;
        if (puffStage > (anim.diaperPuffCount ?? 0) && puffStage <= 3) {
          anim.diaperPuffCount = puffStage;
          const offsetX = (puffStage - 2) * 14;
          const offsetY = -12 - puffStage * 10;
          this.spawnBurstRing(
            comp.restPos.x + 12 + offsetX,
            comp.restPos.y + offsetY,
            34 + puffStage * 8,
            0xbef264,
            0x65a30d,
          );
        }
        const wiggle = Math.sin(t * 14);
        comp.container.setPosition(
          comp.restPos.x,
          comp.restPos.y - Math.abs(wiggle) * 4,
        );
        comp.container.setRotation(wiggle * 0.13);
        return;
      }

      // Phase B1 (0.95s -> 1.18s): Brief anticipation lean-back before hurling!
      if (t < LIVLIV_DIAPER_THROW_SEC) {
        const leanP = clamp(
          (t - LIVLIV_DIAPER_PULL_SEC) /
            (LIVLIV_DIAPER_THROW_SEC - LIVLIV_DIAPER_PULL_SEC),
          0,
          1,
        );
        comp.container.setPosition(
          comp.restPos.x - leanP * 10,
          comp.restPos.y + leanP * 3,
        );
        comp.container.setRotation(-leanP * 0.16);
        return;
      }

      // Phase B2 (1.18s -> 1.32s): Snap into Artillery Throw & Hurl!
      if (!anim.diaperThrowTriggered) {
        anim.diaperThrowTriggered = true;
        this.setLivLivPose('throw');
        comp.container.setPosition(comp.restPos.x + 10, comp.restPos.y);
        comp.container.setRotation(0.08);
      }

      if (t >= LIVLIV_DIAPER_RELEASE_SEC) {
        this.launchDiaperProjectile(comp);
        this.triggerSlowMo(0.55, 0.24, 0.18);
        this.livLivDiaperCharge = 0;
        this.livLivPoseTimer = LIVLIV_DIAPER_THROW_HOLD_SEC;
        comp.hpBar.container.setVisible(true);
        this.activeLaunchAnim = null;
        this.advanceLaunchQueueState();
        this.emitSnapshot();
      }
      return;
    }

    if (anim.kind === 'pinky_kick') {
      const kickSpotX = giraffePos.x + 54;
      const kickSpotY = FLOOR_Y - 30;

      // Phase A (0.00s -> 0.22s): Hop & Curl into ball
      if (t < PINKY_KICK_PHASE_A_SEC) {
        const p = clamp(t / PINKY_KICK_PHASE_A_SEC, 0, 1);
        const hopX = Phaser.Math.Linear(anim.startPos.x, kickSpotX, p);
        const hopY =
          Phaser.Math.Linear(anim.startPos.y, kickSpotY, p) -
          Math.sin(p * Math.PI) * 52;
        comp.container.setPosition(hopX, hopY);

        if (t >= 0.06 && !anim.curled) {
          anim.curled = true;
          this.setCompanionVisualMode(comp, 'curl');
        }
        if (anim.curled) {
          const curlP = clamp((t - 0.06) / (PINKY_KICK_PHASE_A_SEC - 0.06), 0, 1);
          comp.container.setRotation(curlP * 2.4);
          if (comp.sprite) {
            const sq = Math.sin(curlP * Math.PI);
            comp.sprite.setScale(
              comp.baseSpriteScaleX * (1 - 0.1 * sq),
              comp.baseSpriteScaleY * (1 + 0.12 * sq),
            );
          }
        }
        if (this.giraffeContainer) {
          this.giraffeContainer.setPosition(giraffePos.x - 4 * p, giraffePos.y);
          this.giraffeContainer.setRotation(-0.14 * p);
        }
        return;
      }

      // Phase B (0.22s -> 0.44s): Tight Ball Ready spinning in front of Giraffe's foot
      if (t < PINKY_KICK_PHASE_B_SEC) {
        const p = clamp(
          (t - PINKY_KICK_PHASE_A_SEC) /
            (PINKY_KICK_PHASE_B_SEC - PINKY_KICK_PHASE_A_SEC),
          0,
          1,
        );
        if (!anim.balled) {
          anim.balled = true;
          this.setCompanionVisualMode(comp, 'ball');
          comp.container.setRotation(0);
        }
        const bouncePulse = Math.sin(p * Math.PI * 3);
        comp.container.setPosition(kickSpotX, kickSpotY - Math.abs(bouncePulse) * 4);
        if (comp.sprite) {
          comp.sprite.rotation += 16 * dt;
          comp.sprite.setScale(
            comp.baseSpriteScaleX * (1 + bouncePulse * 0.08),
            comp.baseSpriteScaleY * (1 - bouncePulse * 0.08),
          );
        }
        if (this.giraffeContainer) {
          this.giraffeContainer.setPosition(
            giraffePos.x - 4 - 4 * p,
            giraffePos.y,
          );
          this.giraffeContainer.setRotation(Phaser.Math.Linear(-0.14, -0.2, p));
        }
        return;
      }

      // Phase C (0.44s -> 0.48s release): THE SOCCER KICK!
      if (!anim.kickTriggered) {
        anim.kickTriggered = true;
        this.setGiraffePose('kick');
        if (this.giraffeContainer) {
          this.giraffeContainer.setPosition(giraffePos.x + 12, giraffePos.y);
          this.giraffeContainer.setRotation(0.06);
        }
        this.spawnKickImpactBurst(kickSpotX + 4, kickSpotY - 4);
        this.sfx.playLaunch('pinky');
        this.triggerSlowMo(0.45, 0.28, 0.2);
      }

      // Brief impact compression before ball rockets out at 0.48s
      const kickP = clamp(
        (t - PINKY_KICK_PHASE_B_SEC) /
          Math.max(0.01, PINKY_KICK_RELEASE_SEC - PINKY_KICK_PHASE_B_SEC),
        0,
        1,
      );
      comp.container.setPosition(
        Phaser.Math.Linear(kickSpotX, origin.x, kickP),
        Phaser.Math.Linear(kickSpotY, origin.y, kickP),
      );
      if (comp.sprite) {
        comp.sprite.setScale(
          comp.baseSpriteScaleX * 1.18,
          comp.baseSpriteScaleY * 0.84,
        );
      }

      if (t >= PINKY_KICK_RELEASE_SEC) {
        if (comp.sprite) {
          comp.sprite.setScale(comp.baseSpriteScaleX, comp.baseSpriteScaleY);
        }
        this.launchCompanionBody(comp, {
          skipLaunchSfx: true,
          initialSpinRadPerSec: PINKY_FLIGHT_SPIN_RAD_PER_SEC,
        });
        this.giraffePoseTimer = GIRAFFE_KICK_HOLD_SEC;
        this.activeLaunchAnim = null;
        this.advanceLaunchQueueState();
        this.emitSnapshot();
      }
      return;
    }

    // Stinky Hammer Throw (~0.84s)
    const pivotX = giraffePos.x;
    const pivotY = giraffePos.y - 6;
    const startTheta = Math.PI; // Stinky rests to Giraffe's left, tail pointing inward!

    // Phase A (0.00s -> 0.16s): Grab Tail!
    if (t < STINKY_HAMMER_GRAB_SEC) {
      const p = clamp(t / STINKY_HAMMER_GRAB_SEC, 0, 1);
      const gripX = pivotX + Math.cos(startTheta) * STINKY_HAMMER_ORBIT_RADIUS_PX;
      const gripY = pivotY + Math.sin(startTheta) * STINKY_HAMMER_ORBIT_RADIUS_PX;
      comp.container.setPosition(
        Phaser.Math.Linear(anim.startPos.x, gripX, p),
        Phaser.Math.Linear(anim.startPos.y, gripY, p),
      );
      comp.container.setRotation(Phaser.Math.Linear(0, startTheta, p));
      if (this.giraffeSprite) {
        this.giraffeSprite.setFlipX(true);
      }
      if (this.giraffeContainer) {
        this.giraffeContainer.setPosition(giraffePos.x, giraffePos.y);
        this.giraffeContainer.setRotation(0.12 * p);
      }
      return;
    }

    // Phase B (0.16s -> 0.78s): 2.5 accelerating hammer-throw revolutions!
    if (t < STINKY_HAMMER_SPIN_END_SEC) {
      const spinProgress = clamp(
        (t - STINKY_HAMMER_GRAB_SEC) /
          (STINKY_HAMMER_SPIN_END_SEC - STINKY_HAMMER_GRAB_SEC),
        0,
        1,
      );
      const eased = Math.pow(spinProgress, 1.55);
      const totalRad = STINKY_HAMMER_REVOLUTIONS * Math.PI * 2;
      const theta = startTheta + eased * totalRad;

      const orbitX = pivotX + Math.cos(theta) * STINKY_HAMMER_ORBIT_RADIUS_PX;
      const orbitY = pivotY + Math.sin(theta) * STINKY_HAMMER_ORBIT_RADIUS_PX;
      comp.container.setPosition(orbitX, orbitY);
      comp.container.setRotation(theta);

      if (this.giraffeSprite) {
        this.giraffeSprite.setFlipX(Math.cos(theta) < 0);
      }
      if (this.giraffeContainer) {
        this.giraffeContainer.setPosition(giraffePos.x, giraffePos.y);
        this.giraffeContainer.setRotation(Math.cos(theta) * -0.14);
      }

      this.drawHammerSpinArcs(pivotX, pivotY, theta, spinProgress);

      const swooshStage = Math.floor(eased * STINKY_HAMMER_REVOLUTIONS);
      if (swooshStage >= anim.spinSwooshCount && anim.spinSwooshCount < 3) {
        anim.spinSwooshCount += 1;
        this.sfx.playHammerSpin();
      }
      return;
    }

    // Phase C (0.78s -> 0.84s): Release lunge!
    const relP = clamp(
      (t - STINKY_HAMMER_SPIN_END_SEC) /
        Math.max(0.01, STINKY_HAMMER_RELEASE_SEC - STINKY_HAMMER_SPIN_END_SEC),
      0,
      1,
    );
    this.actionFxGraphics?.clear();
    if (this.giraffeSprite) {
      this.giraffeSprite.setFlipX(false);
    }
    if (this.giraffeContainer) {
      this.giraffeContainer.setPosition(
        giraffePos.x + 10 * relP,
        giraffePos.y,
      );
      this.giraffeContainer.setRotation(0.1 * relP);
    }
    const endOrbitX = pivotX + STINKY_HAMMER_ORBIT_RADIUS_PX;
    comp.container.setPosition(
      Phaser.Math.Linear(endOrbitX, origin.x, relP),
      Phaser.Math.Linear(pivotY, origin.y, relP),
    );
    comp.container.setRotation(relP * 0.45);

    if (t >= STINKY_HAMMER_RELEASE_SEC) {
      this.launchCompanionBody(comp, {
        initialSpinRadPerSec: STINKY_FLIGHT_SPIN_RAD_PER_SEC,
      });
      this.giraffePoseTimer = GIRAFFE_HAMMER_HOLD_SEC;
      this.activeLaunchAnim = null;
      this.advanceLaunchQueueState();
      this.emitSnapshot();
    }
  }

  private drawHammerSpinArcs(
    cx: number,
    cy: number,
    theta: number,
    intensity: number,
  ): void {
    const g = this.actionFxGraphics;
    if (!g) {
      return;
    }
    g.clear();
    const alpha = 0.45 + intensity * 0.45;
    const sweep = 1.35 + intensity * 0.85;
    const radii = [STINKY_HAMMER_ORBIT_RADIUS_PX + 14, STINKY_HAMMER_ORBIT_RADIUS_PX + 28];

    radii.forEach((radius, idx) => {
      const startA = theta - sweep - idx * 0.35;
      const endA = theta - 0.12 - idx * 0.2;
      // Bold hand-drawn Sharpie black outline arc + bright comic highlight arc
      g.lineStyle(idx === 0 ? 7 : 4.5, 0x111827, alpha * 0.9);
      g.beginPath();
      g.arc(cx, cy, radius, startA, endA, false);
      g.strokePath();

      g.lineStyle(idx === 0 ? 3.5 : 2, idx === 0 ? 0x4ade80 : 0xfef08a, alpha);
      g.beginPath();
      g.arc(cx, cy, radius, startA + 0.08, endA - 0.05, false);
      g.strokePath();
    });
  }

  private spawnKickImpactBurst(x: number, y: number): void {
    const g = this.add.graphics().setPosition(x, y).setDepth(DEPTH_EFFECTS_FRONT + 2);
    const spokeAngles = [-1.15, -0.65, -0.18, 0.25, 0.72, 1.15];
    for (const [idx, angle] of spokeAngles.entries()) {
      const innerR = 12;
      const outerR = idx % 2 === 0 ? 44 : 32;
      const ix = Math.cos(angle) * innerR;
      const iy = Math.sin(angle) * innerR;
      const ox = Math.cos(angle) * outerR;
      const oy = Math.sin(angle) * outerR;
      g.lineStyle(7, 0x111827, 0.95);
      g.lineBetween(ix, iy, ox, oy);
      g.lineStyle(3.2, idx % 2 === 0 ? 0xfef08a : 0xffffff, 1);
      g.lineBetween(ix, iy, ox, oy);
    }
    g.fillStyle(0xfef08a, 0.88);
    g.fillCircle(0, 0, 11);
    g.lineStyle(3.5, 0x111827, 1);
    g.strokeCircle(0, 0, 11);
    g.setScale(0.5);

    this.tweens.add({
      targets: g,
      scaleX: 1.45,
      scaleY: 1.45,
      alpha: 0,
      duration: 240,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  private advanceLaunchQueueState(): void {
    if (this.pendingLaunchIndex >= this.pendingLaunchOrder.length) {
      this.waitingManualSecondLaunch = false;
      this.enterSettlingPhase();
      return;
    }

    const nextId = this.pendingLaunchOrder[this.pendingLaunchIndex];
    this.activeAimCompanion = nextId;
    const nextComp = this.companions.get(nextId);
    if (nextComp) {
      this.ensureCompanionHasValidTarget(nextComp);
    }

    if (this.delayMode === 'manual') {
      this.waitingManualSecondLaunch = true;
      const nextCfg = this.getCompanionConfig(nextId);
      this.statusIcon = nextCfg.icon;
      this.statusBanner = `Aim ${nextCfg.name} and tap LAUNCH 2ND TOY!`;
    } else if (this.delayMode === 'auto') {
      this.secondLaunchCountdown = Math.max(0.1, this.tuning.autoLaunchDelaySec);
      const nextCfg = this.getCompanionConfig(nextId);
      this.statusIcon = nextCfg.icon;
      this.statusBanner = `${nextCfg.name} launching in ${this.secondLaunchCountdown.toFixed(1)}s...`;
    } else {
      this.secondLaunchCountdown = NO_DELAY_SECOND_LAUNCH_GAP_SEC;
      this.statusIcon = '🚀';
      this.statusBanner = 'Double Launch!';
    }
  }

  private launchCompanionBody(
    comp: CompanionRuntime,
    opts?: { skipLaunchSfx?: boolean; initialSpinRadPerSec?: number },
  ): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const cfg = this.getCompanionConfig(comp.id);
    const origin = this.getLaunchOrigin();
    const isBlinded = isCompanionBlinded(
      comp.id,
      this.giraffeBlind,
      this.livLivBlind,
    );
    const blindPlan = isBlinded
      ? buildBlindRandomAim(this.collectTargets())
      : null;
    const targetPos = this.resolveTargetPosition(
      blindPlan ? blindPlan.targetId : comp.targetId,
    );
    const gravityDown = this.getGravityDownPxPerSec2();

    const effectiveArc = blindPlan
      ? blindPlan.arcValue
      : this.tuning.aimControlMode === 'strength'
        ? DEFAULT_ARC_VALUE
        : comp.arcValue;
    const effectivePower = blindPlan
      ? blindPlan.powerValue
      : this.tuning.aimControlMode === 'arc'
        ? DEFAULT_POWER_VALUE
        : comp.powerValue;

    if (isBlinded) {
      this.spawnFloatingText(
        origin.x + 12,
        origin.y - 104,
        '🙈 BLIND RANDOM AIM!',
        '#a855f7',
        21,
      );
      this.pushLog(`🙈 ${cfg.name} launched blind with random aim!`);
    }

    const velocity = computeLaunchVelocity(
      origin,
      targetPos,
      gravityDown,
      this.getEffectiveCompanionMaxSpeedPx(comp.id),
      effectiveArc,
      effectivePower,
    );

    const meta: PhysicsBodyMeta = {
      id: comp.id,
      kind: 'companion',
      isStatic: false,
    };
    const bodyOpts = {
      density: cfg.density,
      friction: cfg.friction,
      restitution: cfg.restitution,
      linearDamping: cfg.linearDamping,
      angularDamping: 0.35,
      isBullet: true,
      categoryBits: COLLISION_CATEGORY.COMPANION,
      maskBits: COLLISION_MASK.COMPANION,
    };

    if (cfg.shape === 'circle') {
      pw.createDynamicCircle(meta, origin.x, origin.y, cfg.widthPx * 0.5, bodyOpts);
    } else {
      pw.createDynamicBox(meta, origin.x, origin.y, cfg.widthPx, cfg.heightPx, bodyOpts);
    }

    pw.setBodyVelocityScreen(comp.id, velocity.x, velocity.y);

    comp.activeOnField = true;
    comp.hoppingBack = false;
    comp.pausedForSwipe = false;
    this.lastLaunchedCompanionId = comp.id;
    comp.flightSpinRadPerSec = opts?.initialSpinRadPerSec ?? 0;
    comp.lastBounceAtSec = -10;
    comp.lastHitEnemyAtSec.clear();
    if (comp.id === 'pinky') {
      this.setCompanionVisualMode(comp, 'ball');
    }
    comp.container.setPosition(origin.x, origin.y);
    comp.container.setRotation(0);
    comp.hpBar.container.setVisible(true);

    this.statusIcon = cfg.icon;
    this.statusBanner = `${cfg.name} ${cfg.launchVerb}!`;
    if (!opts?.skipLaunchSfx) {
      this.sfx.playLaunch(comp.id);
    }
    this.pushLog(`${cfg.icon} ${cfg.name} launched (${cfg.launchVerb})!`);
    this.spawnFloatingText(origin.x + 28, origin.y - 72, `${cfg.icon} ${cfg.launchVerb}!`, cfg.cssColor);
  }

  private launchDiaperProjectile(comp: CompanionRuntime): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    this.destroyDiaperProjectile();

    const cfg = this.getCompanionConfig('livliv');
    const origin = this.getLaunchOriginForCompanion('livliv');
    const isBlinded = isCompanionBlinded(
      'livliv',
      this.giraffeBlind,
      this.livLivBlind,
    );
    const blindPlan = isBlinded
      ? buildBlindRandomAim(this.collectTargets())
      : null;
    const targetPos = this.resolveTargetPosition(
      blindPlan ? blindPlan.targetId : comp.targetId,
    );
    const gravityDown = this.getGravityDownPxPerSec2();

    const effectiveArc = blindPlan
      ? blindPlan.arcValue
      : this.tuning.aimControlMode === 'strength'
        ? DEFAULT_ARC_VALUE
        : comp.arcValue;
    const effectivePower = blindPlan
      ? blindPlan.powerValue
      : this.tuning.aimControlMode === 'arc'
        ? DEFAULT_POWER_VALUE
        : comp.powerValue;

    if (isBlinded) {
      this.spawnFloatingText(
        origin.x + 14,
        origin.y - 84,
        '🙈 BLIND DIAPER TOSS!',
        '#a855f7',
        21,
      );
      this.pushLog('🙈 Liv Liv fired her Diaper blind with random aim!');
    }

    const velocity = computeLaunchVelocity(
      origin,
      targetPos,
      gravityDown,
      this.getEffectiveCompanionMaxSpeedPx('livliv'),
      effectiveArc,
      effectivePower,
    );

    const meta: PhysicsBodyMeta = {
      id: DIAPER_PROJECTILE_ID,
      kind: 'companion',
      isStatic: false,
      tag: 'diaper_projectile',
    };
    pw.createDynamicCircle(meta, origin.x, origin.y, DIAPER_PROJECTILE_RADIUS_PX, {
      density: cfg.density,
      friction: cfg.friction,
      restitution: cfg.restitution,
      linearDamping: cfg.linearDamping,
      angularDamping: 0.1,
      isBullet: true,
      categoryBits: COLLISION_CATEGORY.COMPANION,
      maskBits: COLLISION_MASK.COMPANION,
    });
    pw.setBodyVelocityScreen(DIAPER_PROJECTILE_ID, velocity.x, velocity.y);

    const container = this.add.container(origin.x, origin.y).setDepth(DEPTH_ENTITIES + 3);
    let sprite: Phaser.GameObjects.Image | null = null;
    if (this.textures.exists('diaper_projectile')) {
      sprite = this.add
        .image(0, 0, 'diaper_projectile')
        .setDisplaySize(DIAPER_PROJECTILE_WIDTH_PX, DIAPER_PROJECTILE_HEIGHT_PX)
        .setOrigin(0.5, 0.5);
      container.add(sprite);
    } else {
      const g = this.add.graphics();
      g.fillStyle(0xfef9c3, 1);
      g.fillRoundedRect(-22, -14, 44, 28, 10);
      g.lineStyle(3.5, 0x111827, 1);
      g.strokeRoundedRect(-22, -14, 44, 28, 10);
      g.fillStyle(0x84cc16, 0.85);
      g.fillCircle(0, 0, 8);
      container.add(g);
    }

    this.activeDiaperProjectile = {
      id: DIAPER_PROJECTILE_ID,
      container,
      sprite,
      exploded: false,
      lifeLeft: DIAPER_PROJECTILE_LIFETIME_SEC,
    };

    // Reset BOTH Liv Liv cooldowns upon firing either move; Liv Liv stays safely at restPos!
    this.livLivDiaperCharge = 0;
    this.livLivBlowoutCharge = 0;
    this.livLivReadyBadge?.setVisible(false);
    this.livLivStinkWavesGraphics?.clear();

    this.statusIcon = '💣';
    this.statusBanner = 'Liv Liv hurled a Stinky Diaper!';
    this.sfx.playLaunch('livliv');
    this.pushLog('👶 Liv Liv launched a Dirty Diaper Blast!');
    this.spawnFloatingText(origin.x + 26, origin.y - 52, '💨 DIAPER BLAST!', '#0891b2', 22);
  }

  private updateActiveDiaperProjectile(dt: number): void {
    const diaper = this.activeDiaperProjectile;
    if (!diaper || diaper.exploded) {
      return;
    }
    diaper.lifeLeft -= dt;
    if (diaper.sprite) {
      diaper.sprite.rotation += DIAPER_PROJECTILE_SPIN_RAD_PER_SEC * dt;
    } else {
      diaper.container.rotation += DIAPER_PROJECTILE_SPIN_RAD_PER_SEC * dt;
    }

    const pos = diaper.container;
    if (
      diaper.lifeLeft <= 0 ||
      pos.x < -80 ||
      pos.x > this.currentWorldWidth + 80 ||
      pos.y > WORLD_HEIGHT + 80
    ) {
      this.explodeDiaperProjectile(null);
    }
  }

  private destroyDiaperProjectile(): void {
    const diaper = this.activeDiaperProjectile;
    if (!diaper) {
      return;
    }
    diaper.exploded = true;
    this.physicsWorld?.destroyBody(diaper.id);
    if (diaper.container.scene) {
      diaper.container.destroy(true);
    }
    this.activeDiaperProjectile = null;
  }

  private destroyBlowoutProjectile(): void {
    const proj = this.activeBlowoutProjectile;
    if (!proj) {
      return;
    }
    proj.done = true;
    if (proj.container.scene) {
      proj.container.destroy(true);
    }
    this.activeBlowoutProjectile = null;
  }

  private updateActiveBlowoutAnim(rawDt: number): void {
    const anim = this.activeBlowoutAnim;
    if (!anim) {
      return;
    }
    const livliv = this.companions.get('livliv');
    if (!livliv) {
      this.activeBlowoutAnim = null;
      return;
    }

    anim.elapsed += rawDt;
    const dirSign = anim.direction === 'right' ? 1 : -1;

    if (anim.elapsed < LIVLIV_BLOWOUT_BEND_SEC) {
      // Comical straining wobble while green stink puffs build behind her diaper!
      const p = clamp(anim.elapsed / LIVLIV_BLOWOUT_BEND_SEC, 0, 1);
      const jitterX = Math.sin(this.sceneElapsedSec * 50) * (2 + p * 5);
      const jitterY = Math.cos(this.sceneElapsedSec * 44) * (1.5 + p * 3);
      livliv.container.setPosition(
        livliv.restPos.x + jitterX,
        livliv.restPos.y + jitterY,
      );
      if (livliv.sprite) {
        const swell = 1 + Math.sin(p * Math.PI) * 0.14;
        livliv.sprite.setScale(
          livliv.baseSpriteScaleX * swell,
          livliv.baseSpriteScaleY * (2 - swell),
        );
      }
      const wantedPuffs = Math.floor(anim.elapsed / 0.24) + 1;
      if (anim.puffCount < wantedPuffs) {
        anim.puffCount = wantedPuffs;
        this.spawnBurstRing(
          livliv.restPos.x + dirSign * 30,
          livliv.restPos.y + 8,
          28 + wantedPuffs * 8,
          0xbef264,
          0x65a30d,
        );
      }
      return;
    }

    if (!anim.fired) {
      anim.fired = true;
      anim.fartPlayed = true;
      livliv.container.setPosition(livliv.restPos.x, livliv.restPos.y);
      if (livliv.sprite) {
        livliv.sprite.setScale(livliv.baseSpriteScaleX, livliv.baseSpriteScaleY);
      }

      // FART BLAST!! Blow her diaper right off in a straight-line supersonic shot!
      this.sfx.playBlowoutFart();
      const blastX = livliv.restPos.x + dirSign * 34;
      const blastY = livliv.restPos.y + 4;
      this.spawnBurstRing(blastX, blastY, 110, 0x84cc16, 0xfacc15);
      this.spawnFloatingText(
        blastX + dirSign * 18,
        blastY - 64,
        '💨 *PFFFRRRRRRT!!*',
        '#65a30d',
        26,
      );
      this.cameras?.main?.shake(220, 0.01);

      const container = this.add.container(blastX, blastY).setDepth(DEPTH_EFFECTS_FRONT + 4);
      let sprite: Phaser.GameObjects.Image | null = null;
      if (this.textures.exists('diaper_projectile')) {
        sprite = this.add
          .image(0, 0, 'diaper_projectile')
          .setDisplaySize(66, 46)
          .setOrigin(0.5, 0.5);
        container.add(sprite);
      } else {
        const g = this.add.graphics();
        g.fillStyle(0xfef9c3, 1);
        g.fillRoundedRect(-28, -18, 56, 36, 12);
        g.lineStyle(4, 0x111827, 1);
        g.strokeRoundedRect(-28, -18, 56, 36, 12);
        container.add(g);
      }

      this.activeBlowoutProjectile = {
        direction: anim.direction,
        container,
        sprite,
        x: blastX,
        y: blastY,
        vx: dirSign * this.tuning.livLivBlowoutSpeedPx,
        lifeLeft: LIVLIV_BLOWOUT_PROJECTILE_LIFETIME_SEC,
        done: false,
        hitIds: new Set<string>(),
      };

      this.livLivPoseTimer = LIVLIV_BLOWOUT_HOLD_SEC;
      this.activeBlowoutAnim = null;
      this.advanceLaunchQueueState();
      this.emitSnapshot();
    }
  }

  private updateActiveBlowoutProjectile(dt: number): void {
    const proj = this.activeBlowoutProjectile;
    if (!proj || proj.done) {
      return;
    }

    proj.lifeLeft -= dt;
    proj.x += proj.vx * dt;
    proj.container.setPosition(proj.x, proj.y);
    if (proj.sprite) {
      proj.sprite.rotation += (proj.direction === 'right' ? 28 : -28) * dt;
    }

    // Thick lime-green fart-rocket trail!
    this.stinkTrails.push({
      x: proj.x - (proj.direction === 'right' ? 22 : -22),
      y: proj.y + (Math.random() * 14 - 7),
      life: 0.42,
      color: 0x84cc16,
    });

    const stats = this.getStatMultipliers();
    const tenXDamage = computeBlowoutDamage(
      this.tuning.livliv.baseDamage,
      this.tuning.livLivBlowoutDamageMultiplier,
      stats.damageMultiplier,
      this.activeModifiers.doubleDamageActive,
    );

    if (proj.direction === 'right') {
      // Straight-line sweep through props, minions, and Boss!
      for (const prop of Array.from(this.props.values())) {
        if (prop.shattered || proj.hitIds.has(prop.def.id)) {
          continue;
        }
        const halfW = prop.def.width * 0.5 + 32;
        const halfH = prop.def.height * 0.5 + 32;
        if (
          Math.abs(prop.container.x - proj.x) <= halfW &&
          Math.abs(prop.container.y - proj.y) <= halfH
        ) {
          proj.hitIds.add(prop.def.id);
          if (prop.material.shatterSpeedThreshold > 0) {
            this.shatterProp(prop);
          } else {
            this.physicsWorld?.setBodyVelocityScreen(prop.def.id, 1050, -380);
          }
        }
      }

      for (const minion of Array.from(this.kittens.values())) {
        if (minion.removed || minion.isBff || proj.hitIds.has(minion.id)) {
          continue;
        }
        if (
          Math.abs(minion.container.x - proj.x) <= 56 &&
          Math.abs(minion.container.y - proj.y) <= 72
        ) {
          proj.hitIds.add(minion.id);
          this.sfx.playDiaperSplat();
          this.spawnBurstRing(minion.container.x, minion.container.y, 72, 0x84cc16, 0xfacc15);
          this.damageKitten(
            minion,
            tenXDamage,
            `💥 Liv Liv BLOWOUT ${this.tuning.livLivBlowoutDamageMultiplier}×`,
          );
        }
      }

      if (this.drClawContainer && this.drClawHp > 0 && !proj.hitIds.has('dr_claw')) {
        const bossHalfW = this.isPinkOogiBoss() ? 86 : 74;
        const bossHalfH = this.isPinkOogiBoss() ? 140 : 110;
        if (
          Math.abs(this.drClawContainer.x - proj.x) <= bossHalfW &&
          Math.abs(this.drClawContainer.y - proj.y) <= bossHalfH
        ) {
          proj.hitIds.add('dr_claw');
          this.sfx.playDiaperSplat();
          this.cameras?.main?.shake(340, 0.016);
          this.spawnBurstRing(
            this.drClawContainer.x,
            this.drClawContainer.y,
            175,
            0x84cc16,
            0xfacc15,
          );
          this.spawnFloatingText(
            this.drClawContainer.x,
            this.drClawContainer.y - 125,
            `💥 BLOWOUT! ${this.tuning.livLivBlowoutDamageMultiplier}× DAMAGE!!`,
            '#ea580c',
            28,
          );
          this.damageDrClaw(
            tenXDamage,
            `💥 Liv Liv BLOWOUT ${this.tuning.livLivBlowoutDamageMultiplier}×`,
          );
          this.destroyBlowoutProjectile();
          if (
            this.phase === 'player_launching' &&
            this.pendingLaunchIndex >= this.pendingLaunchOrder.length &&
            !this.waitingManualSecondLaunch &&
            !this.activeLaunchAnim
          ) {
            this.enterSettlingPhase();
          }
          return;
        }
      }
    } else {
      // BLIND WRONG-WAY MISFIRE!! Sweeps straight LEFT into our own heroes!
      const ffDmg = Math.max(1, Math.round(this.tuning.livLivBlowoutFriendlyFireDamage));

      for (const allyId of ['pinky', 'stinky'] as const) {
        const comp = this.companions.get(allyId);
        if (!comp || comp.sittingOut || proj.hitIds.has(allyId)) {
          continue;
        }
        if (
          Math.abs(comp.container.x - proj.x) <= 46 &&
          Math.abs(comp.container.y - proj.y) <= 72
        ) {
          proj.hitIds.add(allyId);
          this.sfx.playDiaperSplat();
          this.spawnBurstRing(comp.container.x, comp.container.y, 68, 0x84cc16, 0xef4444);
          this.spawnFloatingText(
            comp.container.x,
            comp.container.y - 62,
            '🙈 OOPS! BLOWOUT HIT!',
            '#dc2626',
            21,
          );
          this.damageCompanion(comp, ffDmg, '💥 Blind Blowout Misfire');
        }
      }

      if (this.giraffeContainer && this.giraffeHp > 0 && !proj.hitIds.has('giraffe')) {
        if (
          Math.abs(this.giraffeContainer.x - proj.x) <= 56 &&
          Math.abs(this.giraffeContainer.y - proj.y) <= 95
        ) {
          proj.hitIds.add('giraffe');
          this.sfx.playDiaperSplat();
          this.cameras?.main?.shake(240, 0.012);
          this.spawnBurstRing(
            this.giraffeContainer.x,
            this.giraffeContainer.y,
            96,
            0x84cc16,
            0xef4444,
          );
          this.spawnFloatingText(
            this.giraffeContainer.x,
            this.giraffeContainer.y - 118,
            '🙈 OOPS! BLOWOUT HIT GIRAFFE!',
            '#dc2626',
            22,
          );
          this.damageGiraffe(ffDmg, '💥 Blind Blowout Misfire');
        }
      }
    }

    // Wall impact / expiration
    if (
      proj.lifeLeft <= 0 ||
      proj.x <= WALL_THICKNESS ||
      proj.x >= this.currentWorldWidth - WALL_THICKNESS
    ) {
      this.sfx.playDiaperSplat();
      this.spawnBurstRing(proj.x, proj.y, 110, 0x84cc16, 0xfacc15);
      this.destroyBlowoutProjectile();
      if (
        this.phase === 'player_launching' &&
        this.pendingLaunchIndex >= this.pendingLaunchOrder.length &&
        !this.waitingManualSecondLaunch &&
        !this.activeLaunchAnim
      ) {
        this.enterSettlingPhase();
      }
    }
  }

  private explodeDiaperProjectile(directHitMeta: PhysicsBodyMeta | null): void {
    const diaper = this.activeDiaperProjectile;
    if (!diaper || diaper.exploded) {
      return;
    }
    const origin: Vec2 = { x: diaper.container.x, y: diaper.container.y };
    const fanBoost = this.fanBoostByBodyId.get(diaper.id) ?? 1;
    this.fanBoostByBodyId.delete(diaper.id);

    this.destroyDiaperProjectile();

    const blastRadius = Math.max(60, this.tuning.livLivDiaperBlastRadiusPx);
    const blastForce = Math.max(120, this.tuning.livLivDiaperBlastForce);
    const livlivComp = this.companions.get('livliv');
    const poisonDmgMult = livlivComp
      ? computePoisonedStatMultiplier(
          livlivComp.poisonTurnsLeft,
          this.tuning.litterPoisonDamageMultiplier,
        )
      : 1;
    const damageMult =
      this.getStatMultipliers().damageMultiplier *
      (this.activeModifiers.doubleDamageActive ? 2 : 1) *
      poisonDmgMult *
      (fanBoost > 1 ? Math.min(fanBoost, 5) : 1);

    // Big comical stink-cloud burst visuals & SFX!
    this.sfx.playDiaperSplat();
    this.triggerSlowMo(0.45, 0.34, 0.22);
    this.spawnBurstRing(origin.x, origin.y, blastRadius * 0.95, 0x84cc16, 0x3f6212);
    this.spawnBurstRing(origin.x, origin.y, blastRadius * 0.62, 0xa16207, 0xfef08a);
    this.spawnBurstRing(origin.x, origin.y, blastRadius * 0.36, 0xfef08a, 0x111827);
    this.spawnFloatingText(
      origin.x,
      origin.y - 54,
      fanBoost > 1 ? '💥🌪️ MEGA DIAPER BOOM!!' : '💥 DIAPER BOOM!!',
      '#65a30d',
      26,
    );
    this.pushLog('💥 Liv Liv\'s Dirty Diaper exploded in a massive stink blast!');

    const pw = this.physicsWorld;

    // 1. Blast & shatter props within blast radius
    const propsToShatter: PropRuntime[] = [];
    for (const prop of Array.from(this.props.values())) {
      if (prop.shattered) {
        continue;
      }
      const pos = { x: prop.container.x, y: prop.container.y };
      const blastVel = computeDiaperBlastVelocity(origin, pos, blastRadius, blastForce);
      if (!blastVel) {
        continue;
      }
      if (pw) {
        const curVel = pw.getBodyVelocityScreen(prop.def.id) ?? { x: 0, y: 0 };
        pw.setBodyVelocityScreen(
          prop.def.id,
          curVel.x + blastVel.x,
          curVel.y + blastVel.y,
        );
      }
      const isDirect = directHitMeta?.kind === 'prop' && directHitMeta.id === prop.def.id;
      const dist = Math.hypot(pos.x - origin.x, pos.y - origin.y);
      if (
        prop.material.shatterSpeedThreshold > 0 &&
        (isDirect || dist <= blastRadius * 0.72)
      ) {
        propsToShatter.push(prop);
      }
    }
    for (const prop of propsToShatter) {
      if (!prop.shattered) {
        this.shatterProp(prop);
      }
    }

    // 2. Blast & damage alive enemy kittens within blast radius
    const baseSplashDmg = Math.max(1, Math.round(this.tuning.livliv.baseDamage * damageMult));
    for (const kitten of Array.from(this.kittens.values())) {
      if (kitten.removed || kitten.isBff) {
        continue;
      }
      const pos = { x: kitten.container.x, y: kitten.container.y };
      const blastVel = computeDiaperBlastVelocity(origin, pos, blastRadius, blastForce * 0.85);
      if (!blastVel) {
        continue;
      }
      if (pw) {
        pw.setBodyVelocityScreen(kitten.id, blastVel.x, blastVel.y);
      }
      const dist = Math.hypot(pos.x - origin.x, pos.y - origin.y);
      const falloff = clamp(1 - dist / blastRadius, 0.35, 1);
      const dmg = Math.max(1, Math.round(baseSplashDmg * falloff));
      this.damageKitten(kitten, dmg, '💥 Diaper Blast');
    }

    // 3. Direct or splash damage to Boss (Dr. Claw / Odie)
    if (this.drClawContainer && this.drClawHp > 0) {
      const bossPos = { x: this.drClawContainer.x, y: this.drClawContainer.y };
      const directBoss = directHitMeta?.kind === 'boss';
      const dist = Math.hypot(bossPos.x - origin.x, bossPos.y - origin.y);
      if (directBoss || dist <= blastRadius + 46) {
        const falloff = directBoss
          ? 1
          : clamp(1 - Math.max(0, dist - 42) / blastRadius, 0.4, 1);
        const bossDmg = Math.max(1, Math.round(baseSplashDmg * falloff));
        this.damageDrClaw(bossDmg, '💥 Diaper Blast');
      }
    }

    // 4. Gently knock active non-artillery companions on the field for chaotic chain reactions!
    for (const comp of this.companions.values()) {
      if (!comp.activeOnField || comp.sittingOut || comp.id === 'livliv') {
        continue;
      }
      const pos = { x: comp.container.x, y: comp.container.y };
      const blastVel = computeDiaperBlastVelocity(origin, pos, blastRadius, blastForce * 0.72);
      if (blastVel && pw) {
        const curVel = pw.getBodyVelocityScreen(comp.id) ?? { x: 0, y: 0 };
        pw.setBodyVelocityScreen(comp.id, curVel.x + blastVel.x, curVel.y + blastVel.y);
      }
    }

    // 5. Spawn flying green/brown/yellow diaper shrapnel chunks!
    const shardColors = [0x84cc16, 0xa16207, 0xfef08a, 0x65a30d];
    const shardCount = Math.min(
      Math.max(0, Math.floor(this.tuning.livLivDiaperShrapnelCount)),
      Math.max(0, this.tuning.maxActiveShrapnel - this.shrapnel.size),
    );
    const shardDmg = Math.max(
      1,
      Math.round(this.tuning.livLivDiaperShrapnelDamage * damageMult),
    );
    for (let i = 0; i < shardCount; i += 1) {
      const angle =
        (-Math.PI * 0.92) +
        (Math.PI * 0.84 * (i + 0.5)) / Math.max(1, shardCount) +
        (Math.random() - 0.5) * 0.16;
      const speed = 340 + (i % 4) * 105;
      this.spawnShrapnel(
        origin.x + Math.cos(angle) * 16,
        origin.y + Math.sin(angle) * 16,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 90,
        shardColors[i % shardColors.length],
        shardDmg,
      );
    }

    this.emitSnapshot();
  }

  private updateLaunchingPhase(dt: number): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    if (this.activeBlowoutAnim) {
      return;
    }

    if (this.activeLaunchAnim) {
      this.updateCompanionLaunchAnimation(dt);
      return;
    }

    if (this.waitingManualSecondLaunch) {
      return;
    }

    if (this.pendingLaunchIndex < this.pendingLaunchOrder.length) {
      this.secondLaunchCountdown -= dt;
      if (this.secondLaunchCountdown <= 0) {
        this.fireNextQueuedCompanion();
        this.emitSnapshot();
      }
    }
  }

  private enterSettlingPhase(): void {
    if (this.phase === 'super_stink' || this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }
    this.phase = 'settling';
    this.settleHoldElapsed = 0;
    this.settleWatchdogElapsed = 0;
    this.statusIcon = '💥';
    this.statusBanner = 'Chaos unfolding...';
  }

  private updateSettlingPhase(dt: number): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    this.settleWatchdogElapsed += dt;

    const ignoreIds = new Set<string>();
    for (const pu of this.powerUps.values()) {
      ignoreIds.add(pu.id);
    }

    const settled =
      this.physicsWorld?.areDynamicBodiesSettled(
        this.tuning.settleSpeedThresholdMps,
        ignoreIds,
      ) ?? true;

    const blowoutInFlight =
      this.activeBlowoutAnim !== null ||
      (this.activeBlowoutProjectile !== null && !this.activeBlowoutProjectile.done);

    if (settled && !blowoutInFlight) {
      this.settleHoldElapsed += dt;
    } else {
      this.settleHoldElapsed = 0;
    }

    const timedOut = this.settleWatchdogElapsed >= this.tuning.maxSettleWatchdogSec;
    if (this.settleHoldElapsed >= this.tuning.settleHoldSec || timedOut) {
      if (timedOut) {
        this.dampActiveBodiesForSettle();
      }
      this.startEnemyTurn();
    }
  }

  private dampActiveBodiesForSettle(): void {
    if (!this.physicsWorld) {
      return;
    }
    for (const comp of this.companions.values()) {
      if (comp.activeOnField) {
        this.physicsWorld.setBodyVelocityScreen(comp.id, 0, 0);
      }
    }
    for (const prop of this.props.values()) {
      if (!prop.shattered) {
        const vel = this.physicsWorld.getBodyVelocityScreen(prop.def.id);
        if (vel) {
          this.physicsWorld.setBodyVelocityScreen(prop.def.id, vel.x * 0.25, vel.y * 0.25);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Super Stink Combo
  // ---------------------------------------------------------------------------

  private activateSuperStink(): void {
    if (this.phase === 'super_stink' || this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }

    this.phase = 'super_stink';
    this.waitingManualSecondLaunch = false;
    this.superStinkTimeLeft = this.tuning.superStinkDurationSec;
    this.statusIcon = '💨';
    this.statusBanner = 'SUPER STINK COMBO!!';

    this.sfx.playSuperStink();
    this.pushLog('💨 SUPER STINK! Stinky & Pinky go wild!');

    const stinky = this.companions.get('stinky');
    const pinky = this.companions.get('pinky');
    const midX =
      stinky && pinky
        ? (stinky.container.x + pinky.container.x) * 0.5
        : WORLD_WIDTH * 0.5;
    const midY =
      stinky && pinky
        ? (stinky.container.y + pinky.container.y) * 0.5
        : WORLD_HEIGHT * 0.5;

    this.spawnFloatingText(midX, midY - 40, '💨 SUPER STINK!!', '#16a34a', 30);
    this.spawnBurstRing(midX, midY, 120, 0x4ade80, 0xec4899);

    const speed = this.tuning.superStinkSpeedPx;
    const angles: Record<CompanionId, number> = {
      stinky: -0.45,
      pinky: -2.55,
      livliv: -1.1,
    };

    for (const id of ['stinky', 'pinky'] as const) {
      const comp = this.companions.get(id);
      if (comp && comp.activeOnField && this.physicsWorld) {
        this.physicsWorld.setBodyRestitution(id, SUPER_STINK_RESTITUTION);
        this.physicsWorld.setBodyGravityScale(id, SUPER_STINK_GRAVITY_SCALE);
        this.physicsWorld.setBodyVelocityScreen(
          id,
          Math.cos(angles[id]) * speed,
          Math.sin(angles[id]) * speed,
        );
      }
    }

    this.emitSnapshot();
  }

  private updateSuperStinkPhase(dt: number): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    this.superStinkTimeLeft = Math.max(0, this.superStinkTimeLeft - dt);
    const speed = this.tuning.superStinkSpeedPx;

    for (const id of ['stinky', 'pinky'] as const) {
      const comp = this.companions.get(id);
      if (!comp || !comp.activeOnField || !this.physicsWorld) {
        continue;
      }

      this.stinkTrails.push({
        x: comp.container.x,
        y: comp.container.y,
        life: 0.45,
        color: id === 'stinky' ? 0x4ade80 : 0xf472b6,
      });

      const vel = this.physicsWorld.getBodyVelocityScreen(id);
      if (vel) {
        const curSpeed = Math.hypot(vel.x, vel.y);
        if (curSpeed < speed * SUPER_STINK_SPEED_FLOOR_RATIO) {
          let dirX: number;
          let dirY: number;
          if (curSpeed > 25) {
            dirX = vel.x / curSpeed;
            dirY = vel.y / curSpeed;
          } else {
            // Aim wildly toward Dr. Claw or room center if stalled
            const dx = this.preset.drClawPos.x - comp.container.x;
            const dy = this.preset.drClawPos.y - 80 - comp.container.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            dirX = dx / d;
            dirY = dy / d;
          }
          this.physicsWorld.setBodyVelocityScreen(id, dirX * speed, dirY * speed);
        }
      }
    }

    if (this.superStinkTimeLeft <= 0) {
      this.endSuperStink();
    }
  }

  private endSuperStink(): void {
    if (this.physicsWorld) {
      for (const id of ['stinky', 'pinky'] as const) {
        const comp = this.companions.get(id);
        const cfg = this.getCompanionConfig(id);
        if (comp && comp.activeOnField) {
          this.physicsWorld.setBodyRestitution(id, cfg.restitution);
          this.physicsWorld.setBodyGravityScale(id, 1);
          const vel = this.physicsWorld.getBodyVelocityScreen(id);
          if (vel) {
            this.physicsWorld.setBodyVelocityScreen(
              id,
              vel.x * SUPER_STINK_EXIT_DAMPING,
              vel.y * SUPER_STINK_EXIT_DAMPING,
            );
          }
        }
      }
    }

    this.phase = 'settling';
    this.settleHoldElapsed = 0;
    this.settleWatchdogElapsed = 0;
    this.statusIcon = '✨';
    this.statusBanner = 'Super Stink settling down...';
    this.emitSnapshot();
  }

  private updateStinkTrails(dt: number): void {
    const g = this.trailGraphics;
    if (!g) {
      return;
    }
    g.clear();
    for (let i = this.stinkTrails.length - 1; i >= 0; i -= 1) {
      const pt = this.stinkTrails[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.stinkTrails.splice(i, 1);
        continue;
      }
      const alpha = clamp(pt.life / 0.45, 0, 1) * 0.65;
      const radius = 10 + (1 - alpha) * 18;
      g.fillStyle(pt.color, alpha);
      g.fillCircle(pt.x, pt.y, radius);
    }
  }

  // ---------------------------------------------------------------------------
  // Enemy Turn & Simultaneous Hop-Back
  // ---------------------------------------------------------------------------

  private startEnemyTurn(): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    this.phase = 'enemy_turn';
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.enemyTurnElapsed = 0;
    this.hairballPendingFire = false;
    this.hairballWindupLeft = 0;
    this.hairballCoughStage = 0;
    this.odieBarkPendingFire = false;
    this.odieBarkWindupLeft = 0;
    this.activeOdieShake = null;
    this.odieShakeFxGraphics?.clear();
    this.oogiEyeWindupPending = false;
    this.oogiEyeWindupLeft = 0;
    this.oogiEyeTargetHero = null;
    this.activePinkOogiBellyFlop = null;
    if (this.activeEyeWave) {
      this.activeEyeWave.container.destroy(true);
      this.activeEyeWave = null;
    }
    this.drClawPoseTimer = 0;
    if (this.isPinkOogiBoss()) {
      this.setPinkOogiPose('idle');
    } else if (this.isOdieBoss()) {
      this.setOdiePose('idle');
    } else {
      this.setDrClawPose('idle');
    }
    this.fanBoostByBodyId.clear();
    const bossName = this.getBossName();
    this.statusIcon = this.isPinkOogiBoss()
      ? '🎀'
      : this.isOdieBoss()
        ? '🐶'
        : '😼';
    this.statusBanner = `${bossName}'s Turn! Toys hopping back!`;

    // Check if Odie catches an active toy inside his Shake Danger Zone!
    let caughtCompId: CompanionId | null = null;
    if (this.isOdieBoss() && this.drClawStunnedTurns <= 0 && this.drClawHp > 0) {
      const odiePos: Vec2 = {
        x: this.drClawContainer?.x ?? this.preset.drClawPos.x,
        y: this.drClawContainer?.y ?? this.preset.drClawPos.y,
      };
      let bestDist = Number.POSITIVE_INFINITY;
      for (const comp of this.companions.values()) {
        if (!comp.activeOnField || comp.sittingOut || comp.id === 'livliv') {
          continue;
        }
        const compPos: Vec2 = { x: comp.container.x, y: comp.container.y };
        if (isInsideOdieShakeZone(compPos, odiePos, this.tuning.odieShakeRadiusPx)) {
          const dist = Math.hypot(compPos.x - odiePos.x, compPos.y - odiePos.y);
          if (dist < bestDist) {
            bestDist = dist;
            caughtCompId = comp.id;
          }
        }
      }
    }

    // 1. Begin simultaneous hop-back for any active companion on the field & tick poison turns
    for (const comp of this.companions.values()) {
      if (comp.poisonedThisTurn) {
        comp.poisonedThisTurn = false;
      } else if (comp.poisonTurnsLeft > 0) {
        comp.poisonTurnsLeft = Math.max(0, comp.poisonTurnsLeft - 1);
        this.updateCompanionPoisonVisuals(comp);
      }
      if (comp.activeOnField && !comp.sittingOut) {
        if (comp.id === caughtCompId) {
          comp.hoppingBack = false;
          comp.pausedForSwipe = false;
          comp.flightSpinRadPerSec = 0;
          this.physicsWorld?.setBodyVelocityScreen(comp.id, 0, 0);
          this.physicsWorld?.setBodyGravityScale(comp.id, 0);
          continue;
        }
        comp.hoppingBack = true;
        comp.pausedForSwipe = false;
        comp.flightSpinRadPerSec = 0;
        comp.hopProgress = 0;
        comp.hopStart = { x: comp.container.x, y: comp.container.y };
        if (comp.sprite) {
          comp.sprite.setRotation(0);
          comp.sprite.setScale(comp.baseSpriteScaleX, comp.baseSpriteScaleY);
        }
        this.physicsWorld?.setBodyVelocityScreen(comp.id, 0, 0);
        this.physicsWorld?.setBodyGravityScale(comp.id, 0);
      }
    }

    // 2. Existing kittens hop: BFF Kittens hop RIGHT toward Dr. Claw, Enemy Kittens hop LEFT toward Giraffe!
    // Desk underside is 122px tall and open, so kittens naturally walk/hop cleanly underneath on FLOOR_Y.
    const floorBaseY = FLOOR_Y - KITTEN_HEIGHT_PX * 0.5 - 2;

    for (const kitten of this.kittens.values()) {
      if (kitten.removed || kitten.befriending) {
        continue;
      }
      if (kitten.guardJumping) {
        kitten.guardJumping = false;
        kitten.guardJumpTimeLeft = 0;
        if (!kitten.isBff && !kitten.swiping && kitten.sprite && this.textures.exists('kitten')) {
          kitten.sprite.setTexture('kitten');
          this.scaleImageToHeight(kitten.sprite, KITTEN_DISPLAY_HEIGHT_PX);
          kitten.baseSpriteScaleX = kitten.sprite.scaleX;
          kitten.baseSpriteScaleY = kitten.sprite.scaleY;
          kitten.sprite.setFlipX(false);
        }
      }
      if (kitten.isBff) {
        kitten.highFivedThisTurn = false;
      }
      if (kitten.justSpawned) {
        kitten.justSpawned = false;
      }
      if (kitten.stunnedTurns > 0) {
        kitten.stunnedTurns -= 1;
        kitten.stunText.setVisible(kitten.stunnedTurns > 0);
        this.spawnFloatingText(
          kitten.container.x,
          kitten.container.y - 38,
          '⚡ Stunned!',
          '#eab308',
        );
        continue;
      }

      if (kitten.isBff) {
        const bffHop = computeBffKittenNextX(
          kitten.container.x,
          this.preset.drClawPos.x,
          this.tuning.kittenHopDistanceFraction,
        );
        kitten.hopping = true;
        kitten.hopStartX = kitten.container.x;
        kitten.hopStartY = kitten.container.y;
        kitten.hopTargetX = bffHop.nextX;
        kitten.hopBaseY = floorBaseY;
        kitten.hopProgress = 0;
        kitten.hopReachesGiraffe = false;
        kitten.hopReachesBoss = bffHop.reachedBoss;
      } else if (kitten.variant === 'blue_lizard') {
        // Blue Lizard crawls upside-down along ceiling toward Giraffe, then drops down!
        if (kitten.lizardStage === 'ceiling_idle' || kitten.lizardStage === 'ceiling_crawling') {
          const effectiveCrawl = this.activeModifiers.enemiesWeakenedActive
            ? this.tuning.blueLizardCrawlDistanceFraction * WEAK_ENEMIES_SCALE
            : this.tuning.blueLizardCrawlDistanceFraction;
          const dropTargetX = this.pickBlueLizardDropTargetX();
          const crawl = computeBlueLizardNextCeilingX(
            kitten.container.x,
            dropTargetX,
            effectiveCrawl,
          );
          kitten.lizardStage = 'ceiling_crawling';
          kitten.hopping = true;
          kitten.hopStartX = kitten.container.x;
          kitten.hopStartY = BLUE_LIZARD_CEILING_Y;
          kitten.hopTargetX = crawl.nextX;
          kitten.hopBaseY = BLUE_LIZARD_CEILING_Y;
          kitten.hopProgress = 0;
          kitten.hopReachesGiraffe = crawl.shouldDrop;
          kitten.hopReachesBoss = false;
          this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
          this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
          continue;
        } else if (kitten.lizardStage === 'grounded') {
          const hop = computeKittenNextX(
            kitten.container.x,
            this.preset.giraffePos.x,
            this.tuning.blueLizardCrawlDistanceFraction,
          );
          kitten.hopping = true;
          kitten.hopStartX = kitten.container.x;
          kitten.hopStartY = kitten.container.y;
          kitten.hopTargetX = hop.nextX;
          kitten.hopBaseY = floorBaseY;
          kitten.hopProgress = 0;
          kitten.hopReachesGiraffe = hop.reachedGiraffe;
          kitten.hopReachesBoss = false;
        } else {
          continue;
        }
      } else if (kitten.variant === 'hairy_ball') {
        const effectiveRoll = this.activeModifiers.enemiesWeakenedActive
          ? this.tuning.hairyBallRollDistanceFraction * WEAK_ENEMIES_SCALE
          : this.tuning.hairyBallRollDistanceFraction;
        const roll = computeKittenNextX(
          kitten.container.x,
          this.preset.giraffePos.x,
          effectiveRoll,
        );
        kitten.bellyFlopLaunched = false;
        kitten.hopping = true;
        kitten.hopStartX = kitten.container.x;
        kitten.hopStartY = kitten.container.y;
        kitten.hopTargetX = roll.nextX;
        kitten.hopBaseY = FLOOR_Y - HAIRY_BALL_DISPLAY_HEIGHT_PX * 0.5 - 2;
        kitten.hopProgress = 0;
        kitten.hopReachesGiraffe = roll.reachedGiraffe;
        kitten.hopReachesBoss = false;
      } else {
        const effectiveHopFraction = this.activeModifiers.enemiesWeakenedActive
          ? this.tuning.kittenHopDistanceFraction * WEAK_ENEMIES_SCALE
          : this.tuning.kittenHopDistanceFraction;
        const hop = computeKittenNextX(
          kitten.container.x,
          this.preset.giraffePos.x,
          effectiveHopFraction,
        );
        kitten.hopping = true;
        kitten.hopStartX = kitten.container.x;
        kitten.hopStartY = kitten.container.y;
        kitten.hopTargetX = hop.nextX;
        kitten.hopBaseY = floorBaseY;
        kitten.hopProgress = 0;
        kitten.hopReachesGiraffe = hop.reachedGiraffe;
        kitten.hopReachesBoss = false;
      }

      this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
      this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
    }

    // 3. Boss action (stunned check vs Pink Oogi / Odie / Dr. Claw)
    if (this.drClawStunnedTurns > 0) {
      this.drClawStunnedTurns -= 1;
      this.drClawStunBadge?.setVisible(this.drClawStunnedTurns > 0);
      if (!this.isOdieBoss() && !this.isPinkOogiBoss()) {
        this.sfx.playDrClawNeutralMeow();
      }
      this.statusIcon = '⚡';
      this.statusBanner = `⚡ ${bossName} is stunned!`;
      this.pushLog(`⚡ ${bossName} is stunned and skips a turn!`);
      this.spawnFloatingText(
        this.preset.drClawPos.x,
        this.preset.drClawPos.y - (this.isPinkOogiBoss() ? 148 : 90),
        `⚡ ${bossName} is stunned!`,
        '#facc15',
      );
    } else if (this.isPinkOogiBoss()) {
      // Pink Oogi spawns Hairy Ball & Blue Lizard minions, then chooses Belly Flop (when 2+ Hairy Balls) or Eye Surgery!
      this.spawnFamilyRoomMinions();
      const activeHairyBalls = this.countActiveHairyBalls();
      const blindCandidate = pickBlindTarget(
        this.giraffeBlind,
        this.livLivBlind,
        this.isLivLivCurrentlyUnlocked(),
      );
      const attackChoice = computeOogiAttackChoice(
        activeHairyBalls,
        this.tuning.pinkOogiBellyFlopMinBalls,
        blindCandidate !== null,
      );
      if (attackChoice === 'belly_flop') {
        this.startPinkOogiBellyFlop();
      } else if (attackChoice === 'eye_surgery' && blindCandidate) {
        this.oogiEyeWindupPending = true;
        this.oogiEyeWindupLeft = PINK_OOGI_EYE_WINDUP_SEC;
        this.oogiEyeTargetHero = blindCandidate;
        this.setPinkOogiPose('eye_surgery');
        this.spawnFloatingText(
          this.preset.drClawPos.x - 40,
          this.preset.drClawPos.y - 148,
          '👁️ EYE SURGERY!',
          '#a855f7',
          24,
        );
        this.statusIcon = '👁️';
        this.statusBanner = 'Pink Oogi is casting Eye Surgery!';
      } else {
        this.statusIcon = '🎀';
        this.statusBanner = 'Pink Oogi sent out her minions!';
      }
    } else if (this.isOdieBoss()) {
      if (caughtCompId) {
        const caughtCfg = this.getCompanionConfig(caughtCompId);
        this.activeOdieShake = {
          compId: caughtCompId,
          elapsed: 0,
          grabbed: false,
          shakesApplied: 0,
          dropped: false,
        };
        this.triggerSlowMo(0.42, 1.9, 0.25);
        this.statusIcon = '🐶';
        this.statusBanner = `🐶 ODIE CAUGHT ${caughtCfg.name.toUpperCase()}!!`;
        this.pushLog(`🐶 Odie snatched ${caughtCfg.name} inside the Shake Zone!`);
      } else {
        this.odieBarkPendingFire = true;
        this.odieBarkWindupLeft = ODIE_BARK_WINDUP_SEC;
        this.setOdiePose('bark');
      }
    } else {
      this.spawnTurnKittens();
      this.hairballPendingFire = true;
      this.hairballWindupLeft = HAIRBALL_WINDUP_SEC;
    }

    this.emitSnapshot();
  }

  private spawnTurnKittens(): void {
    const toSpawn = Math.max(0, Math.floor(this.tuning.kittenSpawnPerTurn));
    let spawned = 0;

    for (let i = 0; i < toSpawn; i += 1) {
      if (this.countEnemyKittens() >= this.tuning.kittenMaxAlive) {
        break;
      }
      const spawnX = clamp(
        this.preset.drClawPos.x - 86 - i * 48 - (this.countEnemyKittens() % 3) * 18,
        300,
        WORLD_WIDTH - 140,
      );
      const spawnY = FLOOR_Y - KITTEN_HEIGHT_PX * 0.5 - 4;
      this.createKitten(spawnX, spawnY);
      spawned += 1;
    }

    if (spawned > 0) {
      if (!this.isOdieBoss() && !this.isPinkOogiBoss()) {
        this.sfx.playDrClawNeutralMeow();
      }
      this.pushLog(
        `🐱 Dr. Claw summoned ${spawned} kitten${spawned > 1 ? 's' : ''}!`,
      );
    }
  }

  private createKitten(x: number, y: number): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const id = `kitten_${this.nextEntitySeq++}`;
    const label = `Kitten #${this.kittens.size + 1}`;

    pw.createDynamicBox(
      { id, kind: 'kitten', isStatic: false },
      x,
      y,
      KITTEN_WIDTH_PX,
      KITTEN_HEIGHT_PX,
      {
        density: 0.7,
        friction: 0.75,
        restitution: 0.12,
        linearDamping: 0.35,
        fixedRotation: true,
        categoryBits: COLLISION_CATEGORY.KITTEN,
        maskBits: COLLISION_MASK.KITTEN,
      },
    );

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 1);
    let sprite: Phaser.GameObjects.Image | null = null;
    let bodyGraphics: Phaser.GameObjects.Graphics | null = null;
    const children: Phaser.GameObjects.GameObject[] = [];

    if (this.textures.exists('kitten')) {
      sprite = this.add.image(0, 0, 'kitten').setOrigin(0.5, 0.5);
      this.scaleImageToHeight(sprite, KITTEN_DISPLAY_HEIGHT_PX);
      children.push(sprite);
    } else {
      bodyGraphics = this.add.graphics();
      this.drawKittenShape(bodyGraphics, false);
      children.push(bodyGraphics);
    }

    const hpBar = this.createHpBar(40, -32);
    this.updateHpBar(hpBar, this.tuning.kittenMaxHp, this.tuning.kittenMaxHp, 0xf97316);

    const stunText = this.add
      .text(0, -46, '⚡', { fontSize: '15px' })
      .setOrigin(0.5)
      .setVisible(false);

    const bffBadge = this.add
      .text(0, -48, '💖 BFF', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#ec4899',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    children.push(hpBar.container, stunText, bffBadge);
    container.add(children);
    container.setSize(KITTEN_WIDTH_PX + 14, KITTEN_HEIGHT_PX + 14);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerup', () => {
      if (!this.didDragAim) {
        const runtime = this.kittens.get(id);
        if (runtime && !runtime.isBff) {
          this.selectTarget(id);
        }
      }
    });

    this.kittens.set(id, {
      id,
      variant: 'kitten',
      label,
      hp: this.tuning.kittenMaxHp,
      maxHp: this.tuning.kittenMaxHp,
      stunnedTurns: 0,
      justSpawned: true,
      removed: false,
      isBff: false,
      befriending: false,
      highFivedThisTurn: false,
      swiping: false,
      swipeElapsed: 0,
      swipeDefender: null,
      swipeHitApplied: false,
      swipeStartPos: { x, y },
      swipeTargetPos: { x, y },
      container,
      sprite,
      baseSpriteScaleX: sprite?.scaleX ?? 1,
      baseSpriteScaleY: sprite?.scaleY ?? 1,
      bodyGraphics,
      hpBar,
      stunText,
      bffBadge,
      hopping: false,
      hopStartX: x,
      hopStartY: y,
      hopTargetX: x,
      hopBaseY: y,
      hopProgress: 0,
      hopReachesGiraffe: false,
      hopReachesBoss: false,
      guardJumpedThisTurn: false,
      guardJumping: false,
      guardJumpTimeLeft: 0,
    });

    // Cute entrance pop
    container.setScale(0.3);
    this.tweens.add({
      targets: container,
      scaleX: 1,
      scaleY: 1,
      duration: 220,
      ease: 'Back.easeOut',
    });
  }

  private countActiveHairyBalls(): number {
    let count = 0;
    for (const m of this.kittens.values()) {
      if (!m.removed && !m.isBff && m.variant === 'hairy_ball') {
        count += 1;
      }
    }
    return count;
  }

  private countActiveBlueLizards(): number {
    let count = 0;
    for (const m of this.kittens.values()) {
      if (!m.removed && !m.isBff && m.variant === 'blue_lizard') {
        count += 1;
      }
    }
    return count;
  }

  private pickBlueLizardDropTargetX(): number {
    for (const comp of this.companions.values()) {
      if (comp.activeOnField && !comp.sittingOut && comp.container.x > this.preset.giraffePos.x + 80) {
        return comp.container.x;
      }
    }
    return this.preset.giraffePos.x;
  }

  private spawnFamilyRoomMinions(): void {
    const maxMinions = Math.max(2, this.tuning.kittenMaxAlive);
    if (this.countEnemyKittens() >= maxMinions) {
      return;
    }

    const hairyCount = this.countActiveHairyBalls();
    const lizardCount = this.countActiveBlueLizards();
    let spawnedHairy = false;
    let spawnedLizard = false;

    // Ensure both Hairy Ball and Blue Lizard get lively representation on Pink Oogi's turns!
    if (
      hairyCount < 2 ||
      (this.oogiMinionSpawnToggle % 2 === 0 && this.countEnemyKittens() < maxMinions)
    ) {
      const spawnX = clamp(
        this.preset.drClawPos.x - 135 - hairyCount * 76,
        600,
        this.currentWorldWidth - 260,
      );
      const spawnY = FLOOR_Y - HAIRY_BALL_DISPLAY_HEIGHT_PX * 0.5 - 2;
      this.createHairyBall(spawnX, spawnY);
      spawnedHairy = true;
    }

    if (
      this.countEnemyKittens() < maxMinions &&
      (lizardCount < 2 && (!spawnedHairy || this.oogiMinionSpawnToggle % 2 === 0))
    ) {
      const lizardX = this.currentWorldWidth - WALL_THICKNESS - 28;
      const lizardY = FLOOR_Y - 120;
      this.createBlueLizard(lizardX, lizardY);
      spawnedLizard = true;
    } else if (!spawnedHairy && this.countEnemyKittens() < maxMinions) {
      const spawnX = clamp(
        this.preset.drClawPos.x - 145 - hairyCount * 72,
        600,
        this.currentWorldWidth - 260,
      );
      this.createHairyBall(spawnX, FLOOR_Y - HAIRY_BALL_DISPLAY_HEIGHT_PX * 0.5 - 2);
      spawnedHairy = true;
    }

    this.oogiMinionSpawnToggle += 1;

    if (spawnedHairy && spawnedLizard) {
      this.pushLog('🎀 Pink Oogi summoned a Hairy Ball & a wall-climbing Blue Lizard!');
    } else if (spawnedHairy) {
      this.pushLog('🟣 Pink Oogi summoned a spiky Hairy Ball!');
    } else if (spawnedLizard) {
      this.pushLog('🦎 A Blue Lizard is climbing up the wall!');
    }
  }

  private createHairyBall(x: number, y: number): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const id = `hairy_ball_${this.nextEntitySeq++}`;
    const label = `Hairy Ball #${this.countActiveHairyBalls() + 1}`;
    const radius = 24;

    pw.createDynamicCircle(
      { id, kind: 'kitten', isStatic: false, tag: 'hairy_ball' },
      x,
      y,
      radius,
      {
        density: 0.75,
        friction: 0.45,
        restitution: 0.48,
        linearDamping: 0.14,
        categoryBits: COLLISION_CATEGORY.KITTEN,
        maskBits: COLLISION_MASK.KITTEN,
      },
    );

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 1);
    let sprite: Phaser.GameObjects.Image | null = null;
    let bodyGraphics: Phaser.GameObjects.Graphics | null = null;
    const children: Phaser.GameObjects.GameObject[] = [];

    if (this.textures.exists('hairy_ball')) {
      sprite = this.add.image(0, 0, 'hairy_ball').setOrigin(0.5, 0.5);
      this.scaleImageToHeight(sprite, HAIRY_BALL_DISPLAY_HEIGHT_PX);
      children.push(sprite);
    } else {
      bodyGraphics = this.add.graphics();
      bodyGraphics.fillStyle(0xec4899, 1);
      bodyGraphics.fillCircle(0, 0, radius);
      bodyGraphics.lineStyle(3, 0x111827, 1);
      bodyGraphics.strokeCircle(0, 0, radius);
      children.push(bodyGraphics);
    }

    const maxHp = this.tuning.hairyBallMaxHp;
    const hpBar = this.createHpBar(44, -36);
    this.updateHpBar(hpBar, maxHp, maxHp, 0xec4899);

    const stunText = this.add
      .text(0, -50, '⚡', { fontSize: '15px' })
      .setOrigin(0.5)
      .setVisible(false);

    const bffBadge = this.add
      .text(0, -52, '💖 BFF', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#ec4899',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    children.push(hpBar.container, stunText, bffBadge);
    container.add(children);
    container.setSize(62, 62);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerup', () => {
      if (!this.didDragAim) {
        const runtime = this.kittens.get(id);
        if (runtime && !runtime.isBff) {
          this.selectTarget(id);
        }
      }
    });

    this.kittens.set(id, {
      id,
      variant: 'hairy_ball',
      label,
      hp: maxHp,
      maxHp,
      stunnedTurns: 0,
      justSpawned: true,
      removed: false,
      isBff: false,
      befriending: false,
      highFivedThisTurn: false,
      swiping: false,
      swipeElapsed: 0,
      swipeDefender: null,
      swipeHitApplied: false,
      swipeStartPos: { x, y },
      swipeTargetPos: { x, y },
      container,
      sprite,
      baseSpriteScaleX: sprite?.scaleX ?? 1,
      baseSpriteScaleY: sprite?.scaleY ?? 1,
      bodyGraphics,
      hpBar,
      stunText,
      bffBadge,
      hopping: false,
      hopStartX: x,
      hopStartY: y,
      hopTargetX: x,
      hopBaseY: y,
      hopProgress: 0,
      hopReachesGiraffe: false,
      hopReachesBoss: false,
      guardJumpedThisTurn: false,
      guardJumping: false,
      guardJumpTimeLeft: 0,
      bellyFlopLaunched: false,
      bellyFlopLaunchLife: 0,
      idleAnimTimer: Math.random() * HAIRY_BALL_IDLE_TOGGLE_SEC,
      idleAnimActive: false,
      idleAnimElapsed: 0,
    });

    container.setScale(0.3);
    this.tweens.add({
      targets: container,
      scaleX: 1,
      scaleY: 1,
      duration: 220,
      ease: 'Back.easeOut',
    });
  }

  private createBlueLizard(x: number, y: number): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const id = `blue_lizard_${this.nextEntitySeq++}`;
    const label = `Blue Lizard #${this.countActiveBlueLizards() + 1}`;
    const boxW = 54;
    const boxH = 30;

    pw.createDynamicBox(
      { id, kind: 'kitten', isStatic: false, tag: 'blue_lizard' },
      x,
      y,
      boxW,
      boxH,
      {
        density: 0.55,
        friction: 0.7,
        restitution: 0.15,
        linearDamping: 0.25,
        fixedRotation: true,
        gravityScale: 0,
        categoryBits: COLLISION_CATEGORY.KITTEN,
        maskBits: COLLISION_MASK.KITTEN,
      },
    );

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 2);
    let sprite: Phaser.GameObjects.Image | null = null;
    let bodyGraphics: Phaser.GameObjects.Graphics | null = null;
    const children: Phaser.GameObjects.GameObject[] = [];

    if (this.textures.exists('blue_lizard')) {
      sprite = this.add.image(0, 0, 'blue_lizard').setOrigin(0.5, 0.5);
      this.scaleImageToHeight(sprite, BLUE_LIZARD_DISPLAY_HEIGHT_PX);
      // Climbing UP the right wall initially
      sprite.setRotation(Math.PI * 0.5);
      children.push(sprite);
    } else {
      bodyGraphics = this.add.graphics();
      bodyGraphics.fillStyle(0x64748b, 1);
      bodyGraphics.fillRoundedRect(-24, -14, 48, 28, 10);
      bodyGraphics.lineStyle(3, 0x111827, 1);
      bodyGraphics.strokeRoundedRect(-24, -14, 48, 28, 10);
      children.push(bodyGraphics);
    }

    const maxHp = this.tuning.blueLizardMaxHp;
    const hpBar = this.createHpBar(44, 28);
    this.updateHpBar(hpBar, maxHp, maxHp, 0x3b82f6);

    const stunText = this.add
      .text(0, 42, '⚡', { fontSize: '15px' })
      .setOrigin(0.5)
      .setVisible(false);

    const bffBadge = this.add
      .text(0, 42, '💖 BFF', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#ec4899',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    children.push(hpBar.container, stunText, bffBadge);
    container.add(children);
    container.setSize(68, 46);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerup', () => {
      if (!this.didDragAim) {
        const runtime = this.kittens.get(id);
        if (runtime && !runtime.isBff) {
          this.selectTarget(id);
        }
      }
    });

    this.kittens.set(id, {
      id,
      variant: 'blue_lizard',
      label,
      hp: maxHp,
      maxHp,
      stunnedTurns: 0,
      justSpawned: true,
      removed: false,
      isBff: false,
      befriending: false,
      highFivedThisTurn: false,
      swiping: false,
      swipeElapsed: 0,
      swipeDefender: null,
      swipeHitApplied: false,
      swipeStartPos: { x, y },
      swipeTargetPos: { x, y },
      container,
      sprite,
      baseSpriteScaleX: sprite?.scaleX ?? 1,
      baseSpriteScaleY: sprite?.scaleY ?? 1,
      bodyGraphics,
      hpBar,
      stunText,
      bffBadge,
      hopping: false,
      hopStartX: x,
      hopStartY: y,
      hopTargetX: x,
      hopBaseY: BLUE_LIZARD_CEILING_Y,
      hopProgress: 0,
      hopReachesGiraffe: false,
      hopReachesBoss: false,
      guardJumpedThisTurn: false,
      guardJumping: false,
      guardJumpTimeLeft: 0,
      lizardStage: 'climbing_wall',
      lizardClimbProgress: 0,
      lizardStartY: y,
      idleAnimTimer:
        BLUE_LIZARD_LICK_MIN_SEC +
        Math.random() * (BLUE_LIZARD_LICK_MAX_SEC - BLUE_LIZARD_LICK_MIN_SEC),
      idleAnimActive: false,
      idleAnimElapsed: 0,
    });
  }

  private startPinkOogiBellyFlop(): void {
    const homePos = { ...this.preset.drClawPos };
    const slamPos: Vec2 = {
      x: clamp(homePos.x - 190, 500, this.currentWorldWidth - 260),
      y: FLOOR_Y - 56,
    };
    this.activePinkOogiBellyFlop = {
      elapsed: 0,
      homePos,
      slamPos,
      waggleSoundCount: 0,
      slammed: false,
      inchwormStarted: false,
      cameraPanWaitSec: 0,
      inchwormElapsed: 0,
      postStandHoldSec: 0,
    };
    this.setPinkOogiPose('belly_air');
    this.statusIcon = '💥';
    this.statusBanner = '🎀 PINK OOGI BELLY FLOP!!';
    this.spawnFloatingText(
      homePos.x - 40,
      homePos.y - 165,
      '🎀 BELLY FLOP!!',
      '#db2777',
      28,
    );
    this.pushLog('🎀 Pink Oogi leaped into the air for a BELLY FLOP barrage!');
  }

  private updatePinkOogiBellyFlop(rawDt: number, canBeginInchworm: boolean): void {
    const bf = this.activePinkOogiBellyFlop;
    if (!bf || !this.drClawContainer) {
      return;
    }

    bf.elapsed += rawDt;
    const t = bf.elapsed;
    const apexY = FLOOR_Y - 320;

    if (t < PINK_OOGI_BELLY_LEAP_SEC) {
      // Stage 1a: Spring high into the air!
      const p = clamp(t / PINK_OOGI_BELLY_LEAP_SEC, 0, 1);
      const easeOut = 1 - Math.pow(1 - p, 3);
      const x = Phaser.Math.Linear(bf.homePos.x, bf.slamPos.x, easeOut);
      const y = Phaser.Math.Linear(bf.homePos.y, apexY, easeOut);
      this.drClawContainer.setPosition(x, y);
      this.drClawSprite?.setRotation(Phaser.Math.Linear(0, -0.14, easeOut));
    } else if (t < PINK_OOGI_BELLY_WAGGLE_END_SEC) {
      // Stage 1b: Playful back-and-forth mid-air waggle!
      const wT = t - PINK_OOGI_BELLY_LEAP_SEC;
      const waggle = Math.sin(wT * 20);
      this.drClawContainer.setPosition(
        bf.slamPos.x + waggle * 34,
        apexY + Math.cos(wT * 10) * 10,
      );
      if (this.drClawSprite) {
        this.drClawSprite.setRotation(waggle * 0.24);
        this.drClawSprite.setScale(
          this.drClawBaseScaleX * (1 + Math.abs(waggle) * 0.08),
          this.drClawBaseScaleY * (1 - Math.abs(waggle) * 0.06),
        );
      }
      const expectedSounds = Math.floor(wT / 0.28) + 1;
      if (bf.waggleSoundCount < expectedSounds) {
        bf.waggleSoundCount = expectedSounds;
        this.sfx.playOogiWaggle();
      }
    } else if (t < PINK_OOGI_BELLY_SLAM_END_SEC) {
      // Stage 2: Rapid belly-flop plummet to the floor!
      const p = clamp(
        (t - PINK_OOGI_BELLY_WAGGLE_END_SEC) /
          Math.max(0.01, PINK_OOGI_BELLY_SLAM_END_SEC - PINK_OOGI_BELLY_WAGGLE_END_SEC),
        0,
        1,
      );
      const easeIn = p * p * p;
      this.drClawContainer.setPosition(
        bf.slamPos.x,
        Phaser.Math.Linear(apexY, bf.slamPos.y, easeIn),
      );
      this.drClawSprite?.setRotation(0);
    } else if (t < PINK_OOGI_BELLY_SPLAT_HOLD_SEC) {
      // Stage 2b: Giant pancake splashdown launching all Hairy Balls!
      if (!bf.slammed) {
        bf.slammed = true;
        this.setPinkOogiPose('belly_splat');
        this.drClawContainer.setPosition(bf.slamPos.x, bf.slamPos.y);
        this.sfx.playOogiBellyFlop();
        this.cameras?.main?.shake(280, 0.012);
        this.spawnBurstRing(bf.slamPos.x, bf.slamPos.y + 18, 160, 0xec4899, 0xfacc15);
        this.spawnFloatingText(
          bf.slamPos.x,
          bf.slamPos.y - 78,
          '💥 BELLY FLOP BARRAGE!!',
          '#db2777',
          26,
        );
        this.launchAllHairyBallsFromBellyFlop();
      }
      const holdP = clamp(
        (t - PINK_OOGI_BELLY_SLAM_END_SEC) /
          Math.max(0.01, PINK_OOGI_BELLY_SPLAT_HOLD_SEC - PINK_OOGI_BELLY_SLAM_END_SEC),
        0,
        1,
      );
      const squish = Math.sin(holdP * Math.PI) * 0.14;
      this.drClawSprite?.setScale(
        this.drClawBaseScaleX * (1 + squish),
        this.drClawBaseScaleY * (1 - squish * 0.7),
      );
    } else if (!canBeginInchworm) {
      // Hold pancake splat on the floor while camera tracks flying Hairy Balls & hero reactions!
      this.drClawContainer.setPosition(bf.slamPos.x, bf.slamPos.y);
      this.drClawSprite?.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
    } else if (bf.cameraPanWaitSec < PINK_OOGI_INCHWORM_CAM_WAIT_SEC) {
      // Give the camera a clean beat to glide right back to Pink Oogi before she inchworms!
      bf.cameraPanWaitSec += rawDt;
      this.drClawContainer.setPosition(bf.slamPos.x, bf.slamPos.y);
    } else if (bf.inchwormElapsed < PINK_OOGI_INCHWORM_DURATION_SEC) {
      // Stage 3: Clearly visible Inchworm Crawl-Back rightward to her boss home spot!
      if (!bf.inchwormStarted) {
        bf.inchwormStarted = true;
        this.setPinkOogiPose('inchworm');
      }
      bf.inchwormElapsed += rawDt;
      const crawlP = clamp(
        bf.inchwormElapsed / Math.max(0.01, PINK_OOGI_INCHWORM_DURATION_SEC),
        0,
        1,
      );
      // 4 distinct inchworm scoot steps (bunch up -> stretch forward!)
      const stepCount = 4;
      const stepPhase = crawlP * stepCount;
      const stepIdx = Math.floor(stepPhase);
      const localP = stepPhase - stepIdx;
      const stepEased = localP < 0.45 ? 0 : (localP - 0.45) / 0.55;
      const totalStepProgress = clamp((stepIdx + stepEased) / stepCount, 0, 1);

      const x = Phaser.Math.Linear(bf.slamPos.x, bf.homePos.x, totalStepProgress);
      const arch = Math.sin(localP * Math.PI);
      const y = FLOOR_Y - 72 - arch * 18;
      this.drClawContainer.setPosition(x, y);
      if (this.drClawSprite) {
        const stretchX = 1.18 - arch * 0.38;
        const stretchY = 0.86 + arch * 0.36;
        this.drClawSprite.setScale(
          this.drClawBaseScaleX * stretchX,
          this.drClawBaseScaleY * stretchY,
        );
        this.drClawSprite.setRotation(0);
      }
    } else if (bf.postStandHoldSec < PINK_OOGI_INCHWORM_POST_HOLD_SEC) {
      // Brief beat standing tall back at her home spot before panning back to Giraffe!
      if (this.pinkOogiPose !== 'idle') {
        this.setPinkOogiPose('idle');
        this.drClawContainer.setPosition(bf.homePos.x, bf.homePos.y);
        this.physicsWorld?.setBodyPositionScreen('dr_claw', bf.homePos.x, bf.homePos.y, 0);
      }
      bf.postStandHoldSec += rawDt;
    } else {
      // Finished! Cleanly release Belly Flop state so enemy turn can end and pan back to start.
      this.activePinkOogiBellyFlop = null;
      this.setPinkOogiPose('idle');
      this.drClawContainer.setPosition(bf.homePos.x, bf.homePos.y);
      this.physicsWorld?.setBodyPositionScreen('dr_claw', bf.homePos.x, bf.homePos.y, 0);
    }
  }

  private launchAllHairyBallsFromBellyFlop(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const baseSpeed = this.tuning.pinkOogiBellyFlopLaunchSpeedPx;
    let launchedCount = 0;

    for (const ball of this.kittens.values()) {
      if (ball.removed || ball.isBff || ball.variant !== 'hairy_ball') {
        continue;
      }
      ball.hopping = false;
      ball.swiping = false;
      ball.bellyFlopLaunched = true;
      ball.bellyFlopLaunchLife = 3.2;
      pw.setBodyGravityScale(ball.id, 0.55);
      const vx = -(baseSpeed + launchedCount * 95);
      const vy = -(260 + (launchedCount % 3) * 90);
      pw.setBodyVelocityScreen(ball.id, vx, vy);
      this.spawnBurstRing(ball.container.x, ball.container.y, 56, 0xec4899, 0xfef08a);
      launchedCount += 1;
    }

    if (launchedCount > 0) {
      this.pushLog(
        `💥 Pink Oogi's Belly Flop launched ${launchedCount} Hairy Ball${launchedCount > 1 ? 's' : ''} with enhanced damage!`,
      );
    }
  }

  private fireOogiEyeWave(targetHero: BlindableHeroId): void {
    if (this.activeEyeWave) {
      this.activeEyeWave.container.destroy(true);
      this.activeEyeWave = null;
    }
    const startX = (this.drClawContainer?.x ?? this.preset.drClawPos.x) - 64;
    const startY = (this.drClawContainer?.y ?? this.preset.drClawPos.y) - 42;
    const targetPos = this.getBlindHeroPos(targetHero);
    const dx = targetPos.x - startX;
    const dy = targetPos.y - startY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = this.tuning.pinkOogiEyeWaveSpeedPx;

    const container = this.add.container(startX, startY).setDepth(DEPTH_EFFECTS_FRONT + 4);
    const graphics = this.add.graphics();
    container.add(graphics);

    this.activeEyeWave = {
      id: `eye_wave_${this.nextEntitySeq++}`,
      targetHero,
      container,
      graphics,
      x: startX,
      y: startY,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      elapsed: 0,
      lifeLeft: EYE_WAVE_LIFETIME_SEC,
      hit: false,
    };
    this.drawEyeWaveVisual(this.activeEyeWave);
    this.sfx.playOogiEyeWave();
    this.drClawPoseTimer = 0.45;
    this.pushLog(
      `👁️ Pink Oogi fired an Eye Surgery gravity wave at ${targetHero === 'giraffe' ? 'Giraffe' : 'Liv Liv'}!`,
    );
  }

  private getBlindHeroPos(hero: BlindableHeroId): Vec2 {
    if (hero === 'livliv') {
      const liv = this.companions.get('livliv');
      if (liv) {
        return { x: liv.container.x, y: liv.container.y - 18 };
      }
    }
    return {
      x: this.giraffeContainer?.x ?? this.preset.giraffePos.x,
      y: (this.giraffeContainer?.y ?? this.preset.giraffePos.y) - 36,
    };
  }

  private drawEyeWaveVisual(wave: EyeWaveRuntime): void {
    const g = wave.graphics;
    g.clear();
    const pulse = 1 + Math.sin(wave.elapsed * 18) * 0.14;
    for (let ring = 0; ring < 3; ring += 1) {
      const r = (14 + ring * 11) * pulse;
      const alpha = 0.92 - ring * 0.24;
      g.lineStyle(5, 0x111827, alpha * 0.55);
      g.strokeCircle(ring * 14, Math.sin(wave.elapsed * 14 + ring) * 6, r);
      g.lineStyle(3.5, ring % 2 === 0 ? 0xa855f7 : 0xec4899, alpha);
      g.strokeCircle(ring * 14, Math.sin(wave.elapsed * 14 + ring) * 6, r);
    }
    g.fillStyle(0xfef08a, 0.9);
    g.fillCircle(-2, 0, 7);
  }

  private updateActiveEyeWave(dt: number): void {
    const wave = this.activeEyeWave;
    if (!wave || wave.hit) {
      return;
    }
    wave.elapsed += dt;
    wave.lifeLeft -= dt;

    // Check if Pinky or Stinky intercepts the gravity wave before it reaches Giraffe or Liv Liv!
    const blockerCandidates: Array<{
      id: CompanionId;
      x: number;
      y: number;
      radiusPx: number;
      sittingOut: boolean;
    }> = [];
    for (const id of ['stinky', 'pinky'] as const) {
      const comp = this.companions.get(id);
      if (comp && !comp.sittingOut) {
        blockerCandidates.push({
          id,
          x: comp.container.x,
          y: comp.container.y,
          radiusPx: id === 'stinky' ? 34 : 26,
          sittingOut: comp.sittingOut,
        });
      }
    }
    const blockerId = findEyeWaveBlocker(
      { x: wave.x, y: wave.y },
      EYE_WAVE_RADIUS_PX,
      blockerCandidates,
    );
    if (blockerId) {
      const blocker = this.companions.get(blockerId);
      const cfg = this.getCompanionConfig(blockerId);
      wave.hit = true;
      wave.container.destroy(true);
      this.activeEyeWave = null;
      const bx = blocker?.container.x ?? wave.x;
      const by = blocker?.container.y ?? wave.y;
      if (blocker) {
        this.flashContainer(blocker.container);
      }
      this.sfx.playCounterMove();
      this.spawnBurstRing(bx, by, 72, 0x38bdf8, 0xa855f7);
      this.focusCameraOnDamage(bx, 0.85);
      this.spawnFloatingText(
        bx,
        by - 62,
        `🛡️ ${cfg.name.toUpperCase()} BLOCKED EYE SURGERY!`,
        '#0284c7',
        22,
      );
      this.pushLog(`🛡️ ${cfg.name} blocked Pink Oogi's Eye Surgery gravity wave!`);
      this.emitSnapshot();
      return;
    }

    // Gentle homing toward the chosen hero so it smoothly curves across the 2560px room
    const targetPos = this.getBlindHeroPos(wave.targetHero);
    const dx = targetPos.x - wave.x;
    const dy = targetPos.y - wave.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= EYE_WAVE_RADIUS_PX + 28) {
      wave.hit = true;
      wave.container.destroy(true);
      this.activeEyeWave = null;
      this.applyHeroBlind(wave.targetHero);
      return;
    }

    const speed = this.tuning.pinkOogiEyeWaveSpeedPx;
    wave.vx = (dx / Math.max(1, dist)) * speed;
    wave.vy = (dy / Math.max(1, dist)) * speed;
    wave.x += wave.vx * dt;
    wave.y += wave.vy * dt;
    wave.container.setPosition(wave.x, wave.y);
    this.drawEyeWaveVisual(wave);

    if (wave.lifeLeft <= 0 || wave.x < -80 || wave.x > this.currentWorldWidth + 80) {
      wave.hit = true;
      wave.container.destroy(true);
      this.activeEyeWave = null;
    }
  }

  private applyHeroBlind(hero: BlindableHeroId): void {
    const pos = this.getBlindHeroPos(hero);
    if (hero === 'giraffe') {
      if (this.giraffeBlind) {
        return;
      }
      this.giraffeBlind = true;
      this.cancelIdleFidget('giraffe', false);
      this.setGiraffePose('idle');
    } else {
      if (this.livLivBlind) {
        return;
      }
      this.livLivBlind = true;
      this.cancelIdleFidget('livliv', false);
      this.setLivLivPose('idle');
    }

    this.sfx.playOogiEyeWave();
    this.spawnBurstRing(pos.x, pos.y - 18, 64, 0xa855f7, 0xec4899);
    this.focusCameraOnDamage(pos.x, 0.85);
    const heroName = hero === 'giraffe' ? 'Giraffe' : 'Liv Liv';
    this.spawnFloatingText(
      pos.x,
      pos.y - 94,
      `🙈 ${heroName.toUpperCase()} BLIND!`,
      '#a855f7',
      23,
    );
    this.pushLog(
      `🙈 Pink Oogi stole ${heroName}'s eyes! Hit Pink Oogi to get them back!`,
    );

    // Spawn floating stolen_eyes sprite that zips back across the room to orbit Pink Oogi!
    if (this.textures.exists('stolen_eyes')) {
      const eyesSprite = this.add
        .image(pos.x, pos.y - 26, 'stolen_eyes')
        .setDepth(DEPTH_EFFECTS_FRONT + 6);
      this.scaleImageToHeight(eyesSprite, 48);
      const orbitPhase = this.stolenEyesVisuals.length * Math.PI;
      const visual: StolenEyesVisual = { hero, sprite: eyesSprite, orbitPhase };
      this.stolenEyesVisuals.push(visual);
      const bossPos = this.drClawContainer ?? this.preset.drClawPos;
      this.tweens.add({
        targets: eyesSprite,
        x: bossPos.x - 56,
        y: bossPos.y - 96,
        duration: 780,
        ease: 'Cubic.easeInOut',
      });
    }

    this.emitSnapshot();
  }

  private returnStolenEyesFromOogi(): void {
    if (!this.giraffeBlind && !this.livLivBlind) {
      return;
    }
    const wasGiraffeBlind = this.giraffeBlind;
    const wasLivLivBlind = this.livLivBlind;
    this.giraffeBlind = false;
    this.livLivBlind = false;

    if (wasGiraffeBlind) {
      this.setGiraffePose('idle');
    }
    if (wasLivLivBlind) {
      this.setLivLivPose('idle');
    }

    this.sfx.playEyesReturned();
    this.pushLog('👀 Pink Oogi took damage and returned the stolen eyes!');

    for (const visual of this.stolenEyesVisuals.splice(0)) {
      const targetPos = this.getBlindHeroPos(visual.hero);
      this.tweens.killTweensOf(visual.sprite);
      this.tweens.add({
        targets: visual.sprite,
        x: targetPos.x,
        y: targetPos.y - 24,
        scaleX: visual.sprite.scaleX * 0.5,
        scaleY: visual.sprite.scaleY * 0.5,
        alpha: 0,
        duration: 620,
        ease: 'Back.easeIn',
        onComplete: () => {
          visual.sprite.destroy();
          this.spawnBurstRing(targetPos.x, targetPos.y - 24, 52, 0xfacc15, 0x22c55e);
          this.spawnFloatingText(
            targetPos.x,
            targetPos.y - 84,
            '👀 EYES BACK!',
            '#16a34a',
            22,
          );
        },
      });
    }

    this.emitSnapshot();
  }

  private updateStolenEyesOrbit(rawDt: number): void {
    if (this.stolenEyesVisuals.length === 0 || !this.drClawContainer) {
      return;
    }
    const bx = this.drClawContainer.x;
    const by = this.drClawContainer.y - 96;
    for (const visual of this.stolenEyesVisuals) {
      if (this.tweens.isTweening(visual.sprite)) {
        continue;
      }
      visual.orbitPhase += rawDt * 2.8;
      visual.sprite.setPosition(
        bx + Math.cos(visual.orbitPhase) * 68,
        by + Math.sin(visual.orbitPhase * 1.5) * 18,
      );
      visual.sprite.setRotation(Math.sin(visual.orbitPhase * 2) * 0.14);
    }
  }

  private triggerPinkOogiPincushion(comp: CompanionRuntime): void {
    if (!this.isPinkOogiBoss() || this.drClawHp <= 0 || comp.sittingOut) {
      return;
    }
    this.setPinkOogiPose('pincushion');
    this.drClawPoseTimer = PINK_OOGI_PINCUSHION_HOLD_SEC;
    this.sfx.playOogiPincushion();
    this.triggerSlowMo(0.42, 0.45, 0.24);

    const turns = Math.max(1, Math.round(this.tuning.pinkOogiPincushionPoisonTurns));
    comp.poisonTurnsLeft = Math.max(comp.poisonTurnsLeft, turns);
    comp.poisonedThisTurn = true;
    this.updateCompanionPoisonVisuals(comp);

    const bx = this.drClawContainer?.x ?? this.preset.drClawPos.x;
    const by = this.drClawContainer?.y ?? this.preset.drClawPos.y;
    this.spawnBurstRing(bx, by, 128, 0x84cc16, 0xec4899);
    this.focusCameraOnDamage(bx, CAMERA_DAMAGE_SPOTLIGHT_SEC);
    this.spawnFloatingText(
      bx - 20,
      by - 152,
      '📌 PINCUSHION! POISONED!',
      '#65a30d',
      24,
    );
    const cfg = this.getCompanionConfig(comp.id);
    this.pushLog(
      `📌 Pink Oogi's Pincushion counterstrike poisoned ${cfg.name} for ${turns} turn${turns > 1 ? 's' : ''}!`,
    );
    this.emitSnapshot();
  }

  private updateMinionIdles(rawDt: number): void {
    for (const m of this.kittens.values()) {
      if (m.removed || m.swiping || m.befriending) {
        continue;
      }
      if (m.variant === 'hairy_ball' && m.sprite) {
        if (m.hopping || m.bellyFlopLaunched) {
          // Spin rapidly as it rolls or flies!
          m.sprite.rotation -= (m.bellyFlopLaunched ? 18 : 9) * rawDt;
          continue;
        }
        // Idle animation: waving spikes!
        m.idleAnimTimer = (m.idleAnimTimer ?? 0) + rawDt;
        const step = Math.floor(m.idleAnimTimer / HAIRY_BALL_IDLE_TOGGLE_SEC);
        const wantWave = step % 2 === 1;
        if (wantWave !== Boolean(m.idleAnimActive)) {
          m.idleAnimActive = wantWave;
          const key = wantWave ? 'hairy_ball_idle_wave' : 'hairy_ball';
          if (this.textures.exists(key)) {
            m.sprite.setTexture(key);
            this.scaleImageToHeight(m.sprite, HAIRY_BALL_DISPLAY_HEIGHT_PX);
            m.baseSpriteScaleX = m.sprite.scaleX;
            m.baseSpriteScaleY = m.sprite.scaleY;
          }
        }
        m.sprite.setRotation(Math.sin(this.sceneElapsedSec * 5.2) * 0.09);
      } else if (m.variant === 'blue_lizard' && m.sprite) {
        if (
          m.lizardStage === 'climbing_wall' ||
          m.lizardStage === 'drop_telegraph' ||
          m.lizardStage === 'dropping' ||
          m.hopping
        ) {
          continue;
        }
        // Idle animation: periodic tongue eyeball lick!
        if (!m.idleAnimActive) {
          m.idleAnimTimer = (m.idleAnimTimer ?? BLUE_LIZARD_LICK_MIN_SEC) - rawDt;
          if (m.idleAnimTimer <= 0) {
            m.idleAnimActive = true;
            m.idleAnimElapsed = 0;
            if (this.textures.exists('blue_lizard_idle_lick')) {
              m.sprite.setTexture('blue_lizard_idle_lick');
              this.scaleImageToHeight(m.sprite, BLUE_LIZARD_DISPLAY_HEIGHT_PX);
              m.baseSpriteScaleX = m.sprite.scaleX;
              m.baseSpriteScaleY = m.sprite.scaleY;
            }
          }
        } else {
          m.idleAnimElapsed = (m.idleAnimElapsed ?? 0) + rawDt;
          if (m.idleAnimElapsed >= BLUE_LIZARD_LICK_DURATION_SEC) {
            m.idleAnimActive = false;
            m.idleAnimElapsed = 0;
            m.idleAnimTimer =
              BLUE_LIZARD_LICK_MIN_SEC +
              Math.random() * (BLUE_LIZARD_LICK_MAX_SEC - BLUE_LIZARD_LICK_MIN_SEC);
            if (this.textures.exists('blue_lizard')) {
              m.sprite.setTexture('blue_lizard');
              this.scaleImageToHeight(m.sprite, BLUE_LIZARD_DISPLAY_HEIGHT_PX);
              m.baseSpriteScaleX = m.sprite.scaleX;
              m.baseSpriteScaleY = m.sprite.scaleY;
            }
          }
        }
      }
    }
  }

  private focusCameraOnDamage(x: number, holdSec = CAMERA_DAMAGE_SPOTLIGHT_SEC): void {
    if (this.currentWorldWidth <= WORLD_WIDTH || !Number.isFinite(x)) {
      return;
    }
    this.cameraSpotlightX = clamp(x, 0, this.currentWorldWidth);
    this.cameraSpotlightLeft = Math.max(this.cameraSpotlightLeft, holdSec);
  }

  private updateCameraPanning(rawDt: number): void {
    const cam = this.cameras?.main;
    if (!cam) {
      return;
    }
    const maxScroll = Math.max(0, this.currentWorldWidth - WORLD_WIDTH);
    if (maxScroll <= 0) {
      cam.scrollX = 0;
      this.cameraTargetScrollX = 0;
      this.cameraSpotlightLeft = 0;
      return;
    }

    if (this.cameraSpotlightLeft > 0) {
      this.cameraSpotlightLeft = Math.max(0, this.cameraSpotlightLeft - rawDt);
      if (this.cameraSpotlightLeft <= 0) {
        this.cameraSpotlightX = null;
      }
    }

    // 1. Opening panoramic glide from Boss Pink Oogi (right) back to Giraffe & friends (left)
    if (this.openingPanActive) {
      if (this.phase !== 'player_setup' || this.planningStep !== 'pick_toys') {
        this.openingPanActive = false;
      } else {
        this.openingPanElapsed += rawDt;
        if (this.openingPanElapsed < CAMERA_OPENING_HOLD_SEC) {
          cam.scrollX = maxScroll;
          return;
        }
        const panP = clamp(
          (this.openingPanElapsed - CAMERA_OPENING_HOLD_SEC) /
            Math.max(0.01, CAMERA_OPENING_PAN_SEC),
          0,
          1,
        );
        const eased =
          panP < 0.5
            ? 4 * panP * panP * panP
            : 1 - Math.pow(-2 * panP + 2, 3) / 2;
        cam.scrollX = Phaser.Math.Linear(maxScroll, 0, eased);
        if (panP >= 1) {
          this.openingPanActive = false;
          cam.scrollX = 0;
        }
        return;
      }
    }

    // 2. Contextual smooth panning for Aiming, Launching, Super Stink, Settling, and Enemy Turn
    let focusX = this.preset.giraffePos.x + 260;
    let lerpRate = CAMERA_SMOOTH_LERP_RATE;

    const allowDamageSpotlight =
      this.cameraSpotlightLeft > 0 &&
      this.cameraSpotlightX !== null &&
      this.phase !== 'player_setup' &&
      !(this.activePinkOogiBellyFlop && this.activePinkOogiBellyFlop.inchwormStarted);

    if (allowDamageSpotlight && this.cameraSpotlightX !== null) {
      focusX = this.cameraSpotlightX;
      lerpRate = CAMERA_DAMAGE_LERP_RATE;
    } else if (this.phase === 'player_setup') {
      if (this.planningStep === 'pick_toys') {
        focusX = WORLD_WIDTH * 0.5;
      } else {
        const aimId = this.getEffectiveAimCompanionId();
        const aimComp = aimId ? this.companions.get(aimId) : undefined;
        const targetPos = this.resolveTargetPosition(aimComp?.targetId ?? null);
        // Frame the target and incoming dotted arc cleanly!
        focusX = targetPos.x - 160;
      }
    } else if (
      this.phase === 'player_launching' ||
      this.phase === 'super_stink' ||
      this.phase === 'settling'
    ) {
      if (this.activeBlowoutProjectile && !this.activeBlowoutProjectile.done) {
        focusX =
          this.activeBlowoutProjectile.x +
          (this.activeBlowoutProjectile.direction === 'right' ? 280 : -280);
        lerpRate = CAMERA_BLOWOUT_LERP_RATE;
      } else if (this.activeBlowoutAnim) {
        focusX = this.preset.giraffePos.x + 140;
      } else if (this.activeDiaperProjectile && !this.activeDiaperProjectile.exploded) {
        focusX = this.activeDiaperProjectile.container.x + 120;
      } else {
        const activeToys: Array<{ id: CompanionId; x: number; speedPx: number }> = [];
        for (const comp of this.companions.values()) {
          if (comp.activeOnField && !comp.sittingOut) {
            const vel = this.physicsWorld?.getBodyVelocityScreen(comp.id);
            const speedPx = vel ? Math.hypot(vel.x, vel.y) : 0;
            activeToys.push({ id: comp.id, x: comp.container.x, speedPx });
          }
        }
        const anyFastToy = activeToys.some((t) => t.speedPx > 140);
        // If no toy is actively flying fast (especially during settling!), pan directly to
        // whichever moving body is still awake and preventing the turn from ending!
        const unsettledBody =
          !anyFastToy && this.physicsWorld
            ? this.physicsWorld.getFastestAwakeDynamicBody(
                this.tuning.settleSpeedThresholdMps,
              )
            : null;
        if (unsettledBody) {
          focusX = unsettledBody.x;
        } else {
          const trackedX = pickCameraLaunchFocusX(
            activeToys,
            this.lastLaunchedCompanionId,
          );
          if (trackedX !== null) {
            focusX = trackedX + 120;
          } else if (this.waitingManualSecondLaunch) {
            const secondId = this.getManualSecondCompanionId();
            const secondComp = secondId ? this.companions.get(secondId) : undefined;
            focusX = this.resolveTargetPosition(secondComp?.targetId ?? null).x - 160;
          }
        }
      }
    } else if (this.phase === 'enemy_turn') {
      if (this.activeEyeWave && !this.activeEyeWave.hit) {
        focusX = this.activeEyeWave.x - 120;
      } else if (
        this.activePinkOogiBellyFlop &&
        !this.activePinkOogiBellyFlop.slammed
      ) {
        focusX = this.preset.drClawPos.x - 220;
      } else if (this.oogiEyeWindupPending) {
        focusX = this.preset.drClawPos.x - 220;
      } else {
        // Track leftmost flying Belly Flop Hairy Ball, dropping Blue Lizard, or moving threat!
        let threatX: number | null = null;
        for (const m of this.kittens.values()) {
          if (m.removed || m.isBff) {
            continue;
          }
          if (
            m.bellyFlopLaunched ||
            m.lizardStage === 'drop_telegraph' ||
            m.lizardStage === 'dropping' ||
            m.hopping ||
            m.swiping
          ) {
            if (threatX === null || m.container.x < threatX) {
              threatX = m.container.x;
            }
          }
        }
        if (threatX !== null) {
          focusX = threatX - 100;
        } else if (this.activePinkOogiBellyFlop) {
          // Pan cleanly back right to Pink Oogi to watch her full inchworm crawl-back!
          focusX = (this.drClawContainer?.x ?? this.preset.drClawPos.x) - 180;
        } else {
          // Follow hopping companions back to Giraffe
          for (const comp of this.companions.values()) {
            if (comp.activeOnField && comp.hoppingBack && !comp.sittingOut) {
              focusX = comp.container.x;
              break;
            }
          }
        }
      }
    } else if (this.phase === 'victory') {
      focusX = this.preset.drClawPos.x - 200;
    } else if (this.phase === 'defeat') {
      focusX = WORLD_WIDTH * 0.5;
    }

    this.cameraTargetScrollX = computeWideCameraScrollX(
      focusX,
      this.currentWorldWidth,
      WORLD_WIDTH,
    );
    const alpha = 1 - Math.exp(-lerpRate * rawDt);
    cam.scrollX = Phaser.Math.Linear(cam.scrollX, this.cameraTargetScrollX, alpha);
  }

  private drawKittenShape(
    g: Phaser.GameObjects.Graphics,
    isBff: boolean,
  ): void {
    g.clear();
    const hw = KITTEN_WIDTH_PX * 0.5;
    const hh = KITTEN_HEIGHT_PX * 0.5;

    if (isBff) {
      // Bright cheerful Pink & Sky-Blue BFF Outfit with soft heart glow
      g.fillStyle(0xf472b6, 1);
      g.fillRoundedRect(-hw, -hh, KITTEN_WIDTH_PX, KITTEN_HEIGHT_PX, 12);
      // Sky-blue BFF bandana/cape strip
      g.fillStyle(0x38bdf8, 1);
      g.fillRoundedRect(-hw + 3, 4, KITTEN_WIDTH_PX - 6, hh - 6, 6);
      g.lineStyle(3, 0xbe185d, 1);
      g.strokeRoundedRect(-hw, -hh, KITTEN_WIDTH_PX, KITTEN_HEIGHT_PX, 12);
    } else {
      g.fillStyle(0xf97316, 1);
      g.fillRoundedRect(-hw, -hh, KITTEN_WIDTH_PX, KITTEN_HEIGHT_PX, 12);
      g.lineStyle(3, 0x9a3412, 1);
      g.strokeRoundedRect(-hw, -hh, KITTEN_WIDTH_PX, KITTEN_HEIGHT_PX, 12);
    }
  }

  private fireDrClawHairball(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const startX = this.preset.drClawPos.x + DR_CLAW_MOUTH_OFFSET_X;
    const startY = this.preset.drClawPos.y + DR_CLAW_MOUTH_OFFSET_Y;
    const aimPoint = this.pickHairballAimPoint();
    const dx = aimPoint.x - startX;
    const dy = aimPoint.y - startY;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const speed = this.tuning.drClawHairballSpeedPx;

    // Slight upward lift to compensate for low hairball gravity
    const vx = (dx / dist) * speed;
    const vy = (dy / dist) * speed - 42;

    const id = `hairball_${this.nextEntitySeq++}`;
    pw.createDynamicCircle(
      { id, kind: 'hairball', isStatic: false },
      startX,
      startY,
      HAIRBALL_RADIUS_PX,
      {
        density: 0.6,
        friction: 0.2,
        restitution: 0.1,
        linearDamping: 0.02,
        isBullet: true,
        gravityScale: HAIRBALL_GRAVITY_SCALE,
        categoryBits: COLLISION_CATEGORY.HAIRBALL,
        maskBits: COLLISION_MASK.HAIRBALL,
      },
    );
    pw.setBodyVelocityScreen(id, vx, vy);

    const container = this.add.container(startX, startY).setDepth(DEPTH_ENTITIES + 3);
    if (this.textures.exists('hairball')) {
      const sprite = this.add
        .image(0, 0, 'hairball')
        .setDisplaySize(44, 44)
        .setOrigin(0.5, 0.5);
      container.add(sprite);
    } else {
      const g = this.add.graphics();
      g.fillStyle(0x6b21a8, 1);
      g.fillCircle(0, 0, HAIRBALL_RADIUS_PX);
      g.lineStyle(3, 0xd8b4fe, 1);
      g.strokeCircle(0, 0, HAIRBALL_RADIUS_PX);
      container.add(g);
    }

    this.activeHairball = {
      id,
      lifeLeft: HAIRBALL_LIFETIME_SEC,
      container,
      destroyed: false,
    };

    this.sfx.playHairball();
    this.pushLog('🟣 Dr. Claw launched a Hairball!');
  }

  private pickHairballAimPoint(): Vec2 {
    for (const comp of this.companions.values()) {
      if (comp.activeOnField && comp.hoppingBack && !comp.sittingOut) {
        return { x: comp.container.x - 40, y: comp.container.y };
      }
    }
    return { x: this.preset.giraffePos.x, y: this.preset.giraffePos.y + 8 };
  }

  private updateEnemyTurnPhase(dt: number, rawDt = dt): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    this.enemyTurnElapsed += dt;

    // Dr. Claw Hairball Cough & Spit choreography (1.20s windup)
    if (this.hairballPendingFire) {
      this.hairballWindupLeft = Math.max(0, this.hairballWindupLeft - rawDt);
      const progress = clamp(1 - this.hairballWindupLeft / HAIRBALL_WINDUP_SEC, 0, 1);
      const clawPos = this.preset.drClawPos;

      if (progress < 0.38) {
        // Stage 1: First Heave ("HACK!")
        if (this.hairballCoughStage < 1) {
          this.hairballCoughStage = 1;
          this.setDrClawPose('cough');
          this.sfx.playHairballCough();
          this.spawnFloatingText(
            clawPos.x - 16,
            clawPos.y - 106,
            'HACK!',
            '#fef08a',
            24,
          );
        }
        const heave = Math.sin((progress / 0.38) * Math.PI);
        if (this.drClawSprite) {
          this.drClawSprite.setScale(
            this.drClawBaseScaleX * (1 + 0.08 * heave),
            this.drClawBaseScaleY * (1 - 0.09 * heave),
          );
        }
        if (this.drClawContainer) {
          const jitterX = Math.sin(this.sceneElapsedSec * 52) * 3;
          const jitterY = Math.cos(this.sceneElapsedSec * 44) * 2.5;
          this.drClawContainer.setPosition(clawPos.x + jitterX, clawPos.y + jitterY);
        }
      } else if (progress < 0.78) {
        // Stage 2: Second Deeper Heave ("HURK!")
        if (this.hairballCoughStage < 2) {
          this.hairballCoughStage = 2;
          this.sfx.playHairballCough();
          this.spawnFloatingText(
            clawPos.x - 20,
            clawPos.y - 112,
            'HURK!',
            '#fde047',
            26,
          );
        }
        const heave = Math.sin(((progress - 0.38) / 0.4) * Math.PI);
        if (this.drClawSprite) {
          this.drClawSprite.setScale(
            this.drClawBaseScaleX * (1 + 0.14 * heave),
            this.drClawBaseScaleY * (1 - 0.15 * heave),
          );
        }
        if (this.drClawContainer) {
          const jitterX = Math.sin(this.sceneElapsedSec * 68) * 5;
          const jitterY = Math.cos(this.sceneElapsedSec * 58) * 4;
          this.drClawContainer.setPosition(clawPos.x + jitterX, clawPos.y + jitterY);
        }
      } else {
        // Stage 3: Wide-Open Spit!
        if (this.hairballCoughStage < 3) {
          this.hairballCoughStage = 3;
          this.setDrClawPose('spit');
          if (this.drClawContainer) {
            this.drClawContainer.setPosition(clawPos.x - 14, clawPos.y);
          }
          this.spawnHairballSpitBurst(
            clawPos.x + DR_CLAW_MOUTH_OFFSET_X,
            clawPos.y + DR_CLAW_MOUTH_OFFSET_Y,
          );
          this.triggerSlowMo(0.48, 0.36, 0.22);
        }
        if (this.drClawSprite) {
          this.drClawSprite.setScale(
            this.drClawBaseScaleX * 1.07,
            this.drClawBaseScaleY * 0.95,
          );
        }
        if (this.hairballWindupLeft <= 0) {
          this.hairballPendingFire = false;
          this.hairballCoughStage = 0;
          this.fireDrClawHairball();
          this.drClawPoseTimer = DR_CLAW_SPIT_HOLD_SEC;
        }
      }
    }

    // Update hairball watchdog
    if (this.activeHairball && !this.activeHairball.destroyed) {
      this.activeHairball.lifeLeft -= dt;
      const pos = this.activeHairball.container;
      if (
        this.activeHairball.lifeLeft <= 0 ||
        pos.x < 0 ||
        pos.x > this.currentWorldWidth ||
        pos.y > WORLD_HEIGHT
      ) {
        this.destroyHairball(false);
      }
    }

    // Pink Oogi Eye Surgery windup & wave flight
    if (this.oogiEyeWindupPending) {
      this.oogiEyeWindupLeft = Math.max(0, this.oogiEyeWindupLeft - rawDt);
      const bossPos = this.preset.drClawPos;
      if (this.drClawContainer) {
        const wobble = Math.sin(this.sceneElapsedSec * 36) * 4;
        this.drClawContainer.setPosition(bossPos.x - 10 + wobble, bossPos.y);
      }
      if (this.oogiEyeWindupLeft <= 0) {
        this.oogiEyeWindupPending = false;
        const targetHero = this.oogiEyeTargetHero ?? 'giraffe';
        this.oogiEyeTargetHero = null;
        this.fireOogiEyeWave(targetHero);
      }
    }
    if (this.activeEyeWave && !this.activeEyeWave.hit) {
      this.updateActiveEyeWave(dt);
    }

    // Odie Shake Special Attack choreography (runs on rawDt during slow-mo!)
    if (this.activeOdieShake) {
      this.updateOdieShake(rawDt);
    }

    // Odie Sonic Bark windup choreography
    if (this.odieBarkPendingFire) {
      this.odieBarkWindupLeft = Math.max(0, this.odieBarkWindupLeft - rawDt);
      const progress = clamp(1 - this.odieBarkWindupLeft / ODIE_BARK_WINDUP_SEC, 0, 1);
      const bossPos = this.preset.drClawPos;
      if (this.drClawSprite) {
        // Crouch & big deep inhale before the massive WOOF!
        const inhale = Math.sin(progress * Math.PI * 0.85);
        this.drClawSprite.setScale(
          this.drClawBaseScaleX * (1 + 0.14 * inhale),
          this.drClawBaseScaleY * (1 - 0.12 * inhale),
        );
      }
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(
          bossPos.x + progress * 10,
          bossPos.y + progress * 5,
        );
      }
      if (this.odieBarkWindupLeft <= 0) {
        this.odieBarkPendingFire = false;
        this.fireOdieSonicBark();
      }
    }

    // Update Odie's Sonic Bark projectile
    if (this.activeSonicBark && !this.activeSonicBark.destroyed) {
      this.updateSonicBark(dt);
    }

    // Update simultaneous companion hop-back (pauses in place while a kitten is swiping it)
    let anyCompanionHopping = false;
    const returnSpeed = Math.max(60, this.tuning.companionReturnSpeedPx);
    const returnArcHeight = Math.max(0, this.tuning.companionReturnArcHeightPx);
    for (const comp of this.companions.values()) {
      if (!comp.activeOnField || !comp.hoppingBack || comp.sittingOut) {
        continue;
      }
      anyCompanionHopping = true;
      if (comp.pausedForSwipe) {
        if (comp.sprite) {
          comp.sprite.setScale(comp.baseSpriteScaleX, comp.baseSpriteScaleY);
        }
        continue;
      }

      const dist = Math.max(
        80,
        Math.hypot(
          comp.restPos.x - comp.hopStart.x,
          comp.restPos.y - comp.hopStart.y,
        ),
      );
      comp.hopProgress = clamp(
        comp.hopProgress + (dt * returnSpeed) / dist,
        0,
        1,
      );
      const t = comp.hopProgress;
      const hopCount = Math.max(1, Math.round(dist / 220));
      const hx = Phaser.Math.Linear(comp.hopStart.x, comp.restPos.x, t);
      const baseLineY = Phaser.Math.Linear(comp.hopStart.y, comp.restPos.y, t);
      const sinArc = Math.abs(Math.sin(t * Math.PI * hopCount));
      const arcLift = sinArc * returnArcHeight;
      const hy = baseLineY - arcLift;

      this.physicsWorld?.setBodyPositionScreen(comp.id, hx, hy, 0);
      this.physicsWorld?.setBodyVelocityScreen(comp.id, 0, 0);
      comp.container.setPosition(hx, hy);
      comp.container.setRotation(0);

      // Cute hop squash-and-stretch (stretched at apex, squashed on landing)
      if (comp.sprite) {
        const sx = Phaser.Math.Linear(1.1, 0.92, sinArc);
        const sy = Phaser.Math.Linear(0.9, 1.1, sinArc);
        comp.sprite.setScale(comp.baseSpriteScaleX * sx, comp.baseSpriteScaleY * sy);
      }

      // Check proximity intercept with hopping kittens
      this.checkCompanionKittenIntercept(comp);

      if (comp.sittingOut || comp.pausedForSwipe) {
        continue;
      }

      if (comp.hopProgress >= 1) {
        this.finishCompanionHopBack(comp);
      }
    }

    // Update hopping / rolling / ceiling-crawling / climbing / dropping minions
    let anyKittenHopping = false;
    let anyBellyFlopBallFlying = false;
    for (const kitten of Array.from(this.kittens.values())) {
      if (kitten.removed || kitten.swiping) {
        continue;
      }

      // Blue Lizard climbing up the right wall to the ceiling right after spawning
      if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'climbing_wall') {
        anyKittenHopping = true;
        kitten.lizardClimbProgress = clamp(
          (kitten.lizardClimbProgress ?? 0) + dt / BLUE_LIZARD_CLIMB_SEC,
          0,
          1,
        );
        const wallX = this.currentWorldWidth - WALL_THICKNESS - 26;
        const nextY = Phaser.Math.Linear(
          kitten.lizardStartY ?? FLOOR_Y - 120,
          BLUE_LIZARD_CEILING_Y,
          kitten.lizardClimbProgress,
        );
        kitten.container.setPosition(wallX, nextY);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, wallX, nextY, 0);
        this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
        if (kitten.lizardClimbProgress >= 1) {
          kitten.lizardStage = 'ceiling_idle';
          if (kitten.sprite) {
            kitten.sprite.setRotation(0);
            kitten.sprite.setFlipY(true);
          }
          // Scoot slightly inward onto the ceiling from the corner
          const ceilingX = this.currentWorldWidth - WALL_THICKNESS - 92;
          kitten.container.setPosition(ceilingX, BLUE_LIZARD_CEILING_Y);
          this.physicsWorld?.setBodyPositionScreen(kitten.id, ceilingX, BLUE_LIZARD_CEILING_Y, 0);
        }
        continue;
      }

      // Blue Lizard telegraphing on ceiling right above its target before letting go!
      if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'drop_telegraph') {
        anyKittenHopping = true;
        kitten.lizardDropTelegraphLeft = Math.max(
          0,
          (kitten.lizardDropTelegraphLeft ?? BLUE_LIZARD_DROP_TELEGRAPH_SEC) - rawDt,
        );
        const baseX = kitten.lizardDropStartX ?? kitten.container.x;
        const wiggleX = Math.sin(this.sceneElapsedSec * 42) * 6;
        const peelY =
          BLUE_LIZARD_CEILING_Y +
          (1 - kitten.lizardDropTelegraphLeft / BLUE_LIZARD_DROP_TELEGRAPH_SEC) * 14;
        kitten.container.setPosition(baseX + wiggleX, peelY);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, baseX + wiggleX, peelY, 0);
        this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
        if (kitten.sprite) {
          kitten.sprite.setRotation(Math.sin(this.sceneElapsedSec * 36) * 0.22);
        }
        if (kitten.lizardDropTelegraphLeft <= 0) {
          kitten.lizardStage = 'dropping';
          kitten.lizardDropElapsed = 0;
          kitten.lizardStartY = peelY;
          kitten.lizardDropStartX = baseX;
          if (kitten.sprite) {
            kitten.sprite.setFlipY(false);
            kitten.sprite.setRotation(0);
          }
          this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
          this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
          this.triggerSlowMo(0.55, 0.72, 0.25);
        }
        continue;
      }

      // Blue Lizard dropping smoothly & clearly from ceiling down onto a hero!
      if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'dropping') {
        anyKittenHopping = true;
        kitten.lizardDropElapsed = (kitten.lizardDropElapsed ?? 0) + rawDt;
        const dropP = clamp(
          kitten.lizardDropElapsed / BLUE_LIZARD_DROP_FALL_SEC,
          0,
          1,
        );
        // Smooth readable ease-in-quad descent with playful falling sway!
        const eased = dropP * dropP;
        const startY = kitten.lizardStartY ?? BLUE_LIZARD_CEILING_Y;
        const endY = FLOOR_Y - 24;
        const baseX = kitten.lizardDropStartX ?? kitten.container.x;
        const swayX = Math.sin(dropP * Math.PI * 3) * 14 * (1 - dropP * 0.6);
        const curX = baseX + swayX;
        const curY = Phaser.Math.Linear(startY, endY, eased);

        kitten.container.setPosition(curX, curY);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, curX, curY, 0);
        this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
        if (kitten.sprite) {
          kitten.sprite.setRotation(Math.cos(dropP * Math.PI * 3) * 0.28);
        }

        // Check proximity to active companion or Giraffe
        let hitDefender: 'giraffe' | CompanionId | null = null;
        for (const comp of this.companions.values()) {
          if (comp.activeOnField && !comp.sittingOut) {
            if (Math.hypot(comp.container.x - curX, comp.container.y - curY) < 62) {
              hitDefender = comp.id;
              break;
            }
          }
        }
        if (!hitDefender && this.giraffeContainer) {
          if (
            Math.hypot(
              this.giraffeContainer.x - curX,
              this.giraffeContainer.y - curY,
            ) < 76
          ) {
            hitDefender = 'giraffe';
          }
        }

        if (hitDefender) {
          kitten.lizardStage = 'grounded';
          kitten.sprite?.setRotation(0);
          this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
          this.resolveKittenSwipeAndCounter(kitten, hitDefender);
        } else if (dropP >= 1) {
          kitten.lizardStage = 'grounded';
          kitten.sprite?.setRotation(0);
          this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
          if (Math.abs(curX - this.preset.giraffePos.x) < 120) {
            this.resolveKittenSwipeAndCounter(kitten, 'giraffe');
          }
        }
        continue;
      }

      // Belly Flop launched Hairy Ball flying across the room!
      if (kitten.variant === 'hairy_ball' && kitten.bellyFlopLaunched) {
        kitten.bellyFlopLaunchLife = Math.max(0, (kitten.bellyFlopLaunchLife ?? 0) - dt);
        this.stinkTrails.push({
          x: kitten.container.x,
          y: kitten.container.y,
          life: 0.32,
          color: 0xec4899,
        });
        const vel = this.physicsWorld?.getBodyVelocityScreen(kitten.id);
        const speed = vel ? Math.hypot(vel.x, vel.y) : 0;
        if (kitten.bellyFlopLaunchLife > 0 && speed > 160 && kitten.container.x > 60) {
          anyBellyFlopBallFlying = true;
        } else {
          kitten.bellyFlopLaunched = false;
          this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
        }
        continue;
      }

      if (!kitten.hopping) {
        continue;
      }
      anyKittenHopping = true;
      const stepDuration =
        kitten.variant === 'blue_lizard'
          ? BLUE_LIZARD_CRAWL_SEC
          : KITTEN_HOP_DURATION_SEC;
      kitten.hopProgress = clamp(kitten.hopProgress + dt / stepDuration, 0, 1);
      const t = kitten.hopProgress;
      const kx = Phaser.Math.Linear(kitten.hopStartX, kitten.hopTargetX, t);

      let ky: number;
      if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'ceiling_crawling') {
        // Scurry smoothly upside-down across the ceiling!
        ky = BLUE_LIZARD_CEILING_Y + Math.sin(t * Math.PI * 6) * 2.5;
      } else if (kitten.variant === 'hairy_ball') {
        // Roll along the floor with a tiny bouncy bump!
        ky = kitten.hopBaseY - Math.abs(Math.sin(t * Math.PI * 3)) * 10;
      } else {
        const sinArc = Math.sin(t * Math.PI);
        const baseLineY = Phaser.Math.Linear(kitten.hopStartY, kitten.hopBaseY, t);
        const hopArcHeight = Math.max(
          KITTEN_HOP_ARC_HEIGHT_PX,
          Math.abs(kitten.hopBaseY - kitten.hopStartY) * 0.65 + 48,
        );
        ky = baseLineY - sinArc * hopArcHeight;
        if (kitten.sprite) {
          const sx = Phaser.Math.Linear(1.1, 0.92, sinArc);
          const sy = Phaser.Math.Linear(0.9, 1.1, sinArc);
          kitten.sprite.setScale(
            kitten.baseSpriteScaleX * sx,
            kitten.baseSpriteScaleY * sy,
          );
        }
      }

      this.physicsWorld?.setBodyPositionScreen(kitten.id, kx, ky, 0);
      this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
      kitten.container.setPosition(kx, ky);

      if (kitten.hopProgress >= 1) {
        kitten.hopping = false;
        if (kitten.sprite) {
          kitten.sprite.setScale(kitten.baseSpriteScaleX, kitten.baseSpriteScaleY);
        }
        if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'ceiling_crawling') {
          if (kitten.hopReachesGiraffe) {
            // Telegraph clearly on the ceiling before dropping down!
            kitten.lizardStage = 'drop_telegraph';
            kitten.lizardDropTelegraphLeft = BLUE_LIZARD_DROP_TELEGRAPH_SEC;
            kitten.lizardDropStartX = kitten.container.x;
            this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
            this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
            this.spawnFloatingText(
              kitten.container.x,
              kitten.container.y + 42,
              '🦎 WATCH OUT! LIZARD DROP!',
              '#2563eb',
              22,
            );
          } else {
            kitten.lizardStage = 'ceiling_idle';
            this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
          }
        } else {
          this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
          if (kitten.isBff && kitten.hopReachesBoss && !kitten.removed) {
            this.resolveBffKittenPounce(kitten);
          } else if (!kitten.isBff && kitten.hopReachesGiraffe && !kitten.removed) {
            this.resolveKittenSwipeAndCounter(kitten, 'giraffe');
          }
        }
      }
    }

    // Tick animated kitten paw-swipe + counter-move clashes on real time while the room slows down
    const anyKittenSwiping = this.updateSwipingKittens(rawDt);

    // Pink Oogi Belly Flop full animation (waits for Hairy Ball barrage & left-side swipes before panning back right to inchworm home!)
    if (this.activePinkOogiBellyFlop) {
      const canBeginInchworm =
        !anyCompanionHopping &&
        !anyKittenHopping &&
        !anyBellyFlopBallFlying &&
        !anyKittenSwiping;
      this.updatePinkOogiBellyFlop(rawDt, canBeginInchworm);
    }

    const hairballDone =
      !this.hairballPendingFire &&
      (!this.activeHairball || this.activeHairball.destroyed);
    const odieDone =
      !this.activeOdieShake &&
      !this.odieBarkPendingFire &&
      (!this.activeSonicBark || this.activeSonicBark.destroyed);
    const oogiDone =
      !this.oogiEyeWindupPending &&
      (!this.activeEyeWave || this.activeEyeWave.hit) &&
      !this.activePinkOogiBellyFlop &&
      !anyBellyFlopBallFlying;
    const bellyFlopBonusWatchdog = this.activePinkOogiBellyFlop ? 5.0 : 0;
    const dynamicWatchdogSec =
      Math.max(
        ENEMY_TURN_WATCHDOG_SEC,
        this.currentWorldWidth / Math.max(80, this.tuning.companionReturnSpeedPx) + 3.2,
      ) + bellyFlopBonusWatchdog;
    const timedOut = this.enemyTurnElapsed >= dynamicWatchdogSec;

    if (
      timedOut ||
      (this.enemyTurnElapsed >= ENEMY_TURN_MIN_SEC &&
        !anyCompanionHopping &&
        !anyKittenHopping &&
        !anyKittenSwiping &&
        hairballDone &&
        odieDone &&
        oogiDone)
    ) {
      if (timedOut) {
        this.forceFinishEnemyTurn();
      }
      this.finishEnemyTurn();
    }
  }

  private updateOdieShake(rawDt: number): void {
    const shake = this.activeOdieShake;
    if (!shake) {
      return;
    }
    const comp = this.companions.get(shake.compId);
    const odiePos = this.preset.drClawPos;
    shake.elapsed += rawDt;

    if (!comp) {
      this.odieShakeFxGraphics?.clear();
      this.setOdiePose('idle');
      this.activeOdieShake = null;
      return;
    }

    // Phase 1: Lunge toward toy & snatch it into Odie's mouth (0.00 -> 0.24s)
    if (shake.elapsed < ODIE_SHAKE_GRAB_SEC) {
      const t = clamp(shake.elapsed / ODIE_SHAKE_GRAB_SEC, 0, 1);
      if (this.drClawContainer) {
        const lungeX = Phaser.Math.Linear(
          odiePos.x,
          Math.max(odiePos.x - 56, comp.container.x + 28),
          t,
        );
        this.drClawContainer.setPosition(lungeX, odiePos.y);
      }
      return;
    }

    // Grab transition
    if (!shake.grabbed) {
      shake.grabbed = true;
      comp.container.setVisible(false);
      const shakePose: OdiePose =
        comp.id === 'stinky'
          ? 'shake_stinky'
          : comp.id === 'livliv'
            ? 'shake_livliv'
            : 'shake_pinky';
      this.setOdiePose(shakePose);
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(odiePos.x - 24, odiePos.y);
      }
      this.spawnFloatingText(
        odiePos.x - 26,
        odiePos.y - 118,
        '🐶 ODIE SHAKE!!',
        '#dc2626',
        26,
      );
    }

    // Phase 2: Violent comical back-and-forth head shake (0.24 -> 1.85s)
    if (shake.elapsed < ODIE_SHAKE_DROP_SEC) {
      const shakeT = shake.elapsed - ODIE_SHAKE_GRAB_SEC;
      const osc = Math.sin(shakeT * 26);
      if (this.drClawSprite) {
        this.drClawSprite.setFlipX(osc > 0);
        this.drClawSprite.setRotation(osc * 0.42);
      }
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(
          odiePos.x - 24 + osc * 16,
          odiePos.y - Math.abs(osc) * 10,
        );
      }

      // Draw hand-drawn Sharpie shake-blur arcs around Odie's head
      const fx = this.odieShakeFxGraphics;
      if (fx) {
        fx.clear();
        const cx = this.drClawContainer?.x ?? odiePos.x - 24;
        const cy = (this.drClawContainer?.y ?? odiePos.y) - 18;
        const radii = [74, 92];
        for (const [idx, r] of radii.entries()) {
          fx.lineStyle(idx === 0 ? 6 : 4, 0x111827, 0.85);
          fx.beginPath();
          fx.arc(cx, cy, r, -2.55 + osc * 0.25, -1.65 + osc * 0.25, false);
          fx.strokePath();
          fx.beginPath();
          fx.arc(cx, cy, r, -1.45 + osc * 0.25, -0.55 + osc * 0.25, false);
          fx.strokePath();

          fx.lineStyle(idx === 0 ? 3 : 2, 0xfef08a, 0.9);
          fx.beginPath();
          fx.arc(cx, cy, r, -2.48 + osc * 0.25, -1.72 + osc * 0.25, false);
          fx.strokePath();
          fx.beginPath();
          fx.arc(cx, cy, r, -1.38 + osc * 0.25, -0.62 + osc * 0.25, false);
          fx.strokePath();
        }
      }

      // Apply 3 discrete shake hits at 0.45s, 0.95s, 1.45s
      while (
        shake.shakesApplied < ODIE_SHAKE_HIT_TIMES.length &&
        shake.elapsed >= ODIE_SHAKE_HIT_TIMES[shake.shakesApplied]
      ) {
        shake.shakesApplied += 1;
        this.sfx.playOdieShake();
        const rawDmg = this.tuning.odieShakeDamagePerHit;
        const hitDmg = this.activeModifiers.enemiesWeakenedActive
          ? Math.max(1, Math.round(rawDmg * WEAK_ENEMIES_SCALE))
          : rawDmg;
        const hitX = (this.drClawContainer?.x ?? odiePos.x) - 24;
        const hitY = (this.drClawContainer?.y ?? odiePos.y) - 20;
        this.spawnBurstRing(hitX, hitY, 54, 0xfef08a, 0xef4444);
        this.spawnFloatingText(
          hitX + (shake.shakesApplied % 2 === 0 ? 22 : -22),
          hitY - 76,
          `SHAKE ${shake.shakesApplied}!`,
          '#f97316',
          22,
        );
        if (!comp.sittingOut) {
          this.damageCompanion(
            comp,
            hitDmg,
            this.activeModifiers.enemiesWeakenedActive
              ? 'Weakened Odie Shake'
              : 'Odie Shake',
          );
        }
        if (this.phase === 'defeat' || this.phase === 'victory') {
          return;
        }
      }
      return;
    }

    // Phase 3: Drop toy cleanly & return Odie to idle (1.85 -> 2.05s)
    if (!shake.dropped) {
      shake.dropped = true;
      this.odieShakeFxGraphics?.clear();
      this.setOdiePose('idle');
      if (this.drClawContainer) {
        this.drClawContainer.setPosition(odiePos.x, odiePos.y);
      }
      comp.container.setVisible(true);

      if (!comp.sittingOut && comp.activeOnField) {
        const dropX = clamp(odiePos.x - 125, 260, WORLD_WIDTH - 220);
        const dropY = FLOOR_Y - 34;
        this.physicsWorld?.setBodyPositionScreen(comp.id, dropX, dropY, 0);
        this.physicsWorld?.setBodyVelocityScreen(comp.id, 0, 0);
        this.physicsWorld?.setBodyGravityScale(comp.id, 0);
        comp.container.setPosition(dropX, dropY);
        comp.container.setRotation(0);
        comp.hoppingBack = true;
        comp.hopProgress = 0;
        comp.hopStart = { x: dropX, y: dropY };
        this.spawnBurstRing(dropX, dropY, 44, 0xfef3c7, 0xd97706);
      }
    }

    if (shake.elapsed >= ODIE_SHAKE_END_SEC) {
      this.activeOdieShake = null;
    }
  }

  private fireOdieSonicBark(): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    this.destroySonicBark(false);

    const bossPos = this.preset.drClawPos;
    const startX = bossPos.x - 96;
    const startY = bossPos.y - 16;
    if (this.drClawContainer) {
      this.drClawContainer.setPosition(bossPos.x - 16, bossPos.y);
    }
    this.setOdiePose('bark');
    this.drClawPoseTimer = ODIE_BARK_HOLD_SEC;

    const id = `sonic_bark_${this.nextEntitySeq++}`;
    pw.createDynamicCircle(
      { id, kind: 'sonic_bark', isStatic: false },
      startX,
      startY,
      SONIC_BARK_RADIUS_PX,
      {
        density: 0.5,
        friction: 0.1,
        restitution: 0.1,
        linearDamping: 0,
        isBullet: true,
        gravityScale: 0,
        categoryBits: COLLISION_CATEGORY.HAIRBALL,
        maskBits:
          COLLISION_CATEGORY.PROP |
          COLLISION_CATEGORY.COMPANION |
          COLLISION_CATEGORY.GIRAFFE |
          COLLISION_CATEGORY.WALL,
      },
    );
    pw.setBodyVelocityScreen(id, -Math.max(200, this.tuning.odieSonicBarkSpeedPx), 0);

    const container = this.add.container(startX, startY).setDepth(DEPTH_ENTITIES + 3);
    const graphics = this.add.graphics();
    container.add(graphics);

    const bark: SonicBarkRuntime = {
      id,
      container,
      graphics,
      elapsed: 0,
      lifeLeft: SONIC_BARK_LIFETIME_SEC,
      destroyed: false,
    };
    this.drawSonicBarkWaves(bark);
    this.activeSonicBark = bark;

    this.sfx.playSonicBark();
    this.triggerSlowMo(0.5, 0.28, 0.2);
    this.spawnBurstRing(startX, startY, 58, 0x67e8f9, 0x0284c7);
    this.spawnFloatingText(bossPos.x - 36, bossPos.y - 116, '🔊 WOOF!!', '#0284c7', 28);
    this.pushLog('🐶 Odie unleashed a Sonic Bark!');
  }

  private updateSonicBark(dt: number): void {
    const bark = this.activeSonicBark;
    if (!bark || bark.destroyed) {
      return;
    }
    bark.elapsed += dt;
    bark.lifeLeft -= dt;
    this.drawSonicBarkWaves(bark);

    const pos = bark.container;
    if (
      bark.lifeLeft <= 0 ||
      pos.x < -80 ||
      pos.x > WORLD_WIDTH + 80 ||
      pos.y < -80 ||
      pos.y > WORLD_HEIGHT + 80
    ) {
      this.destroySonicBark(false);
    }
  }

  private drawSonicBarkWaves(bark: SonicBarkRuntime): void {
    const g = bark.graphics;
    g.clear();
    const grow = 1 + Math.min(0.65, bark.elapsed * 0.65);
    const pulse = 1 + Math.sin(bark.elapsed * 28) * 0.08;
    const rings = [
      { xOff: -12, radius: 22 * grow * pulse, width: 6, color: 0xffffff, alpha: 0.96 },
      { xOff: 4, radius: 31 * grow * pulse, width: 5, color: 0x38bdf8, alpha: 0.9 },
      { xOff: 22, radius: 40 * grow * pulse, width: 4, color: 0x67e8f9, alpha: 0.78 },
    ];
    for (const ring of rings) {
      // Bold hand-drawn Sharpie black outline behind each curved ((( sonic arc
      g.lineStyle(ring.width + 4, 0x111827, ring.alpha * 0.88);
      g.beginPath();
      g.arc(ring.xOff, 0, ring.radius, Math.PI * 0.68, Math.PI * 1.32, false);
      g.strokePath();

      g.lineStyle(ring.width, ring.color, ring.alpha);
      g.beginPath();
      g.arc(ring.xOff, 0, ring.radius, Math.PI * 0.7, Math.PI * 1.3, false);
      g.strokePath();
    }
  }

  private handleSonicBarkContact(other: PhysicsBodyMeta): void {
    if (!this.activeSonicBark || this.activeSonicBark.destroyed) {
      return;
    }
    if (other.kind === 'boss') {
      return;
    }

    const hitPos = {
      x: this.activeSonicBark.container.x,
      y: this.activeSonicBark.container.y,
    };

    if (other.kind === 'prop') {
      const prop = this.props.get(other.id);
      if (prop && !prop.shattered) {
        const kb = Math.max(250, this.tuning.odieSonicBarkKnockbackPx);
        this.physicsWorld?.setBodyVelocityScreen(prop.def.id, -kb, -340);
        this.sfx.playThud();
        this.spawnFloatingText(hitPos.x, hitPos.y - 34, '🔊 WOOF BLAST!', '#0284c7', 22);
        this.pushLog(`🔊 Odie's Sonic Bark slammed ${prop.def.label} across the kitchen!`);
        if (prop.material.shatterSpeedThreshold > 0) {
          this.shatterProp(prop);
        }
      }
      this.destroySonicBark(true);
      return;
    }

    if (other.kind === 'giraffe' || other.kind === 'companion') {
      const barkDmg = this.activeModifiers.enemiesWeakenedActive
        ? Math.max(1, Math.round(this.tuning.odieSonicBarkDamage * WEAK_ENEMIES_SCALE))
        : this.tuning.odieSonicBarkDamage;
      const barkSource = this.activeModifiers.enemiesWeakenedActive
        ? 'Weakened Sonic Bark'
        : 'Sonic Bark';
      this.spawnFloatingText(hitPos.x, hitPos.y - 44, '🔊 SONIC BARK!', '#0284c7', 22);
      if (other.kind === 'giraffe') {
        this.damageGiraffe(barkDmg, barkSource);
      } else {
        const comp = this.companions.get(other.id as CompanionId);
        if (comp && !comp.sittingOut) {
          this.damageCompanion(comp, barkDmg, barkSource);
        }
      }
      this.destroySonicBark(true);
      return;
    }

    if (other.kind === 'wall' || other.kind === 'fan' || other.kind === 'switch' || other.kind === 'litter_box') {
      this.sfx.playThud();
      this.spawnFloatingText(hitPos.x, hitPos.y - 24, 'Blocked! 🛡️', '#0284c7');
      this.destroySonicBark(true);
    }
  }

  private destroySonicBark(showBurst: boolean): void {
    if (!this.activeSonicBark || this.activeSonicBark.destroyed) {
      return;
    }
    const bark = this.activeSonicBark;
    bark.destroyed = true;
    if (showBurst) {
      this.spawnBurstRing(bark.container.x, bark.container.y, 64, 0x38bdf8, 0x0284c7);
    }
    this.physicsWorld?.destroyBody(bark.id);
    if (bark.container.scene) {
      bark.container.destroy(true);
    }
    this.activeSonicBark = null;
  }

  private checkCompanionKittenIntercept(comp: CompanionRuntime): void {
    const cfg = this.getCompanionConfig(comp.id);
    const touchDist = cfg.widthPx * 0.5 + KITTEN_WIDTH_PX * 0.48;

    for (const kitten of Array.from(this.kittens.values())) {
      if (kitten.removed || kitten.befriending || kitten.swiping) {
        continue;
      }
      const dist = Math.hypot(
        kitten.container.x - comp.container.x,
        kitten.container.y - comp.container.y,
      );
      if (dist <= touchDist) {
        if (kitten.isBff) {
          this.tryBffHighFive(kitten, comp);
        } else {
          this.resolveKittenSwipeAndCounter(kitten, comp.id);
          if (comp.sittingOut) {
            break;
          }
        }
      }
    }
  }

  private tryBffHighFive(kitten: KittenRuntime, comp: CompanionRuntime): void {
    if (
      !kitten.isBff ||
      kitten.highFivedThisTurn ||
      kitten.removed ||
      kitten.befriending ||
      comp.sittingOut
    ) {
      return;
    }

    kitten.highFivedThisTurn = true;
    const cfg = this.getCompanionConfig(comp.id);
    comp.hp = Math.min(comp.maxHp, comp.hp + BFF_HIGH_FIVE_HEAL);
    this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);

    const fxX = (comp.container.x + kitten.container.x) * 0.5;
    const fxY = Math.min(comp.container.y, kitten.container.y) - 20;
    this.sfx.playPowerUp();
    this.triggerSlowMo(0.45, 0.42, 0.22);
    this.spawnBurstRing(fxX, fxY, 54, 0xfef08a, 0xec4899);
    this.spawnFloatingText(
      fxX,
      fxY - 26,
      `🙌 HIGH FIVE! +${BFF_HIGH_FIVE_HEAL} ❤️`,
      '#ec4899',
      22,
    );
    this.pushLog(`🙌 ${cfg.name} & BFF Kitten high-fived! (+${BFF_HIGH_FIVE_HEAL} HP)`);
    this.emitSnapshot();
  }

  private resolveBffKittenPounce(kitten: KittenRuntime): void {
    if (kitten.removed || !kitten.isBff) {
      return;
    }
    const dmg = Math.max(
      1,
      Math.round(BFF_POUNCE_BASE_DAMAGE * this.getStatMultipliers().damageMultiplier),
    );
    const fxX = this.drClawContainer?.x ?? this.preset.drClawPos.x;
    const fxY = this.drClawContainer?.y ?? this.preset.drClawPos.y;

    this.sfx.playCounterMove();
    this.triggerSlowMo(0.42, 0.48, 0.24);
    this.spawnBurstRing(fxX, fxY, 72, 0xfbcfe8, 0xec4899);
    this.spawnFloatingText(fxX, fxY - 104, '💖 BFF POUNCE!', '#ec4899', 24);
    this.damageDrClaw(dmg, '💖 BFF Pounce');
    this.pushLog(`💖 ${kitten.label} heroically pounced on ${this.getBossName()} for ${dmg} damage!`);
    this.removeKitten(kitten);
    this.emitSnapshot();
  }

  private finishCompanionHopBack(comp: CompanionRuntime): void {
    this.physicsWorld?.destroyBody(comp.id);
    comp.activeOnField = false;
    comp.hoppingBack = false;
    comp.pausedForSwipe = false;
    comp.flightSpinRadPerSec = 0;
    comp.hopProgress = 0;
    this.setCompanionVisualMode(comp, 'rest');
    if (comp.sprite) {
      comp.sprite.setRotation(0);
      comp.sprite.setScale(comp.baseSpriteScaleX, comp.baseSpriteScaleY);
    }
    comp.container.setPosition(comp.restPos.x, comp.restPos.y);
    comp.container.setRotation(0);
  }

  private forceFinishEnemyTurn(): void {
    if (this.activeHairball && !this.activeHairball.destroyed) {
      this.destroyHairball(false);
    }
    if (this.activeSonicBark && !this.activeSonicBark.destroyed) {
      this.destroySonicBark(false);
    }
    if (this.activeOdieShake) {
      const caught = this.companions.get(this.activeOdieShake.compId);
      if (caught) {
        caught.container.setVisible(true);
      }
      this.activeOdieShake = null;
      this.odieShakeFxGraphics?.clear();
    }
    this.hairballPendingFire = false;
    this.hairballCoughStage = 0;
    this.odieBarkPendingFire = false;
    this.odieBarkWindupLeft = 0;
    this.oogiEyeWindupPending = false;
    this.oogiEyeWindupLeft = 0;
    this.oogiEyeTargetHero = null;
    if (this.activeEyeWave) {
      this.activeEyeWave.container.destroy(true);
      this.activeEyeWave = null;
    }
    if (this.activePinkOogiBellyFlop) {
      this.activePinkOogiBellyFlop = null;
      this.drClawContainer?.setPosition(
        this.preset.drClawPos.x,
        this.preset.drClawPos.y,
      );
    }
    this.drClawPoseTimer = 0;
    if (this.isPinkOogiBoss()) {
      this.setPinkOogiPose('idle');
    } else if (this.isOdieBoss()) {
      this.setOdiePose('idle');
    } else {
      this.setDrClawPose('idle');
    }

    for (const kitten of Array.from(this.kittens.values())) {
      if (kitten.removed) {
        continue;
      }
      if (kitten.bellyFlopLaunched) {
        kitten.bellyFlopLaunched = false;
        this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
      }
      if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'climbing_wall') {
        kitten.lizardStage = 'ceiling_idle';
        const ceilingX = this.currentWorldWidth - WALL_THICKNESS - 92;
        kitten.container.setPosition(ceilingX, BLUE_LIZARD_CEILING_Y);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, ceilingX, BLUE_LIZARD_CEILING_Y, 0);
        if (kitten.sprite) {
          kitten.sprite.setRotation(0);
          kitten.sprite.setFlipY(true);
        }
      }
      if (
        kitten.variant === 'blue_lizard' &&
        (kitten.lizardStage === 'drop_telegraph' || kitten.lizardStage === 'dropping')
      ) {
        kitten.lizardStage = 'grounded';
        if (kitten.sprite) {
          kitten.sprite.setFlipY(false);
          kitten.sprite.setRotation(0);
        }
        this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
      }
      if (kitten.swiping) {
        this.resolveKittenSwipeImmediate(kitten, kitten.swipeDefender ?? 'giraffe');
        continue;
      }
      if (kitten.hopping) {
        kitten.hopping = false;
        if (kitten.sprite) {
          kitten.sprite.setScale(kitten.baseSpriteScaleX, kitten.baseSpriteScaleY);
        }
        if (kitten.variant === 'blue_lizard' && kitten.lizardStage === 'ceiling_crawling') {
          kitten.lizardStage = 'ceiling_idle';
          this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
        } else {
          this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
          if (kitten.isBff && kitten.hopReachesBoss) {
            this.resolveBffKittenPounce(kitten);
          } else if (!kitten.isBff && kitten.hopReachesGiraffe) {
            this.resolveKittenSwipeImmediate(kitten, 'giraffe');
          }
        }
      }
    }

    for (const comp of this.companions.values()) {
      comp.pausedForSwipe = false;
      if (comp.activeOnField && !comp.sittingOut) {
        this.finishCompanionHopBack(comp);
      }
    }
  }

  private finishEnemyTurn(): void {
    if (this.checkAndApplyBattleOutcome()) {
      return;
    }

    this.turnNumber += 1;
    this.phase = 'player_setup';
    this.planningStep = 'pick_toys';
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.waitingManualSecondLaunch = false;
    this.activeModifiers.doubleDamageActive = false;
    this.activeModifiers.enemiesWeakenedActive = false;
    this.litterBoxTriggeredThisTurn.clear();
    for (const kitten of this.kittens.values()) {
      kitten.guardJumpedThisTurn = false;
      kitten.guardJumping = false;
      kitten.guardJumpTimeLeft = 0;
    }

    // Charge Liv Liv's Diaper Blast & 5-turn Blowout Special (+1 per completed round!)
    if (this.isLivLivCurrentlyUnlocked()) {
      const livliv = this.companions.get('livliv');
      if (livliv && !livliv.sittingOut) {
        const wasReady = this.isLivLivDiaperReady();
        this.livLivDiaperCharge = advanceDiaperCharge(
          this.livLivDiaperCharge,
          this.tuning.livLivDiaperChargeTurns,
        );
        if (!wasReady && this.isLivLivDiaperReady()) {
          this.spawnFloatingText(
            livliv.restPos.x,
            livliv.restPos.y - 78,
            '💨 DIAPER READY!',
            '#65a30d',
            22,
          );
          this.pushLog("💨 Liv Liv's Dirty Diaper is fully charged and READY!");
        }
        if (this.isLivLivBlowoutCurrentlyUnlocked()) {
          const wasBlowoutReady = this.isLivLivBlowoutReady();
          this.livLivBlowoutCharge = advanceBlowoutCharge(
            this.livLivBlowoutCharge,
            this.tuning.livLivBlowoutChargeTurns,
          );
          if (!wasBlowoutReady && this.isLivLivBlowoutReady()) {
            this.spawnFloatingText(
              livliv.restPos.x,
              livliv.restPos.y - 106,
              '💥 BLOWOUT READY!!',
              '#ea580c',
              24,
            );
            this.pushLog(
              `💥 Liv Liv's ${this.tuning.livLivBlowoutDamageMultiplier}× BLOWOUT special is READY!`,
            );
          }
        } else {
          this.livLivBlowoutCharge = 0;
        }
      }
    }

    this.ensureDefaultTargetSelected();
    if (this.shouldAutoSkipPlayerTurn()) {
      this.skippingPlayerTurn = true;
      this.playerTurnSkipTimer = PLAYER_TURN_SKIP_DELAY_SEC;
      this.statusIcon = '⏳';
      this.statusBanner = 'Liv Liv is still charging — skipping your turn!';
      const livliv = this.companions.get('livliv');
      if (livliv) {
        this.spawnFloatingText(
          livliv.restPos.x,
          livliv.restPos.y - 78,
          '⏳ Charging... Skipping Turn!',
          '#d97706',
          20,
        );
      }
      this.pushLog('⏳ Stinky & Pinky are resting and Liv Liv is still charging — skipping player turn!');
    } else {
      this.skippingPlayerTurn = false;
      this.playerTurnSkipTimer = 0;
      this.updateSetupBanner();
    }
    this.emitSnapshot();
  }

  private updateKittenBodyguards(dt: number): void {
    const pw = this.physicsWorld;
    if (!pw || this.drClawHp <= 0) {
      return;
    }

    // 1. Tick active guard jumps and restore sprite once airborne intercept ends
    for (const kitten of this.kittens.values()) {
      if (kitten.removed || !kitten.guardJumping) {
        continue;
      }
      kitten.guardJumpTimeLeft = Math.max(0, kitten.guardJumpTimeLeft - dt);
      if (kitten.guardJumpTimeLeft <= 0) {
        kitten.guardJumping = false;
        if (!kitten.isBff && !kitten.swiping && kitten.sprite && this.textures.exists('kitten')) {
          kitten.sprite.setTexture('kitten');
          this.scaleImageToHeight(kitten.sprite, KITTEN_DISPLAY_HEIGHT_PX);
          kitten.baseSpriteScaleX = kitten.sprite.scaleX;
          kitten.baseSpriteScaleY = kitten.sprite.scaleY;
          kitten.sprite.setFlipX(false);
        }
      }
    }

    const drClawX = this.drClawContainer?.x ?? this.preset.drClawPos.x;
    const gravityDown = this.getGravityDownPxPerSec2();

    // 2. Check incoming rightward companions headed toward Dr. Claw
    for (const comp of this.companions.values()) {
      if (!comp.activeOnField || comp.hoppingBack || comp.sittingOut) {
        continue;
      }
      const pos = pw.getBodyTransformScreen(comp.id);
      const vel = pw.getBodyVelocityScreen(comp.id);
      if (!pos || !vel) {
        continue;
      }
      if (vel.x < 120 || pos.x < drClawX - 440 || pos.x > drClawX - 36) {
        continue;
      }

      // Pick the closest eligible enemy kitten in front of Dr. Claw
      let bestGuard: KittenRuntime | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const kitten of this.kittens.values()) {
        if (
          kitten.removed ||
          kitten.variant !== 'kitten' ||
          kitten.isBff ||
          kitten.swiping ||
          kitten.befriending ||
          kitten.hopping ||
          kitten.guardJumpedThisTurn ||
          kitten.stunnedTurns > 0
        ) {
          continue;
        }
        const kx = kitten.container.x;
        if (kx < drClawX - 380 || kx > drClawX - 15) {
          continue;
        }
        const d = Math.hypot(kx - pos.x, kitten.container.y - pos.y);
        if (d < bestDist) {
          bestDist = d;
          bestGuard = kitten;
        }
      }

      if (!bestGuard) {
        continue;
      }

      const jump = computeKittenGuardJumpVelocity(
        { x: bestGuard.container.x, y: bestGuard.container.y },
        { x: pos.x, y: pos.y },
        vel,
        drClawX,
        gravityDown,
      );
      if (!jump) {
        continue;
      }

      bestGuard.guardJumpedThisTurn = true;
      bestGuard.guardJumping = true;
      bestGuard.guardJumpTimeLeft = KITTEN_GUARD_JUMP_DURATION_SEC;

      pw.setBodyGravityScale(bestGuard.id, 1);
      pw.setBodyVelocityScreen(bestGuard.id, jump.x, jump.y);

      if (bestGuard.sprite && this.textures.exists('kitten_swipe')) {
        bestGuard.sprite.setTexture('kitten_swipe');
        this.scaleImageToHeight(bestGuard.sprite, KITTEN_SWIPE_DISPLAY_HEIGHT_PX);
        bestGuard.baseSpriteScaleX = bestGuard.sprite.scaleX;
        bestGuard.baseSpriteScaleY = bestGuard.sprite.scaleY;
        bestGuard.sprite.setFlipX(false);
      }

      this.sfx.playBounce();
      this.triggerSlowMo(0.4, 0.6, 0.25);
      this.spawnFloatingText(
        bestGuard.container.x,
        bestGuard.container.y - 36,
        '🛡️ PROTECT!',
        '#f97316',
        21,
      );
      this.pushLog(`🛡️ ${bestGuard.label} jumped to protect Dr. Claw!`);
    }
  }

  // ---------------------------------------------------------------------------
  // Physics Contact Handling
  // ---------------------------------------------------------------------------

  private handleContactEvents(events: PhysicsContactEvent[]): void {
    for (const ev of events) {
      const { a, b } = ev;

      // 0. Liv Liv's Dirty Diaper Projectile — explodes on first contact!
      if (a.tag === 'diaper_projectile' || b.tag === 'diaper_projectile') {
        const other = a.tag === 'diaper_projectile' ? b : a;
        if (other.kind === 'powerup') {
          this.collectPhysicalPowerUp(other.id);
          continue;
        }
        if (other.kind === 'switch') {
          this.handleWallSwitchContact(a.tag === 'diaper_projectile' ? a : b);
        }
        if (other.id !== 'livliv') {
          this.explodeDiaperProjectile(other);
        }
        continue;
      }

      // 0b. Odie's Sonic Bark Shockwave
      if (a.kind === 'sonic_bark' || b.kind === 'sonic_bark') {
        const other = a.kind === 'sonic_bark' ? b : a;
        this.handleSonicBarkContact(other);
        continue;
      }

      // 1. Hairball interactions
      if (a.kind === 'hairball' || b.kind === 'hairball') {
        const other = a.kind === 'hairball' ? b : a;
        this.handleHairballContact(other);
        continue;
      }

      // 2. Contact-mode Power-Up collection
      if (a.kind === 'powerup' || b.kind === 'powerup') {
        const puMeta = a.kind === 'powerup' ? a : b;
        const collector = a.kind === 'powerup' ? b : a;
        if (collector.kind === 'giraffe' || collector.kind === 'companion') {
          this.collectPhysicalPowerUp(puMeta.id);
        }
        continue;
      }

      // 2b. Wall Switch toggle (any dynamic companion, prop, or shrapnel)
      if (a.kind === 'switch' || b.kind === 'switch') {
        const other = a.kind === 'switch' ? b : a;
        this.handleWallSwitchContact(other);
      }

      // 2b2. Billowing Window Curtain cloth bounce
      if (a.tag === 'curtain' || b.tag === 'curtain') {
        const other = a.tag === 'curtain' ? b : a;
        this.handleCurtainContact(other);
      }

      // 2c. Ceiling Fan acceleration when spinning
      if (a.kind === 'fan' || b.kind === 'fan') {
        const other = a.kind === 'fan' ? b : a;
        this.handleFanContact(other, ev);
      }

      // 2d. Litter Box hazard trigger on companion touch
      if (
        (a.kind === 'litter_box' || b.kind === 'litter_box') &&
        (this.phase === 'player_launching' ||
          this.phase === 'settling' ||
          this.phase === 'super_stink')
      ) {
        const other = a.kind === 'litter_box' ? b : a;
        if (other.kind === 'companion') {
          this.handleLitterBoxContact(other.id as CompanionId);
        }
      }

      // 2e. Kitty Litter Bit projectile interactions
      if (a.kind === 'litter_bit' || b.kind === 'litter_bit') {
        const bitMeta = a.kind === 'litter_bit' ? a : b;
        const other = a.kind === 'litter_bit' ? b : a;
        this.handleLitterBitContact(bitMeta.id, other);
        continue;
      }

      // 3. Super Stink Combo check (Stinky + Pinky)
      if (
        (this.phase === 'player_launching' ||
          this.phase === 'settling' ||
          this.phase === 'super_stink') &&
        shouldTriggerSuperStink(
          a.kind,
          a.id,
          b.kind,
          b.id,
          this.phase === 'super_stink',
        )
      ) {
        this.activateSuperStink();
      }

      // 4. Shrapnel hitting enemies
      if (a.kind === 'shrapnel' || b.kind === 'shrapnel') {
        const shardMeta = a.kind === 'shrapnel' ? a : b;
        const other = a.kind === 'shrapnel' ? b : a;
        this.handleShrapnelContact(shardMeta.id, other);
        continue;
      }

      // 5. Companion contacts (Stinky zero-bounce, Pinky linear decay, knockback, damage)
      if (a.kind === 'companion') {
        this.handleCompanionContact(a, b, ev);
      }
      if (b.kind === 'companion') {
        this.handleCompanionContact(b, a, ev);
      }

      // 6. Prop contacts (shattering, Bouncy Ball decay, velocity-scaled prop hits)
      if (a.kind === 'prop') {
        this.handlePropContact(a, b, ev);
      }
      if (b.kind === 'prop') {
        this.handlePropContact(b, a, ev);
      }

      // 7. Enemy kitten touching Giraffe during enemy turn
      if (
        this.phase === 'enemy_turn' &&
        ((a.kind === 'kitten' && b.kind === 'giraffe') ||
          (b.kind === 'kitten' && a.kind === 'giraffe'))
      ) {
        const kittenId = a.kind === 'kitten' ? a.id : b.id;
        const kitten = this.kittens.get(kittenId);
        if (kitten && !kitten.removed && !kitten.isBff) {
          this.resolveKittenSwipeAndCounter(kitten, 'giraffe');
        }
      }
    }
  }

  private handleHairballContact(other: PhysicsBodyMeta): void {
    if (!this.activeHairball || this.activeHairball.destroyed) {
      return;
    }

    const hitPos = {
      x: this.activeHairball.container.x,
      y: this.activeHairball.container.y,
    };
    const classification = classifyHairballHit(other.kind);

    switch (classification) {
      case 'disintegrate_cover':
        this.sfx.playThud();
        if (other.tag === 'curtain') {
          this.curtainWind = { ...this.curtainWind, impactRipple: 1.0 };
          this.spawnFloatingText(
            hitPos.x,
            hitPos.y - 24,
            '💨 Blocked by Curtain!',
            '#0284c7',
          );
          this.pushLog('💨 Windy curtains blocked the Hairball!');
        } else {
          this.spawnFloatingText(hitPos.x, hitPos.y - 24, 'Blocked! 🛡️', '#0284c7');
          this.pushLog('🛡️ Bedroom cover blocked the Hairball!');
        }
        this.destroyHairball(true);
        break;

      case 'damage_ally': {
        const hairballDmg = this.activeModifiers.enemiesWeakenedActive
          ? Math.max(1, Math.round(this.tuning.drClawHairballDamage * WEAK_ENEMIES_SCALE))
          : this.tuning.drClawHairballDamage;
        const hairballSource = this.activeModifiers.enemiesWeakenedActive
          ? 'Weakened Hairball'
          : 'Hairball';
        if (other.kind === 'giraffe') {
          this.damageGiraffe(hairballDmg, hairballSource);
        } else {
          const comp = this.companions.get(other.id as CompanionId);
          if (comp && !comp.sittingOut) {
            this.damageCompanion(comp, hairballDmg, hairballSource);
          }
        }
        this.destroyHairball(true);
        break;
      }

      case 'damage_kitten': {
        const kitten = this.kittens.get(other.id);
        if (kitten && !kitten.removed) {
          this.damageKitten(
            kitten,
            this.tuning.drClawHairballDamage,
            'Hairball Friendly Fire!',
          );
        }
        this.destroyHairball(true);
        break;
      }

      case 'ignore':
        break;
    }
  }

  private destroyHairball(showBurst: boolean): void {
    if (!this.activeHairball || this.activeHairball.destroyed) {
      return;
    }
    const hb = this.activeHairball;
    hb.destroyed = true;
    if (showBurst) {
      this.spawnBurstRing(hb.container.x, hb.container.y, 34, 0x9333ea, 0xe9d5ff);
    }
    this.physicsWorld?.destroyBody(hb.id);
    hb.container.destroy(true);
    this.activeHairball = null;
  }

  private handleShrapnelContact(shardId: string, other: PhysicsBodyMeta): void {
    const shard = this.shrapnel.get(shardId);
    if (!shard) {
      return;
    }

    const fanBoost = this.fanBoostByBodyId.get(shardId) ?? 1;
    const effectiveDmg = Math.max(
      1,
      Math.round(shard.damage * (fanBoost > 1 ? Math.sqrt(fanBoost) : 1)),
    );
    const label =
      fanBoost > 1
        ? `${shard.sourceLabel ?? 'Shrapnel'} 🌪️`
        : (shard.sourceLabel ?? 'Shrapnel');

    if (other.kind === 'boss') {
      this.damageDrClaw(effectiveDmg, label);
      this.destroyShrapnel(shardId);
    } else if (other.kind === 'kitten') {
      const kitten = this.kittens.get(other.id);
      if (kitten && !kitten.removed && !kitten.isBff) {
        this.damageKitten(kitten, effectiveDmg, label);
        this.destroyShrapnel(shardId);
      }
    }
  }

  private handleWallSwitchContact(other: PhysicsBodyMeta): void {
    if (
      other.kind !== 'companion' &&
      other.kind !== 'prop' &&
      other.kind !== 'shrapnel'
    ) {
      return;
    }

    if (this.sceneElapsedSec - this.lastSwitchToggleAtSec < SWITCH_TOGGLE_COOLDOWN_SEC) {
      return;
    }
    this.lastSwitchToggleAtSec = this.sceneElapsedSec;

    const nextState = cycleFanState(this.fanState);
    this.setFanState(nextState);

    const sw = this.preset.wallSwitch;
    const slowMult = getFanSpeedMultiplier(
      'slow',
      this.tuning.fanSlowMultiplier,
      this.tuning.fanFastMultiplier,
    );
    const fastMult = getFanSpeedMultiplier(
      'fast',
      this.tuning.fanSlowMultiplier,
      this.tuning.fanFastMultiplier,
    );
    const fmt = (m: number) => (Number.isInteger(m) ? `${m}×` : `${m.toFixed(1)}×`);

    if (nextState === 'slow') {
      this.sfx.playPowerUp();
      this.spawnBurstRing(sw.x, sw.y, 44, 0x38bdf8, 0x0284c7);
      this.spawnFloatingText(
        sw.x - 46,
        sw.y - 34,
        `🌀 FAN: SLOW (${fmt(slowMult)})!`,
        '#0284c7',
      );
      this.pushLog(`🔌 Wall Switch flipped → Fan SLOW (${fmt(slowMult)})!`);
    } else if (nextState === 'fast') {
      this.sfx.playPowerUp();
      this.spawnBurstRing(sw.x, sw.y, 56, 0xfacc15, 0xd97706);
      this.spawnFloatingText(
        sw.x - 48,
        sw.y - 34,
        `🌪️ FAN: FAST (${fmt(fastMult)})!`,
        '#d97706',
      );
      this.pushLog(`🔌 Wall Switch flipped → Fan FAST (${fmt(fastMult)})!`);
    } else {
      this.sfx.playThud();
      this.spawnBurstRing(sw.x, sw.y, 34, 0x94a3b8, 0x475569);
      this.spawnFloatingText(sw.x - 40, sw.y - 34, '🔌 FAN: OFF', '#475569');
      this.pushLog('🔌 Wall Switch flipped → Fan OFF.');
    }
  }

  private handleFanContact(
    other: PhysicsBodyMeta,
    ev: PhysicsContactEvent,
  ): void {
    if (this.fanState === 'off' || other.isStatic || !this.physicsWorld) {
      return;
    }
    if (
      other.kind !== 'companion' &&
      other.kind !== 'prop' &&
      other.kind !== 'shrapnel' &&
      other.kind !== 'kitten' &&
      other.kind !== 'litter_bit'
    ) {
      return;
    }

    const lastBoost = this.lastFanBoostAtSec.get(other.id) ?? -10;
    if (this.sceneElapsedSec - lastBoost < FAN_BOOST_COOLDOWN_SEC) {
      return;
    }

    const mult = getFanSpeedMultiplier(
      this.fanState,
      this.tuning.fanSlowMultiplier,
      this.tuning.fanFastMultiplier,
    );
    if (mult <= 1) {
      return;
    }

    const vel = this.physicsWorld.getBodyVelocityScreen(other.id);
    const pos = this.physicsWorld.getBodyTransformScreen(other.id);
    if (!vel) {
      return;
    }

    const fan = this.preset.ceilingFan;
    let baseVx = vel.x;
    let baseVy = vel.y;
    const curSpeed = Math.hypot(baseVx, baseVy);

    // Ensure low-restitution bodies (like Stinky) reflect away lively before fan acceleration
    if (curSpeed < 160) {
      const dx = (pos?.x ?? fan.x) - fan.x;
      const dy = Math.max(28, (pos?.y ?? fan.y + 30) - fan.y);
      const len = Math.max(1, Math.hypot(dx, dy));
      const baseSpeed = Math.max(
        FAN_MIN_REFLECT_SPEED_PX,
        ev.approachSpeedMps * this.tuning.pixelsPerMeter * 0.65,
      );
      baseVx = (dx / len) * baseSpeed;
      baseVy = (dy / len) * baseSpeed;
    } else if (pos && pos.y >= fan.y && baseVy < 90) {
      baseVy = Math.max(120, Math.abs(baseVy));
    }

    const boosted = applyFanAcceleration(
      baseVx,
      baseVy,
      mult,
      this.tuning.fanMaxBoostedSpeedPx,
    );
    this.physicsWorld.setBodyVelocityScreen(other.id, boosted.x, boosted.y);

    this.lastFanBoostAtSec.set(other.id, this.sceneElapsedSec);
    this.fanBoostByBodyId.set(other.id, mult);

    const isFast = this.fanState === 'fast';
    const fmt = (m: number) => (Number.isInteger(m) ? `${m}×` : `${m.toFixed(1)}×`);
    const burstX = pos?.x ?? fan.x;
    const burstY = pos?.y ?? fan.y + 18;

    if (isFast) {
      this.sfx.playPowerUp();
    } else {
      this.sfx.playBounce();
    }
    this.spawnBurstRing(
      burstX,
      burstY,
      isFast ? 72 : 50,
      isFast ? 0xfacc15 : 0x38bdf8,
      isFast ? 0x22d3ee : 0x0284c7,
    );
    this.spawnFloatingText(
      burstX,
      burstY + 26,
      isFast ? `🌪️ ${fmt(mult)} SUPER BOOST!` : `💨 ${fmt(mult)} FAN BOOST!`,
      isFast ? '#d97706' : '#0284c7',
      isFast ? 24 : 20,
    );
    this.pushLog(
      isFast
        ? `🌪️ Ceiling Fan SUPER BOOSTED (${fmt(mult)})!`
        : `💨 Ceiling Fan boosted velocity (${fmt(mult)})!`,
    );
  }

  private handleLitterBoxContact(compId: CompanionId): void {
    if (this.litterBoxTriggeredThisTurn.has(compId)) {
      return;
    }
    const comp = this.companions.get(compId);
    if (!comp || !comp.activeOnField || comp.sittingOut) {
      return;
    }

    this.litterBoxTriggeredThisTurn.add(compId);
    const effect = pickLitterBoxEffect();
    const box = this.preset.litterBox;
    const cfg = this.getCompanionConfig(compId);

    switch (effect) {
      case 'spawn_kittens': {
        this.sfx.playHairball();
        this.spawnBurstRing(box.x, box.y, 74, 0xfef3c7, 0xd97706);
        this.spawnPowerUpFloatAndPuff(
          box.x,
          box.y - 16,
          '🐾',
          'EWW! +3 KITTENS!',
          0xd97706,
          0xfef3c7,
        );
        const anchorX = clamp(box.x + 24, 380, WORLD_WIDTH - 240);
        const offsets = [-56, 0, 56];
        for (let i = 0; i < LITTER_BOX_SPAWN_KITTEN_COUNT; i += 1) {
          const sx = clamp(anchorX + offsets[i], 300, WORLD_WIDTH - 150);
          const sy = FLOOR_Y - KITTEN_HEIGHT_PX * 0.5 - 4;
          this.createKitten(sx, sy);
        }
        this.pushLog(
          `🐾 Eww! ${cfg.name} landed in the Litter Box → +${LITTER_BOX_SPAWN_KITTEN_COUNT} enemy kittens!`,
        );
        break;
      }

      case 'poison_toy': {
        this.sfx.playHairball();
        comp.poisonTurnsLeft = Math.max(1, Math.round(this.tuning.litterPoisonTurns));
        comp.poisonedThisTurn = true;
        this.updateCompanionPoisonVisuals(comp);
        this.spawnBurstRing(
          comp.container.x,
          comp.container.y,
          68,
          0xd9f99d,
          0x65a30d,
        );
        this.spawnPowerUpFloatAndPuff(
          box.x,
          box.y - 16,
          '🤢',
          `${cfg.icon} ${cfg.name.toUpperCase()} POISONED (${comp.poisonTurnsLeft} TURNS)!`,
          0x65a30d,
          0xd9f99d,
        );
        this.pushLog(
          `🤢 ${cfg.name} got poisoned in the Litter Box for ${comp.poisonTurnsLeft} turns!`,
        );
        break;
      }

      case 'kitty_litter_blast': {
        this.sfx.playShatter();
        this.spawnBurstRing(box.x, box.y, 82, 0xfde68a, 0x92400e);
        this.spawnPowerUpFloatAndPuff(
          box.x,
          box.y - 16,
          '💩',
          'KITTY LITTER BLAST!',
          0x92400e,
          0xfde68a,
        );
        const count = Math.max(1, Math.round(this.tuning.litterBitCount));
        for (let i = 0; i < count; i += 1) {
          const t = count > 1 ? i / (count - 1) : 0.5;
          // Wide 180-degree fountain from -15 deg (right) to -165 deg (left)
          const angleDeg = -15 - t * 150;
          const angleRad = (angleDeg * Math.PI) / 180;
          const speed = 480 + ((i * 193) % 671);
          const bx = box.x + ((i % 5) - 2) * 14;
          const by = box.y - box.height * 0.5 - 8;
          this.spawnLitterBit(
            bx,
            by,
            Math.cos(angleRad) * speed,
            Math.sin(angleRad) * speed,
          );
        }
        this.pushLog('💩 KITTY LITTER BLAST! Flying litter clumps everywhere!');
        break;
      }
    }

    this.emitSnapshot();
  }

  private spawnLitterBit(x: number, y: number, vx: number, vy: number): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    const id = `litter_bit_${this.nextEntitySeq++}`;
    pw.createDynamicBox(
      { id, kind: 'litter_bit', isStatic: false },
      x,
      y,
      LITTER_BIT_SIZE_PX,
      LITTER_BIT_SIZE_PX,
      {
        density: 0.35,
        friction: 0.3,
        restitution: 0.6,
        linearDamping: 0.04,
        isBullet: true,
        categoryBits: COLLISION_CATEGORY.LITTER_BIT,
        maskBits: COLLISION_MASK.LITTER_BIT,
      },
    );
    pw.setBodyVelocityScreen(id, vx, vy);

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 3);
    const g = this.add.graphics();
    const h = LITTER_BIT_SIZE_PX * 0.5;
    g.fillStyle(0xd6c7a1, 1);
    g.lineStyle(1.5, 0x78716c, 1);
    g.fillRoundedRect(-h, -h, LITTER_BIT_SIZE_PX, LITTER_BIT_SIZE_PX, 3);
    g.strokeRoundedRect(-h, -h, LITTER_BIT_SIZE_PX, LITTER_BIT_SIZE_PX, 3);
    g.fillStyle(0x92400e, 0.9);
    g.fillCircle(-2, -1, 1.8);
    g.fillCircle(2, 2, 1.5);
    container.add(g);

    this.litterBits.set(id, {
      id,
      lifeLeft: LITTER_BIT_LIFETIME_SEC,
      container,
    });
  }

  private updateLitterBits(dt: number): void {
    for (const [id, bit] of Array.from(this.litterBits.entries())) {
      bit.lifeLeft -= dt;
      if (bit.lifeLeft <= 0) {
        this.destroyLitterBit(id);
      } else if (bit.lifeLeft < 0.35) {
        bit.container.setAlpha(clamp(bit.lifeLeft / 0.35, 0, 1));
      }
    }
  }

  private destroyLitterBit(id: string): void {
    const bit = this.litterBits.get(id);
    if (!bit) {
      return;
    }
    this.litterBits.delete(id);
    this.physicsWorld?.destroyBody(id);
    bit.container.destroy(true);
  }

  private handleLitterBitContact(bitId: string, other: PhysicsBodyMeta): void {
    const bit = this.litterBits.get(bitId);
    if (!bit) {
      return;
    }

    const hitKitten = other.kind === 'kitten' ? this.kittens.get(other.id) : undefined;
    const isBffKitten = hitKitten?.isBff ?? false;
    const action = classifyLitterBitHit(other.kind, isBffKitten);

    if (action === 'bounce') {
      return;
    }

    if (action === 'heal_enemy') {
      const healAmt = Math.max(1, Math.round(this.tuning.litterBitEnemyHeal));
      if (other.kind === 'boss') {
        const maxHp = this.getEffectiveDrClawMaxHp();
        const prev = this.drClawHp;
        this.drClawHp = Math.min(maxHp, this.drClawHp + healAmt);
        const gained = this.drClawHp - prev;
        this.updateDrClawHpBar();
        if (this.drClawContainer) {
          this.spawnFloatingText(
            this.drClawContainer.x + (Math.random() * 24 - 12),
            this.drClawContainer.y - 76,
            gained > 0 ? `+${gained} 💚` : '💚 FULL!',
            '#16a34a',
          );
        }
      } else if (hitKitten && !hitKitten.removed) {
        const prev = hitKitten.hp;
        hitKitten.hp = Math.min(hitKitten.maxHp, hitKitten.hp + healAmt);
        const gained = hitKitten.hp - prev;
        this.updateHpBar(hitKitten.hpBar, hitKitten.hp, hitKitten.maxHp, 0xf97316);
        this.spawnFloatingText(
          hitKitten.container.x,
          hitKitten.container.y - 32,
          gained > 0 ? `+${gained} 💚` : '💚 FULL!',
          '#16a34a',
        );
      }
      this.destroyLitterBit(bitId);
      this.emitSnapshot();
      return;
    }

    // action === 'damage_hero'
    const dmgAmt = Math.max(1, Math.round(this.tuning.litterBitDamage));
    if (other.kind === 'giraffe') {
      this.damageGiraffe(dmgAmt, '💩 Litter Bit');
    } else if (other.kind === 'companion') {
      const comp = this.companions.get(other.id as CompanionId);
      if (comp && !comp.sittingOut) {
        this.damageCompanion(comp, dmgAmt, '💩 Litter Bit');
      }
    } else if (hitKitten && !hitKitten.removed) {
      this.damageKitten(hitKitten, dmgAmt, '💩 Litter Bit');
    }

    this.destroyLitterBit(bitId);
    this.emitSnapshot();
  }

  private handleCompanionContact(
    compMeta: PhysicsBodyMeta,
    other: PhysicsBodyMeta,
    ev: PhysicsContactEvent,
  ): void {
    const compId = compMeta.id as CompanionId;
    const comp = this.companions.get(compId);
    if (!comp || !comp.activeOnField || !this.physicsWorld) {
      return;
    }

    const cfg = this.getCompanionConfig(compId);
    const inSuperStink = this.phase === 'super_stink';

    // Kitten intercept during enemy turn triggers High Five (BFF) or swipe + counter-attack (Enemy)
    if (this.phase === 'enemy_turn' && other.kind === 'kitten') {
      const kitten = this.kittens.get(other.id);
      if (kitten && !kitten.removed && !kitten.befriending) {
        if (kitten.isBff) {
          this.tryBffHighFive(kitten, comp);
        } else {
          this.resolveKittenSwipeAndCounter(kitten, compId);
        }
      }
      return;
    }

    const hitSpinningFan = other.kind === 'fan' && this.fanState !== 'off';
    const hitCurtain = other.tag === 'curtain';

    // Stinky zero-bounce against static surfaces when not in Super Stink (unless boosted by spinning fan or bouncing off curtain!)
    if (
      compId === 'stinky' &&
      !inSuperStink &&
      !hitSpinningFan &&
      !hitCurtain &&
      (other.isStatic || other.kind === 'wall')
    ) {
      const vel = this.physicsWorld.getBodyVelocityScreen(compId);
      if (vel) {
        const isHorizontalSurface =
          other.tag === 'floor' ||
          other.tag === 'shelf' ||
          (ev.normalWorld !== undefined && Math.abs(ev.normalWorld.y) > 0.5);
        const nextVx = isHorizontalSurface
          ? vel.x * STINKY_STATIC_VX_RETENTION
          : 0;
        const nextVy = isHorizontalSurface
          ? 0
          : vel.y * STINKY_STATIC_VY_WALL_RETENTION;
        this.physicsWorld.setBodyVelocityScreen(compId, nextVx, nextVy);
      }
      if (ev.approachSpeedMps >= 1.5) {
        this.sfx.playThud();
      }
    }

    // Pinky linear bounce decay when not in Super Stink (skip decay on active fan boost!)
    if (
      compId === 'pinky' &&
      !inSuperStink &&
      !hitSpinningFan &&
      cfg.bounceDecayFractionOfMax > 0 &&
      (ev.type === 'hit' || ev.approachSpeedMps >= 1.2) &&
      this.sceneElapsedSec - comp.lastBounceAtSec >= BOUNCE_DECAY_COOLDOWN_SEC
    ) {
      const vel = this.physicsWorld.getBodyVelocityScreen(compId);
      if (vel) {
        const decayed = applyLinearBounceDecay(
          vel.x,
          vel.y,
          cfg.maxLaunchSpeedPx,
          cfg.bounceDecayFractionOfMax,
        );
        this.physicsWorld.setBodyVelocityScreen(compId, decayed.x, decayed.y);
        comp.lastBounceAtSec = this.sceneElapsedSec;
        if (Math.hypot(vel.x, vel.y) > 75) {
          this.sfx.playBounce();
        }
      }
    }

    // Scatter knockback on dynamic props
    if (other.kind === 'prop' && ev.approachSpeedMps >= 1.0) {
      const vel = this.physicsWorld.getBodyVelocityScreen(compId);
      if (vel) {
        const mult = inSuperStink ? 2.2 : cfg.scatterForceMultiplier;
        const impulseScale = 0.08 * mult;
        this.physicsWorld.applyImpulseScreen(
          other.id,
          vel.x * impulseScale,
          vel.y * impulseScale - 18 * mult,
        );
      }
    }

    // Enemy damage (Boss or Kitten)
    if (other.kind === 'boss' || other.kind === 'kitten') {
      const cooldown = inSuperStink
        ? SUPER_STINK_HIT_COOLDOWN_SEC
        : DAMAGE_HIT_COOLDOWN_SEC;
      const lastHit = comp.lastHitEnemyAtSec.get(other.id) ?? -10;
      if (this.sceneElapsedSec - lastHit < cooldown) {
        return;
      }

      const speedPx = ev.approachSpeedMps * this.tuning.pixelsPerMeter;
      if (!inSuperStink && ev.approachSpeedMps < 0.9) {
        return;
      }

      comp.lastHitEnemyAtSec.set(other.id, this.sceneElapsedSec);

      const fanBoost = this.fanBoostByBodyId.get(compId) ?? 1;
      const maxImpactFactor = fanBoost > 1 ? Math.max(1.75, fanBoost) : 1.75;
      const effectiveMaxSpeed = this.getEffectiveCompanionMaxSpeedPx(compId);
      const velocityScaled = computeVelocityScaledImpact(
        speedPx,
        effectiveMaxSpeed,
        cfg.baseDamage,
        0.2,
        maxImpactFactor,
      );
      const fanScaledDamage =
        fanBoost > 1
          ? Math.max(velocityScaled, cfg.baseDamage * Math.min(fanBoost, 5) * 0.58)
          : velocityScaled;

      const stats = this.getStatMultipliers();
      const poisonDmgMult = computePoisonedStatMultiplier(
        comp.poisonTurnsLeft,
        this.tuning.litterPoisonDamageMultiplier,
      );
      const totalDamageMult =
        stats.damageMultiplier *
        poisonDmgMult *
        (this.activeModifiers.doubleDamageActive ? 2 : 1);

      const damage = inSuperStink
        ? Math.max(
            1,
            Math.round(this.tuning.superStinkDamagePerHit * totalDamageMult),
          )
        : Math.max(1, Math.round(fanScaledDamage * totalDamageMult));

      const baseLabel = inSuperStink
        ? 'Super Stink'
        : fanBoost > 1
          ? `${cfg.name} 🌪️ Fan Boost`
          : cfg.name;
      const sourceLabel = this.activeModifiers.doubleDamageActive
        ? `${baseLabel} 🔥2×`
        : baseLabel;

      if (other.kind === 'boss') {
        this.damageDrClaw(damage, sourceLabel);
        if (this.isPinkOogiBoss() && this.drClawHp > 0) {
          this.triggerPinkOogiPincushion(comp);
        }
      } else {
        const kitten = this.kittens.get(other.id);
        if (kitten && !kitten.removed && !kitten.isBff) {
          if (
            kitten.variant === 'blue_lizard' &&
            (kitten.lizardStage === 'ceiling_idle' ||
              kitten.lizardStage === 'ceiling_crawling' ||
              kitten.lizardStage === 'climbing_wall' ||
              kitten.lizardStage === 'drop_telegraph')
          ) {
            kitten.lizardStage = 'grounded';
            kitten.hopping = false;
            if (kitten.sprite) {
              kitten.sprite.setFlipY(false);
              kitten.sprite.setRotation(0);
            }
            this.physicsWorld.setBodyGravityScale(kitten.id, 1);
            this.spawnFloatingText(
              kitten.container.x,
              kitten.container.y + 28,
              '💥 KNOCKED OFF CEILING!',
              '#2563eb',
              19,
            );
          }
          if (kitten.guardJumping) {
            kitten.guardJumping = false;
            this.triggerSlowMo(0.36, 0.42, 0.24);
            this.spawnFloatingText(
              kitten.container.x,
              kitten.container.y - 44,
              '🛡️ BLOCKED FOR BOSS!',
              '#ea580c',
              22,
            );
            const curVel = this.physicsWorld.getBodyVelocityScreen(compId);
            if (curVel && !inSuperStink) {
              this.physicsWorld.setBodyVelocityScreen(
                compId,
                curVel.x * KITTEN_GUARD_DEFLECT_DAMP + KITTEN_GUARD_DEFLECT_LEFT_VX,
                curVel.y * KITTEN_GUARD_DEFLECT_DAMP,
              );
            }
          }
          this.damageKitten(kitten, damage, sourceLabel);
        }
      }
    }
  }

  private handlePropContact(
    propMeta: PhysicsBodyMeta,
    other: PhysicsBodyMeta,
    ev: PhysicsContactEvent,
  ): void {
    const prop = this.props.get(propMeta.id);
    if (!prop || prop.shattered || !this.physicsWorld) {
      return;
    }

    const mat = prop.material;

    // 1. Check shattering (breakable piggy banks & electric lamps)
    if (
      this.roomElapsedSec >= ROOM_SHATTER_GRACE_SEC &&
      shouldShatterProp(ev.approachSpeedMps, mat.shatterSpeedThreshold)
    ) {
      this.shatterProp(prop);
      return;
    }

    // 2. Linear bounce decay on bouncy rubber balls (skip decay on active fan boost!)
    const hitSpinningFan = other.kind === 'fan' && this.fanState !== 'off';
    if (
      !hitSpinningFan &&
      mat.bounceDecayFractionOfMax > 0 &&
      (ev.type === 'hit' || ev.approachSpeedMps >= 1.2) &&
      this.sceneElapsedSec - prop.lastBounceAtSec >= BOUNCE_DECAY_COOLDOWN_SEC
    ) {
      const vel = this.physicsWorld.getBodyVelocityScreen(prop.def.id);
      if (vel) {
        const decayed = applyLinearBounceDecay(
          vel.x,
          vel.y,
          mat.maxReferenceSpeedPx,
          mat.bounceDecayFractionOfMax,
        );
        this.physicsWorld.setBodyVelocityScreen(prop.def.id, decayed.x, decayed.y);
        prop.lastBounceAtSec = this.sceneElapsedSec;
        if (Math.hypot(vel.x, vel.y) > 85) {
          this.sfx.playBounce();
        }
      }
    }

    // 3. Velocity-scaled knockback & enemy damage from flying props (especially Bouncy Ball!)
    if (
      mat.velocityScaledImpact &&
      ev.approachSpeedMps >= PROP_ENEMY_HIT_MIN_SPEED_MPS
    ) {
      const speedPx = ev.approachSpeedMps * this.tuning.pixelsPerMeter;

      if (other.kind === 'boss' || other.kind === 'kitten') {
        const lastHit = prop.lastHitEnemyAtSec.get(other.id) ?? -10;
        if (this.sceneElapsedSec - lastHit >= DAMAGE_HIT_COOLDOWN_SEC) {
          prop.lastHitEnemyAtSec.set(other.id, this.sceneElapsedSec);
          const basePropDmg =
            prop.def.material === 'rubber'
              ? 13
              : Math.round(7 + mat.density * 3.5);
          const fanBoost = this.fanBoostByBodyId.get(prop.def.id) ?? 1;
          const maxImpactFactor = fanBoost > 1 ? Math.max(1.75, fanBoost) : 1.75;
          const scaledPropDmg = computeVelocityScaledImpact(
            speedPx,
            mat.maxReferenceSpeedPx,
            basePropDmg,
            0.2,
            maxImpactFactor,
          );
          const dmg = Math.max(
            1,
            Math.round(scaledPropDmg * (fanBoost > 1 ? Math.sqrt(fanBoost) : 1)),
          );
          const sourceLabel =
            fanBoost > 1 ? `${prop.def.label} 🌪️ Fan Boost` : prop.def.label;
          if (other.kind === 'boss') {
            this.damageDrClaw(dmg, sourceLabel);
          } else {
            const kitten = this.kittens.get(other.id);
            if (
              kitten &&
              !kitten.removed &&
              !kitten.isBff &&
              canPropDamageMinion(kitten.variant)
            ) {
              this.damageKitten(kitten, dmg, sourceLabel);
            }
          }
        }
      } else if (other.kind === 'prop' && prop.def.material === 'rubber') {
        const vel = this.physicsWorld.getBodyVelocityScreen(prop.def.id);
        if (vel) {
          const push = computeVelocityScaledImpact(
            speedPx,
            mat.maxReferenceSpeedPx,
            0.12,
          );
          this.physicsWorld.applyImpulseScreen(other.id, vel.x * push, vel.y * push);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Shattering, Shrapnel, Power-Ups, Electric Shock
  // ---------------------------------------------------------------------------

  private shatterProp(prop: PropRuntime): void {
    if (prop.shattered) {
      return;
    }
    prop.shattered = true;

    const x = prop.container.x;
    const y = prop.container.y;
    const mat = prop.material;

    this.physicsWorld?.destroyBody(prop.def.id);
    prop.container.destroy(true);
    this.props.delete(prop.def.id);

    this.sfx.playShatter();
    this.spawnBurstRing(x, y, 52, mat.colorHex, mat.strokeHex);
    this.pushLog(`💥 ${prop.def.label} shattered!`);

    // Spawn shrapnel respecting global maxActiveShrapnel cap
    const spawnCount = Math.min(
      mat.shrapnelCount,
      Math.max(0, this.tuning.maxActiveShrapnel - this.shrapnel.size),
    );
    for (let i = 0; i < spawnCount; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, spawnCount) + (i % 2) * 0.25;
      const speed = 300 + (i % 3) * 85;
      this.spawnShrapnel(
        x + Math.cos(angle) * 14,
        y + Math.sin(angle) * 14,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 120,
        mat.colorHex,
        mat.shrapnelDamage,
      );
    }

    if (mat.shatterEffect === 'drop_powerup') {
      if (this.tuning.powerUpCollectMode === 'auto') {
        this.applyResolvedPowerUp(prop.def.powerUpDrop, x, y);
      } else {
        this.spawnPhysicalPowerUp(prop.def.powerUpDrop, x, y);
      }
    } else if (mat.shatterEffect === 'electric_shock') {
      this.triggerElectricShock(x, y);
    }

    this.emitSnapshot();
  }

  private spawnShrapnel(
    x: number,
    y: number,
    vx: number,
    vy: number,
    colorHex: number,
    damage: number,
  ): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const id = `shrapnel_${this.nextEntitySeq++}`;
    pw.createDynamicBox(
      { id, kind: 'shrapnel', isStatic: false },
      x,
      y,
      SHRAPNEL_SIZE_PX,
      SHRAPNEL_SIZE_PX,
      {
        density: 0.35,
        friction: 0.4,
        restitution: 0.35,
        linearDamping: 0.15,
        categoryBits: COLLISION_CATEGORY.SHRAPNEL,
        maskBits: COLLISION_MASK.SHRAPNEL,
      },
    );
    pw.setBodyVelocityScreen(id, vx, vy);

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES);
    const g = this.add.graphics();
    g.fillStyle(colorHex, 1);
    g.fillTriangle(-6, 6, 0, -7, 6, 5);
    g.lineStyle(2, 0xffffff, 0.9);
    g.strokeTriangle(-6, 6, 0, -7, 6, 5);
    container.add(g);

    this.shrapnel.set(id, {
      id,
      damage,
      lifeLeft: this.tuning.shrapnelLifetimeSec,
      container,
    });
  }

  private updateShrapnel(dt: number): void {
    for (const [id, shard] of Array.from(this.shrapnel.entries())) {
      shard.lifeLeft -= dt;
      if (shard.lifeLeft <= 0) {
        this.destroyShrapnel(id);
      } else if (shard.lifeLeft < 0.4) {
        shard.container.setAlpha(clamp(shard.lifeLeft / 0.4, 0, 1));
      }
    }
  }

  private destroyShrapnel(id: string): void {
    const shard = this.shrapnel.get(id);
    if (!shard) {
      return;
    }
    this.shrapnel.delete(id);
    this.physicsWorld?.destroyBody(id);
    shard.container.destroy(true);
  }

  private spawnPhysicalPowerUp(
    requested: PowerUpType | undefined,
    x: number,
    y: number,
  ): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }
    const id = `powerup_${this.nextEntitySeq++}`;
    pw.createDynamicCircle(
      { id, kind: 'powerup', isStatic: false },
      x,
      y,
      POWERUP_RADIUS_PX,
      {
        density: 0.4,
        friction: 0.5,
        restitution: 0.3,
        linearDamping: 0.4,
        fixedRotation: true,
        categoryBits: COLLISION_CATEGORY.POWERUP,
        maskBits: COLLISION_MASK.POWERUP,
      },
    );

    let fillHex = 0xfbcfe8;
    let strokeHex = 0xdb2777;
    let badgeIcon = '❤️';
    if (requested === 'revive') {
      fillHex = 0xfef08a;
      strokeHex = 0xca8a04;
      badgeIcon = '✨';
    } else if (isPersistentUpgradeId(requested)) {
      const meta = UPGRADE_BY_ID[requested];
      fillHex = meta.glowHex;
      strokeHex = meta.accentHex;
      badgeIcon = meta.icon;
    } else if (isConsumableItemId(requested)) {
      const meta = CONSUMABLE_BY_ID[requested];
      fillHex = meta.glowHex;
      strokeHex = meta.accentHex;
      badgeIcon = meta.icon;
    }

    const container = this.add.container(x, y).setDepth(DEPTH_ENTITIES + 4);
    const g = this.add.graphics();
    g.fillStyle(fillHex, 1);
    g.fillCircle(0, 0, POWERUP_RADIUS_PX);
    g.lineStyle(3, strokeHex, 1);
    g.strokeCircle(0, 0, POWERUP_RADIUS_PX);
    const icon = this.add
      .text(0, 0, badgeIcon, { fontSize: '20px' })
      .setOrigin(0.5);
    container.add([g, icon]);

    this.powerUps.set(id, {
      id,
      requestedType: requested,
      container,
      collected: false,
    });
  }

  private collectPhysicalPowerUp(id: string): void {
    const pu = this.powerUps.get(id);
    if (!pu || pu.collected) {
      return;
    }
    pu.collected = true;
    const x = pu.container.x;
    const y = pu.container.y;
    this.powerUps.delete(id);
    this.physicsWorld?.destroyBody(id);
    pu.container.destroy(true);
    this.applyResolvedPowerUp(pu.requestedType, x, y);
  }

  private applyResolvedPowerUp(
    requested: PowerUpType | undefined,
    x: number,
    y: number,
  ): void {
    // 1. Persistent cross-level upgrades
    if (isPersistentUpgradeId(requested)) {
      const meta = UPGRADE_BY_ID[requested];
      this.upgrades = applyPersistentUpgrade(this.upgrades, requested);
      this.persistProgress();
      if (requested === 'max_hp_boost') {
        this.applyMaxHpBonusIncrease(MAX_HP_BONUS_PER_LEVEL);
      }
      this.sfx.playPowerUp();
      this.spawnBurstRing(x, y, 64, meta.glowHex, meta.accentHex);
      this.spawnPowerUpFloatAndPuff(
        x,
        y,
        meta.icon,
        `${meta.name.toUpperCase()} ${meta.perLevelLabel}!`,
        meta.accentHex,
        meta.glowHex,
      );
      this.pushLog(`${meta.icon} Permanent Upgrade: ${meta.name} (${meta.perLevelLabel})!`);
      this.emitSnapshot();
      return;
    }

    // 2. Single-use backpack consumables
    if (isConsumableItemId(requested)) {
      const meta = CONSUMABLE_BY_ID[requested];
      this.consumables = addConsumableItem(this.consumables, requested, 1);
      this.persistProgress();
      this.sfx.playPowerUp();
      this.spawnBurstRing(x, y, 64, meta.glowHex, meta.accentHex);
      this.spawnPowerUpFloatAndPuff(
        x,
        y,
        meta.icon,
        `+1 ${meta.name.toUpperCase()}!`,
        meta.accentHex,
        meta.glowHex,
      );
      this.pushLog(`${meta.icon} Found ${meta.name}! Added to Backpack!`);
      this.emitSnapshot();
      return;
    }

    // 3. Instant Heal / Revive drops
    const compStates = Array.from(this.companions.values()).map((c) => ({
      id: c.id,
      hp: c.hp,
      maxHp: c.maxHp,
      sittingOut: c.sittingOut,
    }));

    const effectiveGiraffeMax = this.getEffectiveGiraffeMaxHp();
    const decision = choosePowerUpEffect(
      requested,
      compStates,
      this.giraffeHp,
      effectiveGiraffeMax,
    );

    this.sfx.playPowerUp();
    this.spawnBurstRing(
      x,
      y,
      58,
      decision.type === 'revive' ? 0xfacc15 : 0xf472b6,
      0xffffff,
    );

    if (decision.type === 'revive' && decision.targetId && decision.targetId !== 'giraffe') {
      const comp = this.companions.get(decision.targetId);
      if (comp) {
        const cfg = this.getCompanionConfig(comp.id);
        const revivedHp = computeReviveHp(
          comp.maxHp,
          this.tuning.powerUpReviveHpRatio,
        );
        this.reviveCompanion(
          comp,
          revivedHp,
          `✨ Revived ${cfg.name} (+${revivedHp} HP)!`,
        );
        this.spawnPowerUpFloatAndPuff(
          x,
          y,
          '🩹',
          `${cfg.icon} ${cfg.name.toUpperCase()} REVIVED!`,
          0xca8a04,
          0xfef08a,
        );
      }
    } else if (decision.targetId === 'giraffe') {
      const prev = this.giraffeHp;
      this.giraffeHp = Math.min(
        effectiveGiraffeMax,
        this.giraffeHp + this.tuning.powerUpHealAmount,
      );
      const gained = this.giraffeHp - prev;
      this.updateGiraffeHpBar();
      const label = gained > 0 ? `🦒 +${gained} HP!` : '🦒 FULL HP!';
      this.spawnPowerUpFloatAndPuff(x, y, '💖', label, 0xdb2777, 0xfbcfe8);
      this.pushLog(
        gained > 0
          ? `❤️ Giraffe healed +${gained} HP!`
          : '❤️ Giraffe already at full HP!',
      );
    } else if (decision.targetId) {
      const comp = this.companions.get(decision.targetId);
      if (comp) {
        const cfg = this.getCompanionConfig(comp.id);
        const prev = comp.hp;
        comp.hp = Math.min(comp.maxHp, comp.hp + this.tuning.powerUpHealAmount);
        const gained = comp.hp - prev;
        this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);
        const label =
          gained > 0 ? `${cfg.icon} +${gained} HP!` : `${cfg.icon} FULL HP!`;
        this.spawnPowerUpFloatAndPuff(x, y, '💖', label, 0xdb2777, 0xfbcfe8);
        this.pushLog(`❤️ ${cfg.name} healed +${gained} HP!`);
      }
    }

    this.emitSnapshot();
  }

  private reviveCompanion(
    comp: CompanionRuntime,
    revivedHp: number,
    message: string,
  ): void {
    const cfg = this.getCompanionConfig(comp.id);
    comp.sittingOut = false;
    comp.hp = clamp(revivedHp, 1, comp.maxHp);
    comp.activeOnField = false;
    comp.hoppingBack = false;
    comp.pausedForSwipe = false;
    comp.flightSpinRadPerSec = 0;
    comp.statusTag.setVisible(false);
    comp.container.setAlpha(1);
    comp.container.setPosition(comp.restPos.x, comp.restPos.y);
    comp.container.setRotation(0);
    this.setCompanionVisualMode(comp, 'rest');
    this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);
    this.updateCompanionPoisonVisuals(comp);

    this.spawnFloatingText(
      comp.restPos.x,
      comp.restPos.y - 48,
      '✨ REVIVED!',
      '#ca8a04',
    );
    this.pushLog(message);
    this.cancelPlayerTurnAutoSkipIfActionable();
  }

  private spawnPowerUpFloatAndPuff(
    originX: number,
    originY: number,
    icon: string,
    headline: string,
    accentHex: number,
    glowHex: number,
    placement: 'auto' | 'center' | 'bottom' = 'auto',
  ): void {
    const useBottom =
      placement === 'bottom' ||
      (placement === 'auto' && this.phase === 'player_setup');
    const startX = clamp(originX, 140, WORLD_WIDTH - 140);
    const startY = useBottom
      ? FLOOR_Y - 12
      : clamp(originY, 140, FLOOR_Y - 40);
    const targetX = WORLD_WIDTH * 0.5;
    const targetY = useBottom ? FLOOR_Y - 56 : WORLD_HEIGHT * 0.36;
    const peakScale = useBottom ? 0.96 : 1.15;
    const holdScale = useBottom ? 1.04 : 1.24;

    const container = this.add
      .container(startX, startY)
      .setDepth(DEPTH_EFFECTS_FRONT + 25)
      .setScrollFactor(0)
      .setScale(0.28)
      .setAlpha(0);
    this.activePowerUpPuffs.add(container);

    const badgeBg = this.add.graphics();
    badgeBg.fillStyle(glowHex, 0.35);
    badgeBg.fillCircle(0, -10, useBottom ? 62 : 78);
    badgeBg.fillStyle(0xffffff, 0.96);
    badgeBg.fillCircle(0, -10, useBottom ? 48 : 60);
    badgeBg.lineStyle(useBottom ? 5 : 6, accentHex, 1);
    badgeBg.strokeCircle(0, -10, useBottom ? 48 : 60);

    const iconText = this.add
      .text(0, -12, icon, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: useBottom ? '56px' : '72px',
      })
      .setOrigin(0.5);

    const labelText = this.add
      .text(0, useBottom ? 56 : 74, headline, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: useBottom ? '22px' : '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1e293b',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    container.add([badgeBg, iconText, labelText]);

    // 1. Float cleanly into view (bottom center during Select Your Toys so it's never obscured!)
    this.tweens.add({
      targets: container,
      x: targetX,
      y: targetY,
      scale: peakScale,
      alpha: 1,
      duration: 420,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (!container.scene) {
          this.activePowerUpPuffs.delete(container);
          return;
        }
        // 2. Gentle celebratory float & pulse so it's unmistakable
        this.tweens.add({
          targets: container,
          y: targetY - 14,
          scale: holdScale,
          duration: 820,
          ease: 'Sine.easeInOut',
          onComplete: () => {
            if (!container.scene) {
              this.activePowerUpPuffs.delete(container);
              return;
            }
            const puffX = container.x;
            const puffY = container.y - 8;
            // 3. Vanish in a big cartoon puff!
            this.spawnCartoonPuff(puffX, puffY, glowHex, accentHex, true);
            this.tweens.add({
              targets: container,
              scale: holdScale * 1.24,
              alpha: 0,
              duration: 200,
              ease: 'Cubic.easeOut',
              onComplete: () => {
                this.activePowerUpPuffs.delete(container);
                container.destroy(true);
              },
            });
          },
        });
      },
    });
  }

  private spawnCartoonPuff(
    x: number,
    y: number,
    tintHex: number,
    ringHex: number,
    fixedToCamera = false,
  ): void {
    const sf = fixedToCamera ? 0 : 1;
    const gRing = this.add.graphics().setDepth(DEPTH_EFFECTS_FRONT).setScrollFactor(sf);
    gRing.fillStyle(tintHex, 0.35);
    gRing.fillCircle(0, 0, 108 * 0.45);
    gRing.lineStyle(5, ringHex, 0.95);
    gRing.strokeCircle(0, 0, 108 * 0.45);
    gRing.setPosition(x, y).setScale(0.35);
    this.tweens.add({
      targets: gRing,
      scaleX: 2.1,
      scaleY: 2.1,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => gRing.destroy(),
    });

    const puffCount = 10;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = (Math.PI * 2 * i) / puffCount + (i % 2 === 0 ? 0.12 : -0.12);
      const dist = 48 + (i % 3) * 26;
      const radius = 22 + (i % 3) * 9;
      const cloud = this.add
        .graphics()
        .setDepth(DEPTH_EFFECTS_FRONT + 24)
        .setScrollFactor(sf);
      cloud.fillStyle(i % 2 === 0 ? 0xffffff : tintHex, 0.92);
      cloud.fillCircle(0, 0, radius);
      cloud.setPosition(x, y);
      cloud.setScale(0.45);

      this.tweens.add({
        targets: cloud,
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist - 10,
        scale: 1.35,
        alpha: 0,
        duration: 420 + (i % 3) * 65,
        ease: 'Cubic.easeOut',
        onComplete: () => cloud.destroy(),
      });
    }
  }

  private triggerElectricShock(x: number, y: number): void {
    const radius = this.tuning.lampShockRadiusPx;
    this.sfx.playElectricShock();
    this.spawnElectricShockVisual(x, y, radius);
    this.focusCameraOnDamage(x, CAMERA_DAMAGE_SPOTLIGHT_SEC);

    const candidates: Array<{ id: string; kind: 'boss' | 'kitten'; x: number; y: number }> = [];
    if (this.drClawHp > 0 && this.drClawContainer) {
      candidates.push({
        id: 'dr_claw',
        kind: 'boss',
        x: this.drClawContainer.x,
        y: this.drClawContainer.y,
      });
    }
    for (const kitten of this.kittens.values()) {
      if (!kitten.removed && !kitten.isBff) {
        candidates.push({
          id: kitten.id,
          kind: 'kitten',
          x: kitten.container.x,
          y: kitten.container.y,
        });
      }
    }

    const shockSourceName = this.isKitchenTheme() ? 'Toaster' : 'Lamp';
    const hitEnemies = findTargetsInShockRadius({ x, y }, radius, candidates);
    if (hitEnemies.length === 0) {
      this.pushLog(`⚡ ${shockSourceName} zapped! (No enemies in shock radius)`);
      return;
    }

    for (const target of hitEnemies) {
      if (target.kind === 'boss') {
        this.drClawStunnedTurns = Math.max(
          this.drClawStunnedTurns,
          this.tuning.lampShockStunTurns,
        );
        this.drClawStunBadge?.setVisible(this.drClawStunnedTurns > 0);
        if (
          this.tuning.lampShockDamage <= 0 &&
          !this.isOdieBoss() &&
          !this.isPinkOogiBoss() &&
          this.drClawHp > 0
        ) {
          this.sfx.playDrClawNeutralMeow();
        }
        this.damageDrClaw(this.tuning.lampShockDamage, `⚡ ${shockSourceName} Shock`);
        this.spawnFloatingText(
          target.x,
          target.y - 108,
          '⚡ STUNNED!',
          '#eab308',
        );
      } else {
        const kitten = this.kittens.get(target.id);
        if (kitten && !kitten.removed) {
          kitten.stunnedTurns = Math.max(
            kitten.stunnedTurns,
            this.tuning.lampShockStunTurns,
          );
          kitten.stunText.setVisible(true);
          this.damageKitten(kitten, this.tuning.lampShockDamage, '⚡ Lamp Shock');
        }
      }
    }

    this.pushLog(`⚡ Electric Shock zapped ${hitEnemies.length} enemy(s)!`);
  }

  // ---------------------------------------------------------------------------
  // Damage, Counter-Attacks & Win/Loss
  // ---------------------------------------------------------------------------

  private resolveKittenSwipeAndCounter(
    kitten: KittenRuntime,
    defender: 'giraffe' | CompanionId,
  ): void {
    this.beginKittenSwipeAnimation(kitten, defender);
  }

  private beginKittenSwipeAnimation(
    kitten: KittenRuntime,
    defender: 'giraffe' | CompanionId,
  ): void {
    if (kitten.removed || kitten.swiping || kitten.befriending || kitten.isBff) {
      return;
    }

    let defenderPos: Vec2 = {
      x: this.preset.giraffePos.x,
      y: this.preset.giraffePos.y,
    };
    if (defender !== 'giraffe') {
      const comp = this.companions.get(defender);
      if (!comp || comp.sittingOut) {
        return;
      }
      comp.pausedForSwipe = true;
      defenderPos = { x: comp.container.x, y: comp.container.y };
    }

    kitten.hopping = false;
    kitten.swiping = true;
    kitten.swipeElapsed = 0;
    kitten.swipeDefender = defender;
    kitten.swipeHitApplied = false;
    kitten.swipeStartPos = { x: kitten.container.x, y: kitten.container.y };
    kitten.swipeTargetPos = defenderPos;

    if (kitten.variant === 'kitten' && kitten.sprite && this.textures.exists('kitten_swipe')) {
      kitten.sprite.setTexture('kitten_swipe');
      this.scaleImageToHeight(kitten.sprite, KITTEN_SWIPE_DISPLAY_HEIGHT_PX);
      kitten.baseSpriteScaleX = kitten.sprite.scaleX;
      kitten.baseSpriteScaleY = kitten.sprite.scaleY;
      // kitten_swipe faces left by default; flip only if defender is to the right
      kitten.sprite.setFlipX(defenderPos.x > kitten.container.x);
    }

    this.physicsWorld?.setBodyGravityScale(kitten.id, 0);
    this.physicsWorld?.setBodyVelocityScreen(kitten.id, 0, 0);
    // Slow down surrounding movement so the paw swipe + counter-move are super clear to watch!
    this.triggerSlowMo(0.35, 1.0, 0.26);
  }

  private updateSwipingKittens(dt: number): boolean {
    let anySwiping = false;

    for (const kitten of Array.from(this.kittens.values())) {
      if (kitten.removed || !kitten.swiping) {
        continue;
      }
      anySwiping = true;
      kitten.swipeElapsed += dt;
      const t = kitten.swipeElapsed;
      const defender = kitten.swipeDefender ?? 'giraffe';

      // Refresh defender position if companion is still on screen
      if (defender === 'giraffe' && this.giraffeContainer) {
        kitten.swipeTargetPos = {
          x: this.giraffeContainer.x,
          y: this.giraffeContainer.y,
        };
      } else if (defender !== 'giraffe') {
        const comp = this.companions.get(defender);
        if (comp && !comp.sittingOut) {
          kitten.swipeTargetPos = { x: comp.container.x, y: comp.container.y };
        }
      }

      const dirX = kitten.swipeTargetPos.x >= kitten.swipeStartPos.x ? 1 : -1;

      // 0.00s -> 0.22s: Clear anticipation rear-back with raised paw, then 0.22s -> 0.34s lunge!
      if (t < KITTEN_SWIPE_REAR_END_SEC) {
        const p = clamp(t / KITTEN_SWIPE_REAR_END_SEC, 0, 1);
        const kx = kitten.swipeStartPos.x - dirX * 14 * p;
        const ky = kitten.swipeStartPos.y - 9 * p;
        kitten.container.setPosition(kx, ky);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, kx, ky, 0);
        if (kitten.sprite) {
          kitten.sprite.setScale(
            kitten.baseSpriteScaleX * (1 + 0.08 * p),
            kitten.baseSpriteScaleY * (1 + 0.16 * p),
          );
        }
      } else if (t < KITTEN_SWIPE_LUNGE_END_SEC) {
        const p = clamp(
          (t - KITTEN_SWIPE_REAR_END_SEC) /
            Math.max(0.01, KITTEN_SWIPE_LUNGE_END_SEC - KITTEN_SWIPE_REAR_END_SEC),
          0,
          1,
        );
        const offsetX = Phaser.Math.Linear(-dirX * 14, dirX * 22, p);
        const kx = kitten.swipeStartPos.x + offsetX;
        const ky = kitten.swipeStartPos.y - 9 * (1 - p);
        kitten.container.setPosition(kx, ky);
        this.physicsWorld?.setBodyPositionScreen(kitten.id, kx, ky, 0);
        if (kitten.sprite) {
          kitten.sprite.setScale(
            kitten.baseSpriteScaleX * (1 + 0.2 * p),
            kitten.baseSpriteScaleY * (1 - 0.1 * p),
          );
        }
      } else if (kitten.sprite) {
        kitten.sprite.setScale(
          kitten.baseSpriteScaleX * 1.08,
          kitten.baseSpriteScaleY * 1.08,
        );
      }

      // At 0.34s: Minion attack connects!
      if (t >= KITTEN_SWIPE_HIT_SEC && !kitten.swipeHitApplied) {
        kitten.swipeHitApplied = true;
        this.sfx.playPawSwipe();
        this.spawnClawSlashEffect(
          kitten.swipeTargetPos.x,
          kitten.swipeTargetPos.y - 8,
        );
        this.applyKittenSwipeDamage(defender, kitten.swipeTargetPos, kitten);
      }

      // At 0.72s: Defender Counter-Move launches the kitten in dramatic slow-mo!
      if (t >= KITTEN_SWIPE_COUNTER_SEC) {
        kitten.swiping = false;
        if (kitten.sprite) {
          kitten.sprite.setScale(kitten.baseSpriteScaleX, kitten.baseSpriteScaleY);
        }
        this.triggerSlowMo(0.38, 0.45, 0.28);
        this.playDefenderCounterAnimation(defender);
        this.unpauseCompanionIfNoSwipers(defender);
        this.finishKittenCounterLaunch(kitten, defender);
      }
    }

    return anySwiping;
  }

  private resolveKittenSwipeImmediate(
    kitten: KittenRuntime,
    defender: 'giraffe' | CompanionId,
  ): void {
    if (kitten.removed) {
      return;
    }
    kitten.swiping = false;
    if (!kitten.swipeHitApplied) {
      kitten.swipeHitApplied = true;
      this.applyKittenSwipeDamage(
        defender,
        {
          x: kitten.container.x,
          y: kitten.container.y,
        },
        kitten,
      );
    }
    this.unpauseCompanionIfNoSwipers(defender);
    this.finishKittenCounterLaunch(kitten, defender);
  }

  private applyKittenSwipeDamage(
    defender: 'giraffe' | CompanionId,
    targetPos: Vec2,
    attacker?: KittenRuntime,
  ): void {
    let baseDmg = this.tuning.kittenSwipeDamage;
    let callout = '🐾 SWIPE!';
    let label = 'Kitten Swipe';

    if (attacker?.variant === 'hairy_ball') {
      baseDmg = attacker.bellyFlopLaunched
        ? Math.round(
            this.tuning.hairyBallDamage *
              this.tuning.pinkOogiBellyFlopDamageMultiplier,
          )
        : this.tuning.hairyBallDamage;
      callout = attacker.bellyFlopLaunched ? '💥 SUPER HAIRY HIT!' : '🟣 SPIKY BONK!';
      label = attacker.bellyFlopLaunched
        ? 'Belly Flop Hairy Ball'
        : 'Hairy Ball Bonk';
      attacker.bellyFlopLaunched = false;
    } else if (attacker?.variant === 'blue_lizard') {
      baseDmg = this.tuning.blueLizardDropDamage;
      callout = '🦎 LIZARD DROP!';
      label = 'Blue Lizard Drop';
    }

    const swipeDamage = this.activeModifiers.enemiesWeakenedActive
      ? Math.max(1, Math.round(baseDmg * WEAK_ENEMIES_SCALE))
      : baseDmg;
    const swipeSource = this.activeModifiers.enemiesWeakenedActive
      ? `Weakened ${label}`
      : label;

    this.spawnFloatingText(
      targetPos.x,
      targetPos.y - 54,
      callout,
      '#dc2626',
      20,
    );

    if (defender === 'giraffe') {
      this.damageGiraffe(swipeDamage, swipeSource);
    } else {
      const comp = this.companions.get(defender);
      if (comp && !comp.sittingOut) {
        this.damageCompanion(comp, swipeDamage, swipeSource);
      }
    }
  }

  private playDefenderCounterAnimation(defender: 'giraffe' | CompanionId): void {
    if (defender === 'giraffe') {
      this.setGiraffePose('kick');
      this.giraffePoseTimer = GIRAFFE_COUNTER_KICK_HOLD_SEC;
      if (this.giraffeContainer) {
        this.giraffeContainer.setPosition(
          this.preset.giraffePos.x + 12,
          this.preset.giraffePos.y,
        );
        this.giraffeContainer.setRotation(0.06);
      }
      this.spawnKickImpactBurst(
        this.preset.giraffePos.x + 56,
        this.preset.giraffePos.y + 18,
      );
      return;
    }

    const comp = this.companions.get(defender);
    if (!comp || comp.sittingOut || !comp.container.scene) {
      return;
    }

    if (defender === 'pinky') {
      // Dramatic forward Head Butt lunge + comic impact burst
      const baseX = comp.container.x;
      this.spawnKickImpactBurst(baseX + 26, comp.container.y - 4);
      this.tweens.add({
        targets: comp.container,
        x: baseX + 32,
        scaleX: 1.24,
        scaleY: 0.84,
        duration: 190,
        yoyo: true,
        ease: 'Cubic.easeOut',
      });
    } else {
      // Bold 360-degree Stinky Tail Whip spin + Sharpie green sweep arc
      this.spawnTailWhipEffect(comp.container.x, comp.container.y);
      this.tweens.add({
        targets: comp.container,
        angle: 360,
        scaleX: 1.15,
        scaleY: 1.15,
        duration: 340,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          if (comp.container.scene) {
            comp.container.setRotation(0);
            comp.container.setScale(1, 1);
          }
        },
      });
    }
  }

  private spawnTailWhipEffect(x: number, y: number): void {
    const g = this.add.graphics().setPosition(x, y).setDepth(DEPTH_EFFECTS_FRONT + 4);
    const radius = 58;
    // Bold Sharpie black outline arc + bright green whip trail
    g.lineStyle(11, 0x111827, 0.95);
    g.beginPath();
    g.arc(0, 0, radius, -2.35, 0.55, false);
    g.strokePath();

    g.lineStyle(5.5, 0x4ade80, 0.98);
    g.beginPath();
    g.arc(0, 0, radius, -2.28, 0.48, false);
    g.strokePath();

    g.lineStyle(2.5, 0xfef08a, 0.95);
    g.beginPath();
    g.arc(0, 0, radius - 10, -1.9, 0.3, false);
    g.strokePath();

    g.setScale(0.65);
    this.tweens.add({
      targets: g,
      scaleX: 1.35,
      scaleY: 1.35,
      angle: 65,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  private unpauseCompanionIfNoSwipers(defender: 'giraffe' | CompanionId): void {
    if (defender === 'giraffe') {
      return;
    }
    const comp = this.companions.get(defender);
    if (!comp) {
      return;
    }
    for (const k of this.kittens.values()) {
      if (!k.removed && k.swiping && k.swipeDefender === defender) {
        return;
      }
    }
    comp.pausedForSwipe = false;
  }

  private finishKittenCounterLaunch(
    kitten: KittenRuntime,
    defender: 'giraffe' | CompanionId,
  ): void {
    const moveLabel = getCounterMoveLabel(defender);
    const icon =
      defender === 'giraffe'
        ? '🦒'
        : this.getCompanionConfig(defender).icon;

    this.sfx.playCounterMove();
    this.spawnFloatingText(
      kitten.container.x,
      kitten.container.y - 46,
      `${moveLabel} ${icon}`,
      '#2563eb',
      20,
    );
    this.pushLog(`${icon} ${moveLabel} sent ${kitten.label} flying!`);
    this.launchKittenOffScreen(kitten);
    this.emitSnapshot();
  }

  private spawnClawSlashEffect(x: number, y: number): void {
    const g = this.add.graphics().setPosition(x, y).setDepth(DEPTH_EFFECTS_FRONT + 4);
    const offsets = [-16, 0, 16];

    // Red comic hit flash behind the 3 slashes
    g.fillStyle(0xef4444, 0.34);
    g.fillCircle(0, 0, 34);

    for (const off of offsets) {
      const x1 = -24 + off;
      const y1 = -24 + off * 0.45;
      const x2 = 22 + off;
      const y2 = 24 + off * 0.45;
      // Thick black Sharpie border
      g.lineStyle(9, 0x111827, 0.96);
      g.lineBetween(x1, y1, x2, y2);
      // Red crimson edge
      g.lineStyle(5.5, 0xef4444, 0.95);
      g.lineBetween(x1, y1, x2, y2);
      // Bright crisp white inner claw streak
      g.lineStyle(2.5, 0xffffff, 1);
      g.lineBetween(x1 + 3, y1 + 3, x2 - 3, y2 - 3);
    }

    g.setScale(0.5);
    this.tweens.add({
      targets: g,
      scaleX: 1.32,
      scaleY: 1.32,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  private spawnHairballSpitBurst(x: number, y: number): void {
    const g = this.add.graphics().setPosition(x, y).setDepth(DEPTH_EFFECTS_FRONT + 3);
    // Wet comic spit puff
    g.fillStyle(0xd8b4fe, 0.65);
    g.fillCircle(-8, 0, 16);
    g.fillCircle(-18, -10, 10);
    g.fillCircle(-16, 11, 9);
    g.lineStyle(3, 0x111827, 0.9);
    g.strokeCircle(-8, 0, 16);

    // Bold Sharpie spit speed-lines spraying left
    const lineAngles = [Math.PI - 0.42, Math.PI - 0.14, Math.PI + 0.14, Math.PI + 0.42];
    for (const a of lineAngles) {
      const ix = Math.cos(a) * 14;
      const iy = Math.sin(a) * 14;
      const ox = Math.cos(a) * 44;
      const oy = Math.sin(a) * 44;
      g.lineStyle(6, 0x111827, 0.92);
      g.lineBetween(ix, iy, ox, oy);
      g.lineStyle(2.5, 0xf3e8ff, 1);
      g.lineBetween(ix, iy, ox, oy);
    }

    g.setScale(0.55);
    this.tweens.add({
      targets: g,
      x: x - 18,
      scaleX: 1.35,
      scaleY: 1.2,
      alpha: 0,
      duration: 280,
      ease: 'Cubic.easeOut',
      onComplete: () => g.destroy(),
    });
  }

  private launchKittenOffScreen(kitten: KittenRuntime): void {
    if (kitten.removed) {
      return;
    }
    kitten.removed = true;
    const x = kitten.container.x;
    const y = kitten.container.y;
    this.kittens.delete(kitten.id);
    this.physicsWorld?.destroyBody(kitten.id);
    this.spawnBurstRing(x, y, 42, 0x38bdf8, 0xfef3c7);

    const speed = Math.max(120, this.tuning.kittenKickSpeedPx);
    const angleRad = (clamp(this.tuning.kittenKickAngleDeg, 5, 85) * Math.PI) / 180;
    const spinRadPerSec = (this.tuning.kittenKickSpinDegPerSec * Math.PI) / 180;

    kitten.container.disableInteractive();
    kitten.container.setDepth(DEPTH_EFFECTS_FRONT);
    this.kickedKittens.push({
      container: kitten.container,
      vx: Math.cos(angleRad) * speed,
      vy: -Math.sin(angleRad) * speed,
      spinRadPerSec,
      lifeLeft: 2.5,
    });
  }

  private updateKickedKittens(dt: number): void {
    if (this.kickedKittens.length === 0) {
      return;
    }
    const gravityDownPx =
      Math.abs(this.tuning.gravityY) * this.tuning.pixelsPerMeter * 0.75;
    for (let i = this.kickedKittens.length - 1; i >= 0; i -= 1) {
      const kicked = this.kickedKittens[i];
      kicked.lifeLeft -= dt;
      kicked.vy += gravityDownPx * dt;
      kicked.container.x += kicked.vx * dt;
      kicked.container.y += kicked.vy * dt;
      kicked.container.rotation += kicked.spinRadPerSec * dt;

      const offScreen =
        kicked.container.x > WORLD_WIDTH + 90 ||
        kicked.container.x < -90 ||
        kicked.container.y < -120 ||
        kicked.container.y > WORLD_HEIGHT + 90;

      if (offScreen || kicked.lifeLeft <= 0) {
        kicked.container.destroy(true);
        this.kickedKittens.splice(i, 1);
      }
    }
  }

  private damageGiraffe(amount: number, source: string): void {
    if (amount > 0 && this.activeModifiers.cozyShieldActive) {
      this.activeModifiers.cozyShieldActive = false;
      this.sfx.playPowerUp();
      const gx = this.giraffeContainer?.x ?? this.preset.giraffePos.x;
      const gy = this.giraffeContainer?.y ?? this.preset.giraffePos.y;
      this.spawnBurstRing(gx, gy, 76, 0xbfdbfe, 0x2563eb);
      this.spawnFloatingText(gx, gy - 96, '🛡️ SHIELD BLOCKED!', '#2563eb', 22);
      this.pushLog(`🛡️ Cozy Shield blocked ${source} on Giraffe!`);
      this.emitSnapshot();
      return;
    }

    const res = applyDamage(this.giraffeHp, amount);
    const dealt = this.giraffeHp - res.nextHp;
    this.giraffeHp = res.nextHp;
    this.updateGiraffeHpBar();

    if (dealt > 0 && this.giraffeContainer) {
      this.flashContainer(this.giraffeContainer);
      this.focusCameraOnDamage(this.giraffeContainer.x, CAMERA_DAMAGE_SPOTLIGHT_SEC);
      this.spawnFloatingText(
        this.giraffeContainer.x,
        this.giraffeContainer.y - 92,
        source.includes('💩') ? `-${dealt} 💩` : `-${dealt} ❤️`,
        '#ef4444',
      );
      this.pushLog(`💥 Giraffe took ${dealt} damage (${source})!`);
    }

    this.checkAndApplyBattleOutcome();
  }

  private damageCompanion(
    comp: CompanionRuntime,
    amount: number,
    source: string,
  ): void {
    const cfg = this.getCompanionConfig(comp.id);
    if (amount > 0 && this.activeModifiers.cozyShieldActive) {
      this.activeModifiers.cozyShieldActive = false;
      this.sfx.playPowerUp();
      this.spawnBurstRing(
        comp.container.x,
        comp.container.y,
        66,
        0xbfdbfe,
        0x2563eb,
      );
      this.spawnFloatingText(
        comp.container.x,
        comp.container.y - 46,
        '🛡️ SHIELD BLOCKED!',
        '#2563eb',
        22,
      );
      this.pushLog(`🛡️ Cozy Shield blocked ${source} on ${cfg.name}!`);
      this.emitSnapshot();
      return;
    }

    const res = applyDamage(comp.hp, amount);
    const dealt = comp.hp - res.nextHp;
    comp.hp = res.nextHp;
    this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);

    if (dealt > 0) {
      this.flashContainer(comp.container);
      this.focusCameraOnDamage(comp.container.x, CAMERA_DAMAGE_SPOTLIGHT_SEC);
      this.spawnFloatingText(
        comp.container.x,
        comp.container.y - 40,
        source.includes('💩') ? `-${dealt} 💩` : `-${dealt}`,
        '#ef4444',
      );
      this.pushLog(`💥 ${cfg.name} took ${dealt} damage (${source})!`);
    }

    if (res.knockedOut) {
      comp.sittingOut = true;
      comp.activeOnField = false;
      comp.hoppingBack = false;
      comp.pausedForSwipe = false;
      comp.flightSpinRadPerSec = 0;
      this.physicsWorld?.destroyBody(comp.id);
      this.setCompanionVisualMode(comp, 'rest');
      this.updateCompanionPoisonVisuals(comp);
      comp.container.setPosition(comp.restPos.x, comp.restPos.y);
      comp.container.setRotation(0);

      this.launchQueue = this.launchQueue.filter((qId) => qId !== comp.id);
      if (this.activeAimCompanion === comp.id) {
        this.activeAimCompanion = this.launchQueue[0] ?? null;
      }

      this.spawnFloatingText(
        comp.restPos.x,
        comp.restPos.y - 46,
        `${cfg.icon} Sitting Out!`,
        '#64748b',
      );
      this.pushLog(`💤 ${cfg.name} is sitting out until revived!`);
      this.checkAndApplyBattleOutcome();
    }
  }

  private damageDrClaw(amount: number, source: string): void {
    if (this.drClawHp <= 0) {
      return;
    }
    const res = applyDamage(this.drClawHp, amount);
    const dealt = this.drClawHp - res.nextHp;
    this.drClawHp = res.nextHp;
    this.updateDrClawHpBar();

    if (dealt > 0 && this.drClawContainer) {
      this.sfx.playThud();
      if (!this.isOdieBoss() && !this.isPinkOogiBoss() && !res.knockedOut) {
        this.sfx.playDrClawAngryMeow();
      }
      this.flashContainer(this.drClawContainer);
      this.focusCameraOnDamage(this.drClawContainer.x, CAMERA_DAMAGE_SPOTLIGHT_SEC);
      this.spawnFloatingText(
        this.drClawContainer.x + (Math.random() * 28 - 14),
        this.drClawContainer.y - (this.isPinkOogiBoss() ? 132 : 84),
        `-${dealt}!`,
        '#dc2626',
        24,
      );
      this.pushLog(`🎯 ${this.getBossName()} took ${dealt} damage (${source})!`);
      if (this.isPinkOogiBoss() && (this.giraffeBlind || this.livLivBlind)) {
        this.returnStolenEyesFromOogi();
      }
    }

    this.checkAndApplyBattleOutcome();
    this.emitSnapshot();
  }

  private damageKitten(
    kitten: KittenRuntime,
    amount: number,
    source: string,
  ): void {
    if (kitten.removed) {
      return;
    }
    const res = applyDamage(kitten.hp, amount);
    const dealt = kitten.hp - res.nextHp;
    kitten.hp = res.nextHp;
    this.updateHpBar(
      kitten.hpBar,
      kitten.hp,
      kitten.maxHp,
      kitten.isBff ? 0xec4899 : 0xf97316,
    );

    if (dealt > 0) {
      if (
        kitten.variant === 'blue_lizard' &&
        (kitten.lizardStage === 'ceiling_idle' ||
          kitten.lizardStage === 'ceiling_crawling' ||
          kitten.lizardStage === 'climbing_wall' ||
          kitten.lizardStage === 'drop_telegraph')
      ) {
        kitten.lizardStage = 'grounded';
        kitten.hopping = false;
        if (kitten.sprite) {
          kitten.sprite.setFlipY(false);
          kitten.sprite.setRotation(0);
        }
        this.physicsWorld?.setBodyGravityScale(kitten.id, 1);
      }
      this.flashContainer(kitten.container);
      this.focusCameraOnDamage(kitten.container.x, CAMERA_DAMAGE_SPOTLIGHT_SEC);
      this.spawnFloatingText(
        kitten.container.x,
        kitten.container.y - 34,
        source.includes('💩') ? `-${dealt} 💩` : `-${dealt}`,
        '#ea580c',
      );
      this.pushLog(`🐱 ${kitten.label} took ${dealt} damage (${source})!`);
    }

    if (res.knockedOut) {
      this.removeKitten(kitten);
    }
  }

  private removeKitten(kitten: KittenRuntime): void {
    if (kitten.removed) {
      return;
    }
    kitten.removed = true;
    const x = kitten.container.x;
    const y = kitten.container.y;
    this.kittens.delete(kitten.id);
    this.physicsWorld?.destroyBody(kitten.id);
    kitten.container.destroy(true);
    this.spawnBurstRing(x, y, 36, 0xf97316, 0xfef3c7);
  }

  private areAllCompanionsDown(): boolean {
    if (this.companions.size === 0) {
      return false;
    }
    for (const comp of this.companions.values()) {
      if (!comp.sittingOut && comp.hp > 0) {
        return false;
      }
    }
    return true;
  }

  private checkAndApplyBattleOutcome(): boolean {
    if (this.phase === 'victory' || this.phase === 'defeat') {
      return true;
    }
    const allCompanionsDown = this.areAllCompanionsDown();
    const outcome = evaluateBattleOutcome(
      this.giraffeHp,
      this.drClawHp,
      allCompanionsDown,
    );
    if (outcome === 'ongoing') {
      return false;
    }

    this.phase = outcome;
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.waitingManualSecondLaunch = false;
    this.superStinkTimeLeft = 0;
    this.activeLaunchAnim = null;
    this.activeBlowoutAnim = null;
    this.destroyBlowoutProjectile();
    this.destroyDiaperProjectile();
    this.destroySonicBark(false);
    if (this.activeOdieShake) {
      const caught = this.companions.get(this.activeOdieShake.compId);
      if (caught) {
        caught.container.setVisible(true);
      }
      this.activeOdieShake = null;
    }
    this.odieShakeFxGraphics?.clear();
    this.odieBarkPendingFire = false;
    this.odieBarkWindupLeft = 0;
    this.oogiEyeWindupPending = false;
    this.oogiEyeWindupLeft = 0;
    this.oogiEyeTargetHero = null;
    this.activePinkOogiBellyFlop = null;
    if (this.activeEyeWave) {
      this.activeEyeWave.container.destroy(true);
      this.activeEyeWave = null;
    }
    this.hairballPendingFire = false;
    this.hairballCoughStage = 0;
    this.activeModifiers = createEmptyTurnModifiers();
    this.drClawStunnedTurns = 0;
    this.drClawStunBadge?.setVisible(false);
    this.time?.removeAllEvents();
    for (const puff of this.activePowerUpPuffs) {
      if (puff.scene) {
        puff.destroy(true);
      }
    }
    this.activePowerUpPuffs.clear();

    for (const entry of this.activeFloatingTexts) {
      if (entry.label.scene) {
        entry.label.destroy();
      }
    }
    this.activeFloatingTexts.length = 0;

    for (const fx of this.transientEffects) {
      if (fx.scene) {
        fx.destroy();
      }
    }
    this.transientEffects.clear();
    this.actionFxGraphics?.clear();
    this.giraffePoseTimer = 0;
    this.drClawPoseTimer = 0;
    this.livLivPoseTimer = 0;
    this.setGiraffePose('idle');
    if (this.isPinkOogiBoss()) {
      this.setPinkOogiPose('idle');
    } else if (this.isOdieBoss()) {
      this.setOdiePose('idle');
    } else {
      this.setDrClawPose('idle');
    }
    this.setLivLivPose('idle');

    const bossName = this.getBossName();
    const roomLabel = this.isFamilyRoomTheme()
      ? 'family room'
      : this.isKitchenTheme()
        ? 'kitchen'
        : 'bedroom';

    if (outcome === 'victory') {
      this.statusIcon = '🏆';
      this.statusBanner = `YOU WIN! ${bossName} ran away!`;
      this.sfx.playVictory();
      if (!this.isOdieBoss() && !this.isPinkOogiBoss()) {
        this.sfx.playDrClawAngryMeow({ force: true });
      }
      this.pushLog(`🏆 VICTORY! Giraffe & friends saved the ${roomLabel}!`);
      if (this.drClawContainer) {
        this.spawnBurstRing(
          this.drClawContainer.x,
          this.drClawContainer.y,
          110,
          0xfacc15,
          0x22c55e,
        );
      }
    } else {
      this.statusIcon = '💔';
      this.statusBanner = allCompanionsDown
        ? 'All your toys need a rest—try again!'
        : 'Oh no! Giraffe needs a quick nap—try again!';
      this.sfx.playDefeat();
      this.pushLog(
        allCompanionsDown
          ? '💔 All toys are out of health—try again!'
          : '💔 Defeat! Try again!',
      );
    }

    this.emitSnapshot();
    return true;
  }

  // ---------------------------------------------------------------------------
  // Visual Sync, Overlays & Effects
  // ---------------------------------------------------------------------------

  private syncVisualsFromPhysics(dt: number): void {
    const pw = this.physicsWorld;
    if (!pw) {
      return;
    }

    for (const comp of this.companions.values()) {
      if (comp.activeOnField && !comp.hoppingBack) {
        const t = pw.getBodyTransformScreen(comp.id);
        if (t) {
          comp.container.setPosition(t.x, t.y);
          comp.container.setRotation(t.rotationRad);
        }
        if (comp.sprite && comp.flightSpinRadPerSec !== 0) {
          const vel = pw.getBodyVelocityScreen(comp.id);
          const speed = vel ? Math.hypot(vel.x, vel.y) : 0;
          if (speed > 130 || this.phase === 'super_stink') {
            comp.sprite.rotation += comp.flightSpinRadPerSec * dt;
          } else {
            comp.flightSpinRadPerSec *= Math.pow(0.08, dt);
            if (Math.abs(comp.flightSpinRadPerSec) < 0.25) {
              comp.flightSpinRadPerSec = 0;
            }
            if (comp.id === 'stinky') {
              // Gently level Stinky back upright once he settles on the floor
              const normAngle = Phaser.Math.Angle.Wrap(comp.sprite.rotation);
              comp.sprite.rotation = Phaser.Math.Linear(normAngle, 0, clamp(dt * 10, 0, 1));
            }
          }
        }
      }
    }

    for (const prop of this.props.values()) {
      if (!prop.shattered) {
        const t = pw.getBodyTransformScreen(prop.def.id);
        if (t) {
          prop.container.setPosition(t.x, t.y);
          prop.container.setRotation(t.rotationRad);
        }
      }
    }

    for (const kitten of this.kittens.values()) {
      if (
        !kitten.removed &&
        !kitten.hopping &&
        !kitten.befriending &&
        !kitten.swiping &&
        kitten.lizardStage !== 'climbing_wall' &&
        kitten.lizardStage !== 'drop_telegraph' &&
        kitten.lizardStage !== 'dropping'
      ) {
        const t = pw.getBodyTransformScreen(kitten.id);
        if (t) {
          kitten.container.setPosition(t.x, t.y);
          kitten.container.setRotation(0);
        }
      }
    }

    for (const shard of this.shrapnel.values()) {
      const t = pw.getBodyTransformScreen(shard.id);
      if (t) {
        shard.container.setPosition(t.x, t.y);
        shard.container.setRotation(t.rotationRad);
      }
    }

    for (const bit of this.litterBits.values()) {
      const t = pw.getBodyTransformScreen(bit.id);
      if (t) {
        bit.container.setPosition(t.x, t.y);
        bit.container.setRotation(t.rotationRad);
      }
    }

    for (const pu of this.powerUps.values()) {
      if (!pu.collected) {
        const t = pw.getBodyTransformScreen(pu.id);
        if (t) {
          pu.container.setPosition(t.x, t.y);
        }
      }
    }

    if (this.activeHairball && !this.activeHairball.destroyed) {
      const t = pw.getBodyTransformScreen(this.activeHairball.id);
      if (t) {
        this.activeHairball.container.setPosition(t.x, t.y);
        this.activeHairball.container.rotation += 0.22;
      }
    }

    if (this.activeDiaperProjectile && !this.activeDiaperProjectile.exploded) {
      const t = pw.getBodyTransformScreen(this.activeDiaperProjectile.id);
      if (t) {
        this.activeDiaperProjectile.container.setPosition(t.x, t.y);
      }
    }

    if (this.activeSonicBark && !this.activeSonicBark.destroyed) {
      const t = pw.getBodyTransformScreen(this.activeSonicBark.id);
      if (t) {
        this.activeSonicBark.container.setPosition(t.x, t.y);
      }
    }
  }

  private isCharacterEligibleForIdleFidget(id: IdleFidgetId): boolean {
    if (this.phase === 'victory' || this.phase === 'defeat') {
      return false;
    }
    if (id === 'giraffe') {
      return (
        !this.giraffeBlind &&
        this.giraffeContainer !== null &&
        this.giraffeSprite !== null &&
        !this.activeLaunchAnim &&
        this.giraffePose === 'idle' &&
        this.giraffePoseTimer <= 0
      );
    }
    if (id === 'boss') {
      if (
        !this.drClawContainer ||
        !this.drClawSprite ||
        this.drClawHp <= 0 ||
        this.drClawStunnedTurns > 0 ||
        this.drClawPoseTimer > 0
      ) {
        return false;
      }
      if (this.isPinkOogiBoss()) {
        return (
          (this.pinkOogiPose === 'idle' || this.pinkOogiPose === 'cobra') &&
          !this.oogiEyeWindupPending &&
          !this.activePinkOogiBellyFlop
        );
      }
      return this.isOdieBoss()
        ? this.odiePose === 'idle' &&
            !this.activeOdieShake &&
            !this.odieBarkPendingFire
        : this.drClawPose === 'idle' && !this.hairballPendingFire;
    }
    const comp = this.companions.get(id);
    if (
      !comp ||
      !comp.sprite ||
      comp.activeOnField ||
      comp.hoppingBack ||
      comp.sittingOut ||
      comp.pausedForSwipe ||
      this.activeLaunchAnim?.compId === id
    ) {
      return false;
    }
    if (id === 'livliv') {
      return !this.livLivBlind && this.livLivPose === 'idle' && this.livLivPoseTimer <= 0;
    }
    return true;
  }

  private cancelIdleFidget(id: IdleFidgetId, restoreIdleTexture = true): void {
    const state = this.idleFidgets[id];
    const wasActive = state.active;
    state.active = false;
    state.activeElapsedSec = 0;
    state.lastToggleStep = -1;
    state.cooldownSec = randomIdleFidgetCooldownSec();

    if (!wasActive || !restoreIdleTexture) {
      return;
    }

    if (id === 'giraffe') {
      if (this.giraffeSprite && this.giraffePose === 'idle') {
        const gKey = this.giraffeBlind ? 'giraffe_blind' : 'giraffe';
        if (this.textures.exists(gKey)) {
          this.giraffeSprite.setTexture(gKey);
          this.scaleImageToHeight(this.giraffeSprite, GIRAFFE_DISPLAY_HEIGHT_PX);
          this.giraffeBaseScaleX = this.giraffeSprite.scaleX;
          this.giraffeBaseScaleY = this.giraffeSprite.scaleY;
        }
        this.giraffeSprite.setScale(this.giraffeBaseScaleX, this.giraffeBaseScaleY);
        this.giraffeSprite.setRotation(0);
        this.giraffeSprite.setPosition(0, 0);
      }
      return;
    }

    if (id === 'boss') {
      if (!this.drClawSprite) {
        return;
      }
      if (this.isPinkOogiBoss()) {
        if (this.pinkOogiPose === 'idle' || this.pinkOogiPose === 'cobra') {
          this.setPinkOogiPose('idle');
        }
      } else if (this.isOdieBoss()) {
        if (this.odiePose === 'idle') {
          if (this.textures.exists('odie')) {
            this.drClawSprite.setTexture('odie');
            this.scaleImageToHeight(this.drClawSprite, ODIE_DISPLAY_HEIGHT_PX);
            this.drClawBaseScaleX = this.drClawSprite.scaleX;
            this.drClawBaseScaleY = this.drClawSprite.scaleY;
          }
          this.drClawSprite.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
          this.drClawSprite.setRotation(0);
          this.drClawSprite.setPosition(0, 0);
        }
      } else if (this.drClawPose === 'idle') {
        if (this.textures.exists('dr_claw')) {
          this.drClawSprite.setTexture('dr_claw');
          this.scaleImageToHeight(this.drClawSprite, DR_CLAW_DISPLAY_HEIGHT_PX);
          this.drClawBaseScaleX = this.drClawSprite.scaleX;
          this.drClawBaseScaleY = this.drClawSprite.scaleY;
        }
        this.drClawSprite.setScale(this.drClawBaseScaleX, this.drClawBaseScaleY);
        this.drClawSprite.setRotation(0);
        this.drClawSprite.setPosition(0, 0);
      }
      return;
    }

    const comp = this.companions.get(id);
    if (!comp || !comp.sprite) {
      return;
    }
    if (!comp.activeOnField && !comp.hoppingBack) {
      this.setCompanionVisualMode(comp, 'rest');
      comp.sprite.setScale(comp.baseSpriteScaleX, comp.baseSpriteScaleY);
      comp.sprite.setRotation(0);
      comp.sprite.setPosition(0, 0);
    }
  }

  private updateIdleFidgets(rawDt: number): void {
    const ids: readonly IdleFidgetId[] = ['giraffe', 'stinky', 'pinky', 'livliv', 'boss'];

    for (const id of ids) {
      const state = this.idleFidgets[id];
      const eligible = this.isCharacterEligibleForIdleFidget(id);
      if (!eligible) {
        if (state.active) {
          this.cancelIdleFidget(id, true);
        }
        continue;
      }

      if (!state.active) {
        state.cooldownSec -= rawDt;
        if (state.cooldownSec > 0) {
          continue;
        }
        state.active = true;
        state.activeElapsedSec = 0;
        state.lastToggleStep = -1;
        state.durationSec =
          id === 'boss' && this.isPinkOogiBoss()
            ? PINK_OOGI_COBRA_FIDGET_DURATION_SEC
            : id === 'boss' && this.isOdieBoss()
              ? ODIE_WAG_FIDGET_DURATION_SEC
              : IDLE_FIDGET_DURATIONS_SEC[id];
        this.applyIdleFidgetStart(id);
      }

      state.activeElapsedSec += rawDt;
      if (state.activeElapsedSec >= state.durationSec) {
        this.cancelIdleFidget(id, true);
        continue;
      }

      this.applyIdleFidgetFrame(id, state);
    }
  }

  private applyIdleFidgetStart(id: IdleFidgetId): void {
    if (id === 'giraffe' && this.giraffeSprite) {
      if (this.textures.exists('giraffe_idle_scratch')) {
        this.giraffeSprite.setTexture('giraffe_idle_scratch');
        this.scaleImageToHeight(this.giraffeSprite, GIRAFFE_DISPLAY_HEIGHT_PX);
        this.giraffeBaseScaleX = this.giraffeSprite.scaleX;
        this.giraffeBaseScaleY = this.giraffeSprite.scaleY;
      }
      this.giraffeSprite.setPosition(0, 0);
      return;
    }

    if (id === 'stinky') {
      const comp = this.companions.get('stinky');
      if (comp?.sprite && this.textures.exists('stinky_idle_yawn')) {
        comp.sprite.setTexture('stinky_idle_yawn').setDisplaySize(104, 52);
        comp.baseSpriteScaleX = comp.sprite.scaleX;
        comp.baseSpriteScaleY = comp.sprite.scaleY;
        comp.sprite.setPosition(0, -3);
      }
      return;
    }

    if (id === 'livliv') {
      const comp = this.companions.get('livliv');
      if (comp?.sprite && this.textures.exists('livliv_idle_thumb')) {
        comp.sprite.setTexture('livliv_idle_thumb');
        this.scaleImageToHeight(comp.sprite, LIVLIV_DISPLAY_HEIGHT_PX);
        comp.baseSpriteScaleX = comp.sprite.scaleX;
        comp.baseSpriteScaleY = comp.sprite.scaleY;
        comp.sprite.setPosition(0, 0);
      }
      return;
    }

    if (id === 'boss' && this.drClawSprite && this.isPinkOogiBoss()) {
      this.pinkOogiPose = 'cobra';
      if (this.textures.exists('pink_oogi_idle_cobra')) {
        this.drClawSprite.setTexture('pink_oogi_idle_cobra');
        this.scaleImageToHeight(this.drClawSprite, PINK_OOGI_DISPLAY_HEIGHT_PX);
        this.drClawBaseScaleX = this.drClawSprite.scaleX;
        this.drClawBaseScaleY = this.drClawSprite.scaleY;
        this.drClawSprite.setPosition(0, 0);
      }
      return;
    }

    if (id === 'boss' && this.drClawSprite && !this.isOdieBoss()) {
      if (this.textures.exists('dr_claw_idle_lick')) {
        this.drClawSprite.setTexture('dr_claw_idle_lick');
        this.scaleImageToHeight(this.drClawSprite, DR_CLAW_DISPLAY_HEIGHT_PX);
        this.drClawBaseScaleX = this.drClawSprite.scaleX;
        this.drClawBaseScaleY = this.drClawSprite.scaleY;
        this.drClawSprite.setPosition(0, 0);
      }
    }
  }

  private applyIdleFidgetFrame(id: IdleFidgetId, state: IdleFidgetState): void {
    const t = state.activeElapsedSec;
    const p = clamp(t / Math.max(0.01, state.durationSec), 0, 1);

    if (id === 'giraffe' && this.giraffeSprite) {
      this.giraffeSprite.setPosition(0, 0);
      this.giraffeSprite.setRotation(0);
      return;
    }

    if (id === 'stinky') {
      const comp = this.companions.get('stinky');
      if (comp?.sprite) {
        comp.sprite.setPosition(0, -3);
        comp.sprite.setRotation(-Math.sin(p * Math.PI) * 0.07);
      }
      return;
    }

    if (id === 'pinky') {
      const comp = this.companions.get('pinky');
      if (!comp?.sprite) {
        return;
      }
      const step = Math.floor(t / PINKY_SNIFF_TOGGLE_SEC);
      if (step !== state.lastToggleStep) {
        state.lastToggleStep = step;
        const key = step % 2 === 0 ? 'pinky_idle_sniff' : 'pinky';
        if (this.textures.exists(key)) {
          comp.sprite.setTexture(key);
          this.scaleImageToHeight(comp.sprite, 64);
          comp.baseSpriteScaleX = comp.sprite.scaleX;
          comp.baseSpriteScaleY = comp.sprite.scaleY;
        }
      }
      comp.sprite.setPosition(0, 0);
      comp.sprite.setRotation(Math.sin(t * 28) * 0.035);
      return;
    }

    if (id === 'livliv') {
      const comp = this.companions.get('livliv');
      if (comp?.sprite) {
        comp.sprite.setPosition(0, 0);
        comp.sprite.setRotation(Math.sin(p * Math.PI) * 0.035);
      }
      return;
    }

    if (id === 'boss' && this.drClawSprite) {
      if (this.isPinkOogiBoss()) {
        // Pink Oogi idle: wiggles and sways smoothly back and forth like a charmed cobra!
        const cobraWave = Math.sin(t * 5.2);
        this.drClawSprite.setPosition(cobraWave * 11, 0);
        this.drClawSprite.setRotation(cobraWave * 0.11);
        this.drClawSprite.setFlipX(Math.sin(t * 2.6) < 0);
      } else if (this.isOdieBoss()) {
        const step = Math.floor(t / ODIE_WAG_TOGGLE_SEC);
        if (step !== state.lastToggleStep) {
          state.lastToggleStep = step;
          const key = step % 2 === 0 ? 'odie_idle_wag' : 'odie';
          if (this.textures.exists(key)) {
            this.drClawSprite.setTexture(key);
            this.scaleImageToHeight(this.drClawSprite, ODIE_DISPLAY_HEIGHT_PX);
            this.drClawBaseScaleX = this.drClawSprite.scaleX;
            this.drClawBaseScaleY = this.drClawSprite.scaleY;
          }
        }
        this.drClawSprite.setPosition(0, 0);
        this.drClawSprite.setRotation(0);
      } else {
        this.drClawSprite.setPosition(0, 0);
        this.drClawSprite.setRotation(0);
      }
    }
  }

  private drawAimOverlays(): void {
    const trajG = this.trajectoryGraphics;
    const ringG = this.targetRingGraphics;
    if (!trajG || !ringG) {
      return;
    }

    trajG.clear();
    ringG.clear();

    const gravityDown = this.getGravityDownPxPerSec2();
    const pulse = 1 + Math.sin(this.sceneElapsedSec * 6.5) * 0.1;

    const drawCompanionArc = (
      compId: CompanionId,
      arcAlpha: number,
      dotRadius: number,
      ringAlpha: number,
      ringRadius: number,
    ): void => {
      const comp = this.companions.get(compId);
      if (!comp || comp.sittingOut) {
        return;
      }
      const cfg = this.getCompanionConfig(compId);
      const origin = this.getLaunchOriginForCompanion(compId);

      // When blinded by Pink Oogi's Eye Surgery, show a comical wobbling random-aim indicator instead of a true arc!
      if (isCompanionBlinded(compId, this.giraffeBlind, this.livLivBlind)) {
        const wobbleAng = -0.65 + Math.sin(this.sceneElapsedSec * 9.5) * 0.45;
        for (let i = 1; i <= 7; i += 1) {
          const dist = i * 26;
          const px = origin.x + Math.cos(wobbleAng) * dist;
          const py =
            origin.y +
            Math.sin(wobbleAng) * dist +
            Math.sin(this.sceneElapsedSec * 12 + i) * 9;
          trajG.fillStyle(0xffffff, arcAlpha * 0.85);
          trajG.fillCircle(px, py, dotRadius + 2);
          trajG.fillStyle(0xa855f7, arcAlpha * 0.9);
          trajG.fillCircle(px, py, dotRadius);
        }
        if (!this.blindAimBadgeText) {
          this.blindAimBadgeText = this.add
            .text(origin.x + 80, origin.y - 115, '🙈 BLIND! Random Aim!', {
              fontFamily: 'system-ui, -apple-system, sans-serif',
              fontSize: '18px',
              fontStyle: 'bold',
              color: '#ffffff',
              backgroundColor: '#9333ea',
              padding: { x: 10, y: 4 },
            })
            .setOrigin(0.5)
            .setDepth(DEPTH_TARGET_RING + 2);
        }
        this.blindAimBadgeText
          .setPosition(origin.x + 100, origin.y - 112 + Math.sin(this.sceneElapsedSec * 8) * 5)
          .setVisible(true);
        return;
      }

      // Straight-line horizontal preview when aiming Liv Liv's 10x Blowout special!
      if (compId === 'livliv' && this.getResolvedLivLivAttackMode() === 'blowout') {
        const lineY = comp.restPos.y + 4;
        const startX = comp.restPos.x + 34;
        const endX = this.currentWorldWidth - WALL_THICKNESS - 16;
        const pts: Vec2[] = [];
        const step = 48;
        for (let px = startX; px <= endX; px += step) {
          pts.push({ x: px, y: lineY });
        }
        this.drawTrajectoryDots(trajG, pts, 0xf97316, arcAlpha, dotRadius + 1);
        return;
      }

      const targetPos = this.resolveTargetPosition(comp.targetId);
      const effectiveArc =
        this.tuning.aimControlMode === 'strength'
          ? DEFAULT_ARC_VALUE
          : comp.arcValue;
      const effectivePower =
        this.tuning.aimControlMode === 'arc'
          ? DEFAULT_POWER_VALUE
          : comp.powerValue;

      const vel = computeLaunchVelocity(
        origin,
        targetPos,
        gravityDown,
        this.getEffectiveCompanionMaxSpeedPx(compId),
        effectiveArc,
        effectivePower,
      );
      const dotCount = this.currentWorldWidth > WORLD_WIDTH ? 40 : 26;
      const pts = sampleTrajectoryPoints(
        origin,
        vel,
        gravityDown,
        dotCount,
        0.06,
        this.currentWorldWidth,
      );

      this.drawTrajectoryDots(trajG, pts, cfg.colorHex, arcAlpha, dotRadius);
      if (ringAlpha > 0) {
        this.drawTargetRing(
          ringG,
          targetPos,
          cfg.colorHex,
          pulse,
          ringRadius,
          ringAlpha,
        );
      }
    };

    this.blindAimBadgeText?.setVisible(false);

    if (this.phase === 'player_setup') {
      switch (this.planningStep) {
        case 'pick_toys':
          // Clean bedroom view while picking toys!
          return;
        case 'aim_toy_1': {
          const toy1 = this.launchQueue[0];
          if (toy1) {
            drawCompanionArc(toy1, 0.95, 6, 1, 46);
          }
          return;
        }
        case 'aim_toy_2': {
          const toy1 = this.launchQueue[0];
          const toy2 = this.launchQueue[1];
          // Faint 1st toy arc so the player can easily line up a Super Stink intersection!
          if (toy1) {
            drawCompanionArc(toy1, 0.35, 4.5, 0.35, 34);
          }
          if (toy2) {
            drawCompanionArc(toy2, 0.95, 6, 1, 46);
          }
          return;
        }
        case 'launch_timing': {
          for (const compId of this.launchQueue) {
            drawCompanionArc(compId, 0.9, 5.5, 0.9, 42);
          }
          return;
        }
      }
    }

    if (this.phase === 'player_launching' && this.waitingManualSecondLaunch) {
      const secondId = this.getManualSecondCompanionId();
      if (secondId) {
        drawCompanionArc(secondId, 0.95, 6, 1, 46);
      }
    }
  }

  private drawTrajectoryDots(
    g: Phaser.GameObjects.Graphics,
    points: Vec2[],
    colorHex: number,
    alpha: number,
    radius: number,
  ): void {
    points.forEach((pt, idx) => {
      const fade = clamp(1 - idx / (points.length + 5), 0.25, 1);
      g.fillStyle(0xffffff, alpha * fade * 0.85);
      g.fillCircle(pt.x, pt.y, radius + 2);
      g.fillStyle(colorHex, alpha * fade);
      g.fillCircle(pt.x, pt.y, radius);
    });
  }

  private drawTargetRing(
    g: Phaser.GameObjects.Graphics,
    pos: Vec2,
    colorHex: number,
    pulse: number,
    baseRadius: number,
    alpha: number,
  ): void {
    const r = baseRadius * pulse;
    g.lineStyle(5, 0xffffff, alpha * 0.9);
    g.strokeCircle(pos.x, pos.y, r + 2);
    g.lineStyle(4, colorHex, alpha);
    g.strokeCircle(pos.x, pos.y, r);

    // Crosshair ticks
    const tick = 10;
    g.lineBetween(pos.x - r - tick, pos.y, pos.x - r + 4, pos.y);
    g.lineBetween(pos.x + r - 4, pos.y, pos.x + r + tick, pos.y);
    g.lineBetween(pos.x, pos.y - r - tick, pos.x, pos.y - r + 4);
    g.lineBetween(pos.x, pos.y + r - 4, pos.x, pos.y + r + tick);
  }

  private spawnBurstRing(
    x: number,
    y: number,
    maxRadius: number,
    colorHex: number,
    strokeHex: number,
  ): void {
    const g = this.add.graphics().setDepth(DEPTH_EFFECTS_FRONT);
    g.fillStyle(colorHex, 0.35);
    g.fillCircle(0, 0, maxRadius * 0.45);
    g.lineStyle(5, strokeHex, 0.95);
    g.strokeCircle(0, 0, maxRadius * 0.45);
    g.setPosition(x, y);
    g.setScale(0.35);

    this.transientEffects.add(g);
    const cleanup = (): void => {
      this.transientEffects.delete(g);
      if (g.scene) {
        g.destroy();
      }
    };
    this.tweens.add({
      targets: g,
      scaleX: 2.1,
      scaleY: 2.1,
      alpha: 0,
      duration: 360,
      ease: 'Cubic.easeOut',
      onComplete: cleanup,
      onStop: cleanup,
    });
  }

  private spawnElectricShockVisual(x: number, y: number, radius: number): void {
    const g = this.add.graphics().setDepth(DEPTH_EFFECTS_FRONT);
    g.setPosition(x, y);
    g.fillStyle(0xfef08a, 0.25);
    g.fillCircle(0, 0, radius);
    g.lineStyle(6, 0xfacc15, 0.95);
    g.strokeCircle(0, 0, radius);
    g.lineStyle(3, 0x38bdf8, 0.95);
    g.strokeCircle(0, 0, radius * 0.72);

    // Stylized jagged lightning spokes
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8;
      const midR = radius * 0.52;
      const perp = a + Math.PI * 0.5;
      const zig = i % 2 === 0 ? 18 : -18;
      const mx = Math.cos(a) * midR + Math.cos(perp) * zig;
      const my = Math.sin(a) * midR + Math.sin(perp) * zig;
      const ex = Math.cos(a) * radius;
      const ey = Math.sin(a) * radius;
      g.lineStyle(4, 0xfef08a, 1);
      g.lineBetween(0, 0, mx, my);
      g.lineBetween(mx, my, ex, ey);
    }

    this.transientEffects.add(g);
    const cleanup = (): void => {
      this.transientEffects.delete(g);
      if (g.scene) {
        g.destroy();
      }
    };
    this.tweens.add({
      targets: g,
      alpha: 0,
      scaleX: 1.08,
      scaleY: 1.08,
      duration: 540,
      ease: 'Quad.easeOut',
      onComplete: cleanup,
      onStop: cleanup,
    });
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize = 20,
  ): void {
    const safeX = Number.isFinite(x) ? x : this.currentWorldWidth * 0.5;
    const safeY = Number.isFinite(y) ? y : FLOOR_Y * 0.5;
    const now = this.sceneElapsedSec;
    this.recentFloatingTexts = this.recentFloatingTexts.filter(
      (entry) => now - entry.timeSec <= FLOATING_TEXT_RECENT_WINDOW_SEC,
    );

    const clampedX = clamp(safeX, 80, this.currentWorldWidth - 80);
    let startY = clamp(safeY, 44, FLOOR_Y - 24);

    for (let nudge = 0; nudge < 4; nudge += 1) {
      const collides = this.recentFloatingTexts.some(
        (entry) =>
          Math.abs(entry.x - clampedX) < FLOATING_TEXT_OVERLAP_X_PX &&
          Math.abs(entry.y - startY) < FLOATING_TEXT_OVERLAP_Y_PX,
      );
      if (!collides) {
        break;
      }
      startY = Math.max(36, startY - FLOATING_TEXT_OVERLAP_Y_PX);
    }

    this.recentFloatingTexts.push({ x: clampedX, y: startY, timeSec: now });

    const label = this.add
      .text(clampedX, startY, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
        stroke: '#ffffff',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(DEPTH_FLOATING_TEXT);

    const targetY = Math.max(30, startY - FLOATING_TEXT_RISE_PX);

    this.activeFloatingTexts.push({
      label,
      startY,
      targetY,
      elapsedMs: 0,
    });
  }

  private updateFloatingTexts(rawDt: number): void {
    if (this.activeFloatingTexts.length === 0) {
      return;
    }
    const deltaMs = Math.max(0, rawDt * 1000);
    for (let i = this.activeFloatingTexts.length - 1; i >= 0; i -= 1) {
      const entry = this.activeFloatingTexts[i];
      if (!entry.label.scene || !entry.label.active) {
        this.activeFloatingTexts.splice(i, 1);
        continue;
      }

      entry.elapsedMs += deltaMs;
      if (entry.elapsedMs >= FLOATING_TEXT_DURATION_MS) {
        entry.label.destroy();
        this.activeFloatingTexts.splice(i, 1);
        continue;
      }

      const riseT = clamp(entry.elapsedMs / FLOATING_TEXT_DURATION_MS, 0, 1);
      const easedRise = 1 - Math.pow(1 - riseT, 3);
      entry.label.setY(entry.startY + (entry.targetY - entry.startY) * easedRise);

      if (entry.elapsedMs > FLOATING_TEXT_HOLD_MS) {
        const fadeT = clamp(
          (entry.elapsedMs - FLOATING_TEXT_HOLD_MS) / FLOATING_TEXT_FADE_MS,
          0,
          1,
        );
        entry.label.setAlpha(1 - fadeT * fadeT);
      }
    }
  }

  private flashContainer(container: Phaser.GameObjects.Container): void {
    this.tweens.add({
      targets: container,
      scaleX: 1.12,
      scaleY: 0.9,
      duration: 75,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers & Snapshot Publishing
  // ---------------------------------------------------------------------------

  private countEnemyKittens(): number {
    let count = 0;
    for (const kitten of this.kittens.values()) {
      if (!kitten.removed && !kitten.isBff) {
        count += 1;
      }
    }
    return count;
  }

  private countBffKittens(): number {
    let count = 0;
    for (const kitten of this.kittens.values()) {
      if (!kitten.removed && kitten.isBff) {
        count += 1;
      }
    }
    return count;
  }

  private getCompanionConfig(id: CompanionId): CompanionConfig {
    if (id === 'stinky') {
      return this.tuning.stinky;
    }
    if (id === 'livliv') {
      return this.tuning.livliv;
    }
    return this.tuning.pinky;
  }

  private getStatMultipliers() {
    return computePersistentStatMultipliers(
      this.upgrades,
      this.tuning.wideRoomSpeedBoostMultiplier,
    );
  }

  private getEffectiveGiraffeMaxHp(): number {
    return this.tuning.giraffeMaxHp + this.getStatMultipliers().maxHpBonus;
  }

  private getEffectiveCompanionMaxHp(id: CompanionId): number {
    return this.getCompanionConfig(id).maxHp + this.getStatMultipliers().maxHpBonus;
  }

  private getEffectiveCompanionMaxSpeedPx(id: CompanionId): number {
    const comp = this.companions.get(id);
    const poisonVelMult = comp
      ? computePoisonedStatMultiplier(
          comp.poisonTurnsLeft,
          this.tuning.litterPoisonVelocityMultiplier,
        )
      : 1;
    return (
      this.getCompanionConfig(id).maxLaunchSpeedPx *
      this.getStatMultipliers().velocityMultiplier *
      poisonVelMult
    );
  }

  private isKitchenTheme(): boolean {
    return this.preset.theme === 'kitchen';
  }

  private isFamilyRoomTheme(): boolean {
    return this.preset.theme === 'family_room';
  }

  private isOdieBoss(): boolean {
    return this.preset.bossId === 'odie';
  }

  private isPinkOogiBoss(): boolean {
    return this.preset.bossId === 'pink_oogi';
  }

  private getBossName(): string {
    if (this.isPinkOogiBoss()) {
      return 'Pink Oogi';
    }
    return this.isOdieBoss() ? 'Odie' : 'Dr. Claw';
  }

  private isLivLivCurrentlyUnlocked(): boolean {
    return isLivLivUnlocked(this.levelNumber, this.tuning.roomPreset);
  }

  private isLivLivBlowoutCurrentlyUnlocked(): boolean {
    return isLivLivBlowoutUnlocked(this.levelNumber, this.tuning.roomPreset);
  }

  private isLivLivDiaperReady(): boolean {
    return isDiaperReady(this.livLivDiaperCharge, this.tuning.livLivDiaperChargeTurns);
  }

  private isLivLivBlowoutReady(): boolean {
    if (!this.isLivLivBlowoutCurrentlyUnlocked()) {
      return false;
    }
    return isBlowoutReady(
      this.livLivBlowoutCharge,
      this.tuning.livLivBlowoutChargeTurns,
    );
  }

  private isLivLivSelectable(): boolean {
    if (!this.isLivLivCurrentlyUnlocked()) {
      return false;
    }
    const livliv = this.companions.get('livliv');
    if (!livliv) {
      return false;
    }
    return canSelectLivLiv(
      this.isLivLivDiaperReady(),
      this.isLivLivBlowoutReady(),
      livliv.sittingOut,
    );
  }

  private getResolvedLivLivAttackMode(): LivLivAttackMode {
    return resolveLivLivAttackMode(
      this.isLivLivDiaperReady(),
      this.isLivLivBlowoutReady(),
    );
  }

  private getEffectiveDrClawMaxHp(): number {
    const baseHp = this.isPinkOogiBoss()
      ? this.tuning.pinkOogiMaxHp
      : this.isOdieBoss()
        ? this.tuning.odieMaxHp
        : this.tuning.drClawMaxHp;
    return computeLevelBossHp(baseHp, this.levelNumber);
  }

  private shouldAutoSkipPlayerTurn(): boolean {
    const livLivUnlocked = this.isLivLivCurrentlyUnlocked();
    const states: PlayableTurnCompanionState[] = [];
    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const comp = this.companions.get(id);
      const unlocked = id === 'livliv' ? livLivUnlocked : true;
      states.push({
        id,
        unlocked,
        sittingOut: comp?.sittingOut ?? true,
        hp: comp?.hp ?? 0,
        canAct: id === 'livliv' ? this.isLivLivSelectable() : true,
      });
    }
    return shouldSkipPlayerTurnNoActions(states);
  }

  private cancelPlayerTurnAutoSkipIfActionable(): void {
    if (
      this.phase === 'player_setup' &&
      this.skippingPlayerTurn &&
      !this.shouldAutoSkipPlayerTurn()
    ) {
      this.skippingPlayerTurn = false;
      this.playerTurnSkipTimer = 0;
      this.updateSetupBanner();
    }
  }

  private persistProgress(): void {
    saveProgress({
      levelNumber: this.levelNumber,
      upgrades: { ...this.upgrades },
      consumables: { ...this.consumables },
    });
  }

  private applyMaxHpBonusIncrease(bonusDelta: number): void {
    const giraffeMax = this.getEffectiveGiraffeMaxHp();
    this.giraffeHp = Math.min(giraffeMax, this.giraffeHp + bonusDelta);
    this.updateGiraffeHpBar();

    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const comp = this.companions.get(id);
      const cfg = this.getCompanionConfig(id);
      if (comp) {
        comp.maxHp = this.getEffectiveCompanionMaxHp(id);
        if (!comp.sittingOut) {
          comp.hp = Math.min(comp.maxHp, comp.hp + bonusDelta);
        }
        this.updateHpBar(comp.hpBar, comp.hp, comp.maxHp, cfg.colorHex);
      }
    }
  }

  private getLaunchOrigin(): Vec2 {
    return {
      x: this.preset.giraffePos.x + LAUNCH_ORIGIN_OFFSET_X,
      y: this.preset.giraffePos.y + LAUNCH_ORIGIN_OFFSET_Y,
    };
  }

  private getLaunchOriginForCompanion(compId: CompanionId): Vec2 {
    if (compId === 'livliv') {
      const livliv = this.companions.get('livliv');
      const rest = livliv?.restPos ?? {
        x: this.preset.giraffePos.x + 124,
        y: FLOOR_Y - 46,
      };
      return { x: rest.x + 22, y: rest.y - 16 };
    }
    return this.getLaunchOrigin();
  }

  private getGravityDownPxPerSec2(): number {
    return Math.max(0, -this.tuning.gravityY * this.tuning.pixelsPerMeter);
  }

  private setupDragAimInput(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.didDragAim = false;
      this.dragAimActive = false;
      this.dragAimCompanionId = null;

      if (!this.canDragAim()) {
        return;
      }

      const aimId = this.getEffectiveAimCompanionId();
      const comp = aimId ? this.companions.get(aimId) : undefined;
      if (!comp || comp.sittingOut) {
        return;
      }

      this.dragAimActive = true;
      this.dragAimCompanionId = comp.id;
      this.dragStartX = pointer.x;
      this.dragStartY = pointer.y;
      this.dragStartArc = comp.arcValue;
      this.dragStartPower = comp.powerValue;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.dragAimActive || !pointer.isDown || !this.canDragAim()) {
        return;
      }

      const dx = pointer.x - this.dragStartX;
      const dy = pointer.y - this.dragStartY;
      if (!this.didDragAim && Math.hypot(dx, dy) <= DRAG_AIM_THRESHOLD_PX) {
        return;
      }

      this.didDragAim = true;

      const comp = this.dragAimCompanionId
        ? this.companions.get(this.dragAimCompanionId)
        : undefined;
      if (!comp) {
        return;
      }

      let changed = false;
      if (this.tuning.aimControlMode !== 'strength') {
        const nextArc = clampAimValue(
          this.dragStartArc + -dy * DRAG_AIM_SENSITIVITY,
        );
        if (comp.arcValue !== nextArc) {
          comp.arcValue = nextArc;
          changed = true;
        }
      }
      if (this.tuning.aimControlMode !== 'arc') {
        const nextPower = clampAimValue(
          this.dragStartPower + dx * DRAG_AIM_SENSITIVITY,
        );
        if (comp.powerValue !== nextPower) {
          comp.powerValue = nextPower;
          changed = true;
        }
      }

      if (changed) {
        this.drawAimOverlays();
        this.emitSnapshot();
      }
    });

    this.input.on('pointerup', () => {
      this.dragAimActive = false;
      this.dragAimCompanionId = null;
      // Preserve didDragAim for synchronous GameObject pointerup handlers in this tick,
      // then reset immediately afterward so subsequent taps always register cleanly.
      queueMicrotask(() => {
        this.didDragAim = false;
      });
    });

    this.input.on('pointerupoutside', () => {
      this.dragAimActive = false;
      this.didDragAim = false;
      this.dragAimCompanionId = null;
    });
  }

  private canDragAim(): boolean {
    return (
      (this.phase === 'player_setup' &&
        (this.planningStep === 'aim_toy_1' ||
          this.planningStep === 'aim_toy_2')) ||
      (this.phase === 'player_launching' && this.waitingManualSecondLaunch)
    );
  }

  private canAdjustAim(): boolean {
    return (
      (this.phase === 'player_setup' && this.planningStep !== 'pick_toys') ||
      (this.phase === 'player_launching' && this.waitingManualSecondLaunch)
    );
  }

  private getManualSecondCompanionId(): CompanionId | null {
    if (!this.waitingManualSecondLaunch) {
      return null;
    }
    return this.pendingLaunchOrder[this.pendingLaunchIndex] ?? null;
  }

  private getEffectiveAimCompanionId(): CompanionId | null {
    if (this.waitingManualSecondLaunch) {
      return this.getManualSecondCompanionId();
    }
    if (this.phase === 'player_setup') {
      if (this.planningStep === 'aim_toy_1') {
        return this.launchQueue[0] ?? null;
      }
      if (this.planningStep === 'aim_toy_2') {
        return this.launchQueue[1] ?? null;
      }
    }
    return this.activeAimCompanion;
  }

  private getSelectedTargetId(): string | null {
    const aimId = this.getEffectiveAimCompanionId();
    if (aimId) {
      return this.companions.get(aimId)?.targetId ?? this.fallbackSelectedTargetId;
    }
    return this.fallbackSelectedTargetId;
  }

  private collectTargets(): TargetInfo[] {
    const targets: TargetInfo[] = [];

    if (this.drClawHp > 0 && this.drClawContainer) {
      targets.push({
        id: 'dr_claw',
        label: this.getBossName(),
        icon: this.isPinkOogiBoss() ? '🎀' : this.isOdieBoss() ? '🐶' : '😼',
        kind: 'boss',
        x: this.drClawContainer.x,
        y: this.drClawContainer.y,
        hp: this.drClawHp,
        maxHp: this.getEffectiveDrClawMaxHp(),
        stunnedTurns: this.drClawStunnedTurns,
      });
    }

    for (const kitten of this.kittens.values()) {
      if (!kitten.removed && !kitten.isBff) {
        targets.push({
          id: kitten.id,
          label: kitten.label,
          icon:
            kitten.variant === 'hairy_ball'
              ? '🟣'
              : kitten.variant === 'blue_lizard'
                ? '🦎'
                : '🐱',
          kind: 'kitten',
          minionVariant: kitten.variant,
          x: kitten.container.x,
          y: kitten.container.y,
          hp: kitten.hp,
          maxHp: kitten.maxHp,
          stunnedTurns: kitten.stunnedTurns,
        });
      }
    }

    // Active companions on the field (for manual 2nd-toy Super Stink targeting!)
    const aimCompId = this.getEffectiveAimCompanionId();
    for (const comp of this.companions.values()) {
      if (comp.activeOnField && !comp.sittingOut && comp.id !== aimCompId) {
        const cfg = this.getCompanionConfig(comp.id);
        targets.push({
          id: comp.id,
          label: cfg.name,
          icon: cfg.icon,
          kind: 'companion',
          x: comp.container.x,
          y: comp.container.y,
          hp: comp.hp,
          maxHp: comp.maxHp,
        });
      }
    }

    // Wall Switch & Ceiling Fan (always targetable via tap or Shift cycle!)
    if (this.switchContainer) {
      targets.push({
        id: 'wall_switch',
        label: 'Wall Switch',
        icon: '🔌',
        kind: 'switch',
        x: this.switchContainer.x,
        y: this.switchContainer.y,
      });
    }
    if (this.fanContainer) {
      targets.push({
        id: 'ceiling_fan',
        label: 'Ceiling Fan',
        icon: this.fanState === 'fast' ? '🌪️' : '🌀',
        kind: 'fan',
        x: this.fanContainer.x,
        y: this.fanContainer.y,
      });
    }
    if (this.litterBoxContainer) {
      targets.push({
        id: 'litter_box',
        label: 'Litter Box',
        icon: '🚽',
        kind: 'litter_box',
        x: this.litterBoxContainer.x,
        y: this.litterBoxContainer.y,
      });
    }

    // Props (lamps & breakables first so cycling feels intuitive!)
    const propList = Array.from(this.props.values()).filter((p) => !p.shattered);
    propList.sort((a, b) => {
      const rank = (m: MaterialType) =>
        m === 'lamp' ? 0 : m === 'breakable' ? 1 : m === 'rubber' ? 2 : 3;
      return rank(a.def.material) - rank(b.def.material);
    });

    for (const prop of propList) {
      targets.push({
        id: prop.def.id,
        label: prop.def.label,
        icon: prop.material.icon,
        kind: 'prop',
        x: prop.container.x,
        y: prop.container.y,
        material: prop.def.material,
      });
    }

    return targets;
  }

  private resolveTargetPosition(targetId: string | null): Vec2 {
    if (targetId) {
      if (targetId === 'dr_claw' && this.drClawContainer) {
        return { x: this.drClawContainer.x, y: this.drClawContainer.y };
      }
      if (targetId === 'wall_switch' && this.switchContainer) {
        return { x: this.switchContainer.x, y: this.switchContainer.y };
      }
      if (targetId === 'ceiling_fan' && this.fanContainer) {
        return { x: this.fanContainer.x, y: this.fanContainer.y };
      }
      if (targetId === 'litter_box' && this.litterBoxContainer) {
        return { x: this.litterBoxContainer.x, y: this.litterBoxContainer.y };
      }
      const kitten = this.kittens.get(targetId);
      if (kitten && !kitten.removed && !kitten.isBff) {
        return { x: kitten.container.x, y: kitten.container.y };
      }
      const prop = this.props.get(targetId);
      if (prop && !prop.shattered) {
        return { x: prop.container.x, y: prop.container.y };
      }
      const comp = this.companions.get(targetId as CompanionId);
      if (comp && comp.activeOnField && !comp.sittingOut) {
        return { x: comp.container.x, y: comp.container.y };
      }
    }
    return { x: this.preset.drClawPos.x, y: this.preset.drClawPos.y };
  }

  private ensureDefaultTargetSelected(): void {
    const targets = this.collectTargets();
    const validIds = new Set(targets.map((t) => t.id));
    const fallback = targets[0]?.id ?? null;

    if (!this.fallbackSelectedTargetId || !validIds.has(this.fallbackSelectedTargetId)) {
      this.fallbackSelectedTargetId = fallback;
    }

    for (const comp of this.companions.values()) {
      if (!comp.targetId || !validIds.has(comp.targetId)) {
        comp.targetId = this.fallbackSelectedTargetId;
      }
    }
  }

  private ensureCompanionHasValidTarget(comp: CompanionRuntime): void {
    const targets = this.collectTargets();
    const validIds = new Set(targets.map((t) => t.id));
    if (!comp.targetId || !validIds.has(comp.targetId) || comp.targetId === comp.id) {
      comp.targetId =
        this.fallbackSelectedTargetId &&
        validIds.has(this.fallbackSelectedTargetId) &&
        this.fallbackSelectedTargetId !== comp.id
          ? this.fallbackSelectedTargetId
          : (targets.find((t) => t.id !== comp.id)?.id ?? null);
    }
  }

  private updateSetupBanner(): void {
    if (this.phase !== 'player_setup') {
      return;
    }

    switch (this.planningStep) {
      case 'pick_toys':
        if (this.launchQueue.length === 0) {
          this.statusIcon = '🦒';
          this.statusBanner = 'Step 1: Pick 1 or 2 toys to launch!';
        } else if (this.launchQueue.length === 1) {
          const cfg = this.getCompanionConfig(this.launchQueue[0]);
          this.statusIcon = cfg.icon;
          this.statusBanner = `1st: ${cfg.name} — Add 2nd toy or tap Next → to aim!`;
        } else {
          const first = this.getCompanionConfig(this.launchQueue[0]);
          const second = this.getCompanionConfig(this.launchQueue[1]);
          this.statusIcon = '🎯';
          this.statusBanner = `1st: ${first.name} → 2nd: ${second.name} — Tap Next → to aim!`;
        }
        return;

      case 'aim_toy_1': {
        const firstId = this.launchQueue[0];
        if (firstId) {
          const cfg = this.getCompanionConfig(firstId);
          this.statusIcon = cfg.icon;
          this.statusBanner = `Aim ${cfg.name}! Tap any target on screen & pick Arc/Power!`;
        }
        return;
      }

      case 'aim_toy_2': {
        const secondId = this.launchQueue[1];
        if (secondId) {
          const cfg = this.getCompanionConfig(secondId);
          this.statusIcon = cfg.icon;
          this.statusBanner = `Aim ${cfg.name}! Cross paths with Toy #1 for Super Stink!`;
        }
        return;
      }

      case 'launch_timing':
        this.statusIcon = '🚀';
        this.statusBanner = 'Pick Launch Timing, then tap LAUNCH!';
        return;
    }
  }

  private updateGiraffeHpBar(): void {
    if (this.giraffeHpBar) {
      this.updateHpBar(
        this.giraffeHpBar,
        this.giraffeHp,
        this.getEffectiveGiraffeMaxHp(),
      );
    }
  }

  private updateDrClawHpBar(): void {
    if (this.drClawHpBar) {
      this.updateHpBar(
        this.drClawHpBar,
        this.drClawHp,
        this.getEffectiveDrClawMaxHp(),
        0xa855f7,
      );
    }
  }

  private pushLog(entry: string): void {
    this.eventLog = [entry, ...this.eventLog].slice(0, MAX_EVENT_LOG_ENTRIES);
  }

  private emitSnapshot(): void {
    const targets = this.collectTargets();
    const effectiveGiraffeMax = this.getEffectiveGiraffeMaxHp();
    const effectiveClawMax = this.getEffectiveDrClawMaxHp();
    const livLivUnlocked = this.isLivLivCurrentlyUnlocked();
    const livLivBlowoutUnlocked = this.isLivLivBlowoutCurrentlyUnlocked();
    const livLivMaxCharge = Math.max(1, Math.floor(this.tuning.livLivDiaperChargeTurns));
    const livLivReady = this.isLivLivDiaperReady();
    const livLivBlowoutMax = Math.max(1, Math.floor(this.tuning.livLivBlowoutChargeTurns));
    const livLivBlowoutReady = this.isLivLivBlowoutReady();

    const companionSnapshots: CompanionSnapshot[] = (
      ['stinky', 'pinky', 'livliv'] as const
    ).map((id) => {
      const comp = this.companions.get(id);
      const cfg = this.getCompanionConfig(id);
      const effMax = this.getEffectiveCompanionMaxHp(id);
      const isLivLiv = id === 'livliv';
      return {
        id,
        name: cfg.name,
        icon: cfg.icon,
        cssColor: cfg.cssColor,
        hp: comp?.hp ?? effMax,
        maxHp: comp?.maxHp ?? effMax,
        unlocked: isLivLiv ? livLivUnlocked : true,
        isArtillery: isLivLiv,
        diaperCharge: isLivLiv ? this.livLivDiaperCharge : undefined,
        diaperMaxCharge: isLivLiv ? livLivMaxCharge : undefined,
        diaperReady: isLivLiv ? livLivReady : undefined,
        blowoutUnlocked: isLivLiv ? livLivBlowoutUnlocked : undefined,
        blowoutCharge: isLivLiv ? this.livLivBlowoutCharge : undefined,
        blowoutMaxCharge: isLivLiv ? livLivBlowoutMax : undefined,
        blowoutReady: isLivLiv ? livLivBlowoutReady : undefined,
        selectedAttackMode: isLivLiv ? this.getResolvedLivLivAttackMode() : undefined,
        sittingOut: comp?.sittingOut ?? false,
        poisonTurnsLeft: comp?.poisonTurnsLeft ?? 0,
        activeOnField: comp?.activeOnField ?? false,
        hoppingBack: comp?.hoppingBack ?? false,
        queuedIndex: this.launchQueue.indexOf(id),
        targetId: comp?.targetId ?? null,
        arcValue: comp?.arcValue ?? DEFAULT_ARC_VALUE,
        powerValue: comp?.powerValue ?? DEFAULT_POWER_VALUE,
      };
    });

    const canRepeat =
      this.phase === 'player_setup' &&
      this.lastTurnMemory !== null &&
      this.lastTurnMemory.queue.some((id) => {
        const c = this.companions.get(id);
        if (!c || c.sittingOut) {
          return false;
        }
        if (id === 'livliv' && !this.isLivLivSelectable()) {
          return false;
        }
        return true;
      });

    const aimControlMode: AimControlMode = this.tuning.aimControlMode;
    const actualFps = Math.round(this.game?.loop?.actualFps ?? 60);
    const activeAimId = this.getEffectiveAimCompanionId();
    const activeAimComp = activeAimId ? this.companions.get(activeAimId) : undefined;
    const fallbackAimComp = this.launchQueue[0]
      ? this.companions.get(this.launchQueue[0])
      : undefined;

    const roomTheme = this.preset.theme ?? 'bedroom';
    const bossId = this.preset.bossId ?? 'dr_claw';
    const bossName = this.getBossName();

    const snapshot: GameSnapshot = {
      phase: this.phase,
      planningStep: this.planningStep,
      turnNumber: this.turnNumber,
      statusBanner: this.statusBanner,
      statusIcon: this.statusIcon,
      giraffeHp: this.giraffeHp,
      giraffeMaxHp: effectiveGiraffeMax,
      bossId,
      bossName,
      roomTheme,
      worldWidth: this.currentWorldWidth,
      giraffeBlind: this.giraffeBlind,
      livLivBlind: this.livLivBlind,
      drClawHp: this.drClawHp,
      drClawMaxHp: effectiveClawMax,
      drClawStunnedTurns: this.drClawStunnedTurns,
      kittenCount: this.countEnemyKittens(),
      enemyKittenCount: this.countEnemyKittens(),
      bffKittenCount: this.countBffKittens(),
      companions: companionSnapshots,
      launchQueue: [...this.launchQueue],
      activeAimCompanion: activeAimId,
      delayMode: this.delayMode,
      aimControlMode,
      arcValue:
        activeAimComp?.arcValue ?? fallbackAimComp?.arcValue ?? DEFAULT_ARC_VALUE,
      powerValue:
        activeAimComp?.powerValue ??
        fallbackAimComp?.powerValue ??
        DEFAULT_POWER_VALUE,
      selectedTargetId: this.getSelectedTargetId(),
      targets,
      canLaunch:
        this.phase === 'player_setup' &&
        !this.skippingPlayerTurn &&
        this.launchQueue.length > 0,
      skippingPlayerTurn: this.skippingPlayerTurn,
      skipPlayerTurnMessage: this.skippingPlayerTurn
        ? 'Liv Liv is still charging! Skipping your turn...'
        : undefined,
      waitingManualSecondLaunch: this.waitingManualSecondLaunch,
      manualSecondCompanionId: this.getManualSecondCompanionId(),
      canRepeatLastTurn: canRepeat,
      superStinkTimeLeft: Number(this.superStinkTimeLeft.toFixed(1)),
      fanState: this.fanState,
      inventory: buildInventorySnapshot(
        this.levelNumber,
        this.upgrades,
        this.consumables,
        this.activeModifiers,
        this.tuning.wideRoomSpeedBoostMultiplier,
      ),
      activeBodyCount: this.physicsWorld?.getDynamicBodyCount() ?? 0,
      fps: Number.isFinite(actualFps) ? actualFps : 60,
      roomPreset: this.tuning.roomPreset,
      eventLog: [...this.eventLog],
    };

    this.bridge.publishSnapshot(snapshot);
  }
}

export function createGameController(parentEl: HTMLElement): {
  game: Phaser.Game;
  bridge: GiraffeGameController;
  scene: SideViewRoomScene;
} {
  const bridge = new GiraffeGameController();
  const scene = new SideViewRoomScene(bridge);
  const thirdPersonScene = new ThirdPersonRoomScene(bridge);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: parentEl,
    width: WORLD_WIDTH,
    height: WORLD_HEIGHT,
    backgroundColor: '#dff2ff',
    antialias: true,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
    },
    scene: [scene, thirdPersonScene],
  });

  bridge.setGame(game);
  return { game, bridge, scene };
}
