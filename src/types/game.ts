export type CompanionId = 'stinky' | 'pinky' | 'livliv';

export type LivLivAttackMode = 'diaper_bomb' | 'blowout';

export type BossId = 'dr_claw' | 'odie' | 'pink_oogi' | 'mrs_hass';

export type RoomTheme = 'bedroom' | 'kitchen' | 'family_room' | 'dining_room';

export type MrsHassAttackType =
  | 'cat_food_burp'
  | 'bra_slingshot'
  | 'smoke_screen'
  | 'litter_clumps';

export type MinionVariant = 'kitten' | 'hairy_ball' | 'blue_lizard';

export type LaunchDelayMode = 'none' | 'auto' | 'manual';

export type AimControlMode = 'arc' | 'strength' | 'both';

export const DEFAULT_ARC_VALUE = 50;
export const DEFAULT_POWER_VALUE = 50;

export type MaterialType =
  | 'wood'
  | 'pillow'
  | 'rubber'
  | 'heavy_box'
  | 'plastic'
  | 'breakable'
  | 'lamp';

export type PersistentUpgradeId =
  | 'damage_boost'
  | 'velocity_boost'
  | 'max_hp_boost';

export type ConsumableItemId =
  | 'cozy_shield'
  | 'double_damage'
  | 'revive_kit'
  | 'freeze_enemies'
  | 'weak_enemies'
  | 'stinky_brick_boom'
  | 'pinky_bff';

export type PowerUpType =
  | 'revive'
  | 'heal'
  | PersistentUpgradeId
  | ConsumableItemId;

export interface PersistentUpgradesState {
  damageLevel: number;
  velocityLevel: number;
  maxHpLevel: number;
  superLaunchUnlocked?: boolean;
}

export type ConsumableInventory = Record<ConsumableItemId, number>;

export interface ActiveTurnModifiers {
  cozyShieldActive: boolean;
  doubleDamageActive: boolean;
  enemiesWeakenedActive: boolean;
}

export interface InventorySnapshot {
  levelNumber: number;
  upgrades: PersistentUpgradesState;
  consumables: ConsumableInventory;
  activeModifiers: ActiveTurnModifiers;
  totalConsumables: number;
  damageBonusPct: number;
  velocityBonusPct: number;
  maxHpBonus: number;
  superLaunchUnlocked: boolean;
}

export type PowerUpCollectMode = 'auto' | 'contact';

export type ShatterEffectType = 'none' | 'drop_powerup' | 'electric_shock';

export type TurnPhase =
  | 'player_setup'
  | 'player_launching'
  | 'super_stink'
  | 'settling'
  | 'enemy_turn'
  | 'victory'
  | 'defeat';

export type PlanningStep =
  | 'pick_toys'
  | 'aim_toy_1'
  | 'aim_toy_2'
  | 'launch_timing';

export type EntityKind =
  | 'wall'
  | 'fan'
  | 'switch'
  | 'litter_box'
  | 'litter_bit'
  | 'giraffe'
  | 'companion'
  | 'prop'
  | 'shrapnel'
  | 'boss'
  | 'kitten'
  | 'hairball'
  | 'sonic_bark'
  | 'eye_wave'
  | 'powerup';

export type FanState = 'off' | 'slow' | 'fast';

export type LitterBoxEffect =
  | 'spawn_kittens'
  | 'poison_toy'
  | 'kitty_litter_blast';

export type RoomPresetId =
  | 'classic_bedroom'
  | 'super_stink_arena'
  | 'chaos_stress_test'
  | 'kitchen'
  | 'family_room'
  | 'dining_room';

export interface Vec2 {
  x: number;
  y: number;
}

