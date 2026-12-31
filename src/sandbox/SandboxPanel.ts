import { Pane } from 'tweakpane';
import { createDefaultTuningConfig } from '../config/defaults.ts';
import type {
  AimControlMode,
  FanState,
  GameCommandBridge,
  GameSnapshot,
  GameTuningConfig,
  PowerUpCollectMode,
  RoomPresetId,
} from '../types/game.ts';

interface TweakpaneChangeEvent<T> {
  readonly value: T;
  readonly last: boolean;
}

interface TweakpaneBinding<T> {
  on(eventName: 'change', handler: (ev: TweakpaneChangeEvent<T>) => void): this;
}

interface TweakpaneButton {
  on(eventName: 'click', handler: () => void): this;
}

interface TweakpaneBindingParams<T> {
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: Record<string, T>;
  readonly?: boolean;
}

interface TweakpaneFolder {
  addBinding<O extends object, K extends keyof O>(
    object: O,
    key: K,
    params?: TweakpaneBindingParams<O[K]>,
  ): TweakpaneBinding<O[K]>;
  addButton(params: { title: string; label?: string }): TweakpaneButton;
  addFolder(params: { title: string; expanded?: boolean }): TweakpaneFolder;
  refresh(): void;
}

interface TweakpaneRoot extends TweakpaneFolder {
  dispose(): void;
}

interface SandboxBindingsState {
  roomPreset: RoomPresetId;
  aimControlMode: AimControlMode;
  powerUpCollectMode: PowerUpCollectMode;
  autoLaunchDelaySec: number;

  fanState: FanState;
  fanSlowMultiplier: number;
  fanFastMultiplier: number;
  randomizeRoomLayout: boolean;

  gravityY: number;

  stinkyMaxLaunchSpeedPx: number;
  stinkyBaseDamage: number;
  stinkyScatterForceMultiplier: number;
  stinkyStaticRestitution: number;

  pinkyMaxLaunchSpeedPx: number;
  pinkyBaseDamage: number;
  pinkyScatterForceMultiplier: number;
  pinkyRestitution: number;
  pinkyBounceDecayFractionOfMax: number;

  livLivDiaperChargeTurns: number;
  livLivMaxLaunchSpeedPx: number;
  livLivBaseDamage: number;
  livLivDiaperBlastRadiusPx: number;
  livLivDiaperBlastForce: number;
  livLivDiaperShrapnelCount: number;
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

  wideRoomSpeedBoostMultiplier: number;
  pinkOogiMaxHp: number;
  pinkOogiPincushionPoisonTurns: number;
  pinkOogiEyeWaveSpeedPx: number;
  pinkOogiBellyFlopMinBalls: number;
  pinkOogiBellyFlopLaunchSpeedPx: number;
  pinkOogiBellyFlopDamageMultiplier: number;
  hairyBallRollDistanceFraction: number;
  hairyBallDamage: number;
  blueLizardCrawlDistanceFraction: number;
  blueLizardDropDamage: number;

  mrsHassMaxHp: number;
  mrsHassBurpDamage: number;
  mrsHassBraDamage: number;
  mrsHassSmokeTurns: number;
  mrsHassLitterClumpDamage: number;
  mrsHassDuckChance: number;

  superStinkDurationSec: number;
  superStinkSpeedPx: number;
  superStinkDamagePerHit: number;
  lampShockRadiusPx: number;
  lampShockDamage: number;
  lampShockStunTurns: number;

  rubberBounceDecayFractionOfMax: number;
  breakableShatterSpeedThreshold: number;
  maxActiveShrapnel: number;

  drClawHairballSpeedPx: number;
  drClawHairballDamage: number;
  kittenSpawnPerTurn: number;
  kittenHopDistanceFraction: number;
  kittenSwipeDamage: number;
  companionReturnSpeedPx: number;
  companionReturnArcHeightPx: number;
  kittenKickSpeedPx: number;
  kittenKickAngleDeg: number;
  kittenKickSpinDegPerSec: number;

  litterPoisonTurns: number;
  litterPoisonVelocityMultiplier: number;
  litterPoisonDamageMultiplier: number;
  litterBitCount: number;
  litterBitDamage: number;
  litterBitEnemyHeal: number;
}

