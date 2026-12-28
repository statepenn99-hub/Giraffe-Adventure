import type { CompanionId, GameSnapshot, RoomTheme } from '../types/game.ts';

export type TutorialId =
  | 'level1_basics'
  | 'stage2_livliv'
  | 'stage3_blowout';

export type Level1TutorialStep =
  | 'select_toys'
  | 'press_space_to_aim'
  | 'aim_arc'
  | 'aim_power'
  | 'aim_lock_in'
  | 'pick_launch_timing'
  | 'open_backpack'
  | 'use_backpack';

export type StageBeatIndex = 0 | 1;

export const TUTORIAL_STORAGE_KEY = 'giraffe_adventure_tutorials_v1';

/** Minimum change in arcValue / powerValue (0–100) to confirm the player tried the control */
export const AIM_CHANGE_THRESHOLD = 4;

export interface CompletedTutorials {
  level1_basics: boolean;
  stage2_livliv: boolean;
  stage3_blowout: boolean;
}

export function createEmptyCompletedTutorials(): CompletedTutorials {
  return {
    level1_basics: false,
    stage2_livliv: false,
    stage3_blowout: false,
  };
}

export function getTutorialIdForTheme(theme: RoomTheme): TutorialId | null {
  switch (theme) {
    case 'bedroom':
      return 'level1_basics';
    case 'kitchen':
      return 'stage2_livliv';
    case 'family_room':
      return 'stage3_blowout';
    case 'dining_room':
      return null;
  }
}

export function shouldTriggerTutorial(params: {
  theme: RoomTheme;
  phase: GameSnapshot['phase'];
  turnNumber: number;
  completed: CompletedTutorials;
  blockedByOverlay: boolean;
  activeTutorial: TutorialId | null;
}): TutorialId | null {
  if (params.blockedByOverlay || params.activeTutorial !== null) {
    return null;
  }
  if (params.phase !== 'player_setup' || params.turnNumber !== 1) {
    return null;
  }
  const tutorialId = getTutorialIdForTheme(params.theme);
  if (!tutorialId || params.completed[tutorialId]) {
    return null;
  }
  return tutorialId;
}

export interface Level1InteractiveState {
  step: Level1TutorialStep;
  visible: boolean;
  completed: boolean;
  hasSeenAim: boolean;
  hasAdjustedArc: boolean;
  hasAdjustedPower: boolean;
  hasLaunchedOnce: boolean;
  baselineArc: number | null;
  baselinePower: number | null;
  baselineCompanionId: CompanionId | null;
  /** Optional short celebration banner triggered when a player completes a micro-action */
  celebrateText: string | null;
}

export function createInitialLevel1State(
  snapshot: Pick<GameSnapshot, 'planningStep' | 'turnNumber' | 'launchQueue'>,
): Level1InteractiveState {
  let step: Level1TutorialStep = 'select_toys';
  let hasSeenAim = false;
  let hasLaunchedOnce = false;

  if (snapshot.turnNumber >= 2) {
    step = 'open_backpack';
    hasSeenAim = true;
    hasLaunchedOnce = true;
  } else if (
    snapshot.planningStep === 'aim_toy_1' ||
    snapshot.planningStep === 'aim_toy_2'
  ) {
    step = 'aim_arc';
    hasSeenAim = true;
  } else if (snapshot.planningStep === 'launch_timing') {
    step = 'pick_launch_timing';
    hasSeenAim = true;
  } else if (snapshot.launchQueue.length > 0) {
    step = 'press_space_to_aim';
  }

  return {
    step,
    visible: true,
    completed: false,
    hasSeenAim,
    hasAdjustedArc: false,
    hasAdjustedPower: false,
    hasLaunchedOnce,
    baselineArc: null,
    baselinePower: null,
    baselineCompanionId: null,
    celebrateText: null,
  };
}

export interface Level1AdvanceSnapshot {
  roomTheme: RoomTheme;
  phase: GameSnapshot['phase'];
  planningStep: GameSnapshot['planningStep'];
  turnNumber: number;
  launchQueue: CompanionId[];
  activeAimCompanion: CompanionId | null;
  companions: Array<{
    id: CompanionId;
    arcValue: number;
    powerValue: number;
  }>;
  totalConsumables: number;
}

function getActiveAimCompanionData(
  snapshot: Level1AdvanceSnapshot,
): { id: CompanionId; arcValue: number; powerValue: number } | null {
  const id =
    snapshot.planningStep === 'aim_toy_2'
      ? (snapshot.launchQueue[1] ?? snapshot.activeAimCompanion)
      : (snapshot.activeAimCompanion ?? snapshot.launchQueue[0] ?? null);
  if (!id) {
    return null;
  }
  return snapshot.companions.find((c) => c.id === id) ?? null;
}

/**
 * Pure hands-on state machine for Level 1's visual interactive tutorial:
 *  1. select_toys        -> player picks at least 1 toy card
 *  2. press_space_to_aim -> player presses Space/Return to enter aiming
 *  3. aim_arc            -> player actually presses Up/Down (or drags) & sees arc curve change
 *  4. aim_power          -> player actually presses Left/Right (or drags) & sees power change
 *  5. aim_lock_in        -> player presses Space/Return to lock in aim
 *  6. pick_launch_timing -> (when 2 toys) player picks launch speed & launches
 *  7. (hidden during throw & enemy turn)
 *  8. open_backpack      -> Turn 2: player clicks 🎒 (or presses B) to open backpack
 *  9. use_backpack       -> player taps a power-up (or clicks Finish) -> tutorial completes!
 */
