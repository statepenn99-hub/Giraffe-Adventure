import {
  createEmptyConsumables,
  createInitialUpgrades,
} from '../config/powerUps.ts';
import type {
  CompanionId,
  ConsumableInventory,
  ConsumableItemId,
  FanState,
  GameSnapshot,
  GameTuningConfig,
  LaunchDelayMode,
  PersistentUpgradesState,
  PlanningStep,
  RoomPresetId,
} from '../types/game.ts';

export const PROGRESS_STORAGE_KEY = 'giraffe_adventure_progress_v1';

export interface SavedProgress {
  levelNumber: number;
  upgrades: PersistentUpgradesState;
  consumables: ConsumableInventory;
}

export function loadSavedProgress(): SavedProgress {
  const fallback: SavedProgress = {
    levelNumber: 1,
    upgrades: createInitialUpgrades(),
    consumables: createEmptyConsumables(),
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const levelNumber =
      typeof parsed.levelNumber === 'number' &&
      Number.isFinite(parsed.levelNumber) &&
      parsed.levelNumber >= 1
        ? Math.floor(parsed.levelNumber)
        : 1;
    const u = parsed.upgrades;
    const upgrades: PersistentUpgradesState = {
      damageLevel: Math.max(0, Math.floor(Number(u?.damageLevel ?? 0)) || 0),
      velocityLevel: Math.max(0, Math.floor(Number(u?.velocityLevel ?? 0)) || 0),
      maxHpLevel: Math.max(0, Math.floor(Number(u?.maxHpLevel ?? 0)) || 0),
      superLaunchUnlocked: Boolean(u?.superLaunchUnlocked),
    };
    const baseCons = createEmptyConsumables();
    const rawCons = parsed.consumables as Partial<ConsumableInventory> | undefined;
    if (rawCons) {
      for (const key of Object.keys(baseCons) as ConsumableItemId[]) {
        const val = Number(rawCons[key] ?? 0);
        baseCons[key] = Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
      }
    }
    return { levelNumber, upgrades, consumables: baseCons };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: SavedProgress): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore private-browsing / storage quota errors.
  }
}

export interface SceneBridgeHost {
  attachScene(scene: PlayableGameScene): void;
  detachScene(scene: PlayableGameScene): void;
  publishSnapshot(snapshot: GameSnapshot): void;
  syncTuningFromScene(tuning: GameTuningConfig): void;
  getTuning(): GameTuningConfig;
  requestPresetSwitch(presetId: RoomPresetId, levelNumberOverride?: number): void;
}

export interface PlayableGameScene {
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
}