export interface CompanionConfig {
  id: CompanionId;
  name: string;
  icon: string;
  launchVerb: string;
  counterMoveName: string;
  colorHex: number;
  cssColor: string;
  maxHp: number;
  /** Radius (circle) or half-extents (box) in pixels */
  shape: 'box' | 'circle';
  widthPx: number;
  heightPx: number;
  density: number;
  friction: number;
  /** Base restitution on dynamic objects; static bounce uses staticRestitution */
  restitution: number;
  /** Restitution against immovable room walls/floor (0 for Stinky!) */
  staticRestitution: number;
  /** Linear fraction of maxVelocity subtracted on each bounce (e.g. 0.16 = 16% per bounce) */
  bounceDecayFractionOfMax: number;
  /** Maximum launch speed in pixels/sec */
  maxLaunchSpeedPx: number;
  /** Base damage on enemy impact */
  baseDamage: number;
  /** Multiplier applied to knockback impulse on hit props */
  scatterForceMultiplier: number;
  linearDamping: number;
}

export interface MaterialConfig {
  type: MaterialType;
  label: string;
  icon: string;
  colorHex: number;
  strokeHex: number;
  shape: 'box' | 'circle';
  density: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
  /** Optional linear bounce velocity decay as fraction of maxSpeed (used for Bouncy Ball) */
  bounceDecayFractionOfMax: number;
  maxReferenceSpeedPx: number;
  /** Whether impact speed scales damage & knockback */
  velocityScaledImpact: boolean;
  /** Impact speed (m/s) needed to shatter; 0 means unbreakable */
  shatterSpeedThreshold: number;
  shatterEffect: ShatterEffectType;
  shrapnelCount: number;
  shrapnelDamage: number;
}

export interface GameTuningConfig {
  roomPreset: RoomPresetId;
  gravityY: number;
  pixelsPerMeter: number;

  aimControlMode: AimControlMode;
  autoLaunchDelaySec: number;
  powerUpCollectMode: PowerUpCollectMode;

  giraffeMaxHp: number;

  stinky: CompanionConfig;
  pinky: CompanionConfig;
  livliv: CompanionConfig;

  livLivDiaperChargeTurns: number;
  livLivDiaperBlastRadiusPx: number;
  livLivDiaperBlastForce: number;
  livLivDiaperShrapnelCount: number;
  livLivDiaperShrapnelDamage: number;
  livLivBlowoutChargeTurns: number;
  livLivBlowoutDamageMultiplier: number;
  livLivBlowoutSpeedPx: number;
  livLivBlowoutFriendlyFireDamage: number;

  odieMaxHp: number;
  odieSonicBarkSpeedPx: number;
  odieSonicBarkDamage: number;
  odieSonicBarkKnockbackPx: number;
  odieShakeRadiusPx: number;
  odieShakeDamagePerHit: number;

  /** Permanent Super Launch range multiplier unlocked on Level 3 (2x-wide Family Room) */
  wideRoomSpeedBoostMultiplier: number;
  pinkOogiMaxHp: number;
  pinkOogiPincushionPoisonTurns: number;
  pinkOogiEyeWaveSpeedPx: number;
  pinkOogiBellyFlopMinBalls: number;
  pinkOogiBellyFlopLaunchSpeedPx: number;
  pinkOogiBellyFlopDamageMultiplier: number;
  hairyBallMaxHp: number;
  hairyBallRollDistanceFraction: number;
  hairyBallDamage: number;
  blueLizardMaxHp: number;
  blueLizardCrawlDistanceFraction: number;
  blueLizardDropDamage: number;

  mrsHassMaxHp: number;
  mrsHassBurpDamage: number;
  mrsHassBurpPoisonTurns: number;
  mrsHassBraDamage: number;
  mrsHassBraSpeedPx: number;
  mrsHassSmokeTurns: number;
  mrsHassLitterClumpCount: number;
  mrsHassLitterClumpDamage: number;
  mrsHassDuckChance: number;

  superStinkDurationSec: number;
  superStinkSpeedPx: number;
  superStinkDamagePerHit: number;

  lampShockRadiusPx: number;
  lampShockDamage: number;
  lampShockStunTurns: number;

