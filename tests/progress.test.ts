import { describe, expect, it } from 'vitest';
import {
  createInitialUpgrades,
  createStarterConsumables,
} from '../src/config/powerUps.ts';
import { getLevelDefaultPreset } from '../src/game/rules.ts';
import {
  clearSavedProgress,
  hasSavedProgress,
  loadSavedProgress,
  PROGRESS_STORAGE_KEY,
  saveProgress,
} from '../src/game/sceneTypes.ts';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe('saved progress persistence', () => {
  it('reports no saved progress on a clean browser and defaults to Level 1 with starter items', () => {
    const storage = createMemoryStorage();
    expect(hasSavedProgress(storage)).toBe(false);

    const loaded = loadSavedProgress(storage);
    expect(loaded.levelNumber).toBe(1);
    expect(loaded.upgrades).toEqual(createInitialUpgrades());
    expect(loaded.consumables).toEqual(createStarterConsumables());
    expect(getLevelDefaultPreset(loaded.levelNumber)).toBe('classic_bedroom');
  });

  it('persists and restores level, upgrades, and consumables across sessions', () => {
    const storage = createMemoryStorage();
    saveProgress(
      {
        levelNumber: 6,
        upgrades: {
          damageLevel: 2,
          velocityLevel: 1,
          maxHpLevel: 3,
          superLaunchUnlocked: true,
        },
        consumables: {
          ...createStarterConsumables(),
          cozy_shield: 4,
          revive_kit: 2,
        },
      },
      storage,
    );

    expect(hasSavedProgress(storage)).toBe(true);
    const loaded = loadSavedProgress(storage);
    expect(loaded.levelNumber).toBe(6);
    expect(getLevelDefaultPreset(loaded.levelNumber)).toBe('kitchen');
    expect(loaded.upgrades).toEqual({
      damageLevel: 2,
      velocityLevel: 1,
      maxHpLevel: 3,
      superLaunchUnlocked: true,
    });
    expect(loaded.consumables.cozy_shield).toBe(4);
    expect(loaded.consumables.revive_kit).toBe(2);
  });

  it('clears saved progress cleanly on New Game / Reset', () => {
    const storage = createMemoryStorage();
    saveProgress(
      {
        levelNumber: 5,
        upgrades: {
          damageLevel: 1,
          velocityLevel: 1,
          maxHpLevel: 1,
          superLaunchUnlocked: true,
        },
        consumables: createStarterConsumables(),
      },
      storage,
    );
    expect(hasSavedProgress(storage)).toBe(true);

    clearSavedProgress(storage);
    expect(hasSavedProgress(storage)).toBe(false);
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();

    const fresh = loadSavedProgress(storage);
    expect(fresh.levelNumber).toBe(1);
    expect(fresh.upgrades).toEqual(createInitialUpgrades());
    expect(fresh.consumables).toEqual(createStarterConsumables());
  });

  it('recovers gracefully from corrupted localStorage data', () => {
    const storage = createMemoryStorage();
    storage.setItem(PROGRESS_STORAGE_KEY, '{not valid json');

    expect(hasSavedProgress(storage)).toBe(false);
    const fallback = loadSavedProgress(storage);
    expect(fallback.levelNumber).toBe(1);
    expect(fallback.consumables).toEqual(createStarterConsumables());
  });
});