function buildBindingsState(
  tuning: GameTuningConfig,
  fanState: FanState,
): SandboxBindingsState {
  return {
    roomPreset: tuning.roomPreset,
    aimControlMode: tuning.aimControlMode,
    powerUpCollectMode: tuning.powerUpCollectMode,
    autoLaunchDelaySec: tuning.autoLaunchDelaySec,

    fanState,
    fanSlowMultiplier: tuning.fanSlowMultiplier,
    fanFastMultiplier: tuning.fanFastMultiplier,
    randomizeRoomLayout: tuning.randomizeRoomLayout,

    gravityY: tuning.gravityY,

    stinkyMaxLaunchSpeedPx: tuning.stinky.maxLaunchSpeedPx,
    stinkyBaseDamage: tuning.stinky.baseDamage,
    stinkyScatterForceMultiplier: tuning.stinky.scatterForceMultiplier,
    stinkyStaticRestitution: tuning.stinky.staticRestitution,

    pinkyMaxLaunchSpeedPx: tuning.pinky.maxLaunchSpeedPx,
    pinkyBaseDamage: tuning.pinky.baseDamage,
    pinkyScatterForceMultiplier: tuning.pinky.scatterForceMultiplier,
    pinkyRestitution: tuning.pinky.restitution,
    pinkyBounceDecayFractionOfMax: tuning.pinky.bounceDecayFractionOfMax,

    livLivDiaperChargeTurns: tuning.livLivDiaperChargeTurns,
    livLivMaxLaunchSpeedPx: tuning.livliv.maxLaunchSpeedPx,
    livLivBaseDamage: tuning.livliv.baseDamage,
    livLivDiaperBlastRadiusPx: tuning.livLivDiaperBlastRadiusPx,
    livLivDiaperBlastForce: tuning.livLivDiaperBlastForce,
    livLivDiaperShrapnelCount: tuning.livLivDiaperShrapnelCount,
    livLivBlowoutChargeTurns: tuning.livLivBlowoutChargeTurns,
    livLivBlowoutDamageMultiplier: tuning.livLivBlowoutDamageMultiplier,
    livLivBlowoutSpeedPx: tuning.livLivBlowoutSpeedPx,
    livLivBlowoutFriendlyFireDamage: tuning.livLivBlowoutFriendlyFireDamage,

    odieMaxHp: tuning.odieMaxHp,
    odieSonicBarkSpeedPx: tuning.odieSonicBarkSpeedPx,
    odieSonicBarkDamage: tuning.odieSonicBarkDamage,
    odieSonicBarkKnockbackPx: tuning.odieSonicBarkKnockbackPx,
    odieShakeRadiusPx: tuning.odieShakeRadiusPx,
    odieShakeDamagePerHit: tuning.odieShakeDamagePerHit,

    wideRoomSpeedBoostMultiplier: tuning.wideRoomSpeedBoostMultiplier,
    pinkOogiMaxHp: tuning.pinkOogiMaxHp,
    pinkOogiPincushionPoisonTurns: tuning.pinkOogiPincushionPoisonTurns,
    pinkOogiEyeWaveSpeedPx: tuning.pinkOogiEyeWaveSpeedPx,
    pinkOogiBellyFlopMinBalls: tuning.pinkOogiBellyFlopMinBalls,
    pinkOogiBellyFlopLaunchSpeedPx: tuning.pinkOogiBellyFlopLaunchSpeedPx,
    pinkOogiBellyFlopDamageMultiplier: tuning.pinkOogiBellyFlopDamageMultiplier,
    hairyBallRollDistanceFraction: tuning.hairyBallRollDistanceFraction,
    hairyBallDamage: tuning.hairyBallDamage,
    blueLizardCrawlDistanceFraction: tuning.blueLizardCrawlDistanceFraction,
    blueLizardDropDamage: tuning.blueLizardDropDamage,

    mrsHassMaxHp: tuning.mrsHassMaxHp,
    mrsHassBurpDamage: tuning.mrsHassBurpDamage,
    mrsHassBraDamage: tuning.mrsHassBraDamage,
    mrsHassSmokeTurns: tuning.mrsHassSmokeTurns,
    mrsHassLitterClumpDamage: tuning.mrsHassLitterClumpDamage,
    mrsHassDuckChance: tuning.mrsHassDuckChance,

    superStinkDurationSec: tuning.superStinkDurationSec,
    superStinkSpeedPx: tuning.superStinkSpeedPx,
    superStinkDamagePerHit: tuning.superStinkDamagePerHit,
    lampShockRadiusPx: tuning.lampShockRadiusPx,
    lampShockDamage: tuning.lampShockDamage,
    lampShockStunTurns: tuning.lampShockStunTurns,

    rubberBounceDecayFractionOfMax: tuning.materials.rubber.bounceDecayFractionOfMax,
    breakableShatterSpeedThreshold: tuning.materials.breakable.shatterSpeedThreshold,
    maxActiveShrapnel: tuning.maxActiveShrapnel,

    drClawHairballSpeedPx: tuning.drClawHairballSpeedPx,
    drClawHairballDamage: tuning.drClawHairballDamage,
    kittenSpawnPerTurn: tuning.kittenSpawnPerTurn,
    kittenHopDistanceFraction: tuning.kittenHopDistanceFraction,
    kittenSwipeDamage: tuning.kittenSwipeDamage,
    companionReturnSpeedPx: tuning.companionReturnSpeedPx,
    companionReturnArcHeightPx: tuning.companionReturnArcHeightPx,
    kittenKickSpeedPx: tuning.kittenKickSpeedPx,
    kittenKickAngleDeg: tuning.kittenKickAngleDeg,
    kittenKickSpinDegPerSec: tuning.kittenKickSpinDegPerSec,

    litterPoisonTurns: tuning.litterPoisonTurns,
    litterPoisonVelocityMultiplier: tuning.litterPoisonVelocityMultiplier,
    litterPoisonDamageMultiplier: tuning.litterPoisonDamageMultiplier,
    litterBitCount: tuning.litterBitCount,
    litterBitDamage: tuning.litterBitDamage,
    litterBitEnemyHeal: tuning.litterBitEnemyHeal,
  };
}

interface SandboxDebugState {
  turn: string;
  fps: string;
  objects: string;
  hp: string;
  fan: string;
}

function formatMultiplier(mult: number): string {
  return Number.isInteger(mult) ? String(mult) : Number(mult.toFixed(2)).toString();
}

