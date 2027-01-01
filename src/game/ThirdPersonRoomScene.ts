import Phaser from 'phaser';
import { SynthSfx } from '../audio/synthSfx.ts';
import { assetUrl } from '../config/assetUrl.ts';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../config/defaults.ts';
import {
  CONSUMABLE_BY_ID,
  createInitialUpgrades,
  createStarterConsumables,
} from '../config/powerUps.ts';
import { Arena3DWorld, type ArenaCollisionEvent3D } from '../physics/arena3dWorld.ts';
import {
  DINING_CAMERA_CONFIG,
  DINING_TABLE_BOUNDS,
  computeDepthOrder,
  computeLaunchVelocity3D,
  getShadowSurfaceY,
  project3D,
  sampleTrajectory3D,
  unprojectHorizontalPlane,
  type Vec3,
} from '../physics/perspective.ts';
import {
  DEFAULT_ARC_VALUE,
  DEFAULT_POWER_VALUE,
  type ActiveTurnModifiers,
  type CompanionAimPlan,
  type CompanionConfig,
  type CompanionId,
  type CompanionSnapshot,
  type ConsumableInventory,
  type ConsumableItemId,
  type FanState,
  type GameSnapshot,
  type GameTuningConfig,
  type LastTurnMemory,
  type LaunchDelayMode,
  type LivLivAttackMode,
  type MaterialConfig,
  type MrsHassAttackType,
  type PersistentUpgradesState,
  type PlanningStep,
  type PowerUpType,
  type RoomPresetId,
  type TargetInfo,
  type TurnPhase,
} from '../types/game.ts';
import {
  advanceBlowoutCharge,
  advanceDiaperCharge,
  applyDamage,
  buildDiningYoloAim,
  buildYoloPlan,
  canSelectLivLiv,
  clampAimValue,
  computeBlowoutDamage,
  computeLevelBossHp,
  computePersistentStatMultipliers,
  computePoisonedStatMultiplier,
  countTotalConsumables,
  evaluateBattleOutcome,
  getHealthBarColor,
  getLevelDefaultPreset,
  isBlowoutReady,
  isDiaperReady,
  isShotBlockedByTableDuck,
  pickMrsHassAttack,
  pickMrsHassNextLane,
  resolveLivLivAttackMode,
  shouldMrsHassDuck,
  shouldMrsHassMoveAfterAttack,
  shouldSkipPlayerTurnNoActions,
  stepAimValue,
  toggleCompanionQueue,
  type PlayableTurnCompanionState,
} from './rules.ts';
import {
  clearSavedProgress,
  loadSavedProgress,
  saveProgress,
  type PlayableGameScene,
  type SceneBridgeHost,
} from './sceneTypes.ts';

const HERO_LINE_Z = 14;
const MRS_HASS_Z = 910;
const MRS_HASS_RADIUS = 72;
const MRS_HASS_HEIGHT = 210;
const CECILIA_POS_3D: Vec3 = { x: -640, y: 0, z: 890 };
const GRAVITY_3D = 980;
const AIM_X_MIN = -480;
const AIM_X_MAX = 480;
const AIM_Z_MIN = 360;
const AIM_Z_MAX = 960;
const PLAYER_TURN_SKIP_DELAY_SEC = 1.65;

interface HpBarVisual {
  bg: Phaser.GameObjects.Rectangle;
  fill: Phaser.GameObjects.Rectangle;
  maxWidth: number;
}

interface Hero3DRuntime {
  id: CompanionId;
  hp: number;
  maxHp: number;
  sittingOut: boolean;
  poisonTurnsLeft: number;
  activeOnField: boolean;
  hoppingBack: boolean;
  restPos: Vec3;
  pos: Vec3;
  hopStart: Vec3;
  hopProgress: number;
  targetId: string | null;
  /** In Level 4: arcValue (0..100) = throw depth & loft; powerValue (0..100) = left-to-right aim lane */
  arcValue: number;
  powerValue: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  hpContainer: Phaser.GameObjects.Container;
  hpBar: HpBarVisual;
  statusTag: Phaser.GameObjects.Text;
  baseHeightPx: number;
  lastHitBossAtSec: number;
}

interface Prop3DRuntime {
  id: string;
  label: string;
  textureKey: string;
  material: MaterialConfig;
  powerUpDrop?: PowerUpType;
  baseHeightPx: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  shattered: boolean;
  rotSpeed: number;
}

interface BossProjectile3D {
  id: string;
  kind: 'burp' | 'bra' | 'litter';
  pos: Vec3;
  vel: Vec3;
  gravityScale: number;
  radius: number;
  damage: number;
  appliesPoison: boolean;
  lifeLeft: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  baseHeightPx: number;
  spinSpeed: number;
  done: boolean;
}

interface DiaperRocket3D {
  id: string;
  isBlowout: boolean;
  pos: Vec3;
  vel: Vec3;
  gravityScale: number;
  lifeLeft: number;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  done: boolean;
}

interface LaunchAnim3D {
  compId: CompanionId;
  isBlowout: boolean;
  elapsed: number;
  duration: number;
  releaseTime: number;
  released: boolean;
  giraffeStartPos: Vec3;
  giraffeTargetPos: Vec3;
  spinSfxPlayed: boolean;
}

interface SmokeCloudVisual {
  sprite: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  phase: number;
  driftAmp: number;
  expanding: boolean;
}