export function advanceLevel1InteractiveState(
  prev: Level1InteractiveState,
  snapshot: Level1AdvanceSnapshot,
  backpackOpen: boolean,
  consumableUsedThisTick: boolean,
): Level1InteractiveState {
  const next: Level1InteractiveState = {
    ...prev,
    celebrateText: null,
  };

  // End cleanly if player leaves Level 1 or finishes the battle
  if (
    snapshot.roomTheme !== 'bedroom' ||
    snapshot.phase === 'victory' ||
    snapshot.phase === 'defeat'
  ) {
    return {
      ...next,
      visible: false,
      completed: true,
    };
  }

  // Hide cleanly during active throw & enemy turn so physics stay 100% unobstructed
  if (
    snapshot.phase === 'player_launching' ||
    snapshot.phase === 'settling' ||
    snapshot.phase === 'super_stink' ||
    snapshot.phase === 'enemy_turn'
  ) {
    if (
      next.hasSeenAim ||
      next.step === 'aim_arc' ||
      next.step === 'aim_power' ||
      next.step === 'aim_lock_in' ||
      next.step === 'pick_launch_timing'
    ) {
      next.hasLaunchedOnce = true;
    }
    return {
      ...next,
      visible: false,
    };
  }

  // Now in player_setup
  // Check Backpack steps (Turn 2+ or after first launch)
  if (
    next.hasLaunchedOnce ||
    snapshot.turnNumber >= 2 ||
    next.step === 'open_backpack' ||
    next.step === 'use_backpack'
  ) {
    next.hasSeenAim = true;
    next.hasLaunchedOnce = true;

    if (consumableUsedThisTick) {
      return {
        ...next,
        step: 'use_backpack',
        visible: false,
        completed: true,
        celebrateText: "🎉 Awesome! You're ready to play!",
      };
    }

    if (backpackOpen) {
      next.step = 'use_backpack';
      next.visible = true;
      return next;
    }

    next.step = 'open_backpack';
    next.visible = true;
    return next;
  }

  // Turn 1: pick_toys -> select_toys vs press_space_to_aim
  if (snapshot.planningStep === 'pick_toys') {
    next.baselineArc = null;
    next.baselinePower = null;
    next.baselineCompanionId = null;

    if (snapshot.launchQueue.length === 0) {
      next.step = 'select_toys';
    } else {
      next.step = 'press_space_to_aim';
    }
    next.visible = true;
    return next;
  }

  // Turn 1: aiming steps (aim_toy_1 / aim_toy_2)
  if (
    snapshot.planningStep === 'aim_toy_1' ||
    snapshot.planningStep === 'aim_toy_2'
  ) {
    next.hasSeenAim = true;
    const active = getActiveAimCompanionData(snapshot);

    // Step 3: Verify Up/Down Arc adjustment
    if (!next.hasAdjustedArc) {
      next.step = 'aim_arc';
      if (active) {
        if (
          next.baselineArc === null ||
          next.baselineCompanionId !== active.id
        ) {
          next.baselineArc = active.arcValue;
          next.baselineCompanionId = active.id;
        } else if (
          Math.abs(active.arcValue - next.baselineArc) >= AIM_CHANGE_THRESHOLD
        ) {
          next.hasAdjustedArc = true;
          next.step = 'aim_power';
          next.baselinePower = active.powerValue;
          next.baselineCompanionId = active.id;
          next.celebrateText = '✓ Great arc!';
        }
      }
      next.visible = true;
      return next;
    }

    // Step 4: Verify Left/Right Power adjustment
    if (!next.hasAdjustedPower) {
      next.step = 'aim_power';
      if (active) {
        if (
          next.baselinePower === null ||
          next.baselineCompanionId !== active.id
        ) {
          next.baselinePower = active.powerValue;
          next.baselineCompanionId = active.id;
        } else if (
          Math.abs(active.powerValue - next.baselinePower) >=
          AIM_CHANGE_THRESHOLD
        ) {
          next.hasAdjustedPower = true;
          next.step = 'aim_lock_in';
          next.celebrateText = '✓ Nice power!';
        }
      }
      next.visible = true;
      return next;
    }

    // Step 5: Lock in with Space!
    next.step = 'aim_lock_in';
    next.visible = true;
    return next;
  }

  // Turn 1: launch_timing (when 2 toys queued)
  if (snapshot.planningStep === 'launch_timing') {
    next.hasSeenAim = true;
    next.step = 'pick_launch_timing';
    next.visible = true;
    return next;
  }

  next.visible = true;
  return next;
}

export function loadCompletedTutorials(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): CompletedTutorials {
  const empty = createEmptyCompletedTutorials();
  if (!storage) {
    return empty;
  }
  try {
    const raw = storage.getItem(TUTORIAL_STORAGE_KEY);
    if (!raw) {
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<CompletedTutorials>;
    return {
      level1_basics: Boolean(parsed.level1_basics),
      stage2_livliv: Boolean(parsed.stage2_livliv),
      stage3_blowout: Boolean(parsed.stage3_blowout),
    };
  } catch {
    return empty;
  }
}

export function saveCompletedTutorials(
  completed: CompletedTutorials,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(completed));
  } catch {
    // Ignore private-mode or quota errors
  }
}

export function clearCompletedTutorials(
  storage: Pick<Storage, 'removeItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(TUTORIAL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