function formatFanDebugLabel(
  fanState: FanState,
  tuning: GameTuningConfig,
): string {
  if (fanState === 'slow') {
    return `SLOW (${formatMultiplier(tuning.fanSlowMultiplier)}x)`;
  }
  if (fanState === 'fast') {
    return `FAST (${formatMultiplier(tuning.fanFastMultiplier)}x)`;
  }
  return 'OFF';
}

function formatDebugState(
  snapshot: GameSnapshot,
  tuning: GameTuningConfig,
): SandboxDebugState {
  const giraffeHp = Math.max(0, Math.round(snapshot.giraffeHp));
  const bossHp = Math.max(0, Math.round(snapshot.drClawHp));
  const bossIcon =
    snapshot.bossId === 'mrs_hass'
      ? '👵'
      : snapshot.bossId === 'pink_oogi'
        ? '🎀'
        : snapshot.bossId === 'odie'
          ? '🐶'
          : '😼';
  return {
    turn: `Turn ${snapshot.turnNumber} · ${snapshot.phase}`,
    fps: `${Math.round(snapshot.fps)} FPS`,
    objects: `${snapshot.activeBodyCount} bodies · ${snapshot.kittenCount} kittens`,
    hp: `🦒 ${giraffeHp} | ${bossIcon} ${bossHp}`,
    fan: formatFanDebugLabel(snapshot.fanState, tuning),
  };
}

export class SandboxPanel {
  private readonly container: HTMLElement;
  private readonly bridge: GameCommandBridge;
  private readonly onReplayCutscene?: () => void;
  private readonly onToggleMusicMute?: (muted: boolean) => void;
  private readonly onShowSplash?: () => void;
  private readonly onShowCredits?: () => void;
  private readonly onReplayTutorial?: () => boolean;
  private readonly onResetTutorials?: () => void;
  private musicMuted = false;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly drawer: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly pane: TweakpaneRoot;
  private readonly state: SandboxBindingsState;
  private readonly debugState: SandboxDebugState;
  private debugFolder: TweakpaneFolder | null = null;