  powerUpHealAmount: number;
  powerUpReviveHpRatio: number;

  maxActiveShrapnel: number;
  shrapnelLifetimeSec: number;

  drClawMaxHp: number;
  drClawHairballSpeedPx: number;
  drClawHairballDamage: number;

  kittenMaxHp: number;
  kittenSpawnPerTurn: number;
  kittenMaxAlive: number;
  kittenHopDistanceFraction: number;
  kittenSwipeDamage: number;
  /** Speed (px/s) at which launched toys hop back toward Giraffe during enemy turn */
  companionReturnSpeedPx: number;
  /** Arc height (px) of each return hop as toys travel back to Giraffe */
  companionReturnArcHeightPx: number;
  /** Launch speed (px/s) when a kitten is kicked/head-butted/tail-whipped off screen */
  kittenKickSpeedPx: number;
  /** Upward launch angle (degrees) when a kitten is kicked off screen */
  kittenKickAngleDeg: number;
  /** Spin rate (degrees/sec) while a kicked kitten flies off screen */
  kittenKickSpinDegPerSec: number;

  /** Ceiling fan velocity multiplier when On - Slow (default 2x) */
  fanSlowMultiplier: number;
  /** Ceiling fan velocity multiplier when On - Fast (default 5x) */
  fanFastMultiplier: number;
  /** Safety max speed cap (px/s) after fan boost to keep Box2D CCD rock-solid */
  fanMaxBoostedSpeedPx: number;
  /** Whether to procedurally randomize bedroom props & shelves on each level start */
  randomizeRoomLayout: boolean;

  /** Litter box negative hazard parameters */
  litterPoisonTurns: number;
  litterPoisonVelocityMultiplier: number;
  litterPoisonDamageMultiplier: number;
  litterBitCount: number;
  litterBitDamage: number;
  litterBitEnemyHeal: number;

  settleSpeedThresholdMps: number;
  settleHoldSec: number;
  maxSettleWatchdogSec: number;

  materials: Record<MaterialType, MaterialConfig>;
}

export interface RoomPropDef {
  id: string;
  label: string;
  material: MaterialType;
  x: number;
  y: number;
  width: number;
  height: number;
  powerUpDrop?: PowerUpType;
}

