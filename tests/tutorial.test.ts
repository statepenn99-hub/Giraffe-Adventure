import { describe, expect, it } from 'vitest';
import {
  advanceLevel1InteractiveState,
  clearCompletedTutorials,
  createEmptyCompletedTutorials,
  createInitialLevel1State,
  getTutorialIdForTheme,
  loadCompletedTutorials,
  saveCompletedTutorials,
  shouldTriggerTutorial,
  type Level1AdvanceSnapshot,
} from '../src/ui/tutorialState.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function makeSnap(
  overrides: Partial<Level1AdvanceSnapshot> = {},
): Level1AdvanceSnapshot {
  return {
    roomTheme: 'bedroom',
    phase: 'player_setup',
    planningStep: 'pick_toys',
    turnNumber: 1,
    launchQueue: [],
    activeAimCompanion: null,
    companions: [
      { id: 'stinky', arcValue: 50, powerValue: 50 },
      { id: 'pinky', arcValue: 50, powerValue: 50 },
    ],
    totalConsumables: 5,
    ...overrides,
  };
}

describe('Hands-On Interactive Tutorial State Machine', () => {
  it('maps room themes to their stage tutorials', () => {
    expect(getTutorialIdForTheme('bedroom')).toBe('level1_basics');
    expect(getTutorialIdForTheme('kitchen')).toBe('stage2_livliv');
    expect(getTutorialIdForTheme('family_room')).toBe('stage3_blowout');
    expect(getTutorialIdForTheme('dining_room')).toBeNull();
  });

  it('triggers each stage tutorial once when unblocked on turn 1 player_setup', () => {
    const empty = createEmptyCompletedTutorials();
    expect(
      shouldTriggerTutorial({
        theme: 'bedroom',
        phase: 'player_setup',
        turnNumber: 1,
        completed: empty,
        blockedByOverlay: true,
        activeTutorial: null,
      }),
    ).toBeNull();

    expect(
      shouldTriggerTutorial({
        theme: 'bedroom',
        phase: 'player_setup',
        turnNumber: 1,
        completed: empty,
        blockedByOverlay: false,
        activeTutorial: null,
      }),
    ).toBe('level1_basics');

    expect(
      shouldTriggerTutorial({
        theme: 'kitchen',
        phase: 'player_setup',
        turnNumber: 1,
        completed: empty,
        blockedByOverlay: false,
        activeTutorial: null,
      }),
    ).toBe('stage2_livliv');

    expect(
      shouldTriggerTutorial({
        theme: 'family_room',
        phase: 'player_setup',
        turnNumber: 1,
        completed: empty,
        blockedByOverlay: false,
        activeTutorial: null,
      }),
    ).toBe('stage3_blowout');
  });

  it('verifies every hands-on Level 1 micro-step in sequence', () => {
    // 1. Starts on select_toys when no toy is picked yet
    let state = createInitialLevel1State({
      planningStep: 'pick_toys',
      turnNumber: 1,
      launchQueue: [],
    });
    expect(state.step).toBe('select_toys');

    // 2. Picking Stinky advances to press_space_to_aim (finger pressing SPACE!)
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({ launchQueue: ['stinky'] }),
      false,
      false,
    );
    expect(state.step).toBe('press_space_to_aim');
    expect(state.visible).toBe(true);

    // 3. Pressing Space enters aim_toy_1 -> aim_arc (records baselineArc = 50)
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        planningStep: 'aim_toy_1',
        launchQueue: ['stinky', 'pinky'],
        activeAimCompanion: 'stinky',
      }),
      false,
      false,
    );
    expect(state.step).toBe('aim_arc');
    expect(state.baselineArc).toBe(50);

    // Small 1-unit jitter does NOT advance aim_arc yet
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        planningStep: 'aim_toy_1',
        launchQueue: ['stinky', 'pinky'],
        activeAimCompanion: 'stinky',
        companions: [
          { id: 'stinky', arcValue: 52, powerValue: 50 },
          { id: 'pinky', arcValue: 50, powerValue: 50 },
        ],
      }),
      false,
      false,
    );
    expect(state.step).toBe('aim_arc');

    // 4. Pressing Up arrow changes arcValue to 55 -> celebrates & advances to aim_power!
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        planningStep: 'aim_toy_1',
        launchQueue: ['stinky', 'pinky'],
        activeAimCompanion: 'stinky',
        companions: [
          { id: 'stinky', arcValue: 55, powerValue: 50 },
          { id: 'pinky', arcValue: 50, powerValue: 50 },
        ],
      }),
      false,
      false,
    );
    expect(state.step).toBe('aim_power');
    expect(state.hasAdjustedArc).toBe(true);
    expect(state.celebrateText).toBe('✓ Great arc!');

    // 5. Pressing Right arrow changes powerValue to 55 -> celebrates & advances to aim_lock_in!
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        planningStep: 'aim_toy_1',
        launchQueue: ['stinky', 'pinky'],
        activeAimCompanion: 'stinky',
        companions: [
          { id: 'stinky', arcValue: 55, powerValue: 55 },
          { id: 'pinky', arcValue: 50, powerValue: 50 },
        ],
      }),
      false,
      false,
    );
    expect(state.step).toBe('aim_lock_in');
    expect(state.hasAdjustedPower).toBe(true);
    expect(state.celebrateText).toBe('✓ Nice power!');

    // 6. Advancing to launch_timing -> pick_launch_timing
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        planningStep: 'launch_timing',
        launchQueue: ['stinky', 'pinky'],
      }),
      false,
      false,
    );
    expect(state.step).toBe('pick_launch_timing');

    // 7. Launching hides tutorial during flight & enemy turn
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        phase: 'player_launching',
        planningStep: 'launch_timing',
        launchQueue: ['stinky', 'pinky'],
      }),
      false,
      false,
    );
    expect(state.visible).toBe(false);
    expect(state.hasLaunchedOnce).toBe(true);

    // 8. Turn 2 player_setup -> open_backpack spotlight!
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        phase: 'player_setup',
        planningStep: 'pick_toys',
        turnNumber: 2,
      }),
      false,
      false,
    );
    expect(state.step).toBe('open_backpack');
    expect(state.visible).toBe(true);

    // 9. Opening backpack drawer -> use_backpack spotlight!
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        phase: 'player_setup',
        planningStep: 'pick_toys',
        turnNumber: 2,
      }),
      true,
      false,
    );
    expect(state.step).toBe('use_backpack');
    expect(state.visible).toBe(true);

    // 10. Using a power-up completes the tutorial with celebration!
    state = advanceLevel1InteractiveState(
      state,
      makeSnap({
        phase: 'player_setup',
        planningStep: 'pick_toys',
        turnNumber: 2,
        totalConsumables: 4,
      }),
      false,
      true,
    );
    expect(state.completed).toBe(true);
    expect(state.visible).toBe(false);
    expect(state.celebrateText).toContain('ready to play');
  });

  it('persists and clears completed tutorials in storage', () => {
    const storage = createMemoryStorage();
    expect(loadCompletedTutorials(storage)).toEqual({
      level1_basics: false,
      stage2_livliv: false,
      stage3_blowout: false,
    });

    saveCompletedTutorials(
      {
        level1_basics: true,
        stage2_livliv: true,
        stage3_blowout: false,
      },
      storage,
    );

    expect(loadCompletedTutorials(storage)).toEqual({
      level1_basics: true,
      stage2_livliv: true,
      stage3_blowout: false,
    });

    clearCompletedTutorials(storage);
    expect(loadCompletedTutorials(storage)).toEqual({
      level1_basics: false,
      stage2_livliv: false,
      stage3_blowout: false,
    });
  });
});