function createEmptyTurnModifiers(): ActiveTurnModifiers {
  return {
    cozyShieldActive: false,
    doubleDamageActive: false,
    enemiesWeakenedActive: false,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function powerToAimX(powerValue: number): number {
  const frac = clamp(powerValue, 0, 100) / 100;
  return AIM_X_MIN + frac * (AIM_X_MAX - AIM_X_MIN);
}

function aimXToPower(x: number): number {
  const frac = clamp((x - AIM_X_MIN) / (AIM_X_MAX - AIM_X_MIN), 0, 1);
  return Math.round(frac * 100);
}

function arcToAimZ(arcValue: number): number {
  const frac = clamp(arcValue, 0, 100) / 100;
  return AIM_Z_MIN + frac * (AIM_Z_MAX - AIM_Z_MIN);
}

function aimZToArc(z: number): number {
  const frac = clamp((z - AIM_Z_MIN) / (AIM_Z_MAX - AIM_Z_MIN), 0, 1);
  return Math.round(frac * 100);
}

/**
 * Level 4 — Third-Person 2.5D Dining Room Boss Battle!
 *
 * Uses true pinhole perspective projection (`project3D`), grounded floor/tabletop
 * drop shadows, dynamic Z-sorting, and deterministic 3D arcade physics (`Arena3DWorld`)
 * inside Phaser 4 so all existing HUD, Inventory, Audio, and Sandbox systems work seamlessly.
 */
export class ThirdPersonRoomScene extends Phaser.Scene implements PlayableGameScene {
  private readonly bridge: SceneBridgeHost;
  private readonly sfx = new SynthSfx();

  private tuning: GameTuningConfig;
  private world = new Arena3DWorld(GRAVITY_3D);

  // Progression & inventory (shared with SideViewRoomScene via localStorage)
  private levelNumber = 4;
  private upgrades: PersistentUpgradesState = createInitialUpgrades();
  private consumables: ConsumableInventory = createStarterConsumables();
  private activeModifiers: ActiveTurnModifiers = createEmptyTurnModifiers();

  // Turn & planning state
  private phase: TurnPhase = 'player_setup';
  private planningStep: PlanningStep = 'pick_toys';
  private turnNumber = 1;
  private statusIcon = '🍽️';
  private statusBanner = 'Pick 1 or 2 toys to rescue Cecilia!';
  private launchQueue: CompanionId[] = [];
  private activeAimCompanion: CompanionId | null = null;
  private delayMode: LaunchDelayMode = 'auto';
  private lastTurnMemory: LastTurnMemory | null = null;
  private pendingLaunches: CompanionId[] = [];
  private nextLaunchCooldownSec = 0;
  private waitingManualSecondLaunch = false;
  private activeLaunchAnim: LaunchAnim3D | null = null;
  private eventLog: string[] = [];

  // Liv Liv charges
  private livLivDiaperCharge = 0;
  private livLivBlowoutCharge = 0;

  // Super Stink state
  private superStinkTimeLeft = 0;
  private superStinkHitCooldown = 0;

  // Settle & enemy turn timers
  private settleQuietTimer = 0;
  private settleWatchdog = 0;
  private elapsedSec = 0;
  private snapshotPollTimer = 0;
  private enemyTurnTimer = 0;
  private enemyTurnAttackFired = false;
  private skippingPlayerTurn = false;
  private playerTurnSkipTimer = 0;

  // Heroes (Giraffe + 3 companions)
  private giraffeHp = 100;
  private giraffeMaxHp = 100;
  private readonly giraffeHomePos: Vec3 = { x: -330, y: 0, z: HERO_LINE_Z };
  private giraffePos: Vec3 = { x: -330, y: 0, z: HERO_LINE_Z };
  private giraffeReturningHome = false;
  private giraffeSprite: Phaser.GameObjects.Image | null = null;
  private giraffeShadow: Phaser.GameObjects.Ellipse | null = null;
  private giraffeHpContainer: Phaser.GameObjects.Container | null = null;
  private giraffeHpBar: HpBarVisual | null = null;
  private giraffeActionTimer = 0;
  private giraffeScratchCooldown = 3.8;
  private giraffeScratchLeft = 0;

  private readonly companions = new Map<CompanionId, Hero3DRuntime>();

  // Mrs. Hass (Final Boss!)
  private mrsHassHp = 360;
  private mrsHassMaxHp = 360;
  private mrsHassStunnedTurns = 0;
  private mrsHassX = 0;
  private mrsHassTargetX = 0;
  private mrsHassDucking = false;
  private mrsHassLastAttack: MrsHassAttackType | null = null;
  private mrsHassPendingAttack: MrsHassAttackType | null = null;
  private mrsHassEatTimer = 2.2;
  private mrsHassEatingPose = false;
  private mrsHassPoseOverride: string | null = null;
  private mrsHassPoseTimer = 0;
  private mrsHassSprite: Phaser.GameObjects.Image | null = null;
  private mrsHassShadow: Phaser.GameObjects.Ellipse | null = null;
  private mrsHassHpContainer: Phaser.GameObjects.Container | null = null;
  private mrsHassHpBar: HpBarVisual | null = null;
  private mrsHassStatusText: Phaser.GameObjects.Text | null = null;
  private smokeScreenTurns = 0;
  private smokePuffAnimating = false;
  private smokeClouds: SmokeCloudVisual[] = [];

  // Cecilia (Captive on corner stool -> jumps for joy on victory!)
  private ceciliaRescued = false;
  private ceciliaJumpPhase = 0;
  private ceciliaSprite: Phaser.GameObjects.Image | null = null;
  private ceciliaShadow: Phaser.GameObjects.Ellipse | null = null;
  private ceciliaTag: Phaser.GameObjects.Text | null = null;
  private ceciliaSpeechBubble: Phaser.GameObjects.Container | null = null;
  private ceciliaSpeechTimer: Phaser.Time.TimerEvent | null = null;
  private cutsceneOpen = false;
  private pendingCeciliaIntroLine = false;
  private readonly handleCutsceneOpened = (): void => {
    this.cutsceneOpen = true;
  };
  private readonly handleCutsceneClosed = (): void => {
    this.cutsceneOpen = false;
    if (this.pendingCeciliaIntroLine && this.phase !== 'victory' && this.phase !== 'defeat') {
      this.pendingCeciliaIntroLine = false;
      this.triggerCeciliaVoiceLine('Save me, Giraffe!', 'save_me', 3600);
    }
  };

  // Dining Room furniture & props
  private tableSprite: Phaser.GameObjects.Image | null = null;
  private readonly props = new Map<string, Prop3DRuntime>();
  private readonly bossProjectiles: BossProjectile3D[] = [];
  private readonly diaperRockets: DiaperRocket3D[] = [];
  private readonly activeFloatingTexts: Array<{
    label: Phaser.GameObjects.Text;
    startY: number;
    targetY: number;
    elapsedMs: number;
  }> = [];

  // Aiming visuals & pointer drag state
  private aimGraphics: Phaser.GameObjects.Graphics | null = null;
  private isDraggingAim = false;
  private dragMoved = false;
  private dragLastX = 0;
  private dragLastY = 0;

  public constructor(bridge: SceneBridgeHost) {
    super({ key: 'ThirdPersonRoomScene' });
    this.bridge = bridge;
    this.tuning = structuredClone(bridge.getTuning());
  }

  public preload(): void {
    this.sfx.preloadCustomClips();

    const loadImage = (key: string, path: string): void => {
      this.load.image(key, assetUrl(path));
    };

    loadImage('bg_dining_room', 'assets/bg-dining-room.jpg');
    loadImage('dining_table', 'assets/sprites/dining_table.png');
    loadImage('dining_chair_wood', 'assets/sprites/dining_chair_wood.png');
    loadImage('dining_chair_black', 'assets/sprites/dining_chair_black.png');

    loadImage('prop_dining_cup', 'assets/sprites/prop_dining_cup.png');
    loadImage('prop_dining_tray', 'assets/sprites/prop_dining_tray.png');
    loadImage('prop_dining_gingerbread', 'assets/sprites/prop_dining_gingerbread.png');
    loadImage('prop_dining_lamp', 'assets/sprites/prop_dining_lamp.png');
    loadImage('mrs_hass_bra_proj', 'assets/sprites/mrs_hass_bra_proj.png');
    loadImage('mrs_hass_litter_clump', 'assets/sprites/mrs_hass_litter_clump.png');
    loadImage('vfx_burp_cloud', 'assets/sprites/vfx_burp_cloud.png');
    loadImage('vfx_smoke_cloud', 'assets/sprites/vfx_smoke_cloud.png');
    loadImage('diaper_projectile', 'assets/sprites/diaper_projectile.png');

    loadImage('mrs_hass_idle', 'assets/sprites/mrs_hass_idle.png');
    loadImage('mrs_hass_eat', 'assets/sprites/mrs_hass_eat.png');
    loadImage('mrs_hass_duck', 'assets/sprites/mrs_hass_duck.png');
    loadImage('mrs_hass_burp', 'assets/sprites/mrs_hass_burp.png');
    loadImage('mrs_hass_bra', 'assets/sprites/mrs_hass_bra.png');
    loadImage('mrs_hass_smoke_toss', 'assets/sprites/mrs_hass_smoke_toss.png');

    loadImage('cecilia_stool', 'assets/sprites/cecilia_stool.png');
    loadImage('cecilia_cheer', 'assets/sprites/cecilia_cheer.png');

    loadImage('giraffe_back', 'assets/sprites/giraffe_back.png');
    loadImage('giraffe_back_kick', 'assets/sprites/giraffe_back_kick.png');
    loadImage('giraffe_back_hammer', 'assets/sprites/giraffe_back_hammer.png');
    loadImage('giraffe_back_scratch', 'assets/sprites/giraffe_back_scratch.png');

    loadImage('stinky_back', 'assets/sprites/stinky_back.png');
    loadImage('stinky_back_fly', 'assets/sprites/stinky_back_fly.png');

    loadImage('pinky_back', 'assets/sprites/pinky_back.png');
    loadImage('pinky_back_ball', 'assets/sprites/pinky_back_ball.png');

    loadImage('livliv_back', 'assets/sprites/livliv_back.png');
    loadImage('livliv_back_pull', 'assets/sprites/livliv_back_pull.png');
    loadImage('livliv_back_throw', 'assets/sprites/livliv_back_throw.png');
    loadImage('livliv_back_blowout', 'assets/sprites/livliv_back_blowout.png');
  }

  public create(data?: { levelNumber?: number }): void {
    this.tuning = structuredClone(this.bridge.getTuning());
    this.tuning.roomPreset = 'dining_room';
    this.bridge.syncTuningFromScene(this.tuning);
    this.bridge.attachScene(this);

    const saved = loadSavedProgress();
    this.levelNumber = data?.levelNumber ?? Math.max(4, saved.levelNumber);
    this.upgrades = saved.upgrades;
    this.consumables = saved.consumables;
    if (!this.upgrades.superLaunchUnlocked) {
      this.upgrades = { ...this.upgrades, superLaunchUnlocked: true };
      this.persistProgress();
    }

    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.setScroll(0, 0);

    this.setupPointerInput();
    window.addEventListener('giraffe:cutscene-opened', this.handleCutsceneOpened);
    window.addEventListener('giraffe:cutscene-closed', this.handleCutsceneClosed);
    this.buildArena();
    this.pushLog('🍽️ Final Level: Rescue Cecilia from Mrs. Hass in the Dining Room!');
    this.publishSnapshot();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('giraffe:cutscene-opened', this.handleCutsceneOpened);
      window.removeEventListener('giraffe:cutscene-closed', this.handleCutsceneClosed);
      this.bridge.detachScene(this);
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

  private setupPointerInput(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.canDragAim()) {
        return;
      }
      this.isDraggingAim = true;
      this.dragMoved = false;
      this.dragLastX = pointer.x;
      this.dragLastY = pointer.y;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDraggingAim || !pointer.isDown || !this.canDragAim()) {
        return;
      }
      const dx = pointer.x - this.dragLastX;
      const dy = pointer.y - this.dragLastY;
      if (!this.dragMoved && Math.hypot(dx, dy) < 6) {
        return;
      }
      this.dragMoved = true;
      this.dragLastX = pointer.x;
      this.dragLastY = pointer.y;

      const activeId = this.getEffectiveAimCompanionId();
      if (!activeId) {
        return;
      }
      // Dragging left/right steers aim lane; dragging up pushes aim deeper into the room!
      this.nudgeAim(-dy * 0.22, dx * 0.22, activeId);
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!this.isDraggingAim) {
        return;
      }
      const wasTap = !this.dragMoved;
      this.isDraggingAim = false;
      this.dragMoved = false;

      if (wasTap && this.canDragAim()) {
        this.handleAimTap(pointer.x, pointer.y);
      }
    });

    this.input.on('pointerupoutside', () => {
      this.isDraggingAim = false;
      this.dragMoved = false;
    });
  }

  private handleAimTap(screenX: number, screenY: number): void {
    const activeId = this.getEffectiveAimCompanionId();
    if (!activeId) {
      return;
    }
    const comp = this.companions.get(activeId);
    if (!comp) {
      return;
    }

    // Check if user tapped Mrs. Hass directly (ONLY when not hidden by smoke screen!)
    if (this.mrsHassSprite && this.smokeScreenTurns <= 0) {
      const bounds = this.mrsHassSprite.getBounds();
      if (bounds.contains(screenX, screenY)) {
        this.selectTarget('dr_claw');
        return;
      }
    }

    // Check if user tapped any active tabletop prop!
    for (const prop of this.props.values()) {
      if (!prop.shattered && prop.sprite.getBounds().contains(screenX, screenY)) {
        this.selectTarget(prop.id);
        return;
      }
    }

    // Otherwise project tap onto tabletop/floor plane so player can aim anywhere cleanly!
    const planeY = screenY < 455 ? DINING_TABLE_BOUNDS.topY : 0;
    const hit3d = unprojectHorizontalPlane(screenX, screenY, planeY);
    comp.powerValue = aimXToPower(hit3d.x);
    comp.arcValue = aimZToArc(hit3d.z);
    comp.targetId = null;
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  private clearArenaObjects(): void {
    this.world.clear();
    this.companions.clear();
    this.props.clear();
    this.bossProjectiles.length = 0;
    this.diaperRockets.length = 0;
    this.smokeClouds.length = 0;
    for (const entry of this.activeFloatingTexts) {
      if (entry.label.scene) {
        entry.label.destroy();
      }
    }
    this.activeFloatingTexts.length = 0;
    this.tweens?.killAll();
    this.children.removeAll(true);
    this.tableSprite = null;
    this.giraffeSprite = null;
    this.giraffeShadow = null;
    this.giraffeHpContainer = null;
    this.giraffeHpBar = null;
    this.mrsHassSprite = null;
    this.mrsHassShadow = null;
    this.mrsHassHpContainer = null;
    this.mrsHassHpBar = null;
    this.mrsHassStatusText = null;
    this.ceciliaSprite = null;
    this.ceciliaShadow = null;
    this.ceciliaTag = null;
    this.ceciliaSpeechTimer?.remove(false);
    this.ceciliaSpeechTimer = null;
    this.ceciliaSpeechBubble = null;
    this.aimGraphics = null;
  }

  private buildArena(): void {
    this.clearArenaObjects();

    // Reset battle state
    this.phase = 'player_setup';
    this.planningStep = 'pick_toys';
    this.turnNumber = 1;
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.pendingLaunches = [];
    this.waitingManualSecondLaunch = false;
    this.activeLaunchAnim = null;
    this.activeModifiers = createEmptyTurnModifiers();
    this.superStinkTimeLeft = 0;
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.smokeScreenTurns = 0;
    this.smokePuffAnimating = false;
    this.giraffePos = { ...this.giraffeHomePos };
    this.giraffeReturningHome = false;
    this.mrsHassStunnedTurns = 0;
    this.mrsHassX = 0;
    this.mrsHassTargetX = 0;
    this.mrsHassDucking = false;
    this.mrsHassLastAttack = null;
    this.mrsHassPendingAttack = null;
    this.mrsHassPoseOverride = null;
    this.mrsHassPoseTimer = 0;
    this.ceciliaRescued = false;
    this.livLivDiaperCharge = 0;
    this.livLivBlowoutCharge = 0;
    this.statusIcon = '🍽️';
    this.statusBanner = 'Pick 1 or 2 toys to rescue Cecilia!';

    const stats = computePersistentStatMultipliers(this.upgrades);
    this.giraffeMaxHp = this.tuning.giraffeMaxHp + stats.maxHpBonus;
    this.giraffeHp = this.giraffeMaxHp;
    this.mrsHassMaxHp = computeLevelBossHp(
      this.tuning.mrsHassMaxHp,
      Math.max(1, this.levelNumber - 3),
    );
    this.mrsHassHp = this.mrsHassMaxHp;

    // 1. Clean empty Dining Room backdrop shell
    const bg = this.add.image(WORLD_WIDTH * 0.5, WORLD_HEIGHT * 0.5, 'bg_dining_room');
    bg.setDisplaySize(WORLD_WIDTH, WORLD_HEIGHT);
    bg.setDepth(0);

    // 2. Depth-sorted Dining Table (aligned to DINING_TABLE_BOUNDS in perspective!)
    const nearFloor = project3D(0, 0, DINING_TABLE_BOUNDS.nearZ);
    const farTop = project3D(0, DINING_TABLE_BOUNDS.topY, DINING_TABLE_BOUNDS.farZ);
    const nearLeft = project3D(-DINING_TABLE_BOUNDS.halfWidth, 0, DINING_TABLE_BOUNDS.nearZ);
    const nearRight = project3D(DINING_TABLE_BOUNDS.halfWidth, 0, DINING_TABLE_BOUNDS.nearZ);
    const tableScreenW = (nearRight.screenX - nearLeft.screenX) * 1.08;
    const tableScreenH = Math.max(175, (nearFloor.screenY - farTop.screenY) * 1.18);

    this.tableSprite = this.add.image(
      DINING_CAMERA_CONFIG.vpX,
      nearFloor.screenY + 6,
      'dining_table',
    );
    this.tableSprite.setOrigin(0.5, 1.0);
    this.tableSprite.setDisplaySize(tableScreenW, tableScreenH);
    this.tableSprite.setDepth(computeDepthOrder(600, 0, -20));

    // 3. Depth-sorted flanking Dining Chairs (left & right of the table)
    const chairPlacements: Array<{ x: number; z: number; key: string; flipX: boolean }> = [
      { x: -335, z: 460, key: 'dining_chair_wood', flipX: false },
      { x: -330, z: 680, key: 'dining_chair_black', flipX: false },
      { x: 335, z: 460, key: 'dining_chair_black', flipX: true },
      { x: 330, z: 680, key: 'dining_chair_wood', flipX: true },
    ];
    for (const ch of chairPlacements) {
      const proj = project3D(ch.x, 0, ch.z);
      const spr = this.add.image(proj.screenX, proj.screenY, ch.key);
      spr.setOrigin(0.5, 1.0);
      const h = 235 * proj.scale;
      const ratio = spr.width / Math.max(1, spr.height);
      spr.setDisplaySize(h * ratio, h);
      spr.setFlipX(ch.flipX);
      spr.setDepth(computeDepthOrder(ch.z, 0, -10));
    }

    // 4. Cecilia sitting on her corner wooden stool (back-left!)
    const cecProj = project3D(CECILIA_POS_3D.x, 0, CECILIA_POS_3D.z);
    this.ceciliaShadow = this.add.ellipse(
      cecProj.screenX,
      cecProj.screenY - 2,
      86 * cecProj.scale,
      24 * cecProj.scale,
      0x1e293b,
      0.24,
    );
    this.ceciliaShadow.setDepth(computeDepthOrder(CECILIA_POS_3D.z, 0, -2));

    this.ceciliaSprite = this.add.image(
      cecProj.screenX,
      cecProj.screenY,
      'cecilia_stool',
    );
    this.ceciliaSprite.setOrigin(0.5, 1.0);
    this.scaleSpriteToHeight(this.ceciliaSprite, 305 * cecProj.scale);
    this.ceciliaSprite.setDepth(computeDepthOrder(CECILIA_POS_3D.z, 20));

    this.ceciliaTag = this.add
      .text(cecProj.screenX, cecProj.screenY - 305 * cecProj.scale - 14, 'Cecilia 💔', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#1e293b',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
      .setDepth(2600);

    // 5. Final Boss Mrs. Hass behind the far end of the dining table!
    const hassProj = project3D(this.mrsHassX, 0, MRS_HASS_Z);
    this.mrsHassShadow = this.add.ellipse(
      hassProj.screenX,
      hassProj.screenY - 2,
      140 * hassProj.scale,
      34 * hassProj.scale,
      0x1e293b,
      0.28,
    );
    this.mrsHassShadow.setDepth(computeDepthOrder(MRS_HASS_Z, 0, -4));

    this.mrsHassSprite = this.add.image(
      hassProj.screenX,
      hassProj.screenY,
      'mrs_hass_idle',
    );
    this.mrsHassSprite.setOrigin(0.5, 1.0);
    this.scaleSpriteToHeight(this.mrsHassSprite, 455 * hassProj.scale);
    this.mrsHassSprite.setDepth(computeDepthOrder(MRS_HASS_Z, 0));

    this.mrsHassHpContainer = this.add.container(
      hassProj.screenX,
      hassProj.screenY - 455 * hassProj.scale - 22,
    );
    this.mrsHassHpContainer.setDepth(2650);
    const hassNameTxt = this.add
      .text(0, -23, '👵 Mrs. Hass', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0f172a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5);
    this.mrsHassHpBar = this.createHpBar(this.mrsHassHpContainer, 118, 12, 0);
    this.mrsHassStatusText = this.add
      .text(0, 18, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fef08a',
        stroke: '#0f172a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0.5);
    this.mrsHassHpContainer.add([hassNameTxt, this.mrsHassStatusText]);
    this.updateHpBarVisual(this.mrsHassHpBar, this.mrsHassHp, this.mrsHassMaxHp);

    // 6. Interactive 3D Tabletop Props (turquoise cup, tiered tray, gingerbread house, dining lamp)
    this.spawnDiningProps();

    // 7. Foreground Back-View Heroes (Giraffe + Stinky + Pinky + Liv Liv)
    this.spawnHeroes();

    // 8. 3D Aim Preview Overlay Graphics
    this.aimGraphics = this.add.graphics();
    this.aimGraphics.setDepth(2500);
    this.redrawAimPreview();

    // 9. Cecilia calls out right after the Level 4 cutscene closes (or immediately on Reset Room!)
    this.pendingCeciliaIntroLine = true;
    this.time.delayedCall(260, () => {
      const splashOpen =
        typeof document !== 'undefined' &&
        document.querySelector('.splash-backdrop:not([hidden])') !== null;
      if (
        this.pendingCeciliaIntroLine &&
        !this.cutsceneOpen &&
        !splashOpen &&
        this.phase !== 'victory' &&
        this.phase !== 'defeat'
      ) {
        this.pendingCeciliaIntroLine = false;
        this.triggerCeciliaVoiceLine('Save me, Giraffe!', 'save_me', 3600);
      }
    });
  }

  private triggerCeciliaVoiceLine(
    lineText: string,
    clip: 'save_me' | 'leave_livliv' | 'yay_we_won',
    durationMs = 3400,
  ): void {
    if (clip === 'save_me') {
      this.sfx.playCeciliaSaveMe();
    } else if (clip === 'leave_livliv') {
      this.sfx.playCeciliaLeaveLivLivAlone();
    } else {
      this.sfx.playCeciliaYayWeWon();
    }
    this.showCeciliaSpeechBubble(lineText, durationMs);
  }

  private showCeciliaSpeechBubble(text: string, durationMs = 3400): void {
    this.ceciliaSpeechTimer?.remove(false);
    this.ceciliaSpeechTimer = null;
    if (this.ceciliaSpeechBubble) {
      this.ceciliaSpeechBubble.destroy(true);
      this.ceciliaSpeechBubble = null;
    }

    const cecProj = project3D(CECILIA_POS_3D.x, 0, CECILIA_POS_3D.z);
    // Position bubble slightly right of Cecilia's head so it never overlaps the left-docked toy picker!
    const bubbleX = clamp(cecProj.screenX + 92, 275, WORLD_WIDTH - 170);
    const bubbleY = clamp(cecProj.screenY - 242, 68, 240);

    const container = this.add.container(bubbleX, bubbleY);
    container.setDepth(2860);

    const label = this.add
      .text(0, 0, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#0f172a',
        align: 'center',
      })
      .setOrigin(0.5, 0.5);

    const padX = 20;
    const padY = 12;
    const w = Math.max(170, Math.ceil(label.width + padX * 2));
    const h = Math.max(48, Math.ceil(label.height + padY * 2));
    const r = 18;

    const bg = this.add.graphics();
    // Soft shadow offset
    bg.fillStyle(0x0f172a, 0.16);
    bg.fillRoundedRect(-w * 0.5 + 4, -h * 0.5 + 5, w, h, r);

    // Classic thick-Sharpie comic speech bubble + pointer tail toward Cecilia!
    bg.fillStyle(0xffffff, 0.98);
    bg.lineStyle(4.5, 0x0f172a, 1);
    bg.fillRoundedRect(-w * 0.5, -h * 0.5, w, h, r);
    bg.strokeRoundedRect(-w * 0.5, -h * 0.5, w, h, r);

    // Pointed tail aimed down-left toward Cecilia on her corner stool
    const tailBaseX = -w * 0.24;
    const tailTipX = -w * 0.42;
    const tailY = h * 0.5;
    bg.fillStyle(0xffffff, 0.98);
    bg.fillTriangle(
      tailBaseX - 10,
      tailY - 3,
      tailBaseX + 12,
      tailY - 3,
      tailTipX,
      tailY + 24,
    );
    bg.lineStyle(4.5, 0x0f172a, 1);
    bg.beginPath();
    bg.moveTo(tailBaseX - 10, tailY - 1);
    bg.lineTo(tailTipX, tailY + 24);
    bg.lineTo(tailBaseX + 12, tailY - 1);
    bg.strokePath();

    container.add([bg, label]);
    container.setScale(0.25);
    container.setAlpha(0);

    this.tweens.add({
      targets: container,
      scaleX: 1,
      scaleY: 1,
      alpha: 1,
      duration: 280,
      ease: 'Back.easeOut',
    });

    this.ceciliaSpeechBubble = container;

    if (durationMs > 0) {
      this.ceciliaSpeechTimer = this.time.delayedCall(durationMs, () => {
        if (this.ceciliaSpeechBubble !== container) return;
        this.tweens.add({
          targets: container,
          scaleX: 0.75,
          scaleY: 0.75,
          alpha: 0,
          duration: 320,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            if (this.ceciliaSpeechBubble === container) {
              this.ceciliaSpeechBubble = null;
            }
            container.destroy(true);
          },
        });
      });
    }
  }

  private spawnDiningProps(): void {
    const specs: Array<{
      id: string;
      label: string;
      textureKey: string;
      material: MaterialConfig;
      x: number;
      y: number;
      z: number;
      radius: number;
      height: number;
      baseHeightPx: number;
      powerUpDrop?: PowerUpType;
    }> = [
      {
        id: 'dining_cup_1',
        label: 'Turquoise Cup',
        textureKey: 'prop_dining_cup',
        material: this.tuning.materials.plastic,
        x: -165,
        y: DINING_TABLE_BOUNDS.topY,
        z: 500,
        radius: 26,
        height: 48,
        baseHeightPx: 82,
      },
      {
        id: 'dining_tray',
        label: 'Tiered Tray',
        textureKey: 'prop_dining_tray',
        material: this.tuning.materials.heavy_box,
        x: 0,
        y: DINING_TABLE_BOUNDS.topY,
        z: 615,
        radius: 44,
        height: 78,
        baseHeightPx: 126,
      },
      {
        id: 'dining_gingerbread',
        label: 'Gingerbread House',
        textureKey: 'prop_dining_gingerbread',
        material: this.tuning.materials.breakable,
        x: 160,
        y: DINING_TABLE_BOUNDS.topY,
        z: 540,
        radius: 40,
        height: 64,
        baseHeightPx: 108,
        powerUpDrop: 'heal',
      },
      {
        id: 'dining_lamp',
        label: 'Dining Shock Lamp',
        textureKey: 'prop_dining_lamp',
        material: this.tuning.materials.lamp,
        x: -120,
        y: DINING_TABLE_BOUNDS.topY,
        z: 735,
        radius: 34,
        height: 76,
        baseHeightPx: 132,
      },
      {
        id: 'dining_cup_2',
        label: 'Extra Cup',
        textureKey: 'prop_dining_cup',
        material: this.tuning.materials.plastic,
        x: 145,
        y: DINING_TABLE_BOUNDS.topY,
        z: 715,
        radius: 26,
        height: 48,
        baseHeightPx: 82,
      },
    ];

    for (const s of specs) {
      this.world.addBody({
        id: s.id,
        kind: 'prop',
        x: s.x,
        y: s.y,
        z: s.z,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: s.radius,
        height: s.height,
        mass: Math.max(0.5, s.material.density * 1.4),
        restitution: s.material.restitution,
        bounceDecayFractionOfMax: s.material.bounceDecayFractionOfMax,
        maxReferenceSpeed: s.material.maxReferenceSpeedPx,
        groundFriction: 2.6,
        airDamping: 0.14,
        gravityScale: 1,
        isStatic: false,
        grounded: true,
        sleeping: true,
      });

      const proj = project3D(s.x, s.y, s.z);
      const shadow = this.add.ellipse(
        proj.screenX,
        proj.screenY,
        s.radius * 2.1 * proj.scale,
        s.radius * 0.65 * proj.scale,
        0x1e293b,
        0.24,
      );
      shadow.setDepth(computeDepthOrder(s.z, s.y, 60));

      const sprite = this.add.image(proj.screenX, proj.screenY, s.textureKey);
      sprite.setOrigin(0.5, 1.0);
      this.scaleSpriteToHeight(sprite, s.baseHeightPx * proj.scale);
      sprite.setDepth(computeDepthOrder(s.z, s.y, 120));

      this.props.set(s.id, {
        id: s.id,
        label: s.label,
        textureKey: s.textureKey,
        material: s.material,
        powerUpDrop: s.powerUpDrop,
        baseHeightPx: s.baseHeightPx,
        sprite,
        shadow,
        shattered: false,
        rotSpeed: 0,
      });
    }
  }

  private spawnHeroes(): void {
    const stats = computePersistentStatMultipliers(this.upgrades);

    // Giraffe (left-front launcher!)
    const gProj = project3D(this.giraffePos.x, 0, this.giraffePos.z);
    this.giraffeShadow = this.add.ellipse(
      gProj.screenX,
      gProj.screenY - 2,
      104 * gProj.scale,
      28 * gProj.scale,
      0x1e293b,
      0.26,
    );
    this.giraffeShadow.setDepth(computeDepthOrder(this.giraffePos.z, 0, -2));

    this.giraffeSprite = this.add.image(
      gProj.screenX,
      gProj.screenY,
      'giraffe_back',
    );
    this.giraffeSprite.setOrigin(0.5, 1.0);
    this.scaleSpriteToHeight(this.giraffeSprite, 208 * gProj.scale);
    this.giraffeSprite.setDepth(computeDepthOrder(this.giraffePos.z, 10));

    this.giraffeHpContainer = this.add.container(
      gProj.screenX,
      gProj.screenY - 208 * gProj.scale - 14,
    );
    this.giraffeHpContainer.setDepth(2650);
    this.giraffeHpBar = this.createHpBar(this.giraffeHpContainer, 74, 9, 0);
    this.updateHpBarVisual(this.giraffeHpBar, this.giraffeHp, this.giraffeMaxHp);

    // 3 Launchable Companions lined up in foreground runway
    const compSpecs: Array<{
      id: CompanionId;
      x: number;
      z: number;
      texture: string;
      baseHeightPx: number;
    }> = [
      { id: 'stinky', x: -115, z: HERO_LINE_Z + 12, texture: 'stinky_back', baseHeightPx: 98 },
      { id: 'pinky', x: 115, z: HERO_LINE_Z + 6, texture: 'pinky_back', baseHeightPx: 132 },
      { id: 'livliv', x: 335, z: HERO_LINE_Z, texture: 'livliv_back', baseHeightPx: 148 },
    ];

    for (const c of compSpecs) {
      const cfg = this.getCompanionConfig(c.id);
      const maxHp = cfg.maxHp + stats.maxHpBonus;
      const restPos: Vec3 = { x: c.x, y: 0, z: c.z };
      const proj = project3D(restPos.x, 0, restPos.z);

      const shadow = this.add.ellipse(
        proj.screenX,
        proj.screenY - 2,
        88 * proj.scale,
        24 * proj.scale,
        0x1e293b,
        0.24,
      );
      shadow.setDepth(computeDepthOrder(restPos.z, 0, -2));

      const sprite = this.add.image(proj.screenX, proj.screenY, c.texture);
      sprite.setOrigin(0.5, 1.0);
      this.scaleSpriteToHeight(sprite, c.baseHeightPx * proj.scale);
      sprite.setDepth(computeDepthOrder(restPos.z, 8));

      const hpContainer = this.add.container(
        proj.screenX,
        proj.screenY - c.baseHeightPx * proj.scale - 12,
      );
      hpContainer.setDepth(2650);
      const hpBar = this.createHpBar(hpContainer, 64, 8, 0);
      const statusTag = this.add
        .text(0, -14, '', {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fef08a',
          stroke: '#0f172a',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 0.5);
      hpContainer.add(statusTag);
      this.updateHpBarVisual(hpBar, maxHp, maxHp);

      this.companions.set(c.id, {
        id: c.id,
        hp: maxHp,
        maxHp,
        sittingOut: false,
        poisonTurnsLeft: 0,
        activeOnField: false,
        hoppingBack: false,
        restPos,
        pos: { ...restPos },
        hopStart: { ...restPos },
        hopProgress: 0,
        targetId: 'dr_claw',
        arcValue: 74,
        powerValue: 50,
        sprite,
        shadow,
        hpContainer,
        hpBar,
        statusTag,
        baseHeightPx: c.baseHeightPx,
        lastHitBossAtSec: -10,
      });
    }
  }

  private createHpBar(
    parent: Phaser.GameObjects.Container,
    width: number,
    height: number,
    yOffset: number,
  ): HpBarVisual {
    const bg = this.add.rectangle(0, yOffset, width + 4, height + 4, 0x0f172a, 0.85);
    const fill = this.add.rectangle(-width * 0.5, yOffset, width, height, 0x22c55e, 1);
    fill.setOrigin(0, 0.5);
    parent.add([bg, fill]);
    return { bg, fill, maxWidth: width };
  }

  private updateHpBarVisual(bar: HpBarVisual, hp: number, maxHp: number): void {
    const ratio = clamp(hp / Math.max(1, maxHp), 0, 1);
    const color = getHealthBarColor(hp, maxHp);
    bar.fill.setDisplaySize(Math.max(0, bar.maxWidth * ratio), bar.fill.height);
    bar.fill.setFillStyle(color.hex);
  }

  private scaleSpriteToHeight(sprite: Phaser.GameObjects.Image, heightPx: number): void {
    const ratio = sprite.width / Math.max(1, sprite.height);
    sprite.setDisplaySize(Math.max(4, heightPx * ratio), Math.max(4, heightPx));
  }

  public update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.elapsedSec += dt;

    this.updateIdleAnimations(dt);
    this.updateFloatingTexts(dt);
    this.updateGiraffeWalkHome(dt);
    this.updateMrsHassMotion(dt);
    this.updateSmokeClouds(dt);

    if (this.phase === 'player_launching' || this.phase === 'super_stink' || this.phase === 'settling') {
      this.updateLaunchSequencer(dt);
      this.stepArenaPhysics(dt);
      this.updateDiaperRockets(dt);
    } else if (this.phase === 'enemy_turn') {
      this.stepArenaPhysics(dt);
      this.updateReturnHops(dt);
      this.updateBossProjectiles(dt);
      this.updateEnemyTurn(dt);
    } else if (this.phase === 'player_setup') {
      // Always finish settling any moving tabletop props so nothing freezes/spins mid-air!
      if (!this.world.areDynamicBodiesSettled(36)) {
        this.stepArenaPhysics(dt);
      }
      if (this.skippingPlayerTurn) {
        if (!this.shouldAutoSkipPlayerTurn()) {
          this.skippingPlayerTurn = false;
          this.playerTurnSkipTimer = 0;
          this.statusIcon = '🍽️';
          this.statusBanner = this.mrsHassDucking
            ? 'Mrs. Hass ducked behind the table! Arc high!'
            : 'Pick 1 or 2 toys to launch forward!';
          this.publishSnapshot();
        } else {
          this.playerTurnSkipTimer = Math.max(0, this.playerTurnSkipTimer - dt);
          if (this.playerTurnSkipTimer <= 0) {
            this.skippingPlayerTurn = false;
            this.playerTurnSkipTimer = 0;
            this.beginEnemyTurn();
          }
        }
      }
    } else if (this.phase === 'victory') {
      this.updateCeciliaVictoryDance(dt);
    }

    this.syncAll3DVisuals();

    if (this.phase === 'player_setup') {
      this.redrawAimPreview();
    } else if (this.aimGraphics) {
      this.aimGraphics.clear();
    }

    this.snapshotPollTimer += dt;
    if (this.snapshotPollTimer >= 0.16) {
      this.snapshotPollTimer = 0;
      this.publishSnapshot();
    }
  }

  private updateIdleAnimations(dt: number): void {
    // Giraffe occasional back-view head scratch when idle
    if (this.giraffeActionTimer > 0) {
      this.giraffeActionTimer = Math.max(0, this.giraffeActionTimer - dt);
      if (this.giraffeActionTimer === 0 && this.giraffeSprite) {
        this.giraffeSprite.setTexture('giraffe_back');
      }
    } else if (this.phase === 'player_setup') {
      if (this.giraffeScratchLeft > 0) {
        this.giraffeScratchLeft = Math.max(0, this.giraffeScratchLeft - dt);
        if (this.giraffeScratchLeft === 0 && this.giraffeSprite) {
          this.giraffeSprite.setTexture('giraffe_back');
        }
      } else {
        this.giraffeScratchCooldown -= dt;
        if (this.giraffeScratchCooldown <= 0 && this.giraffeSprite) {
          this.giraffeSprite.setTexture('giraffe_back_scratch');
          this.giraffeScratchLeft = 1.1;
          this.giraffeScratchCooldown = 4.2 + Math.random() * 3.0;
        }
      }
    }

    // Mrs. Hass eating cat food idle loop (when not ducking or attacking)
    if (this.mrsHassPoseTimer > 0) {
      this.mrsHassPoseTimer = Math.max(0, this.mrsHassPoseTimer - dt);
      if (this.mrsHassPoseTimer === 0) {
        this.mrsHassPoseOverride = null;
      }
    } else if (this.phase !== 'victory' && !this.mrsHassDucking) {
      this.mrsHassEatTimer -= dt;
      if (this.mrsHassEatTimer <= 0) {
        this.mrsHassEatingPose = !this.mrsHassEatingPose;
        this.mrsHassEatTimer = this.mrsHassEatingPose ? 1.05 : 2.1 + Math.random() * 1.4;
      }
    }
  }

  private updateMrsHassMotion(dt: number): void {
    const diff = this.mrsHassTargetX - this.mrsHassX;
    if (Math.abs(diff) > 1.5) {
      this.mrsHassX += diff * Math.min(1, dt * 4.5);
    } else {
      this.mrsHassX = this.mrsHassTargetX;
    }

    if (!this.mrsHassSprite || !this.mrsHassShadow || !this.mrsHassHpContainer) {
      return;
    }

    const activeTex =
      this.mrsHassPoseOverride ??
      (this.mrsHassDucking
        ? 'mrs_hass_duck'
        : this.mrsHassEatingPose
          ? 'mrs_hass_eat'
          : 'mrs_hass_idle');
    if (this.mrsHassSprite.texture.key !== activeTex) {
      this.mrsHassSprite.setTexture(activeTex);
    }

    const proj = project3D(
      this.mrsHassX,
      this.mrsHassDucking ? DINING_TABLE_BOUNDS.topY - 6 : 0,
      MRS_HASS_Z,
    );
    this.mrsHassSprite.setPosition(proj.screenX, proj.screenY);
    const targetH = (this.mrsHassDucking ? 158 : 455) * proj.scale;
    this.scaleSpriteToHeight(this.mrsHassSprite, targetH);
    this.mrsHassSprite.setDepth(
      this.mrsHassDucking
        ? computeDepthOrder(DINING_TABLE_BOUNDS.farZ, DINING_TABLE_BOUNDS.topY, 150)
        : computeDepthOrder(MRS_HASS_Z, 0, -5),
    );

    const hiddenBySmoke =
      this.smokeScreenTurns > 0 &&
      !this.smokePuffAnimating &&
      this.mrsHassPoseTimer <= 0 &&
      this.phase !== 'victory';

    this.mrsHassSprite.setVisible(this.phase !== 'victory' && !hiddenBySmoke);
    this.mrsHassShadow.setVisible(
      !this.mrsHassDucking && this.phase !== 'victory' && !hiddenBySmoke,
    );
    this.mrsHassHpContainer.setVisible(
      this.phase !== 'victory' && !hiddenBySmoke,
    );

    const floorProj = project3D(this.mrsHassX, 0, MRS_HASS_Z);
    this.mrsHassShadow.setPosition(floorProj.screenX, floorProj.screenY - 2);

    this.mrsHassHpContainer.setPosition(
      proj.screenX,
      proj.screenY - targetH - 22,
    );

    if (this.mrsHassStatusText) {
      const badges: string[] = [];
      if (this.mrsHassStunnedTurns > 0) badges.push('⚡ STUNNED');
      if (this.mrsHassDucking) badges.push('⬇️ DUCKING');
      this.mrsHassStatusText.setText(badges.join(' · '));
    }
  }

  private updateGiraffeWalkHome(dt: number): void {
    if (!this.giraffeReturningHome || this.activeLaunchAnim) {
      return;
    }
    const dx = this.giraffeHomePos.x - this.giraffePos.x;
    const dz = this.giraffeHomePos.z - this.giraffePos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 8) {
      this.giraffePos = { ...this.giraffeHomePos };
      this.giraffeReturningHome = false;
      if (this.giraffeSprite) {
        this.giraffeSprite.setAngle(0);
        if (this.giraffeActionTimer <= 0) {
          this.giraffeSprite.setTexture('giraffe_back');
        }
      }
      return;
    }
    const step = Math.min(dist, dt * 640);
    this.giraffePos.x += (dx / dist) * step;
    this.giraffePos.z += (dz / dist) * step;
    this.giraffePos.y = Math.abs(Math.sin(this.elapsedSec * 16)) * 22;
    if (this.giraffeSprite) {
      this.giraffeSprite.setTexture('giraffe_back');
      this.giraffeSprite.setAngle(Math.sin(this.elapsedSec * 16) * 5);
    }
  }

  private updateSmokeClouds(dt: number): void {
    const visible = this.smokeScreenTurns > 0 && this.phase !== 'victory';
    for (const sc of this.smokeClouds) {
      sc.phase += dt * 1.4;
      sc.sprite.setVisible(visible);
      if (visible && !sc.expanding) {
        sc.sprite.setPosition(
          sc.baseX + Math.sin(sc.phase) * sc.driftAmp,
          sc.baseY + Math.cos(sc.phase * 0.8) * 10,
        );
      }
    }
  }

  private spawnSmokeScreenVisuals(): void {
    for (const sc of this.smokeClouds) {
      sc.sprite.destroy();
    }
    this.smokeClouds = [];

    const originProj = project3D(this.mrsHassX, 170, MRS_HASS_Z);
    const positions = [
      { x: 390, y: 295, scale: 1.15, amp: 24 },
      { x: 520, y: 265, scale: 1.32, amp: 28 },
      { x: 645, y: 315, scale: 1.38, amp: 22 },
      { x: 770, y: 270, scale: 1.3, amp: 26 },
      { x: 890, y: 305, scale: 1.15, amp: 20 },
    ];
    for (let i = 0; i < positions.length; i += 1) {
      const p = positions[i];
      const sprite = this.add.image(originProj.screenX, originProj.screenY, 'vfx_smoke_cloud');
      this.scaleSpriteToHeight(sprite, 70);
      sprite.setAlpha(0.15);
      sprite.setDepth(2450 + i);
      const targetH = 235 * p.scale;
      const ratio = sprite.width / Math.max(1, sprite.height);
      const cloudEntry: SmokeCloudVisual = {
        sprite,
        baseX: p.x,
        baseY: p.y,
        phase: i * 1.3,
        driftAmp: p.amp,
        expanding: true,
      };
      this.tweens.add({
        targets: sprite,
        x: p.x,
        y: p.y,
        displayWidth: targetH * ratio,
        displayHeight: targetH,
        alpha: 0.92,
        duration: 720 + i * 90,
        ease: 'Cubic.easeOut',
        onComplete: () => {
          cloudEntry.expanding = false;
        },
      });
      this.smokeClouds.push(cloudEntry);
    }
  }

  private updateCeciliaVictoryDance(dt: number): void {
    if (!this.ceciliaSprite || !this.ceciliaShadow) {
      return;
    }
    this.ceciliaJumpPhase += dt * 6.5;
    const hopY = Math.abs(Math.sin(this.ceciliaJumpPhase)) * 78;
    const proj = project3D(CECILIA_POS_3D.x, hopY, CECILIA_POS_3D.z);
    this.ceciliaSprite.setPosition(proj.screenX, proj.screenY);
    this.ceciliaSprite.setAngle(Math.sin(this.ceciliaJumpPhase * 0.5) * 9);
    if (this.ceciliaTag) {
      this.ceciliaTag.setPosition(proj.screenX, proj.screenY - 145);
      this.ceciliaTag.setText('🎉 Cecilia is FREE! 💖');
    }
  }

  private updateLaunchSequencer(dt: number): void {
    if (this.activeLaunchAnim) {
      const anim = this.activeLaunchAnim;
      anim.elapsed += dt;
      const comp = this.companions.get(anim.compId);

      if (anim.compId === 'stinky' && comp) {
        // Phase 1 (0..0.38s): Giraffe walks over to Stinky
        // Phase 2 (0.38..1.20s): Giraffe picks Stinky up and spins him like a hammer throw!
        // Phase 3 (1.20s): Releases Stinky down the Dining Room!
        const walkEnd = 0.38;
        if (anim.elapsed < walkEnd) {
          const t = clamp(anim.elapsed / walkEnd, 0, 1);
          this.giraffePos.x =
            anim.giraffeStartPos.x +
            (anim.giraffeTargetPos.x - anim.giraffeStartPos.x) * t;
          this.giraffePos.z =
            anim.giraffeStartPos.z +
            (anim.giraffeTargetPos.z - anim.giraffeStartPos.z) * t;
          this.giraffePos.y = Math.abs(Math.sin(t * Math.PI * 3)) * 24;
          this.giraffeSprite?.setTexture('giraffe_back');
          this.giraffeSprite?.setAngle(Math.sin(t * Math.PI * 6) * 5);
        } else if (!anim.released) {
          this.giraffePos = { ...anim.giraffeTargetPos };
          this.giraffeSprite?.setTexture('giraffe_back_hammer');
          if (!anim.spinSfxPlayed) {
            anim.spinSfxPlayed = true;
            this.sfx.playHammerSpin();
            comp.sprite.setTexture('stinky_back_fly');
          }
          const spinT = clamp(
            (anim.elapsed - walkEnd) / Math.max(0.05, anim.releaseTime - walkEnd),
            0,
            1,
          );
          const angle = spinT * Math.PI * 2 * 2.5;
          const orbitRadiusX = 96;
          const orbitRadiusZ = 56;
          comp.pos = {
            x: this.giraffePos.x + Math.cos(angle) * orbitRadiusX,
            y: 68 + Math.sin(angle * 2) * 14,
            z: Math.max(4, this.giraffePos.z + Math.sin(angle) * orbitRadiusZ),
          };
          this.giraffeSprite?.setAngle(Math.sin(angle) * 11);
        }
      } else if (anim.compId === 'pinky' && comp) {
        // Phase 1 (0..0.56s): Pinky curls into a ball while Giraffe walks across floor to Pinky!
        // Phase 2 (0.56..0.84s): Giraffe kicks Pinky forward!
        const walkEnd = 0.56;
        if (anim.elapsed < walkEnd) {
          const t = clamp(anim.elapsed / walkEnd, 0, 1);
          this.giraffePos.x =
            anim.giraffeStartPos.x +
            (anim.giraffeTargetPos.x - anim.giraffeStartPos.x) * t;
          this.giraffePos.z =
            anim.giraffeStartPos.z +
            (anim.giraffeTargetPos.z - anim.giraffeStartPos.z) * t;
          this.giraffePos.y = Math.abs(Math.sin(t * Math.PI * 4)) * 26;
          this.giraffeSprite?.setTexture('giraffe_back');
          this.giraffeSprite?.setAngle(Math.sin(t * Math.PI * 8) * 6);
          // Pinky curls up into her ball with a cute hop!
          comp.sprite.setTexture('pinky_back_ball');
          comp.pos = {
            x: comp.restPos.x,
            y: Math.abs(Math.sin(t * Math.PI * 2)) * 18,
            z: comp.restPos.z,
          };
        } else if (!anim.released) {
          this.giraffePos = { ...anim.giraffeTargetPos };
          this.giraffeSprite?.setTexture('giraffe_back_kick');
          this.giraffeSprite?.setAngle(-6);
          comp.pos = { ...comp.restPos };
        }
      }

      if (!anim.released && anim.elapsed >= anim.releaseTime) {
        anim.released = true;
        if (anim.compId === 'pinky' || anim.compId === 'stinky') {
          this.giraffeSprite?.setAngle(0);
          this.spawnBurstRing3D(
            comp ? comp.pos : this.giraffePos,
            anim.compId === 'pinky' ? 0xf472b6 : 0x22c55e,
          );
        }
        this.releaseCompanionNow(anim.compId, anim.isBlowout);
      }

      if (anim.elapsed >= anim.duration) {
        this.activeLaunchAnim = null;
        if (anim.compId === 'stinky' || anim.compId === 'pinky') {
          this.giraffeReturningHome = true;
        }
      }
    }

    if (this.phase === 'player_launching' && !this.activeLaunchAnim) {
      if (this.pendingLaunches.length > 0 && !this.waitingManualSecondLaunch) {
        this.nextLaunchCooldownSec -= dt;
        if (this.nextLaunchCooldownSec <= 0) {
          const nextId = this.pendingLaunches.shift()!;
          this.beginLaunchAnimation(nextId);
        }
      } else if (this.pendingLaunches.length === 0 && !this.waitingManualSecondLaunch) {
        this.phase = 'settling';
        this.settleQuietTimer = 0;
        this.settleWatchdog = 0;
      }
    }

    // Super Stink countdown!
    if (this.phase === 'super_stink') {
      this.superStinkTimeLeft = Math.max(0, this.superStinkTimeLeft - dt);
      this.superStinkHitCooldown = Math.max(0, this.superStinkHitCooldown - dt);
      this.keepSuperStinkBouncing();
      if (this.superStinkTimeLeft <= 0) {
        this.phase = 'settling';
        this.settleQuietTimer = 0;
        this.settleWatchdog = 0;
        this.statusIcon = '✨';
        this.statusBanner = 'Super Stink winding down...';
      }
    }

    // Settling check -> start Mrs. Hass turn!
    if (this.phase === 'settling') {
      this.settleWatchdog += dt;
      const rocketsDone = this.diaperRockets.every((r) => r.done);
      if (rocketsDone && this.world.areDynamicBodiesSettled(58)) {
        this.settleQuietTimer += dt;
      } else {
        this.settleQuietTimer = 0;
      }

      if (
        this.settleQuietTimer >= this.tuning.settleHoldSec ||
        this.settleWatchdog >= this.tuning.maxSettleWatchdogSec
      ) {
        this.beginEnemyTurn();
      }
    }
  }

  private beginLaunchAnimation(compId: CompanionId): void {
    const comp = this.companions.get(compId);
    if (!comp || comp.sittingOut) {
      return;
    }

    const isLivLiv = compId === 'livliv';
    const isBlowout =
      isLivLiv &&
      resolveLivLivAttackMode(
        this.isLivLivDiaperReady(),
        this.isLivLivBlowoutReady(),
      ) === 'blowout';

    this.giraffeReturningHome = false;
    let duration = 0.56;
    let releaseTime = 0.34;
    let giraffeTargetPos: Vec3 = { ...this.giraffeHomePos };

    if (compId === 'pinky') {
      comp.sprite.setTexture('pinky_back_ball');
      duration = 1.18;
      releaseTime = 0.84;
      giraffeTargetPos = {
        x: comp.restPos.x - 42,
        y: 0,
        z: Math.max(4, comp.restPos.z - 12),
      };
      this.giraffeActionTimer = 1.25;
    } else if (compId === 'stinky') {
      duration = 1.48;
      releaseTime = 1.2;
      giraffeTargetPos = {
        x: comp.restPos.x - 36,
        y: 0,
        z: Math.max(4, comp.restPos.z - 8),
      };
      this.giraffeActionTimer = 1.55;
    } else if (isLivLiv) {
      comp.sprite.setTexture(isBlowout ? 'livliv_back_blowout' : 'livliv_back_pull');
      duration = isBlowout ? 0.85 : 0.62;
      releaseTime = isBlowout ? 0.52 : 0.38;
    }

    this.statusIcon = isBlowout ? '💥' : this.getCompanionConfig(compId).icon;
    this.statusBanner = isBlowout
      ? '💥 LIV LIV BLOWOUT!!'
      : compId === 'stinky'
        ? '🐊 Giraffe hammer-throws Stinky!'
        : compId === 'pinky'
          ? '🐷 Giraffe walks over to kick Pinky!'
          : `🚀 Launching ${this.getCompanionConfig(compId).name}!`;

    this.activeLaunchAnim = {
      compId,
      isBlowout,
      elapsed: 0,
      duration,
      releaseTime,
      released: false,
      giraffeStartPos: { ...this.giraffePos },
      giraffeTargetPos,
      spinSfxPlayed: false,
    };
  }

  private releaseCompanionNow(compId: CompanionId, isBlowout: boolean): void {
    const comp = this.companions.get(compId);
    if (!comp) {
      return;
    }

    const cfg = this.getCompanionConfig(compId);
    const stats = computePersistentStatMultipliers(this.upgrades);
    const poisonVelMult = computePoisonedStatMultiplier(
      comp.poisonTurnsLeft,
      this.tuning.litterPoisonVelocityMultiplier,
    );
    const maxSpeed = cfg.maxLaunchSpeedPx * stats.velocityMultiplier * poisonVelMult;

    const aimX = powerToAimX(comp.powerValue);
    const aimZ = arcToAimZ(comp.arcValue);

    if (compId === 'livliv') {
      // Reset both Liv Liv charges when either move fires!
      this.livLivDiaperCharge = 0;
      this.livLivBlowoutCharge = 0;

      if (isBlowout) {
        this.sfx.playBlowoutFart();
        this.spawnFloatingText(comp.pos, '💨 PFFFRRRT! BLOWOUT!!', '#facc15', 26);
      } else {
        comp.sprite.setTexture('livliv_back_throw');
        this.sfx.playLaunch('livliv');
      }

      const origin: Vec3 = { x: comp.restPos.x, y: 90, z: comp.restPos.z + 25 };
      const vel = isBlowout
        ? (() => {
            const dx = aimX - origin.x;
            const dz = Math.max(120, MRS_HASS_Z - origin.z);
            const len = Math.hypot(dx, dz);
            const spd = this.tuning.livLivBlowoutSpeedPx;
            return { vx: (dx / len) * spd, vy: 55, vz: (dz / len) * spd };
          })()
        : computeLaunchVelocity3D(
            origin,
            aimX,
            aimZ,
            comp.arcValue,
            82,
            maxSpeed,
            GRAVITY_3D,
            DINING_TABLE_BOUNDS.topY,
          );

      const proj = project3D(origin.x, origin.y, origin.z);
      const shadow = this.add.ellipse(
        proj.screenX,
        proj.screenY,
        44,
        14,
        0x1e293b,
        0.24,
      );
      const sprite = this.add.image(proj.screenX, proj.screenY, 'diaper_projectile');
      this.scaleSpriteToHeight(sprite, (isBlowout ? 76 : 56) * proj.scale);

      this.diaperRockets.push({
        id: `diaper_${Date.now()}_${Math.random()}`,
        isBlowout,
        pos: { ...origin },
        vel: { x: vel.vx, y: vel.vy, z: vel.vz },
        gravityScale: isBlowout ? 0 : 1,
        lifeLeft: 3.4,
        sprite,
        shadow,
        done: false,
      });

      this.time.delayedCall(600, () => {
        if (!comp.sittingOut) {
          comp.sprite.setTexture('livliv_back');
        }
      });
    } else {
      // Stinky or Pinky physically flies down the 3D Dining Room!
      this.sfx.playLaunch(compId);
      const origin: Vec3 = { x: comp.restPos.x, y: 42, z: comp.restPos.z + 18 };
      const targetY =
        aimZ >= DINING_TABLE_BOUNDS.nearZ && aimZ <= DINING_TABLE_BOUNDS.farZ
          ? DINING_TABLE_BOUNDS.topY + 20
          : 40;
      const vel = computeLaunchVelocity3D(
        origin,
        aimX,
        aimZ,
        comp.arcValue,
        78,
        maxSpeed,
        GRAVITY_3D,
        targetY,
      );

      comp.activeOnField = true;
      comp.pos = { ...origin };

      this.world.removeBody(compId);
      this.world.addBody({
        id: compId,
        kind: 'companion',
        x: origin.x,
        y: origin.y,
        z: origin.z,
        vx: vel.vx,
        vy: vel.vy,
        vz: vel.vz,
        radius: compId === 'stinky' ? 46 : 30,
        height: compId === 'stinky' ? 48 : 44,
        mass: compId === 'stinky' ? 2.4 : 1.5,
        restitution:
          compId === 'pinky'
            ? Math.min(cfg.staticRestitution, 0.72)
            : cfg.staticRestitution,
        bounceDecayFractionOfMax:
          compId === 'pinky'
            ? Math.max(cfg.bounceDecayFractionOfMax, 0.28)
            : cfg.bounceDecayFractionOfMax,
        maxReferenceSpeed: maxSpeed,
        groundFriction: compId === 'stinky' ? 3.2 : 4.2,
        airDamping: compId === 'pinky' ? 0.14 : 0.08,
        gravityScale: 1,
        isStatic: false,
        grounded: false,
        sleeping: false,
      });
    }

    // Queue next toy timing!
    if (this.pendingLaunches.length > 0) {
      if (this.delayMode === 'manual') {
        this.waitingManualSecondLaunch = true;
      } else if (this.delayMode === 'auto') {
        this.nextLaunchCooldownSec = this.tuning.autoLaunchDelaySec;
      } else {
        this.nextLaunchCooldownSec = 0.28;
      }
    }
    this.publishSnapshot();
  }

  private stepArenaPhysics(dt: number): void {
    const events = this.world.step(dt, 58);
    for (const ev of events) {
      this.handleArenaCollisionEvent(ev);
    }

    // Sync companion positions & check Mrs. Hass direct hits!
    for (const comp of this.companions.values()) {
      if (!comp.activeOnField) {
        continue;
      }
      const b = this.world.getBody(comp.id);
      if (!b) {
        continue;
      }
      comp.pos = { x: b.x, y: b.y, z: b.z };
      this.checkBossHitByBody(b.id, comp.pos, Math.hypot(b.vx, b.vy, b.vz), false);
    }

    // Check flying props hitting Mrs. Hass!
    for (const prop of this.props.values()) {
      if (prop.shattered) {
        continue;
      }
      const b = this.world.getBody(prop.id);
      if (!b) {
        continue;
      }
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      if (spd > 110) {
        this.checkBossHitByBody(prop.id, { x: b.x, y: b.y, z: b.z }, spd, false);
      }
    }
  }

  private handleArenaCollisionEvent(ev: ArenaCollisionEvent3D): void {
    if (ev.kind === 'floor' || ev.kind === 'table_top' || ev.kind === 'wall' || ev.kind === 'back_wall') {
      if (ev.impactSpeed > 110) {
        this.sfx.playBounce();
      }
      return;
    }

    if (ev.kind === 'body_body' && ev.bodyBId) {
      const a = ev.bodyAId;
      const b = ev.bodyBId;

      // Super Stink check: Stinky + Pinky collide mid-arena!
      if (
        ((a === 'stinky' && b === 'pinky') || (a === 'pinky' && b === 'stinky')) &&
        this.phase !== 'super_stink' &&
        this.superStinkTimeLeft <= 0
      ) {
        this.triggerSuperStink(ev.point);
        return;
      }

      // Check breakable / lamp prop shattering!
      for (const id of [a, b]) {
        const prop = this.props.get(id);
        if (prop && !prop.shattered && prop.material.shatterSpeedThreshold > 0) {
          if (ev.impactSpeed >= prop.material.shatterSpeedThreshold * 48) {
            this.shatterProp(prop, ev.point);
          }
        }
      }

      if (ev.impactSpeed > 95) {
        this.sfx.playThud();
      }
    }
  }

  private triggerSuperStink(point: Vec3): void {
    this.phase = 'super_stink';
    this.superStinkTimeLeft = this.tuning.superStinkDurationSec;
    this.sfx.playSuperStink();
    this.statusIcon = '💨';
    this.statusBanner = '💨 SUPER STINK CHAOS!!';
    this.spawnFloatingText(point, '💨 SUPER STINK!!', '#a3e635', 28);
    this.pushLog('💨 Stinky & Pinky collided — SUPER STINK across the Dining Room!');
    this.keepSuperStinkBouncing();
    this.publishSnapshot();
  }

  private keepSuperStinkBouncing(): void {
    for (const id of ['stinky', 'pinky'] as const) {
      const b = this.world.getBody(id);
      if (!b) continue;
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      if (spd < this.tuning.superStinkSpeedPx * 0.72) {
        const angle = Math.random() * Math.PI * 2;
        const boost = this.tuning.superStinkSpeedPx * 0.85;
        b.vx = Math.cos(angle) * boost;
        b.vz = Math.sin(angle) * boost;
        b.vy = 260 + Math.random() * 220;
        b.sleeping = false;
        b.grounded = false;
      }
    }
  }

  private shatterProp(prop: Prop3DRuntime, point: Vec3): void {
    prop.shattered = true;
    this.world.removeBody(prop.id);
    prop.sprite.setVisible(false);
    prop.shadow.setVisible(false);
    this.sfx.playShatter();
    this.spawnBurstRing3D(point, 0xfacc15);

    if (prop.material.shatterEffect === 'electric_shock') {
      this.sfx.playElectricShock();
      this.mrsHassStunnedTurns = Math.max(
        this.mrsHassStunnedTurns,
        this.tuning.lampShockStunTurns,
      );
      this.mrsHassDucking = false;
      this.damageMrsHass(this.tuning.lampShockDamage, '⚡ Dining Lamp Shock');
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 180, z: MRS_HASS_Z },
        '⚡ ZAPPED & STUNNED!',
        '#facc15',
        24,
      );
      this.pushLog('⚡ Dining Lamp shattered and shocked Mrs. Hass!');
    } else if (prop.material.shatterEffect === 'drop_powerup') {
      this.sfx.playPowerUp();
      const healAmt = this.tuning.powerUpHealAmount;
      this.giraffeHp = Math.min(this.giraffeMaxHp, this.giraffeHp + healAmt);
      if (this.giraffeHpBar) {
        this.updateHpBarVisual(this.giraffeHpBar, this.giraffeHp, this.giraffeMaxHp);
      }
      this.spawnFloatingText(point, `💖 +${healAmt} HP!`, '#4ade80', 22);
      this.pushLog(`💖 ${prop.label} shattered and healed Giraffe (+${healAmt} HP)!`);
    }
  }

  private updateDiaperRockets(dt: number): void {
    for (const rocket of this.diaperRockets) {
      if (rocket.done) continue;
      rocket.lifeLeft -= dt;
      if (rocket.gravityScale !== 0) {
        rocket.vel.y -= GRAVITY_3D * rocket.gravityScale * dt;
      }
      rocket.pos.x += rocket.vel.x * dt;
      rocket.pos.y += rocket.vel.y * dt;
      rocket.pos.z += rocket.vel.z * dt;
      rocket.sprite.angle += dt * (rocket.isBlowout ? 960 : 540);

      const hitBoss =
        Math.abs(rocket.pos.x - this.mrsHassX) <= MRS_HASS_RADIUS + 46 &&
        Math.abs(rocket.pos.z - MRS_HASS_Z) <= 95 &&
        rocket.pos.y <= MRS_HASS_HEIGHT + 45;
      const hitFloorOrBack =
        rocket.pos.y <= 0 ||
        rocket.pos.z >= DINING_CAMERA_CONFIG.roomDepth - 20 ||
        rocket.lifeLeft <= 0;

      // Also check tabletop landing for regular Diaper Bomb
      const hitTable =
        !rocket.isBlowout &&
        rocket.vel.y < 0 &&
        rocket.pos.y <= DINING_TABLE_BOUNDS.topY &&
        Math.abs(rocket.pos.x) <= DINING_TABLE_BOUNDS.halfWidth &&
        rocket.pos.z >= DINING_TABLE_BOUNDS.nearZ &&
        rocket.pos.z <= DINING_TABLE_BOUNDS.farZ;

      if (hitBoss || hitTable || hitFloorOrBack) {
        this.detonateDiaperRocket(rocket, hitBoss);
      }
    }
  }

  private detonateDiaperRocket(rocket: DiaperRocket3D, directBossHit: boolean): void {
    rocket.done = true;
    rocket.sprite.destroy();
    rocket.shadow.destroy();

    this.sfx.playDiaperSplat();
    this.spawnBurstRing3D(rocket.pos, rocket.isBlowout ? 0xf97316 : 0x84cc16);

    const stats = computePersistentStatMultipliers(this.upgrades);
    const dmgMult =
      stats.damageMultiplier * (this.activeModifiers.doubleDamageActive ? 2 : 1);
    const baseDmg = rocket.isBlowout
      ? computeBlowoutDamage(
          this.tuning.livliv.baseDamage,
          this.tuning.livLivBlowoutDamageMultiplier,
        )
      : this.tuning.livliv.baseDamage;

    // Scatter nearby props in 3D blast radius!
    const blastRadius = rocket.isBlowout ? 340 : this.tuning.livLivDiaperBlastRadiusPx * 1.25;
    for (const prop of this.props.values()) {
      if (prop.shattered) continue;
      const b = this.world.getBody(prop.id);
      if (!b) continue;
      const dist = Math.hypot(b.x - rocket.pos.x, b.z - rocket.pos.z);
      if (dist <= blastRadius) {
        const dx = b.x - rocket.pos.x;
        const dz = b.z - rocket.pos.z;
        const len = Math.max(1, Math.hypot(dx, dz));
        this.world.applyImpulse(
          prop.id,
          (dx / len) * 650,
          360,
          (dz / len) * 650,
        );
        if (prop.material.shatterSpeedThreshold > 0) {
          this.shatterProp(prop, { x: b.x, y: b.y, z: b.z });
        }
      }
    }

    const bossDist = Math.hypot(this.mrsHassX - rocket.pos.x, MRS_HASS_Z - rocket.pos.z);
    if (directBossHit || bossDist <= blastRadius) {
      const blocked = isShotBlockedByTableDuck(
        this.mrsHassDucking,
        rocket.pos.y,
        DINING_TABLE_BOUNDS.topY,
        rocket.isBlowout,
      );
      if (blocked) {
        this.spawnFloatingText(
          { x: this.mrsHassX, y: 170, z: MRS_HASS_Z },
          '🛡️ DUCKED BEHIND TABLE!',
          '#fbbf24',
          22,
        );
        this.pushLog('👵 Mrs. Hass ducked behind the dining table!');
      } else {
        if (rocket.isBlowout) {
          this.mrsHassDucking = false;
        }
        const total = Math.round(baseDmg * dmgMult);
        this.damageMrsHass(
          total,
          rocket.isBlowout ? '💥 Liv Liv BLOWOUT!' : '💩 Liv Liv Diaper Blast',
        );
      }
    }
  }

  private checkBossHitByBody(
    bodyId: string,
    pos: Vec3,
    speed: number,
    isBlowout: boolean,
  ): void {
    if (this.mrsHassHp <= 0 || speed < 90) {
      return;
    }
    const dx = Math.abs(pos.x - this.mrsHassX);
    const dz = Math.abs(pos.z - MRS_HASS_Z);
    if (dx > MRS_HASS_RADIUS + 34 || dz > 85 || pos.y > MRS_HASS_HEIGHT + 30) {
      return;
    }

    const comp = this.companions.get(bodyId as CompanionId);
    if (comp) {
      if (this.elapsedSec - comp.lastHitBossAtSec < 0.35) {
        return;
      }
      comp.lastHitBossAtSec = this.elapsedSec;
    }

    if (
      isShotBlockedByTableDuck(
        this.mrsHassDucking,
        pos.y,
        DINING_TABLE_BOUNDS.topY,
        isBlowout,
      )
    ) {
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 170, z: MRS_HASS_Z },
        '🛡️ DUCKED! ARC HIGHER!',
        '#fbbf24',
        22,
      );
      const b = this.world.getBody(bodyId);
      if (b) {
        b.vz = -Math.abs(b.vz) * 0.45;
        b.z = MRS_HASS_Z - 95;
      }
      return;
    }

    const stats = computePersistentStatMultipliers(this.upgrades);
    const doubleMult = this.activeModifiers.doubleDamageActive ? 2 : 1;
    let rawDamage = 12;
    let label = 'Dining Prop';

    if (comp) {
      const cfg = this.getCompanionConfig(comp.id);
      const poisonMult = computePoisonedStatMultiplier(
        comp.poisonTurnsLeft,
        this.tuning.litterPoisonDamageMultiplier,
      );
      rawDamage =
        this.phase === 'super_stink'
          ? this.tuning.superStinkDamagePerHit
          : cfg.baseDamage * poisonMult;
      label = cfg.name;
    }

    const dmg = Math.max(4, Math.round(rawDamage * stats.damageMultiplier * doubleMult));
    this.damageMrsHass(dmg, label);

    // Bounce toy cleanly off Mrs. Hass
    const b = this.world.getBody(bodyId);
    if (b) {
      b.vz = -Math.max(180, Math.abs(b.vz) * 0.55);
      b.z = MRS_HASS_Z - 92;
    }
  }

  private damageMrsHass(amount: number, source: string): void {
    if (this.mrsHassHp <= 0 || amount <= 0) {
      return;
    }
    const res = applyDamage(this.mrsHassHp, amount);
    const dealt = this.mrsHassHp - res.nextHp;
    this.mrsHassHp = res.nextHp;
    if (this.mrsHassHpBar) {
      this.updateHpBarVisual(this.mrsHassHpBar, this.mrsHassHp, this.mrsHassMaxHp);
    }

    if (dealt > 0) {
      this.sfx.playThud();
      // A solid hit clears Mrs. Hass's smoke screen early & pops her up from ducking!
      if (this.smokeScreenTurns > 0) {
        this.smokeScreenTurns = 0;
        this.pushLog('💨 Solid hit blew away Mrs. Hass’s smoke screen!');
      }
      this.mrsHassDucking = false;

      if (this.mrsHassSprite) {
        this.mrsHassSprite.setTint(0xffb4b4);
        this.time.delayedCall(120, () => {
          this.mrsHassSprite?.clearTint();
        });
      }
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 185, z: MRS_HASS_Z },
        `-${dealt}!`,
        '#ef4444',
        26,
      );
      this.pushLog(`🎯 Mrs. Hass took ${dealt} damage (${source})!`);
    }

    if (res.knockedOut) {
      this.triggerVictoryRescueCecilia();
    }
  }

  private beginEnemyTurn(): void {
    if (this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }
    this.phase = 'enemy_turn';
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.enemyTurnTimer = 0;
    this.enemyTurnAttackFired = false;

    // Start hopping any launched companions back toward Giraffe!
    for (const comp of this.companions.values()) {
      if (comp.activeOnField) {
        this.world.removeBody(comp.id);
        comp.activeOnField = false;
        comp.hoppingBack = true;
        comp.hopStart = { ...comp.pos };
        comp.hopProgress = 0;
      }
    }

    if (this.mrsHassStunnedTurns > 0) {
      this.mrsHassStunnedTurns -= 1;
      this.mrsHassPendingAttack = null;
      this.statusIcon = '⚡';
      this.statusBanner = '⚡ Mrs. Hass is stunned!';
      this.pushLog('⚡ Mrs. Hass is stunned and skips her attack!');
      this.enemyTurnAttackFired = true;
    } else {
      const plannedAttack = pickMrsHassAttack(
        this.smokeScreenTurns,
        this.mrsHassLastAttack,
      );
      this.mrsHassPendingAttack = plannedAttack;

      if (shouldMrsHassMoveAfterAttack(plannedAttack)) {
        // Puff Smoke Screen FIRST, then slip to a new lane under cover of the smoke!
        this.mrsHassTargetX = this.mrsHassX;
        this.mrsHassDucking = false;
        this.statusIcon = '👵';
        this.statusBanner = '👵 Mrs. Hass is getting ready to attack!';
      } else {
        // Strafe side-to-side to a fresh lane!
        const nextLane = pickMrsHassNextLane(this.mrsHassX);
        this.mrsHassTargetX = nextLane;
        this.mrsHassDucking = shouldMrsHassDuck(nextLane, this.tuning.mrsHassDuckChance);
        this.statusIcon = '👵';
        this.statusBanner = this.mrsHassDucking
          ? '👵 Mrs. Hass moves & ducks behind the table!'
          : '👵 Mrs. Hass is getting ready to attack!';
      }
    }

    this.publishSnapshot();
  }

  private updateReturnHops(dt: number): void {
    for (const comp of this.companions.values()) {
      if (!comp.hoppingBack) continue;
      comp.hopProgress = Math.min(1, comp.hopProgress + dt * 0.92);
      const t = comp.hopProgress;
      comp.pos.x = comp.hopStart.x + (comp.restPos.x - comp.hopStart.x) * t;
      comp.pos.z = comp.hopStart.z + (comp.restPos.z - comp.hopStart.z) * t;
      comp.pos.y = Math.abs(Math.sin(t * Math.PI * 3)) * 58;
      if (t >= 1) {
        comp.hoppingBack = false;
        comp.pos = { ...comp.restPos };
        if (!comp.sittingOut) {
          comp.sprite.setTexture(
            comp.id === 'stinky'
              ? 'stinky_back'
              : comp.id === 'pinky'
                ? 'pinky_back'
                : 'livliv_back',
          );
        }
      }
    }
  }

  private updateEnemyTurn(dt: number): void {
    this.enemyTurnTimer += dt;

    if (!this.enemyTurnAttackFired && this.enemyTurnTimer >= 0.72) {
      this.enemyTurnAttackFired = true;
      this.executeMrsHassAttack();
    }

    const anyHopping = Array.from(this.companions.values()).some((c) => c.hoppingBack);
    const anyBossProj = this.bossProjectiles.some((p) => !p.done);

    if (
      this.enemyTurnAttackFired &&
      this.enemyTurnTimer >= 1.55 &&
      !this.smokePuffAnimating &&
      !anyHopping &&
      !anyBossProj
    ) {
      this.finishEnemyTurnAndStartNextPlayerTurn();
    } else if (this.enemyTurnTimer >= 6.8) {
      this.smokePuffAnimating = false;
      this.finishEnemyTurnAndStartNextPlayerTurn();
    }
  }

  private executeMrsHassAttack(): void {
    const attack =
      this.mrsHassPendingAttack ??
      pickMrsHassAttack(this.smokeScreenTurns, this.mrsHassLastAttack);
    this.mrsHassPendingAttack = null;
    this.mrsHassLastAttack = attack;
    const weakScale = this.activeModifiers.enemiesWeakenedActive ? 0.5 : 1;

    // Pop up briefly to visibly execute her hilarious attack pose!
    const willDuckAfter = this.mrsHassDucking;
    this.mrsHassDucking = false;

    if (attack === 'cat_food_burp') {
      this.mrsHassPoseOverride = 'mrs_hass_burp';
      this.mrsHassPoseTimer = 1.25;
      this.sfx.playCatFoodBurp();
      this.statusIcon = '🤢';
      this.statusBanner = '🤢 SMELLY CAT FOOD BURP!!';
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 205, z: MRS_HASS_Z },
        '🤢 BUUUURP!!',
        '#84cc16',
        26,
      );
      this.pushLog('🤢 Mrs. Hass unleashed a Smelly Cat Food Burp!');

      const targetX = this.pickLiveHeroTargetX();
      const start: Vec3 = { x: this.mrsHassX, y: 130, z: MRS_HASS_Z - 40 };
      const dx = targetX - start.x;
      const dz = HERO_LINE_Z - start.z;
      const len = Math.max(1, Math.hypot(dx, dz));
      const spd = 760;
      this.spawnBossProjectile({
        kind: 'burp',
        texture: 'vfx_burp_cloud',
        start,
        vel: { x: (dx / len) * spd, y: -20, z: (dz / len) * spd },
        gravityScale: 0,
        radius: 68,
        damage: Math.round(this.tuning.mrsHassBurpDamage * weakScale),
        appliesPoison: true,
        baseHeightPx: 145,
        spinSpeed: 40,
      });
    } else if (attack === 'bra_slingshot') {
      this.mrsHassPoseOverride = 'mrs_hass_bra';
      this.mrsHassPoseTimer = 1.15;
      this.sfx.playBraSlingshot();
      this.statusIcon = '👙';
      this.statusBanner = '👙 DIRTY BRA SLINGSHOT!!';
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 205, z: MRS_HASS_Z },
        '👙 TWANG!!',
        '#f472b6',
        26,
      );
      this.pushLog('👙 Mrs. Hass snapped her Dirty Bra Slingshot!');

      const targetX = this.pickLiveHeroTargetX();
      const start: Vec3 = { x: this.mrsHassX, y: 155, z: MRS_HASS_Z - 45 };
      const dx = targetX - start.x;
      const dz = HERO_LINE_Z - start.z;
      const len = Math.max(1, Math.hypot(dx, dz));
      const spd = this.tuning.mrsHassBraSpeedPx;
      this.spawnBossProjectile({
        kind: 'bra',
        texture: 'mrs_hass_bra_proj',
        start,
        vel: { x: (dx / len) * spd, y: -35, z: (dz / len) * spd },
        gravityScale: 0.15,
        radius: 44,
        damage: Math.round(this.tuning.mrsHassBraDamage * weakScale),
        appliesPoison: false,
        baseHeightPx: 96,
        spinSpeed: 680,
      });
    } else if (attack === 'smoke_screen') {
      // Slow, super readable cigarette puff animation BEFORE the giant smoke screen hides Mrs. Hass,
      // then she slips to a fresh lane under cover of the smoke so the player can't track her!
      this.smokePuffAnimating = true;
      this.mrsHassPoseOverride = 'mrs_hass_smoke_toss';
      this.mrsHassPoseTimer = 1.45;
      this.statusIcon = '🚬';
      this.statusBanner = '🚬 Mrs. Hass takes a big smoky puff...';
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 215, z: MRS_HASS_Z },
        '🚬 *PUFF... PUFF...*',
        '#e2e8f0',
        24,
      );

      // Two cute rising cigarette puff rings while she inhales/exhales!
      for (let i = 0; i < 2; i += 1) {
        this.time.delayedCall(250 + i * 420, () => {
          if (this.phase !== 'enemy_turn') return;
          const puffOrigin = project3D(this.mrsHassX + 36, 175, MRS_HASS_Z - 20);
          const puff = this.add.image(puffOrigin.screenX, puffOrigin.screenY, 'vfx_smoke_cloud');
          this.scaleSpriteToHeight(puff, 42);
          puff.setAlpha(0.85);
          puff.setDepth(2440);
          this.tweens.add({
            targets: puff,
            y: puffOrigin.screenY - 56,
            x: puffOrigin.screenX + (i === 0 ? 22 : -18),
            scaleX: puff.scaleX * 2.1,
            scaleY: puff.scaleY * 2.1,
            alpha: 0,
            duration: 620,
            ease: 'Cubic.easeOut',
            onComplete: () => puff.destroy(),
          });
        });
      }

      // Billow out the giant smoke screen and hide Mrs. Hass inside!
      this.time.delayedCall(1050, () => {
        if (this.phase !== 'enemy_turn') {
          this.smokePuffAnimating = false;
          return;
        }
        this.sfx.playSmokePuff();
        this.smokeScreenTurns = this.tuning.mrsHassSmokeTurns;
        this.spawnSmokeScreenVisuals();
        this.statusIcon = '💨';
        this.statusBanner = '💨 SMOKE SCREEN! Where did Mrs. Hass go?!';
        this.spawnFloatingText(
          { x: this.mrsHassX, y: 205, z: MRS_HASS_Z },
          '💨 SMOKE SCREEN!',
          '#cbd5e1',
          26,
        );
        this.pushLog(
          `💨 Mrs. Hass puffed a thick smoke screen and slipped to a new hiding spot!`,
        );
      });

      // Once the smoke clouds fully conceal her, secretly move her to a fresh lane!
      this.time.delayedCall(1750, () => {
        if (this.phase !== 'enemy_turn') {
          this.smokePuffAnimating = false;
          return;
        }
        this.mrsHassPoseTimer = 0;
        this.mrsHassPoseOverride = null;
        this.smokePuffAnimating = false;
        this.mrsHassSprite?.setVisible(false);
        this.mrsHassShadow?.setVisible(false);
        this.mrsHassHpContainer?.setVisible(false);

        const nextLane = pickMrsHassNextLane(this.mrsHassX);
        this.mrsHassX = nextLane;
        this.mrsHassTargetX = nextLane;
        this.mrsHassDucking = false;
      });
    } else {
      // Cat Litter Clump Toss!
      this.mrsHassPoseOverride = 'mrs_hass_smoke_toss';
      this.mrsHassPoseTimer = 1.25;
      this.sfx.playLitterToss();
      this.statusIcon = '🪨';
      this.statusBanner = '🪨 CAT LITTER CLUMP TOSS!!';
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 205, z: MRS_HASS_Z },
        '🪨 LITTER TOSS!',
        '#d6d3d1',
        24,
      );
      this.pushLog('🪨 Mrs. Hass hurled speckled cat-litter clumps!');

      const count = Math.max(1, this.tuning.mrsHassLitterClumpCount);
      const laneOffsets = [-320, 0, 320];
      for (let i = 0; i < count; i += 1) {
        const targetX = laneOffsets[i % laneOffsets.length] + (Math.random() * 90 - 45);
        const start: Vec3 = {
          x: this.mrsHassX + (i - 1) * 35,
          y: 165,
          z: MRS_HASS_Z - 35,
        };
        const flightTime = 1.05 + i * 0.14;
        const vx = (targetX - start.x) / flightTime;
        const vz = (HERO_LINE_Z - start.z) / flightTime;
        const vy = (40 - start.y + 0.5 * GRAVITY_3D * 0.55 * flightTime * flightTime) / flightTime;

        this.spawnBossProjectile({
          kind: 'litter',
          texture: 'mrs_hass_litter_clump',
          start,
          vel: { x: vx, y: vy, z: vz },
          gravityScale: 0.55,
          radius: 34,
          damage: Math.round(this.tuning.mrsHassLitterClumpDamage * weakScale),
          appliesPoison: false,
          baseHeightPx: 74,
          spinSpeed: 380,
        });
      }
    }

    if (willDuckAfter) {
      this.time.delayedCall(950, () => {
        if (this.phase !== 'victory' && Math.abs(this.mrsHassX) <= 220) {
          this.mrsHassDucking = true;
        }
      });
    }
  }

  private pickLiveHeroTargetX(): number {
    const candidates: number[] = [this.giraffePos.x];
    for (const c of this.companions.values()) {
      if (!c.sittingOut && c.hp > 0) {
        candidates.push(c.pos.x);
      }
    }
    return candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
  }

  private spawnBossProjectile(opts: {
    kind: 'burp' | 'bra' | 'litter';
    texture: string;
    start: Vec3;
    vel: Vec3;
    gravityScale: number;
    radius: number;
    damage: number;
    appliesPoison: boolean;
    baseHeightPx: number;
    spinSpeed: number;
  }): void {
    const proj = project3D(opts.start.x, opts.start.y, opts.start.z);
    const shadow = this.add.ellipse(
      proj.screenX,
      proj.screenY,
      opts.radius * 1.6 * proj.scale,
      opts.radius * 0.5 * proj.scale,
      0x1e293b,
      0.22,
    );
    const sprite = this.add.image(proj.screenX, proj.screenY, opts.texture);
    this.scaleSpriteToHeight(sprite, opts.baseHeightPx * proj.scale);

    this.bossProjectiles.push({
      id: `bproj_${Date.now()}_${Math.random()}`,
      kind: opts.kind,
      pos: { ...opts.start },
      vel: { ...opts.vel },
      gravityScale: opts.gravityScale,
      radius: opts.radius,
      damage: opts.damage,
      appliesPoison: opts.appliesPoison,
      lifeLeft: 3.0,
      sprite,
      shadow,
      baseHeightPx: opts.baseHeightPx,
      spinSpeed: opts.spinSpeed,
      done: false,
    });
  }

  private updateBossProjectiles(dt: number): void {
    for (const p of this.bossProjectiles) {
      if (p.done) continue;
      p.lifeLeft -= dt;
      if (p.gravityScale !== 0) {
        p.vel.y -= GRAVITY_3D * p.gravityScale * dt;
      }
      p.pos.x += p.vel.x * dt;
      p.pos.y = Math.max(0, p.pos.y + p.vel.y * dt);
      p.pos.z += p.vel.z * dt;
      p.sprite.angle += p.spinSpeed * dt;

      // Bra slingshot can smash into standing tabletop props and lose half power!
      if (p.kind === 'bra') {
        for (const prop of this.props.values()) {
          if (prop.shattered) continue;
          const b = this.world.getBody(prop.id);
          if (!b) continue;
          if (
            Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < b.radius + p.radius &&
            Math.abs(b.y - p.pos.y) < 90
          ) {
            this.world.applyImpulse(prop.id, (Math.random() - 0.5) * 320, 220, -420);
            p.damage = Math.max(4, Math.round(p.damage * 0.5));
          }
        }
      }

      // Check hero hits near foreground!
      if (p.pos.z <= HERO_LINE_Z + 55) {
        this.resolveBossProjectileHeroHit(p);
        p.done = true;
        p.sprite.destroy();
        p.shadow.destroy();
        continue;
      }

      if (p.lifeLeft <= 0 || p.pos.z < -40) {
        p.done = true;
        p.sprite.destroy();
        p.shadow.destroy();
      }
    }
  }

  private resolveBossProjectileHeroHit(p: BossProjectile3D): void {
    const shieldMult = this.activeModifiers.cozyShieldActive ? 0.5 : 1;
    const dmg = Math.max(2, Math.round(p.damage * shieldMult));

    // Find closest alive hero at the foreground line!
    let hitTarget: 'giraffe' | CompanionId = 'giraffe';
    let bestDist = Math.abs(p.pos.x - this.giraffePos.x);

    for (const c of this.companions.values()) {
      if (c.sittingOut || c.hp <= 0) continue;
      const d = Math.abs(p.pos.x - c.pos.x);
      if (d < bestDist) {
        bestDist = d;
        hitTarget = c.id;
      }
    }

    if (bestDist > 210) {
      this.spawnFloatingText(p.pos, 'WHOOSH! Missed!', '#cbd5e1', 18);
      return;
    }

    this.sfx.playThud();
    if (hitTarget === 'giraffe') {
      const res = applyDamage(this.giraffeHp, dmg);
      this.giraffeHp = res.nextHp;
      if (this.giraffeHpBar) {
        this.updateHpBarVisual(this.giraffeHpBar, this.giraffeHp, this.giraffeMaxHp);
      }
      this.spawnFloatingText(this.giraffePos, `-${dmg}!`, '#ef4444', 24);
      this.pushLog(`💥 Giraffe took ${dmg} damage from Mrs. Hass!`);
    } else {
      const c = this.companions.get(hitTarget);
      if (c) {
        const res = applyDamage(c.hp, dmg);
        c.hp = res.nextHp;
        if (res.knockedOut) {
          c.sittingOut = true;
          c.sprite.setAlpha(0.42);
          c.statusTag.setText('💤 Resting');
        } else if (p.appliesPoison) {
          c.poisonTurnsLeft = Math.max(
            c.poisonTurnsLeft,
            this.tuning.mrsHassBurpPoisonTurns,
          );
          c.statusTag.setText(`🤢 Poison (${c.poisonTurnsLeft})`);
        }
        this.updateHpBarVisual(c.hpBar, c.hp, c.maxHp);
        this.spawnFloatingText(
          c.pos,
          p.appliesPoison ? `-${dmg}! 🤢 POISON!` : `-${dmg}!`,
          p.appliesPoison ? '#84cc16' : '#ef4444',
          22,
        );
        this.pushLog(`💥 ${this.getCompanionConfig(c.id).name} took ${dmg} damage!`);
        if (c.id === 'livliv' && this.phase !== 'victory') {
          this.triggerCeciliaVoiceLine('Leave Liv Liv alone!', 'leave_livliv', 3200);
        }
      }
    }

    this.checkDefeatOutcome();
  }

  private checkDefeatOutcome(): void {
    const allCompanionsDown = Array.from(this.companions.values()).every(
      (c) => c.sittingOut || c.hp <= 0,
    );
    const outcome = evaluateBattleOutcome(
      this.giraffeHp,
      this.mrsHassHp,
      allCompanionsDown,
    );
    if (outcome === 'defeat') {
      this.phase = 'defeat';
      this.skippingPlayerTurn = false;
      this.playerTurnSkipTimer = 0;
      this.sfx.playDefeat();
      this.statusIcon = '💔';
      this.statusBanner = 'Try Again! Rescue Cecilia!';
      this.publishSnapshot();
    }
  }

  private triggerVictoryRescueCecilia(): void {
    this.phase = 'victory';
    this.skippingPlayerTurn = false;
    this.playerTurnSkipTimer = 0;
    this.ceciliaRescued = true;
    this.smokeScreenTurns = 0;
    for (const sc of this.smokeClouds) {
      sc.sprite.setVisible(false);
    }

    this.sfx.playCeciliaRescueFanfare();
    this.triggerCeciliaVoiceLine('Yay, we won!', 'yay_we_won', 0);
    this.statusIcon = '🎉';
    this.statusBanner = '🎉 YOU SAVED CECILIA!!';
    this.pushLog('🏆 VICTORY! Mrs. Hass ran away and Cecilia is FREE!!');

    // Mrs. Hass zooms off screen in comedic defeat!
    if (this.mrsHassSprite) {
      this.tweens.add({
        targets: this.mrsHassSprite,
        y: -120,
        angle: 540,
        alpha: 0,
        duration: 850,
        ease: 'Back.easeIn',
      });
    }
    this.mrsHassShadow?.setVisible(false);
    this.mrsHassHpContainer?.setVisible(false);

    // Cecilia leaps off the stool jumping for joy!
    if (this.ceciliaSprite) {
      this.ceciliaSprite.setTexture('cecilia_cheer');
      const proj = project3D(CECILIA_POS_3D.x, 0, CECILIA_POS_3D.z);
      this.scaleSpriteToHeight(this.ceciliaSprite, 325 * proj.scale);
    }

    // Celebratory star/confetti bursts!
    for (let i = 0; i < 6; i += 1) {
      this.time.delayedCall(i * 180, () => {
        this.spawnBurstRing3D(
          {
            x: CECILIA_POS_3D.x + (Math.random() * 240 - 120),
            y: 120 + Math.random() * 140,
            z: CECILIA_POS_3D.z - 60,
          },
          i % 2 === 0 ? 0xfacc15 : 0xf472b6,
        );
      });
    }

    this.publishSnapshot();
  }

  private finishEnemyTurnAndStartNextPlayerTurn(): void {
    if (this.phase === 'victory' || this.phase === 'defeat') {
      return;
    }

    // Advance round counters & decay statuses
    this.turnNumber += 1;
    this.activeModifiers = createEmptyTurnModifiers();
    if (this.smokeScreenTurns > 0) {
      this.smokeScreenTurns -= 1;
    }

    const livLiv = this.companions.get('livliv');
    if (livLiv && !livLiv.sittingOut) {
      this.livLivDiaperCharge = advanceDiaperCharge(
        this.livLivDiaperCharge,
        this.tuning.livLivDiaperChargeTurns,
      );
      this.livLivBlowoutCharge = advanceBlowoutCharge(
        this.livLivBlowoutCharge,
        this.tuning.livLivBlowoutChargeTurns,
      );
    }

    for (const c of this.companions.values()) {
      if (c.poisonTurnsLeft > 0) {
        c.poisonTurnsLeft -= 1;
        c.statusTag.setText(
          c.poisonTurnsLeft > 0 ? `🤢 Poison (${c.poisonTurnsLeft})` : '',
        );
      }
    }

    this.phase = 'player_setup';
    this.planningStep = 'pick_toys';
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.waitingManualSecondLaunch = false;
    if (this.shouldAutoSkipPlayerTurn()) {
      this.skippingPlayerTurn = true;
      this.playerTurnSkipTimer = PLAYER_TURN_SKIP_DELAY_SEC;
      this.statusIcon = '⏭️';
      this.statusBanner = 'Turn Skipped!';
      this.pushLog('⏭️ Stinky & Pinky are resting and Liv Liv is still charging — skipping player turn!');
    } else {
      this.skippingPlayerTurn = false;
      this.playerTurnSkipTimer = 0;
      this.statusIcon = '🍽️';
      this.statusBanner = this.mrsHassDucking
        ? 'Mrs. Hass ducked behind the table! Arc high!'
        : 'Pick 1 or 2 toys to launch forward!';
    }
    this.publishSnapshot();
  }

  private syncAll3DVisuals(): void {
    // Sync Giraffe dynamically (for walking over to Stinky/Pinky & returning home!)
    if (this.giraffeSprite && this.giraffeShadow && this.giraffeHpContainer) {
      const gProj = project3D(this.giraffePos.x, this.giraffePos.y, this.giraffePos.z);
      this.giraffeSprite.setPosition(gProj.screenX, gProj.screenY);
      const gh = 208 * gProj.scale;
      this.scaleSpriteToHeight(this.giraffeSprite, gh);
      this.giraffeSprite.setDepth(computeDepthOrder(this.giraffePos.z, this.giraffePos.y, 20));

      const gSh = project3D(this.giraffePos.x, 0, this.giraffePos.z);
      const gFade = clamp(1 - this.giraffePos.y / 220, 0.45, 1);
      this.giraffeShadow.setPosition(gSh.screenX, gSh.screenY - 2);
      this.giraffeShadow.setDisplaySize(104 * gSh.scale * gFade, 28 * gSh.scale * gFade);
      this.giraffeShadow.setDepth(computeDepthOrder(this.giraffePos.z, 0, -2));

      this.giraffeHpContainer.setPosition(gProj.screenX, gProj.screenY - gh - 14);
    }

    // Sync props
    for (const prop of this.props.values()) {
      if (prop.shattered) continue;
      const b = this.world.getBody(prop.id);
      if (!b) continue;
      const proj = project3D(b.x, b.y, b.z);
      prop.sprite.setPosition(proj.screenX, proj.screenY);
      this.scaleSpriteToHeight(prop.sprite, prop.baseHeightPx * proj.scale);
      const tableBias = b.y >= DINING_TABLE_BOUNDS.topY - 8 ? 140 : 0;
      prop.sprite.setDepth(computeDepthOrder(b.z, b.y, tableBias));

      const spd = Math.hypot(b.vx, b.vz);
      if (!b.sleeping && !b.grounded && spd > 70) {
        prop.sprite.angle += (b.vx >= 0 ? 1 : -1) * 5;
      } else if (Math.abs(prop.sprite.angle) > 0.4) {
        prop.sprite.angle *= 0.78;
      } else {
        prop.sprite.angle = 0;
      }

      const surfY = getShadowSurfaceY(b.x, b.y, b.z);
      const shProj = project3D(b.x, surfY, b.z);
      const heightFade = clamp(1 - (b.y - surfY) / 360, 0.35, 1);
      prop.shadow.setPosition(shProj.screenX, shProj.screenY);
      prop.shadow.setDisplaySize(
        b.radius * 2.1 * shProj.scale * heightFade,
        b.radius * 0.65 * shProj.scale * heightFade,
      );
      prop.shadow.setDepth(computeDepthOrder(b.z, surfY, surfY > 0 ? 90 : -2));
    }

    // Sync companions
    for (const comp of this.companions.values()) {
      const proj = project3D(comp.pos.x, comp.pos.y, comp.pos.z);
      comp.sprite.setPosition(proj.screenX, proj.screenY);
      const h = comp.baseHeightPx * proj.scale;
      this.scaleSpriteToHeight(comp.sprite, h);
      const tableBias = comp.pos.y >= DINING_TABLE_BOUNDS.topY - 8 ? 160 : 0;
      comp.sprite.setDepth(computeDepthOrder(comp.pos.z, comp.pos.y, tableBias + 12));

      if (comp.activeOnField && comp.id === 'pinky') {
        const body = this.world.getBody(comp.id);
        const speed = body ? Math.hypot(body.vx, body.vy, body.vz) : 0;
        if (body && !body.sleeping && speed > 75) {
          comp.sprite.angle += Math.min(14, speed * 0.018);
        } else if (Math.abs(comp.sprite.angle) > 0.5) {
          comp.sprite.angle *= 0.75;
        } else {
          comp.sprite.angle = 0;
        }
      } else {
        comp.sprite.angle = 0;
      }

      const surfY = getShadowSurfaceY(comp.pos.x, comp.pos.y, comp.pos.z);
      const shProj = project3D(comp.pos.x, surfY, comp.pos.z);
      const fade = clamp(1 - (comp.pos.y - surfY) / 380, 0.35, 1);
      comp.shadow.setPosition(shProj.screenX, shProj.screenY);
      comp.shadow.setDisplaySize(
        86 * shProj.scale * fade,
        24 * shProj.scale * fade,
      );
      comp.shadow.setDepth(computeDepthOrder(comp.pos.z, surfY, surfY > 0 ? 95 : -2));

      comp.hpContainer.setPosition(proj.screenX, proj.screenY - h - 10);
      comp.hpContainer.setVisible(!comp.activeOnField && !comp.hoppingBack);
    }

    // Sync diaper rockets
    for (const r of this.diaperRockets) {
      if (r.done) continue;
      const proj = project3D(r.pos.x, r.pos.y, r.pos.z);
      r.sprite.setPosition(proj.screenX, proj.screenY);
      this.scaleSpriteToHeight(r.sprite, (r.isBlowout ? 82 : 58) * proj.scale);
      r.sprite.setDepth(computeDepthOrder(r.pos.z, r.pos.y, 190));

      const surfY = getShadowSurfaceY(r.pos.x, r.pos.y, r.pos.z);
      const shProj = project3D(r.pos.x, surfY, r.pos.z);
      r.shadow.setPosition(shProj.screenX, shProj.screenY);
      r.shadow.setDisplaySize(48 * shProj.scale, 16 * shProj.scale);
      r.shadow.setDepth(computeDepthOrder(r.pos.z, surfY, surfY > 0 ? 95 : -2));
    }

    // Sync boss projectiles
    for (const p of this.bossProjectiles) {
      if (p.done) continue;
      const proj = project3D(p.pos.x, p.pos.y, p.pos.z);
      p.sprite.setPosition(proj.screenX, proj.screenY);
      this.scaleSpriteToHeight(p.sprite, p.baseHeightPx * proj.scale);
      p.sprite.setDepth(computeDepthOrder(p.pos.z, p.pos.y, 200));

      const surfY = getShadowSurfaceY(p.pos.x, p.pos.y, p.pos.z);
      const shProj = project3D(p.pos.x, surfY, p.pos.z);
      p.shadow.setPosition(shProj.screenX, shProj.screenY);
      p.shadow.setDisplaySize(p.radius * 1.7 * shProj.scale, p.radius * 0.55 * shProj.scale);
      p.shadow.setDepth(computeDepthOrder(p.pos.z, surfY, surfY > 0 ? 95 : -2));
    }
  }

  private redrawAimPreview(): void {
    const g = this.aimGraphics;
    if (!g) return;
    g.clear();

    if (
      this.phase !== 'player_setup' ||
      (this.planningStep !== 'aim_toy_1' && this.planningStep !== 'aim_toy_2')
    ) {
      return;
    }

    const activeId = this.getEffectiveAimCompanionId();
    if (!activeId) return;
    const comp = this.companions.get(activeId);
    if (!comp) return;

    const cfg = this.getCompanionConfig(activeId);
    const stats = computePersistentStatMultipliers(this.upgrades);
    const maxSpeed = cfg.maxLaunchSpeedPx * stats.velocityMultiplier;
    const isBlowout =
      activeId === 'livliv' &&
      resolveLivLivAttackMode(
        this.isLivLivDiaperReady(),
        this.isLivLivBlowoutReady(),
      ) === 'blowout';

    const aimX = powerToAimX(comp.powerValue);
    const aimZ = arcToAimZ(comp.arcValue);
    const origin: Vec3 = { x: comp.restPos.x, y: activeId === 'livliv' ? 90 : 42, z: comp.restPos.z + 18 };

    if (isBlowout) {
      // Straight-line neon Blowout laser guide!
      const end: Vec3 = { x: aimX, y: 125, z: MRS_HASS_Z };
      for (let i = 1; i <= 18; i += 1) {
        const t = i / 18;
        const x = origin.x + (end.x - origin.x) * t;
        const y = origin.y + (end.y - origin.y) * t;
        const z = origin.z + (end.z - origin.z) * t;
        const p = project3D(x, y, z);
        const alpha = this.smokeScreenTurns > 0 && z > 540 ? 0.16 : 0.92;
        g.fillStyle(0xf97316, alpha);
        g.fillCircle(p.screenX, p.screenY, Math.max(3.5, 9 * p.scale));
      }
      const lp = project3D(end.x, end.y, end.z);
      g.lineStyle(4, 0xf97316, 0.9);
      g.strokeCircle(lp.screenX, lp.screenY, 28 * lp.scale);
      return;
    }

    const targetY =
      aimZ >= DINING_TABLE_BOUNDS.nearZ && aimZ <= DINING_TABLE_BOUNDS.farZ
        ? DINING_TABLE_BOUNDS.topY + 20
        : 40;
    const vel = computeLaunchVelocity3D(
      origin,
      aimX,
      aimZ,
      comp.arcValue,
      78,
      maxSpeed,
      GRAVITY_3D,
      targetY,
    );
    const { points, landingPoint } = sampleTrajectory3D(origin, vel, GRAVITY_3D);

    // Draw perspective-scaled dotted 3D parabolic arc!
    for (let i = 1; i < points.length; i += 1) {
      const pt = points[i];
      const p = project3D(pt.x, pt.y, pt.z);
      const smokeFade = this.smokeScreenTurns > 0 && pt.z > 540 ? 0.14 : 0.9;
      const radius = Math.max(3, 8.5 * p.scale);
      g.lineStyle(2, 0x0f172a, smokeFade * 0.75);
      g.fillStyle(cfg.colorHex, smokeFade);
      g.fillCircle(p.screenX, p.screenY, radius);
      g.strokeCircle(p.screenX, p.screenY, radius);
    }

    // Glowing flat perspective landing ring on floor or tabletop!
    const lp = project3D(landingPoint.x, landingPoint.y, landingPoint.z);
    const ringAlpha = this.smokeScreenTurns > 0 && landingPoint.z > 540 ? 0.25 : 0.96;
    g.fillStyle(0xfacc15, ringAlpha * 0.28);
    g.fillEllipse(lp.screenX, lp.screenY, 72 * lp.scale, 26 * lp.scale);
    g.lineStyle(5, 0x0f172a, ringAlpha);
    g.strokeEllipse(lp.screenX, lp.screenY, 74 * lp.scale, 28 * lp.scale);
    g.lineStyle(3.5, 0xfacc15, ringAlpha);
    g.strokeEllipse(lp.screenX, lp.screenY, 70 * lp.scale, 24 * lp.scale);
    g.fillStyle(0xfacc15, ringAlpha);
    g.fillCircle(lp.screenX, lp.screenY, Math.max(4, 7 * lp.scale));
  }

  private spawnFloatingText(
    pos3d: Vec3,
    text: string,
    color: string,
    fontSize = 22,
  ): void {
    const p = project3D(pos3d.x, pos3d.y + 40, pos3d.z);
    const startY = Number.isFinite(p.screenY) ? p.screenY : WORLD_HEIGHT * 0.5;
    const screenX = Number.isFinite(p.screenX) ? p.screenX : WORLD_WIDTH * 0.5;
    const txt = this.add
      .text(screenX, startY, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
        stroke: '#0f172a',
        strokeThickness: 5,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(2900);

    this.activeFloatingTexts.push({
      label: txt,
      startY,
      targetY: startY - 76,
      elapsedMs: 0,
    });
  }

  private updateFloatingTexts(dt: number): void {
    if (this.activeFloatingTexts.length === 0) {
      return;
    }
    const durationMs = 1750;
    const deltaMs = Math.max(0, dt * 1000);
    for (let i = this.activeFloatingTexts.length - 1; i >= 0; i -= 1) {
      const entry = this.activeFloatingTexts[i];
      if (!entry.label.scene || !entry.label.active) {
        this.activeFloatingTexts.splice(i, 1);
        continue;
      }
      entry.elapsedMs += deltaMs;
      if (entry.elapsedMs >= durationMs) {
        entry.label.destroy();
        this.activeFloatingTexts.splice(i, 1);
        continue;
      }
      const t = clamp(entry.elapsedMs / durationMs, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      entry.label.setY(entry.startY + (entry.targetY - entry.startY) * eased);
      entry.label.setAlpha(1 - eased);
    }
  }

  private spawnBurstRing3D(pos3d: Vec3, colorHex: number): void {
    const p = project3D(pos3d.x, pos3d.y + 20, pos3d.z);
    const ring = this.add.circle(p.screenX, p.screenY, 18 * p.scale, colorHex, 0.35);
    ring.setStrokeStyle(4, colorHex, 0.95);
    ring.setDepth(2750);
    this.tweens.add({
      targets: ring,
      scaleX: 4.5,
      scaleY: 4.5,
      alpha: 0,
      duration: 460,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  private getCompanionConfig(id: CompanionId): CompanionConfig {
    return this.tuning[id];
  }

  private isLivLivDiaperReady(): boolean {
    return isDiaperReady(this.livLivDiaperCharge, this.tuning.livLivDiaperChargeTurns);
  }

  private isLivLivBlowoutReady(): boolean {
    return isBlowoutReady(this.livLivBlowoutCharge, this.tuning.livLivBlowoutChargeTurns);
  }

  private isLivLivSelectable(): boolean {
    const c = this.companions.get('livliv');
    if (!c) return false;
    return canSelectLivLiv(
      this.isLivLivDiaperReady(),
      this.isLivLivBlowoutReady(),
      c.sittingOut,
    );
  }

  private getEffectiveAimCompanionId(): CompanionId | null {
    if (this.planningStep === 'aim_toy_1') {
      return this.launchQueue[0] ?? null;
    }
    if (this.planningStep === 'aim_toy_2') {
      return this.launchQueue[1] ?? this.launchQueue[0] ?? null;
    }
    return this.activeAimCompanion ?? this.launchQueue[0] ?? null;
  }

  private buildTargetsList(): TargetInfo[] {
    const targets: TargetInfo[] = [];
    // Hide Mrs. Hass from target-snapping list while Smoke Screen conceals her!
    if (this.smokeScreenTurns <= 0) {
      const hassProj = project3D(this.mrsHassX, 120, MRS_HASS_Z);
      targets.push({
        id: 'dr_claw',
        label: 'Mrs. Hass',
        icon: '👵',
        kind: 'boss',
        x: hassProj.screenX,
        y: hassProj.screenY,
        hp: this.mrsHassHp,
        maxHp: this.mrsHassMaxHp,
        stunnedTurns: this.mrsHassStunnedTurns,
      });
    }

    for (const prop of this.props.values()) {
      if (prop.shattered) continue;
      const b = this.world.getBody(prop.id);
      if (!b) continue;
      const p = project3D(b.x, b.y, b.z);
      targets.push({
        id: prop.id,
        label: prop.label,
        icon: prop.material.icon,
        kind: 'prop',
        x: p.screenX,
        y: p.screenY,
        material: prop.material.type,
      });
    }
    return targets;
  }

  private pushLog(message: string): void {
    this.eventLog.unshift(message);
    if (this.eventLog.length > 8) {
      this.eventLog.length = 8;
    }
  }

  private shouldAutoSkipPlayerTurn(): boolean {
    const states: PlayableTurnCompanionState[] = [];
    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const comp = this.companions.get(id);
      states.push({
        id,
        unlocked: true,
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
      this.statusIcon = '🍽️';
      this.statusBanner = this.mrsHassDucking
        ? 'Mrs. Hass ducked behind the table! Arc high!'
        : 'Pick 1 or 2 toys to launch forward!';
    }
  }

  private persistProgress(): void {
    saveProgress({
      levelNumber: this.levelNumber,
      upgrades: this.upgrades,
      consumables: this.consumables,
    });
  }

  // =========================================================================
  // PlayableGameScene Commands (Called via GiraffeGameController)
  // =========================================================================

  public toggleCompanionInQueue(id: CompanionId): void {
    if (
      this.phase !== 'player_setup' ||
      this.planningStep !== 'pick_toys' ||
      this.skippingPlayerTurn
    ) {
      return;
    }
    const comp = this.companions.get(id);
    if (!comp || comp.sittingOut) {
      return;
    }
    if (id === 'livliv' && !this.isLivLivSelectable()) {
      return;
    }
    this.launchQueue = toggleCompanionQueue(this.launchQueue, id, comp.sittingOut);
    this.activeAimCompanion = this.launchQueue[0] ?? null;
    this.publishSnapshot();
  }

  public setActiveAimCompanion(id: CompanionId): void {
    if (this.launchQueue.includes(id)) {
      this.activeAimCompanion = id;
      this.redrawAimPreview();
      this.publishSnapshot();
    }
  }

  public nextPlanningStep(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn) return;
    if (this.planningStep === 'pick_toys') {
      if (this.launchQueue.length === 0) return;
      this.planningStep = 'aim_toy_1';
      this.activeAimCompanion = this.launchQueue[0];
    } else if (this.planningStep === 'aim_toy_1') {
      if (this.launchQueue.length >= 2) {
        this.planningStep = 'aim_toy_2';
        this.activeAimCompanion = this.launchQueue[1];
      } else {
        this.launch();
        return;
      }
    } else if (this.planningStep === 'aim_toy_2') {
      this.planningStep = 'launch_timing';
    } else if (this.planningStep === 'launch_timing') {
      this.launch();
      return;
    }
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public prevPlanningStep(): void {
    if (this.phase !== 'player_setup') return;
    if (this.planningStep === 'launch_timing') {
      this.planningStep = this.launchQueue.length >= 2 ? 'aim_toy_2' : 'aim_toy_1';
      this.activeAimCompanion =
        this.planningStep === 'aim_toy_2'
          ? (this.launchQueue[1] ?? null)
          : (this.launchQueue[0] ?? null);
    } else if (this.planningStep === 'aim_toy_2') {
      this.planningStep = 'aim_toy_1';
      this.activeAimCompanion = this.launchQueue[0] ?? null;
    } else if (this.planningStep === 'aim_toy_1') {
      this.planningStep = 'pick_toys';
    }
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public setPlanningStep(step: PlanningStep): void {
    if (this.phase !== 'player_setup') return;
    this.planningStep = step;
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public selectTarget(targetId: string): void {
    const activeId = this.getEffectiveAimCompanionId();
    if (!activeId) return;
    const comp = this.companions.get(activeId);
    if (!comp) return;

    comp.targetId = targetId;
    if (targetId === 'dr_claw') {
      // During Smoke Screen, do not reveal Mrs. Hass's lane — aim into the misty center!
      const snapX = this.smokeScreenTurns > 0 ? 0 : this.mrsHassX;
      comp.powerValue = aimXToPower(snapX);
      comp.arcValue = aimZToArc(MRS_HASS_Z);
    } else {
      const b = this.world.getBody(targetId);
      if (b) {
        comp.powerValue = aimXToPower(b.x);
        comp.arcValue = aimZToArc(b.z);
      }
    }
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public cycleTarget(delta: 1 | -1): void {
    const targets = this.buildTargetsList();
    if (targets.length === 0) return;
    const activeId = this.getEffectiveAimCompanionId();
    const comp = activeId ? this.companions.get(activeId) : null;
    const curIdx = targets.findIndex((t) => t.id === comp?.targetId);
    const nextIdx = (curIdx + delta + targets.length) % targets.length;
    this.selectTarget(targets[nextIdx].id);
  }

  public setArcValue(value: number, companionId?: CompanionId): void {
    const id = companionId ?? this.getEffectiveAimCompanionId();
    if (!id) return;
    const comp = this.companions.get(id);
    if (!comp) return;
    comp.arcValue = clampAimValue(value);
    comp.targetId = null;
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public setPowerValue(value: number, companionId?: CompanionId): void {
    const id = companionId ?? this.getEffectiveAimCompanionId();
    if (!id) return;
    const comp = this.companions.get(id);
    if (!comp) return;
    comp.powerValue = clampAimValue(value);
    comp.targetId = null;
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public nudgeAim(
    deltaArc: number,
    deltaPower: number,
    companionId?: CompanionId,
  ): void {
    const id = companionId ?? this.getEffectiveAimCompanionId();
    if (!id) return;
    const comp = this.companions.get(id);
    if (!comp) return;
    comp.arcValue = stepAimValue(comp.arcValue, deltaArc);
    comp.powerValue = stepAimValue(comp.powerValue, deltaPower);
    comp.targetId = null;
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public setDelayMode(mode: LaunchDelayMode): void {
    this.delayMode = mode;
    this.publishSnapshot();
  }

  public clearQueue(): void {
    this.launchQueue = [];
    this.activeAimCompanion = null;
    this.planningStep = 'pick_toys';
    this.redrawAimPreview();
    this.publishSnapshot();
  }

  public launch(): void {
    if (this.phase !== 'player_setup' || this.launchQueue.length === 0) {
      return;
    }

    const aims: Partial<Record<CompanionId, CompanionAimPlan>> = {};
    for (const id of this.launchQueue) {
      const c = this.companions.get(id);
      if (c) {
        aims[id] = {
          targetId: c.targetId,
          arcValue: c.arcValue,
          powerValue: c.powerValue,
        };
      }
    }
    this.lastTurnMemory = {
      queue: [...this.launchQueue],
      aims,
      delayMode: this.delayMode,
    };

    this.phase = 'player_launching';
    this.pendingLaunches = [...this.launchQueue];
    this.waitingManualSecondLaunch = false;
    this.nextLaunchCooldownSec = 0;

    const first = this.pendingLaunches.shift();
    if (first) {
      this.beginLaunchAnimation(first);
    }
    this.publishSnapshot();
  }

  public launchManualNext(): void {
    if (!this.waitingManualSecondLaunch || this.pendingLaunches.length === 0) {
      return;
    }
    this.waitingManualSecondLaunch = false;
    const next = this.pendingLaunches.shift()!;
    this.beginLaunchAnimation(next);
    this.publishSnapshot();
  }

  public repeatLastTurn(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn || !this.lastTurnMemory) return;
    const valid = this.lastTurnMemory.queue.filter((id) => {
      const c = this.companions.get(id);
      if (!c || c.sittingOut) return false;
      if (id === 'livliv' && !this.isLivLivSelectable()) return false;
      return true;
    });
    if (valid.length === 0) return;

    this.launchQueue = valid;
    this.delayMode = this.lastTurnMemory.delayMode;
    for (const id of valid) {
      const savedAim = this.lastTurnMemory.aims[id];
      const c = this.companions.get(id);
      if (c && savedAim) {
        c.targetId = savedAim.targetId;
        c.arcValue = savedAim.arcValue;
        c.powerValue = savedAim.powerValue;
      }
    }
    this.launch();
  }

  public yoloLaunch(): void {
    if (this.phase !== 'player_setup' || this.skippingPlayerTurn) return;
    const available: CompanionId[] = [];
    for (const id of ['stinky', 'pinky', 'livliv'] as const) {
      const c = this.companions.get(id);
      if (!c || c.sittingOut) continue;
      if (id === 'livliv' && !this.isLivLivSelectable()) continue;
      available.push(id);
    }
    if (available.length === 0) return;

    const plan = buildYoloPlan(available, this.buildTargetsList());
    this.launchQueue = plan.queue;
    this.delayMode = plan.delayMode;
    for (const id of plan.queue) {
      const c = this.companions.get(id);
      if (c) {
        const yolo = buildDiningYoloAim(this.smokeScreenTurns, this.mrsHassX);
        c.powerValue = aimXToPower(yolo.aimX);
        c.arcValue = aimZToArc(yolo.aimZ);
        c.targetId = null;
      }
    }
    this.launch();
  }

  public resetRoom(): void {
    this.buildArena();
    this.publishSnapshot();
  }

  public restartBattle(): void {
    this.buildArena();
    this.publishSnapshot();
  }

  public nextLevel(): void {
    if (this.phase !== 'victory') {
      return;
    }
    // Completing Level 4 loops joyfully back to Level 5 (Bedroom) with all upgrades preserved!
    this.levelNumber += 1;
    this.persistProgress();
    const nextPreset = getLevelDefaultPreset(this.levelNumber);
    this.bridge.requestPresetSwitch(nextPreset, this.levelNumber);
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
      this.buildArena();
      this.publishSnapshot();
      return;
    }
    this.bridge.requestPresetSwitch(presetId, this.levelNumber);
  }

  public setFanState(_state: FanState): void {
    // No ceiling fan in Level 4 Dining Room
  }

  public useConsumable(id: ConsumableItemId): void {
    if (this.phase !== 'player_setup' || (this.consumables[id] ?? 0) <= 0) {
      return;
    }
    const meta = CONSUMABLE_BY_ID[id];
    if (id === 'pinky_bff') {
      this.spawnFloatingText(this.giraffePos, 'No minions in Dining Room!', '#fbbf24', 18);
      return;
    }

    this.consumables = {
      ...this.consumables,
      [id]: Math.max(0, (this.consumables[id] ?? 0) - 1),
    };
    this.persistProgress();
    this.sfx.playPowerUp();

    if (id === 'cozy_shield') {
      this.activeModifiers.cozyShieldActive = true;
    } else if (id === 'double_damage') {
      this.activeModifiers.doubleDamageActive = true;
    } else if (id === 'weak_enemies') {
      this.activeModifiers.enemiesWeakenedActive = true;
    } else if (id === 'freeze_enemies') {
      this.mrsHassStunnedTurns += 1;
      this.mrsHassDucking = false;
      this.spawnFloatingText(
        { x: this.mrsHassX, y: 190, z: MRS_HASS_Z },
        '❄️ FROZEN!',
        '#38bdf8',
        26,
      );
    } else if (id === 'revive_kit') {
      let revived = false;
      for (const c of this.companions.values()) {
        if (c.sittingOut) {
          c.sittingOut = false;
          c.hp = Math.round(c.maxHp * this.tuning.powerUpReviveHpRatio);
          c.sprite.setAlpha(1);
          c.statusTag.setText('');
          this.updateHpBarVisual(c.hpBar, c.hp, c.maxHp);
          revived = true;
          break;
        }
      }
      if (!revived) {
        this.giraffeHp = Math.min(this.giraffeMaxHp, this.giraffeHp + 30);
        if (this.giraffeHpBar) {
          this.updateHpBarVisual(this.giraffeHpBar, this.giraffeHp, this.giraffeMaxHp);
        }
      }
    } else if (id === 'stinky_brick_boom') {
      this.mrsHassDucking = false;
      this.damageMrsHass(42, '🧱 Stinky Block Blast!');
      this.spawnBurstRing3D({ x: this.mrsHassX, y: 140, z: MRS_HASS_Z }, 0xef4444);
    }

    this.pushLog(`${meta.icon} Used ${meta.name}!`);
    this.cancelPlayerTurnAutoSkipIfActionable();
    this.publishSnapshot();
  }

  public fillLivLivDiaper(): void {
    this.livLivDiaperCharge = this.tuning.livLivDiaperChargeTurns;
    this.pushLog('💩 Sandbox: Liv Liv Diaper ready!');
    this.cancelPlayerTurnAutoSkipIfActionable();
    this.publishSnapshot();
  }

  public fillLivLivBlowout(): void {
    this.livLivBlowoutCharge = this.tuning.livLivBlowoutChargeTurns;
    this.pushLog('💥 Sandbox: Liv Liv BLOWOUT ready!');
    this.cancelPlayerTurnAutoSkipIfActionable();
    this.publishSnapshot();
  }

  public grantTestInventory(): void {
    this.consumables = {
      ...this.consumables,
      cozy_shield: (this.consumables.cozy_shield ?? 0) + 1,
      double_damage: (this.consumables.double_damage ?? 0) + 1,
      revive_kit: (this.consumables.revive_kit ?? 0) + 1,
      freeze_enemies: (this.consumables.freeze_enemies ?? 0) + 1,
      weak_enemies: (this.consumables.weak_enemies ?? 0) + 1,
      stinky_brick_boom: (this.consumables.stinky_brick_boom ?? 0) + 1,
    };
    this.persistProgress();
    this.publishSnapshot();
  }

  public resetProgress(): void {
    this.levelNumber = 1;
    this.upgrades = createInitialUpgrades();
    this.consumables = createStarterConsumables();
    this.activeModifiers = createEmptyTurnModifiers();
    clearSavedProgress();
    this.bridge.requestPresetSwitch('classic_bedroom', 1);
  }

  public updateTuning(patch: Partial<GameTuningConfig>): void {
    this.tuning = {
      ...this.tuning,
      ...patch,
      stinky: patch.stinky
        ? { ...this.tuning.stinky, ...patch.stinky }
        : this.tuning.stinky,
      pinky: patch.pinky
        ? { ...this.tuning.pinky, ...patch.pinky }
        : this.tuning.pinky,
      livliv: patch.livliv
        ? { ...this.tuning.livliv, ...patch.livliv }
        : this.tuning.livliv,
      materials: patch.materials
        ? { ...this.tuning.materials, ...patch.materials }
        : this.tuning.materials,
    };
    this.bridge.syncTuningFromScene(this.tuning);
    this.publishSnapshot();
  }

  private publishSnapshot(): void {
    const livLivReady = this.isLivLivDiaperReady();
    const livLivBlowoutReady = this.isLivLivBlowoutReady();
    const livLivMode: LivLivAttackMode = resolveLivLivAttackMode(
      livLivReady,
      livLivBlowoutReady,
    );

    const companionSnapshots: CompanionSnapshot[] = (
      ['stinky', 'pinky', 'livliv'] as const
    ).map((id) => {
      const c = this.companions.get(id);
      const cfg = this.getCompanionConfig(id);
      const isLivLiv = id === 'livliv';
      return {
        id,
        name: cfg.name,
        icon: cfg.icon,
        cssColor: cfg.cssColor,
        hp: c?.hp ?? cfg.maxHp,
        maxHp: c?.maxHp ?? cfg.maxHp,
        unlocked: true,
        isArtillery: isLivLiv,
        diaperCharge: isLivLiv ? this.livLivDiaperCharge : undefined,
        diaperMaxCharge: isLivLiv ? this.tuning.livLivDiaperChargeTurns : undefined,
        diaperReady: isLivLiv ? livLivReady : undefined,
        blowoutUnlocked: isLivLiv ? true : undefined,
        blowoutCharge: isLivLiv ? this.livLivBlowoutCharge : undefined,
        blowoutMaxCharge: isLivLiv ? this.tuning.livLivBlowoutChargeTurns : undefined,
        blowoutReady: isLivLiv ? livLivBlowoutReady : undefined,
        selectedAttackMode: isLivLiv ? livLivMode : undefined,
        sittingOut: c?.sittingOut ?? false,
        poisonTurnsLeft: c?.poisonTurnsLeft ?? 0,
        activeOnField: c?.activeOnField ?? false,
        hoppingBack: c?.hoppingBack ?? false,
        queuedIndex: this.launchQueue.indexOf(id),
        targetId: c?.targetId ?? null,
        arcValue: c?.arcValue ?? DEFAULT_ARC_VALUE,
        powerValue: c?.powerValue ?? DEFAULT_POWER_VALUE,
      };
    });

    const activeAimId = this.getEffectiveAimCompanionId();
    const activeComp = activeAimId ? this.companions.get(activeAimId) : null;
    const canRepeat =
      this.phase === 'player_setup' &&
      this.lastTurnMemory !== null &&
      this.lastTurnMemory.queue.some((id) => {
        const c = this.companions.get(id);
        if (!c || c.sittingOut) return false;
        if (id === 'livliv' && !this.isLivLivSelectable()) return false;
        return true;
      });

    const snapshot: GameSnapshot = {
      phase: this.phase,
      planningStep: this.planningStep,
      turnNumber: this.turnNumber,
      statusBanner: this.statusBanner,
      statusIcon: this.statusIcon,
      giraffeHp: this.giraffeHp,
      giraffeMaxHp: this.giraffeMaxHp,
      bossId: 'mrs_hass',
      bossName: 'Mrs. Hass',
      roomTheme: 'dining_room',
      worldWidth: WORLD_WIDTH,
      giraffeBlind: false,
      livLivBlind: false,
      isThirdPerson: true,
      mrsHassDucking: this.mrsHassDucking,
      smokeScreenTurns: this.smokeScreenTurns,
      ceciliaRescued: this.ceciliaRescued,
      drClawHp: this.mrsHassHp,
      drClawMaxHp: this.mrsHassMaxHp,
      drClawStunnedTurns: this.mrsHassStunnedTurns,
      kittenCount: 0,
      enemyKittenCount: 0,
      bffKittenCount: 0,
      companions: companionSnapshots,
      launchQueue: [...this.launchQueue],
      activeAimCompanion: activeAimId,
      delayMode: this.delayMode,
      aimControlMode: this.tuning.aimControlMode,
      arcValue: activeComp?.arcValue ?? DEFAULT_ARC_VALUE,
      powerValue: activeComp?.powerValue ?? DEFAULT_POWER_VALUE,
      selectedTargetId: activeComp?.targetId ?? 'dr_claw',
      targets: this.buildTargetsList(),
      canLaunch:
        this.phase === 'player_setup' &&
        !this.skippingPlayerTurn &&
        this.launchQueue.length > 0,
      skippingPlayerTurn: this.skippingPlayerTurn,
      skipPlayerTurnMessage: this.skippingPlayerTurn
        ? 'Liv Liv is still charging! Skipping your turn...'
        : undefined,
      waitingManualSecondLaunch: this.waitingManualSecondLaunch,
      manualSecondCompanionId: this.waitingManualSecondLaunch
        ? (this.pendingLaunches[0] ?? null)
        : null,
      canRepeatLastTurn: canRepeat,
      superStinkTimeLeft: Number(this.superStinkTimeLeft.toFixed(1)),
      fanState: 'off',
      inventory: (() => {
        const st = computePersistentStatMultipliers(
          this.upgrades,
          this.tuning.wideRoomSpeedBoostMultiplier,
        );
        return {
          levelNumber: this.levelNumber,
          upgrades: { ...this.upgrades },
          consumables: { ...this.consumables },
          activeModifiers: { ...this.activeModifiers },
          totalConsumables: countTotalConsumables(this.consumables),
          damageBonusPct: Math.round((st.damageMultiplier - 1) * 100),
          velocityBonusPct: Math.round((st.velocityMultiplier - 1) * 100),
          maxHpBonus: st.maxHpBonus,
          superLaunchUnlocked: Boolean(this.upgrades.superLaunchUnlocked),
        };
      })(),
      activeBodyCount: this.world.getAllBodies().length,
      fps: Math.round(this.game?.loop?.actualFps ?? 60),
      roomPreset: 'dining_room',
      eventLog: [...this.eventLog],
    };

    this.bridge.publishSnapshot(snapshot);
  }
}
