import {
  CONSUMABLE_CATALOG,
  createEmptyConsumables,
  createInitialUpgrades,
  createStarterConsumables,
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

function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createDefaultSavedProgress(): SavedProgress {
  return {
    levelNumber: 1,
    upgrades: createInitialUpgrades(),
    consumables: createStarterConsumables(),
  };
}

export function hasSavedProgress(
  storage: Pick<Storage, 'getItem'> | null | undefined = getBrowserStorage(),
): boolean {
  if (!storage) {
    return false;
  }
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) {
      return false;
    }
    const parsed = JSON.parse(raw) as Partial<SavedProgress> | null;
    return Boolean(parsed && typeof parsed === 'object');
  } catch {
    return false;
  }
}

export function loadSavedProgress(
  storage: Pick<Storage, 'getItem'> | null | undefined = getBrowserStorage(),
): SavedProgress {
  const fallback = createDefaultSavedProgress();

  if (!storage) {
    return fallback;
  }

  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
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
      damageLevel:
        typeof u?.damageLevel === 'number' && Number.isFinite(u.damageLevel)
          ? Math.max(0, Math.floor(u.damageLevel))
          : 0,
      velocityLevel:
        typeof u?.velocityLevel === 'number' && Number.isFinite(u.velocityLevel)
          ? Math.max(0, Math.floor(u.velocityLevel))
          : 0,
      maxHpLevel:
        typeof u?.maxHpLevel === 'number' && Number.isFinite(u.maxHpLevel)
          ? Math.max(0, Math.floor(u.maxHpLevel))
          : 0,
      superLaunchUnlocked: Boolean(u?.superLaunchUnlocked),
    };
    const starter = createStarterConsumables();
    const baseCons = createEmptyConsumables();
    const rawCons = parsed.consumables as Partial<ConsumableInventory> | undefined;
    for (const item of CONSUMABLE_CATALOG) {
      const savedCount = rawCons?.[item.id];
      baseCons[item.id] =
        typeof savedCount === 'number' && Number.isFinite(savedCount)
          ? Math.max(0, Math.floor(savedCount))
          : starter[item.id];
    }
    return { levelNumber, upgrades, consumables: baseCons };
  } catch {
    return fallback;
  }
}

export function saveProgress(
  progress: SavedProgress,
  storage: Pick<Storage, 'setItem'> | null | undefined = getBrowserStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore private-browsing / storage quota errors.
  }
}

export function clearSavedProgress(
  storage: Pick<Storage, 'removeItem'> | null | undefined = getBrowserStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully.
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
  applyPreset(presetId: RoomPresetId, levelNumberOverride?: number): void;
  setFanState(state: FanState): void;
  useConsumable(id: ConsumableItemId): void;
  fillLivLivDiaper(): void;
  fillLivLivBlowout(): void;
  grantTestInventory(): void;
  resetProgress(): void;
  updateTuning(patch: Partial<GameTuningConfig>): void;
}