  private isExpanded = false;
  private isSyncing = false;
  private toastTimerId: number | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    container: HTMLElement,
    bridge: GameCommandBridge,
    onReplayCutscene?: () => void,
    onToggleMusicMute?: (muted: boolean) => void,
    onShowSplash?: () => void,
    onShowCredits?: () => void,
    onReplayTutorial?: () => boolean,
    onResetTutorials?: () => void,
  ) {
    this.container = container;
    this.bridge = bridge;
    this.onReplayCutscene = onReplayCutscene;
    this.onToggleMusicMute = onToggleMusicMute;
    this.onShowSplash = onShowSplash;
    this.onShowCredits = onShowCredits;
    this.onReplayTutorial = onReplayTutorial;
    this.onResetTutorials = onResetTutorials;
    const initialTuning = bridge.getTuning();
    const initialSnapshot = bridge.getSnapshot();
    this.state = buildBindingsState(initialTuning, initialSnapshot.fanState);
    this.debugState = formatDebugState(initialSnapshot, initialTuning);

    this.container.innerHTML = '';

    // Accessible toggle button (always starts collapsed to keep screen calm for a child)
    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'sandbox-toggle-btn';
    this.toggleBtn.setAttribute('aria-expanded', 'false');
    this.toggleBtn.setAttribute('aria-controls', 'sandbox-drawer');

    const iconSpan = document.createElement('span');
    iconSpan.className = 'hud-btn-icon';
    iconSpan.setAttribute('aria-hidden', 'true');
    iconSpan.textContent = '⚙️';
    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'Physics Sandbox';
    this.toggleBtn.append(iconSpan, labelSpan);
    this.toggleBtn.addEventListener('click', this.handleToggle);

    this.drawer = document.createElement('div');
    this.drawer.id = 'sandbox-drawer';
    this.drawer.className = 'sandbox-drawer';
    this.drawer.hidden = true;

    const paneHost = document.createElement('div');
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'sandbox-toast';
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.toastEl.hidden = true;

    this.drawer.append(paneHost, this.toastEl);
    this.container.append(this.toggleBtn, this.drawer);

    this.pane = new Pane({
      container: paneHost,
      title: '⚙️ Sandbox Tuner',
    }) as unknown as TweakpaneRoot;

    this.buildFolders();

    this.unsubscribe = this.bridge.subscribe((snapshot) => {
      Object.assign(
        this.debugState,
        formatDebugState(snapshot, this.bridge.getTuning()),
      );
      if (this.isExpanded && this.debugFolder) {
        this.debugFolder.refresh();
      }
      if (
        this.state.roomPreset !== snapshot.roomPreset ||
        this.state.fanState !== snapshot.fanState
      ) {
        this.isSyncing = true;
        this.state.roomPreset = snapshot.roomPreset;
        this.state.fanState = snapshot.fanState;
        this.pane.refresh();
        this.isSyncing = false;
      }
    });
  }

  private readonly handleToggle = (): void => {
    this.isExpanded = !this.isExpanded;
    this.drawer.hidden = !this.isExpanded;
    this.toggleBtn.setAttribute('aria-expanded', String(this.isExpanded));
    if (this.isExpanded) {
      const snap = this.bridge.getSnapshot();
      Object.assign(this.debugState, formatDebugState(snap, this.bridge.getTuning()));
      if (this.state.fanState !== snap.fanState || this.state.roomPreset !== snap.roomPreset) {
        this.isSyncing = true;
        this.state.fanState = snap.fanState;
        this.state.roomPreset = snap.roomPreset;
        this.pane.refresh();
        this.isSyncing = false;
      } else if (this.debugFolder) {
        this.debugFolder.refresh();
      }
    } else {
      // Return keyboard focus cleanly to gameplay so Space/Return never re-opens the drawer
      this.toggleBtn.blur();
    }
  };

  private buildFolders(): void {
    // 0. Live Debug Stats (read-only monitors, refreshed only while expanded)
    const debugFolder = this.pane.addFolder({
      title: 'Live Debug Stats',
      expanded: true,
    });
    debugFolder.addBinding(this.debugState, 'turn', {
      label: 'Turn',
      readonly: true,
    });
    debugFolder.addBinding(this.debugState, 'fps', {
      label: 'FPS',
      readonly: true,
    });
    debugFolder.addBinding(this.debugState, 'objects', {
      label: 'Objects',
      readonly: true,
    });
    debugFolder.addBinding(this.debugState, 'hp', {
      label: 'HP',
      readonly: true,
    });
    debugFolder.addBinding(this.debugState, 'fan', {
      label: 'Fan',
      readonly: true,
    });
    this.debugFolder = debugFolder;

    // 1. Room & Quick Actions
    const roomFolder = this.pane.addFolder({
      title: 'Room & Quick Actions',
      expanded: true,
    });

    roomFolder
      .addBinding(this.state, 'roomPreset', {
        label: 'Room Preset',
        options: {
          'Classic Bedroom': 'classic_bedroom',
          'Kitchen (Odie + Liv Liv)': 'kitchen',
          'Family Room (Pink Oogi — 2× Wide)': 'family_room',
          'Dining Room (Mrs. Hass — 3rd Person 2.5D)': 'dining_room',
          'Super Stink Arena': 'super_stink_arena',
          'Chaos Stress (50+)': 'chaos_stress_test',
        },
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.applyPreset(ev.value as RoomPresetId);
      });

    roomFolder.addButton({ title: '🔄 Reset Room' }).on('click', () => {
      this.bridge.resetRoom();
    });

    roomFolder.addButton({ title: '🏁 Restart Battle' }).on('click', () => {
      this.bridge.restartBattle();
    });

    if (this.onReplayCutscene) {
      roomFolder.addButton({ title: '📖 Replay Story Cutscene' }).on('click', () => {
        this.onReplayCutscene?.();
      });
    }

    if (this.onReplayTutorial) {
      roomFolder.addButton({ title: '🎓 Replay Stage Tutorial' }).on('click', () => {
        const opened = this.onReplayTutorial?.();
        if (opened) {
          if (this.isExpanded) {
            this.handleToggle();
          }
        } else {
          this.showToast('ℹ️ No stage tutorial on Level 4!');
        }
      });
    }

    if (this.onResetTutorials) {
      roomFolder.addButton({ title: '🔄 Reset Tutorials' }).on('click', () => {
        this.onResetTutorials?.();
        this.showToast('🔄 Tutorials reset for Stages 1–3!');
      });
    }

    if (this.onToggleMusicMute) {
      roomFolder.addButton({ title: '🎵 Toggle Music On/Off' }).on('click', () => {
        this.musicMuted = !this.musicMuted;
        this.onToggleMusicMute?.(this.musicMuted);
        this.showToast(this.musicMuted ? '🔇 Music muted' : '🔊 Music playing!');
      });
    }

    if (this.onShowSplash) {
      roomFolder.addButton({ title: '🖼️ Show Title Screen' }).on('click', () => {
        this.onShowSplash?.();
      });
    }

    if (this.onShowCredits) {
      roomFolder.addButton({ title: '🎬 View Credits Screen' }).on('click', () => {
        this.onShowCredits?.();
      });
    }

    roomFolder.addButton({ title: '🎁 Grant Test Power-Ups' }).on('click', () => {
      this.bridge.grantTestInventory();
      this.showToast('🎁 Added upgrades & backpack items!');
    });

    roomFolder.addButton({ title: '🗑️ Reset Progress' }).on('click', () => {
      this.bridge.resetProgress();
      this.onResetTutorials?.();
      this.showToast('🗑️ Reset to Level 1 defaults!');
    });

    roomFolder
      .addBinding(this.state, 'aimControlMode', {
        label: 'Aim Controls',
        options: {
          'Arc + Power': 'both',
          'Arc Only': 'arc',
          'Power Only': 'strength',
        },
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ aimControlMode: ev.value as AimControlMode });
      });

    roomFolder
      .addBinding(this.state, 'powerUpCollectMode', {
        label: 'Power-Up Pickup',
        options: {
          'Auto Collect': 'auto',
          'Touch / Contact': 'contact',
        },
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({
          powerUpCollectMode: ev.value as PowerUpCollectMode,
        });
      });

    roomFolder
      .addBinding(this.state, 'autoLaunchDelaySec', {
        label: 'Auto Delay (s)',
        min: 0.2,
        max: 3.0,
        step: 0.1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ autoLaunchDelaySec: ev.value });
      });

    // 1b. Ceiling Fan & Room 🌀
    const fanRoomFolder = this.pane.addFolder({
      title: 'Ceiling Fan & Room 🌀',
      expanded: true,
    });

    fanRoomFolder
      .addBinding(this.state, 'fanState', {
        label: 'Fan State',
        options: {
          Off: 'off',
          'On - Slow (2x)': 'slow',
          'On - Fast (5x)': 'fast',
        },
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.setFanState(ev.value as FanState);
      });

    fanRoomFolder
      .addBinding(this.state, 'fanSlowMultiplier', {
        label: 'Slow Mult',
        min: 1.2,
        max: 4.0,
        step: 0.25,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ fanSlowMultiplier: ev.value });
        this.refreshDebugStatsIfExpanded();
      });

    fanRoomFolder
      .addBinding(this.state, 'fanFastMultiplier', {
        label: 'Fast Mult',
        min: 2.0,
        max: 8.0,
        step: 0.25,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ fanFastMultiplier: ev.value });
        this.refreshDebugStatsIfExpanded();
      });

    fanRoomFolder
      .addBinding(this.state, 'randomizeRoomLayout', {
        label: 'Randomize Room',
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ randomizeRoomLayout: ev.value });
      });

    fanRoomFolder.addButton({ title: '🎲 New Random Room' }).on('click', () => {
      this.bridge.resetRoom();
    });

    // 2. World Physics
    const worldFolder = this.pane.addFolder({
      title: 'World Physics',
      expanded: false,
    });

    worldFolder
      .addBinding(this.state, 'gravityY', {
        label: 'gravityY',
        min: -25,
        max: -4,
        step: 0.5,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ gravityY: ev.value });
      });

    // 3. Stinky 🐊
    const stinkyFolder = this.pane.addFolder({
      title: 'Stinky 🐊',
      expanded: false,
    });

    const patchStinky = (patch: Partial<GameTuningConfig['stinky']>): void => {
      if (this.isSyncing) return;
      const current = this.bridge.getTuning().stinky;
      this.bridge.updateTuning({
        stinky: { ...current, ...patch },
      });
    };

    stinkyFolder
      .addBinding(this.state, 'stinkyMaxLaunchSpeedPx', {
        label: 'Launch Speed',
        min: 400,
        max: 2000,
        step: 20,
      })
      .on('change', (ev) => patchStinky({ maxLaunchSpeedPx: ev.value }));

    stinkyFolder
      .addBinding(this.state, 'stinkyBaseDamage', {
        label: 'Base Damage',
        min: 1,
        max: 60,
        step: 1,
      })
      .on('change', (ev) => patchStinky({ baseDamage: ev.value }));

    stinkyFolder
      .addBinding(this.state, 'stinkyScatterForceMultiplier', {
        label: 'Scatter Force',
        min: 0.1,
        max: 3.0,
        step: 0.05,
      })
      .on('change', (ev) => patchStinky({ scatterForceMultiplier: ev.value }));

    stinkyFolder
      .addBinding(this.state, 'stinkyStaticRestitution', {
        label: 'Wall Bounce',
        min: 0,
        max: 1.0,
        step: 0.02,
      })
      .on('change', (ev) => patchStinky({ staticRestitution: ev.value }));

    // 4. Pinky 🐷
    const pinkyFolder = this.pane.addFolder({
      title: 'Pinky 🐷',
      expanded: false,
    });

    const patchPinky = (patch: Partial<GameTuningConfig['pinky']>): void => {
      if (this.isSyncing) return;
      const current = this.bridge.getTuning().pinky;
      this.bridge.updateTuning({
        pinky: { ...current, ...patch },
      });
    };

    pinkyFolder
      .addBinding(this.state, 'pinkyMaxLaunchSpeedPx', {
        label: 'Launch Speed',
        min: 400,
        max: 2000,
        step: 20,
      })
      .on('change', (ev) => patchPinky({ maxLaunchSpeedPx: ev.value }));

    pinkyFolder
      .addBinding(this.state, 'pinkyBaseDamage', {
        label: 'Base Damage',
        min: 1,
        max: 60,
        step: 1,
      })
      .on('change', (ev) => patchPinky({ baseDamage: ev.value }));

    pinkyFolder
      .addBinding(this.state, 'pinkyScatterForceMultiplier', {
        label: 'Scatter Force',
        min: 0.1,
        max: 3.5,
        step: 0.05,
      })
      .on('change', (ev) => patchPinky({ scatterForceMultiplier: ev.value }));

    pinkyFolder
      .addBinding(this.state, 'pinkyRestitution', {
        label: 'Restitution',
        min: 0.1,
        max: 1.0,
        step: 0.02,
      })
      .on('change', (ev) =>
        patchPinky({ restitution: ev.value, staticRestitution: ev.value }),
      );

    pinkyFolder
      .addBinding(this.state, 'pinkyBounceDecayFractionOfMax', {
        label: 'Bounce Decay',
        min: 0.05,
        max: 0.4,
        step: 0.01,
      })
      .on('change', (ev) => patchPinky({ bounceDecayFractionOfMax: ev.value }));

    // 4b. Liv Liv (Artillery) 👶
    const livLivFolder = this.pane.addFolder({
      title: 'Liv Liv (Artillery) 👶',
      expanded: false,
    });

    const patchLivLiv = (patch: Partial<GameTuningConfig['livliv']>): void => {
      if (this.isSyncing) return;
      const current = this.bridge.getTuning().livliv;
      this.bridge.updateTuning({
        livliv: { ...current, ...patch },
      });
    };

    livLivFolder
      .addBinding(this.state, 'livLivDiaperChargeTurns', {
        label: 'Diaper Charge Turns',
        min: 1,
        max: 5,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivDiaperChargeTurns: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivMaxLaunchSpeedPx', {
        label: 'Diaper Velocity',
        min: 900,
        max: 1700,
        step: 20,
      })
      .on('change', (ev) => patchLivLiv({ maxLaunchSpeedPx: ev.value }));

    livLivFolder
      .addBinding(this.state, 'livLivBaseDamage', {
        label: 'Diaper Damage',
        min: 10,
        max: 60,
        step: 2,
      })
      .on('change', (ev) => patchLivLiv({ baseDamage: ev.value }));

    livLivFolder
      .addBinding(this.state, 'livLivDiaperBlastRadiusPx', {
        label: 'Blast Radius',
        min: 100,
        max: 360,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivDiaperBlastRadiusPx: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivDiaperBlastForce', {
        label: 'Blast Force',
        min: 300,
        max: 1300,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivDiaperBlastForce: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivDiaperShrapnelCount', {
        label: 'Shrapnel Count',
        min: 4,
        max: 20,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivDiaperShrapnelCount: ev.value });
      });

    livLivFolder.addButton({ title: '💨 Fill Liv Liv Diaper' }).on('click', () => {
      this.bridge.fillLivLivDiaper();
      this.showToast('💨 Liv Liv diaper is FULL!');
    });

    livLivFolder
      .addBinding(this.state, 'livLivBlowoutChargeTurns', {
        label: 'Blowout Turns',
        min: 1,
        max: 10,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivBlowoutChargeTurns: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivBlowoutDamageMultiplier', {
        label: 'Blowout Dmg ×',
        min: 1,
        max: 10,
        step: 0.5,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivBlowoutDamageMultiplier: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivBlowoutSpeedPx', {
        label: 'Blowout Speed',
        min: 1000,
        max: 2800,
        step: 50,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivBlowoutSpeedPx: ev.value });
      });

    livLivFolder
      .addBinding(this.state, 'livLivBlowoutFriendlyFireDamage', {
        label: 'Blind Misfire Dmg',
        min: 10,
        max: 100,
        step: 5,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ livLivBlowoutFriendlyFireDamage: ev.value });
      });

    livLivFolder.addButton({ title: '💥 Fill Liv Liv Blowout' }).on('click', () => {
      this.bridge.fillLivLivBlowout();
      this.showToast('💥 Liv Liv BLOWOUT is READY!');
    });

    // 5. Super Stink & Lamp ⚡
    const comboFolder = this.pane.addFolder({
      title: 'Super Stink & Lamp ⚡',
      expanded: false,
    });

    comboFolder
      .addBinding(this.state, 'superStinkDurationSec', {
        label: 'Stink Sec',
        min: 1.0,
        max: 8.0,
        step: 0.25,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ superStinkDurationSec: ev.value });
      });

    comboFolder
      .addBinding(this.state, 'superStinkSpeedPx', {
        label: 'Stink Speed',
        min: 400,
        max: 1800,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ superStinkSpeedPx: ev.value });
      });

    comboFolder
      .addBinding(this.state, 'superStinkDamagePerHit', {
        label: 'Stink Dmg/Hit',
        min: 2,
        max: 40,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ superStinkDamagePerHit: ev.value });
      });

    comboFolder
      .addBinding(this.state, 'lampShockRadiusPx', {
        label: 'Shock Radius',
        min: 80,
        max: 450,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ lampShockRadiusPx: ev.value });
      });

    comboFolder
      .addBinding(this.state, 'lampShockDamage', {
        label: 'Shock Damage',
        min: 5,
        max: 50,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ lampShockDamage: ev.value });
      });

    comboFolder
      .addBinding(this.state, 'lampShockStunTurns', {
        label: 'Shock Stun',
        min: 0,
        max: 3,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ lampShockStunTurns: ev.value });
      });

    // 6. Bouncy Ball & Shatter ⚽
    const propsFolder = this.pane.addFolder({
      title: 'Bouncy Ball & Shatter ⚽',
      expanded: false,
    });

    propsFolder
      .addBinding(this.state, 'rubberBounceDecayFractionOfMax', {
        label: 'Ball Decay',
        min: 0.05,
        max: 0.4,
        step: 0.01,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        const materials = structuredClone(this.bridge.getTuning().materials);
        materials.rubber.bounceDecayFractionOfMax = ev.value;
        this.bridge.updateTuning({ materials });
      });

    propsFolder
      .addBinding(this.state, 'breakableShatterSpeedThreshold', {
        label: 'Shatter Speed',
        min: 1.0,
        max: 12.0,
        step: 0.25,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        const materials = structuredClone(this.bridge.getTuning().materials);
        materials.breakable.shatterSpeedThreshold = ev.value;
        this.bridge.updateTuning({ materials });
      });

    propsFolder
      .addBinding(this.state, 'maxActiveShrapnel', {
        label: 'Max Shrapnel',
        min: 5,
        max: 120,
        step: 5,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ maxActiveShrapnel: ev.value });
      });

    // 7. Dr. Claw & Kittens 😼
    const enemyFolder = this.pane.addFolder({
      title: 'Dr. Claw & Kittens 😼',
      expanded: false,
    });

    enemyFolder
      .addBinding(this.state, 'drClawHairballSpeedPx', {
        label: 'Hairball Spd',
        min: 300,
        max: 1400,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ drClawHairballSpeedPx: ev.value });
      });

    enemyFolder
      .addBinding(this.state, 'drClawHairballDamage', {
        label: 'Hairball Dmg',
        min: 2,
        max: 40,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ drClawHairballDamage: ev.value });
      });

    enemyFolder
      .addBinding(this.state, 'kittenSpawnPerTurn', {
        label: 'Kittens/Turn',
        min: 0,
        max: 3,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenSpawnPerTurn: ev.value });
      });

    enemyFolder
      .addBinding(this.state, 'kittenHopDistanceFraction', {
        label: 'Kitten Hop %',
        min: 0.1,
        max: 0.75,
        step: 0.02,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenHopDistanceFraction: ev.value });
      });

    enemyFolder
      .addBinding(this.state, 'kittenSwipeDamage', {
        label: 'Kitten Dmg',
        min: 1,
        max: 25,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenSwipeDamage: ev.value });
      });

    // 7o. Odie (Kitchen Boss) 🐶
    const odieFolder = this.pane.addFolder({
      title: 'Odie (Kitchen Boss) 🐶',
      expanded: false,
    });

    odieFolder
      .addBinding(this.state, 'odieMaxHp', {
        label: 'Odie Max HP',
        min: 60,
        max: 300,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieMaxHp: ev.value });
      });

    odieFolder
      .addBinding(this.state, 'odieSonicBarkSpeedPx', {
        label: 'Sonic Bark Speed',
        min: 400,
        max: 1300,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieSonicBarkSpeedPx: ev.value });
      });

    odieFolder
      .addBinding(this.state, 'odieSonicBarkDamage', {
        label: 'Sonic Bark Damage',
        min: 5,
        max: 35,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieSonicBarkDamage: ev.value });
      });

    odieFolder
      .addBinding(this.state, 'odieSonicBarkKnockbackPx', {
        label: 'Sonic Bark Knockback',
        min: 300,
        max: 1400,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieSonicBarkKnockbackPx: ev.value });
      });

    odieFolder
      .addBinding(this.state, 'odieShakeRadiusPx', {
        label: 'Odie Shake AoD Radius',
        min: 120,
        max: 340,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieShakeRadiusPx: ev.value });
      });

    odieFolder
      .addBinding(this.state, 'odieShakeDamagePerHit', {
        label: 'Shake Damage (×3)',
        min: 2,
        max: 20,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ odieShakeDamagePerHit: ev.value });
      });

    // 7p. Pink Oogi & Family Room 🎀
    const oogiFolder = this.pane.addFolder({
      title: 'Pink Oogi & Family Room 🎀',
      expanded: false,
    });

    oogiFolder
      .addBinding(this.state, 'pinkOogiMaxHp', {
        label: 'Pink Oogi Max HP',
        min: 100,
        max: 600,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiMaxHp: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'wideRoomSpeedBoostMultiplier', {
        label: 'Super Launch ×',
        min: 1.1,
        max: 2.0,
        step: 0.02,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ wideRoomSpeedBoostMultiplier: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'pinkOogiPincushionPoisonTurns', {
        label: 'Pincushion Poison',
        min: 1,
        max: 3,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiPincushionPoisonTurns: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'pinkOogiEyeWaveSpeedPx', {
        label: 'Eye Wave Speed',
        min: 450,
        max: 1400,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiEyeWaveSpeedPx: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'pinkOogiBellyFlopMinBalls', {
        label: 'Belly Flop Balls',
        min: 1,
        max: 4,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiBellyFlopMinBalls: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'pinkOogiBellyFlopLaunchSpeedPx', {
        label: 'Flop Launch Spd',
        min: 700,
        max: 1800,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiBellyFlopLaunchSpeedPx: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'pinkOogiBellyFlopDamageMultiplier', {
        label: 'Flop Dmg Mult',
        min: 1.1,
        max: 3.0,
        step: 0.05,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ pinkOogiBellyFlopDamageMultiplier: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'hairyBallRollDistanceFraction', {
        label: 'Hairy Ball Roll %',
        min: 0.1,
        max: 0.6,
        step: 0.02,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ hairyBallRollDistanceFraction: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'hairyBallDamage', {
        label: 'Hairy Ball Dmg',
        min: 3,
        max: 25,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ hairyBallDamage: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'blueLizardCrawlDistanceFraction', {
        label: 'Lizard Crawl %',
        min: 0.1,
        max: 0.65,
        step: 0.02,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ blueLizardCrawlDistanceFraction: ev.value });
      });

    oogiFolder
      .addBinding(this.state, 'blueLizardDropDamage', {
        label: 'Lizard Drop Dmg',
        min: 3,
        max: 25,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ blueLizardDropDamage: ev.value });
      });

    // 7a. Litter Box Hazard 🤢
    const litterFolder = this.pane.addFolder({
      title: 'Litter Box Hazard 🤢',
      expanded: false,
    });

    litterFolder
      .addBinding(this.state, 'litterPoisonTurns', {
        label: 'Poison Turns',
        min: 1,
        max: 4,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterPoisonTurns: ev.value });
      });

    litterFolder
      .addBinding(this.state, 'litterPoisonVelocityMultiplier', {
        label: 'Poison Speed',
        min: 0.35,
        max: 0.95,
        step: 0.05,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterPoisonVelocityMultiplier: ev.value });
      });

    litterFolder
      .addBinding(this.state, 'litterPoisonDamageMultiplier', {
        label: 'Poison Dmg',
        min: 0.35,
        max: 0.95,
        step: 0.05,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterPoisonDamageMultiplier: ev.value });
      });

    litterFolder
      .addBinding(this.state, 'litterBitCount', {
        label: 'Litter Count',
        min: 6,
        max: 32,
        step: 2,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterBitCount: ev.value });
      });

    litterFolder
      .addBinding(this.state, 'litterBitDamage', {
        label: 'Litter Dmg',
        min: 1,
        max: 20,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterBitDamage: ev.value });
      });

    litterFolder
      .addBinding(this.state, 'litterBitEnemyHeal', {
        label: 'Litter Heal',
        min: 2,
        max: 20,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ litterBitEnemyHeal: ev.value });
      });

    // 7b. Toy Return & Kitten Kick-Off 🦵
    const returnKickFolder = this.pane.addFolder({
      title: 'Toy Return & Kitten Kick 🦵',
      expanded: true,
    });

    returnKickFolder
      .addBinding(this.state, 'companionReturnSpeedPx', {
        label: 'Return Speed',
        min: 120,
        max: 1200,
        step: 20,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ companionReturnSpeedPx: ev.value });
      });

    returnKickFolder
      .addBinding(this.state, 'companionReturnArcHeightPx', {
        label: 'Return Hop Ht',
        min: 10,
        max: 160,
        step: 4,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ companionReturnArcHeightPx: ev.value });
      });

    returnKickFolder
      .addBinding(this.state, 'kittenKickSpeedPx', {
        label: 'Kick Speed',
        min: 300,
        max: 1800,
        step: 40,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenKickSpeedPx: ev.value });
      });

    returnKickFolder
      .addBinding(this.state, 'kittenKickAngleDeg', {
        label: 'Kick Angle °',
        min: 15,
        max: 75,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenKickAngleDeg: ev.value });
      });

    returnKickFolder
      .addBinding(this.state, 'kittenKickSpinDegPerSec', {
        label: 'Kick Spin °/s',
        min: 0,
        max: 1440,
        step: 30,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ kittenKickSpinDegPerSec: ev.value });
      });

    // 7d. Mrs. Hass & Dining Room (3rd Person 2.5D) 🍽️
    const mrsHassFolder = this.pane.addFolder({
      title: 'Mrs. Hass & Dining Room 🍽️',
      expanded: false,
    });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassMaxHp', {
        label: 'Boss HP',
        min: 100,
        max: 600,
        step: 10,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassMaxHp: ev.value });
      });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassBurpDamage', {
        label: 'Burp Dmg',
        min: 5,
        max: 40,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassBurpDamage: ev.value });
      });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassBraDamage', {
        label: 'Bra Dmg',
        min: 5,
        max: 50,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassBraDamage: ev.value });
      });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassSmokeTurns', {
        label: 'Smoke Turns',
        min: 1,
        max: 4,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassSmokeTurns: ev.value });
      });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassLitterClumpDamage', {
        label: 'Litter Dmg',
        min: 4,
        max: 30,
        step: 1,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassLitterClumpDamage: ev.value });
      });

    mrsHassFolder
      .addBinding(this.state, 'mrsHassDuckChance', {
        label: 'Duck Chance',
        min: 0,
        max: 1,
        step: 0.05,
      })
      .on('change', (ev) => {
        if (this.isSyncing) return;
        this.bridge.updateTuning({ mrsHassDuckChance: ev.value });
      });

    // 8. Export / Copy JSON Tuning
    const exportFolder = this.pane.addFolder({
      title: 'Export / Copy JSON Tuning',
      expanded: false,
    });

    exportFolder.addButton({ title: '📋 Copy JSON Tuning' }).on('click', () => {
      void this.copyTuningJson();
    });

    exportFolder.addButton({ title: '♻️ Restore Default Tuning' }).on('click', () => {
      const defaults = createDefaultTuningConfig();
      defaults.roomPreset = this.bridge.getTuning().roomPreset;
      this.bridge.updateTuning(defaults);
      this.isSyncing = true;
      const snap = this.bridge.getSnapshot();
      Object.assign(this.state, buildBindingsState(defaults, snap.fanState));
      Object.assign(this.debugState, formatDebugState(snap, defaults));
      this.pane.refresh();
      this.isSyncing = false;
      this.showToast('✅ Restored default physics tuning!');
    });
  }

  private refreshDebugStatsIfExpanded(): void {
    Object.assign(
      this.debugState,
      formatDebugState(this.bridge.getSnapshot(), this.bridge.getTuning()),
    );
    if (this.isExpanded && this.debugFolder) {
      this.debugFolder.refresh();
    }
  }

  private async copyTuningJson(): Promise<void> {
    const json = JSON.stringify(this.bridge.getTuning(), null, 2);
    console.info('[Giraffe Adventure] Current GameTuningConfig JSON:\n', json);

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(json);
        this.showToast('✅ Copied JSON tuning to clipboard!');
        return;
      }
    } catch {
      // Fallback below if clipboard permission is unavailable
    }

    this.showToast('📋 Logged JSON tuning to browser console!');
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    this.toastTimerId = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimerId = null;
    }, 2600);
  }

  public destroy(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
      this.toastTimerId = null;
    }
    this.toggleBtn.removeEventListener('click', this.handleToggle);
    this.pane.dispose();
    this.container.innerHTML = '';
  }
}