export interface CeilingFanDef {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WallSwitchDef {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LitterBoxDef {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BedroomDeskDef {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Thickness of the solid tabletop + top drawer apron; space below is open for toys to fly under! */
  topThickness: number;
}

export interface RoomPresetDef {
  id: RoomPresetId;
  name: string;
  description: string;
  worldWidth?: number;
  theme?: RoomTheme;
  bossId?: BossId;
  hasCeilingFan?: boolean;
  hasLitterBox?: boolean;
  hasBlowingCurtains?: boolean;
  giraffePos: Vec2;
  drClawPos: Vec2;
  ceilingFan: CeilingFanDef;
  wallSwitch: WallSwitchDef;
  litterBox: LitterBoxDef;
  desk: BedroomDeskDef;
  shelves: Array<{ x: number; y: number; width: number; height: number }>;
  props: RoomPropDef[];
}

export interface TargetInfo {
  id: string;
  label: string;
  icon: string;
  kind: 'boss' | 'kitten' | 'prop' | 'companion' | 'fan' | 'switch' | 'litter_box';
  minionVariant?: MinionVariant;
  x: number;
  y: number;
  hp?: number;
  maxHp?: number;
  material?: MaterialType;
  stunnedTurns?: number;
}

export interface CompanionAimPlan {
  targetId: string | null;
  /** Smooth arc height from 0 (flat/low) to 100 (very high lob), default 50 */
  arcValue: number;
  /** Smooth throw power from 0 (soft) to 100 (max fast), default 50 */
  powerValue: number;
}

export interface CompanionSnapshot {
  id: CompanionId;
  name: string;
  icon: string;
  cssColor: string;
  hp: number;
  maxHp: number;
  unlocked: boolean;
  isArtillery?: boolean;
  diaperCharge?: number;
  diaperMaxCharge?: number;
  diaperReady?: boolean;
  blowoutUnlocked?: boolean;
  blowoutCharge?: number;
  blowoutMaxCharge?: number;
  blowoutReady?: boolean;
  selectedAttackMode?: LivLivAttackMode;
  sittingOut: boolean;
  poisonTurnsLeft: number;
  activeOnField: boolean;
  hoppingBack: boolean;
  queuedIndex: number; // -1 if not queued, 0 = 1st, 1 = 2nd
  targetId: string | null;
  arcValue: number;
  powerValue: number;
}

export interface LastTurnMemory {
  queue: CompanionId[];
  aims: Partial<Record<CompanionId, CompanionAimPlan>>;
  delayMode: LaunchDelayMode;
}

export interface GameSnapshot {
  phase: TurnPhase;
  planningStep: PlanningStep;
  turnNumber: number;
  statusBanner: string;
  statusIcon: string;
  giraffeHp: number;
  giraffeMaxHp: number;
  bossId: BossId;
  bossName: string;
  roomTheme: RoomTheme;
  worldWidth: number;
  giraffeBlind: boolean;
  livLivBlind: boolean;
  isThirdPerson?: boolean;
  mrsHassDucking?: boolean;
  smokeScreenTurns?: number;
  ceciliaRescued?: boolean;
  drClawHp: number;
  drClawMaxHp: number;
  drClawStunnedTurns: number;
  kittenCount: number;
  enemyKittenCount: number;
  bffKittenCount: number;
  companions: CompanionSnapshot[];
  launchQueue: CompanionId[];
  activeAimCompanion: CompanionId | null;
  delayMode: LaunchDelayMode;
  aimControlMode: AimControlMode;
  /** Active aimed companion's current arc & power (0..100) */
  arcValue: number;
  powerValue: number;
  selectedTargetId: string | null;
  targets: TargetInfo[];
  canLaunch: boolean;
  skippingPlayerTurn?: boolean;
  skipPlayerTurnMessage?: string;
  waitingManualSecondLaunch: boolean;
  manualSecondCompanionId: CompanionId | null;
  canRepeatLastTurn: boolean;
  superStinkTimeLeft: number;
  fanState: FanState;
  inventory: InventorySnapshot;
  activeBodyCount: number;
  fps: number;
  roomPreset: RoomPresetId;
  eventLog: string[];
}

export interface GameCommandBridge {
  subscribe(listener: (snapshot: GameSnapshot) => void): () => void;
  getSnapshot(): GameSnapshot;
  toggleCompanionInQueue(id: CompanionId): void;
  setActiveAimCompanion(id: CompanionId): void;
  nextPlanningStep(): void;
  prevPlanningStep(): void;
  setPlanningStep(step: PlanningStep): void;
  selectTarget(targetId: string): void;
  cycleTarget(delta: 1 | -1): void;
  setArcValue(value: number, companionId?: CompanionId): void;
  setPowerValue(value: number, companionId?: CompanionId): void;
  nudgeAim(deltaArc: number, deltaPower: number, companionId?: CompanionId): void;
  setDelayMode(mode: LaunchDelayMode): void;
  clearQueue(): void;
  launch(): void;
  launchManualNext(): void;
  repeatLastTurn(): void;
  yoloLaunch(): void;
  resetRoom(): void;
  restartBattle(): void;
  nextLevel(): void;
  applyPreset(presetId: RoomPresetId): void;
  setFanState(state: FanState): void;
  useConsumable(id: ConsumableItemId): void;
  fillLivLivDiaper(): void;
  fillLivLivBlowout(): void;
  grantTestInventory(): void;
  resetProgress(): void;
  updateTuning(patch: Partial<GameTuningConfig>): void;
  getTuning(): GameTuningConfig;
}
