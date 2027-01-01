import { describe, expect, it } from 'vitest';
import {
  CONSUMABLE_CATALOG,
  createEmptyConsumables,
  createInitialUpgrades,
  createStarterConsumables,
  PERSISTENT_UPGRADE_CATALOG,
} from '../src/config/powerUps.ts';
import {
  addConsumableItem,
  advanceBlowoutCharge,
  advanceDiaperCharge,
  applyDamage,
  applyFanAcceleration,
  applyPersistentUpgrade,
  buildBlindRandomAim,
  buildDiningYoloAim,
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
  DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX,
  DEFAULT_KITTEN_REACH_DISTANCE_PX,
  evaluateBattleOutcome,
  findEyeWaveBlocker,
  findTargetsInShockRadius,
  getCounterMoveLabel,
  getFanSpeedMultiplier,
  getHealthBarColor,
  getLevelDefaultPreset,
  getLevelRoomTheme,
  getNextPlanningStep,
  getPrevPlanningStep,
  isBlowoutReady,
  isCompanionBlinded,
  isDiaperReady,
  isInsideOdieShakeZone,
  isLivLivBlowoutUnlocked,
  isLivLivUnlocked,
  isShotBlockedByTableDuck,
  MAX_KITTEN_HOP_FRACTION,
  MIN_KITTEN_HOP_FRACTION,
  pickBlindTarget,
  pickBlowoutDirection,
  pickCameraLaunchFocusX,
  pickLitterBoxEffect,
  pickMrsHassAttack,
  pickMrsHassNextLane,
  pickRandomPowerUpDrop,
  resolveLivLivAttackMode,
  shouldMrsHassDuck,
  shouldMrsHassMoveAfterAttack,
  shouldOogiBellyFlop,
  shouldShatterProp,
  shouldSkipPlayerTurnNoActions,
  shouldTriggerSuperStink,
  shouldUnlockSuperLaunch,
  stepAimValue,
  stepCurtainWindState,
  stepDelayMode,
  stepReactionSlowMo,
  toggleCompanionQueue,
  triggerReactionSlowMo,
} from '../src/game/rules.ts';
import type { CompanionId, EntityKind, TargetInfo } from '../src/types/game.ts';

/** Deterministic PRNG (Mulberry32) for repeatable YOLO tests */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('game rules', () => {
  describe('toggleCompanionQueue', () => {
    it('queues 1 or 2 toys in exact selection order', () => {
      const q0: CompanionId[] = [];
      const q1 = toggleCompanionQueue(q0, 'pinky', false);
      expect(q1).toEqual(['pinky']);

      const q2 = toggleCompanionQueue(q1, 'stinky', false);
      expect(q2).toEqual(['pinky', 'stinky']);

      // Reverse order also preserved
      const alt1 = toggleCompanionQueue([], 'stinky', false);
      const alt2 = toggleCompanionQueue(alt1, 'pinky', false);
      expect(alt2).toEqual(['stinky', 'pinky']);
    });

    it('toggles off a queued toy while preserving remaining launch order', () => {
      const initial: CompanionId[] = ['stinky', 'pinky'];
      expect(toggleCompanionQueue(initial, 'stinky', false)).toEqual(['pinky']);
      expect(toggleCompanionQueue(initial, 'pinky', false)).toEqual(['stinky']);
      expect(toggleCompanionQueue(['pinky'], 'pinky', false)).toEqual([]);
      // Original array not mutated
      expect(initial).toEqual(['stinky', 'pinky']);
    });

    it('ignores sitting-out companions and never mutates the input queue', () => {
      const initial: CompanionId[] = ['stinky'];
      const next = toggleCompanionQueue(initial, 'pinky', true);
      expect(next).toEqual(['stinky']);
      expect(next).not.toBe(initial);

      // Even if somehow passed an already-queued id while sittingOut=true, it does not modify
      expect(toggleCompanionQueue(['stinky'], 'stinky', true)).toEqual(['stinky']);
    });

    it('does not grow past MAX_COMPANION_QUEUE_SIZE (2)', () => {
      const full: CompanionId[] = ['stinky', 'pinky'];
      // Toggling a non-member while already at max capacity should leave queue at size 2
      const next = toggleCompanionQueue(full, 'extra' as CompanionId, false);
      expect(next).toEqual(['stinky', 'pinky']);
    });
  });

  describe('getNextPlanningStep', () => {
    it('stays on pick_toys with 0 toys and advances to aim_toy_1 with 1 or 2 toys', () => {
      expect(getNextPlanningStep('pick_toys', 0)).toBe('pick_toys');
      expect(getNextPlanningStep('pick_toys', 1)).toBe('aim_toy_1');
      expect(getNextPlanningStep('pick_toys', 2)).toBe('aim_toy_1');
    });

    it('launches directly from aim_toy_1 with 1 toy and advances to aim_toy_2 with 2 toys', () => {
      expect(getNextPlanningStep('aim_toy_1', 1)).toBe('launch');
      expect(getNextPlanningStep('aim_toy_1', 2)).toBe('aim_toy_2');
    });

    it('advances aim_toy_2 to launch_timing and launch_timing to launch', () => {
      expect(getNextPlanningStep('aim_toy_2', 2)).toBe('launch_timing');
      expect(getNextPlanningStep('launch_timing', 2)).toBe('launch');
      expect(getNextPlanningStep('launch_timing', 1)).toBe('launch');
    });
  });

  describe('getPrevPlanningStep', () => {
    it('steps back from launch_timing to aim_toy_2 (2 toys) or aim_toy_1 (1 toy)', () => {
      expect(getPrevPlanningStep('launch_timing', 2)).toBe('aim_toy_2');
      expect(getPrevPlanningStep('launch_timing', 1)).toBe('aim_toy_1');
    });

    it('steps back through aim_toy_2 -> aim_toy_1 -> pick_toys and clamps at pick_toys', () => {
      expect(getPrevPlanningStep('aim_toy_2', 2)).toBe('aim_toy_1');
      expect(getPrevPlanningStep('aim_toy_1', 2)).toBe('pick_toys');
      expect(getPrevPlanningStep('aim_toy_1', 1)).toBe('pick_toys');
      expect(getPrevPlanningStep('pick_toys', 2)).toBe('pick_toys');
      expect(getPrevPlanningStep('pick_toys', 0)).toBe('pick_toys');
    });
  });

  describe('buildYoloPlan', () => {
    const sampleTargets: TargetInfo[] = [
      { id: 'dr_claw', label: 'Dr. Claw', icon: '😼', kind: 'boss', x: 1115, y: 600 },
      { id: 'kitten_1', label: 'Kitten 1', icon: '🐱', kind: 'kitten', x: 920, y: 630 },
      {
        id: 'lamp_1',
        label: 'Bedroom Lamp',
        icon: '💡',
        kind: 'prop',
        material: 'lamp',
        x: 985,
        y: 348,
      },
      {
        id: 'piggy_bank',
        label: 'Piggy Bank',
        icon: '🏺',
        kind: 'prop',
        material: 'breakable',
        x: 815,
        y: 636,
      },
      {
        id: 'wood_1',
        label: 'Wood Block',
        icon: '🪵',
        kind: 'prop',
        material: 'wood',
        x: 600,
        y: 638,
      },
      { id: 'stinky_ally', label: 'Stinky', icon: '🐊', kind: 'companion', x: 220, y: 600 },
    ];

    it('is deterministic for a given RNG and picks up to 2 unique available toys', () => {
      const planA = buildYoloPlan(['stinky', 'pinky'], sampleTargets, createSeededRng(42));
      const planB = buildYoloPlan(['stinky', 'pinky'], sampleTargets, createSeededRng(42));

      expect(planA).toEqual(planB);
      expect(planA.queue).toHaveLength(2);
      expect(new Set(planA.queue)).toEqual(new Set(['stinky', 'pinky']));

      // Deduplicates available companions
      const deduped = buildYoloPlan(
        ['stinky', 'stinky', 'pinky'],
        sampleTargets,
        createSeededRng(7),
      );
      expect(deduped.queue).toHaveLength(2);
    });

    it('picks ONLY "none" or "auto" delay mode — NEVER "manual" — and always assigns valid priority targets and numeric aim bounds', () => {
      const priorityIds = new Set(['dr_claw', 'kitten_1', 'lamp_1', 'piggy_bank']);
      const seenDelayModes = new Set<string>();
      const seenArcValues = new Set<number>();
      const seenPowerValues = new Set<number>();

      for (let seed = 1; seed <= 120; seed++) {
        const plan = buildYoloPlan(['stinky', 'pinky'], sampleTargets, createSeededRng(seed));

        expect(['none', 'auto']).toContain(plan.delayMode);
        expect(plan.delayMode).not.toBe('manual');
        expect(Number.isInteger(plan.arcValue)).toBe(true);
        expect(plan.arcValue).toBeGreaterThanOrEqual(20);
        expect(plan.arcValue).toBeLessThanOrEqual(85);
        expect(Number.isInteger(plan.powerValue)).toBe(true);
        expect(plan.powerValue).toBeGreaterThanOrEqual(35);
        expect(plan.powerValue).toBeLessThanOrEqual(80);

        seenDelayModes.add(plan.delayMode);
        seenArcValues.add(plan.arcValue);
        seenPowerValues.add(plan.powerValue);

        for (const companionId of plan.queue) {
          const chosenTarget = plan.targetIds[companionId];
          expect(chosenTarget).toBeDefined();
          expect(priorityIds.has(chosenTarget!)).toBe(true);
        }
      }

      // Confirm both allowed delay modes and broad variety across arc/power ranges
      expect(seenDelayModes).toEqual(new Set(['none', 'auto']));
      expect(seenArcValues.size).toBeGreaterThan(20);
      expect(seenPowerValues.size).toBeGreaterThan(20);
    });

    it('assigns each queued toy its own per-toy aim plan with distinct targets, arcValues (20..85), and powerValues (35..80) across seeds', () => {
      const priorityIds = new Set(['dr_claw', 'kitten_1', 'lamp_1', 'piggy_bank']);
      let sawDistinctTargets = false;
      let sawDistinctArcs = false;
      let sawDistinctPowers = false;

      for (let seed = 1; seed <= 120; seed++) {
        const plan = buildYoloPlan(['stinky', 'pinky'], sampleTargets, createSeededRng(seed));

        expect(plan.queue).toHaveLength(2);
        const [firstId, secondId] = plan.queue;
        const firstAim = plan.aims[firstId];
        const secondAim = plan.aims[secondId];

        expect(firstAim).toBeDefined();
        expect(secondAim).toBeDefined();

        for (const companionId of plan.queue) {
          const aim = plan.aims[companionId]!;
          expect(aim.targetId).not.toBeNull();
          expect(priorityIds.has(aim.targetId!)).toBe(true);
          expect(aim.targetId).toBe(plan.targetIds[companionId]);
          expect(Number.isInteger(aim.arcValue)).toBe(true);
          expect(aim.arcValue).toBeGreaterThanOrEqual(20);
          expect(aim.arcValue).toBeLessThanOrEqual(85);
          expect(Number.isInteger(aim.powerValue)).toBe(true);
          expect(aim.powerValue).toBeGreaterThanOrEqual(35);
          expect(aim.powerValue).toBeLessThanOrEqual(80);
        }

        // Top-level convenience fields mirror the first queued toy's aim
        expect(plan.arcValue).toBe(firstAim!.arcValue);
        expect(plan.powerValue).toBe(firstAim!.powerValue);

        if (firstAim!.targetId !== secondAim!.targetId) {
          sawDistinctTargets = true;
        }
        if (firstAim!.arcValue !== secondAim!.arcValue) {
          sawDistinctArcs = true;
        }
        if (firstAim!.powerValue !== secondAim!.powerValue) {
          sawDistinctPowers = true;
        }
      }

      expect(sawDistinctTargets).toBe(true);
      expect(sawDistinctArcs).toBe(true);
      expect(sawDistinctPowers).toBe(true);
    });

    it('falls back to plain props, then any target, and handles empty lists gracefully', () => {
      const plainPropsOnly: TargetInfo[] = [
        { id: 'wood_1', label: 'Block', icon: '🪵', kind: 'prop', material: 'wood', x: 600, y: 600 },
        { id: 'stinky', label: 'Stinky', icon: '🐊', kind: 'companion', x: 220, y: 600 },
      ];
      const propPlan = buildYoloPlan(['pinky'], plainPropsOnly, createSeededRng(10));
      expect(propPlan.queue).toEqual(['pinky']);
      expect(propPlan.targetIds.pinky).toBe('wood_1');
      expect(propPlan.aims.pinky?.targetId).toBe('wood_1');

      const allyOnly: TargetInfo[] = [
        { id: 'stinky', label: 'Stinky', icon: '🐊', kind: 'companion', x: 220, y: 600 },
      ];
      const allyPlan = buildYoloPlan(['pinky'], allyOnly, createSeededRng(10));
      expect(allyPlan.targetIds.pinky).toBe('stinky');
      expect(allyPlan.aims.pinky?.targetId).toBe('stinky');

      const noTargetsPlan = buildYoloPlan(['stinky'], [], createSeededRng(10));
      expect(noTargetsPlan.queue).toEqual(['stinky']);
      expect(noTargetsPlan.targetIds).toEqual({});
      expect(noTargetsPlan.aims.stinky?.targetId).toBeNull();
      expect(Number.isInteger(noTargetsPlan.aims.stinky?.arcValue)).toBe(true);
      expect(noTargetsPlan.aims.stinky!.arcValue).toBeGreaterThanOrEqual(20);
      expect(noTargetsPlan.aims.stinky!.arcValue).toBeLessThanOrEqual(85);
      expect(Number.isInteger(noTargetsPlan.aims.stinky?.powerValue)).toBe(true);
      expect(noTargetsPlan.aims.stinky!.powerValue).toBeGreaterThanOrEqual(35);
      expect(noTargetsPlan.aims.stinky!.powerValue).toBeLessThanOrEqual(80);

      const emptyPlan = buildYoloPlan([], [], createSeededRng(10));
      expect(emptyPlan.queue).toEqual([]);
      expect(emptyPlan.aims).toEqual({});
      expect(emptyPlan.targetIds).toEqual({});
      expect(['none', 'auto']).toContain(emptyPlan.delayMode);
      expect(emptyPlan.arcValue).toBeGreaterThanOrEqual(20);
      expect(emptyPlan.arcValue).toBeLessThanOrEqual(85);
      expect(emptyPlan.powerValue).toBeGreaterThanOrEqual(35);
      expect(emptyPlan.powerValue).toBeLessThanOrEqual(80);
    });
  });

  describe('computeKittenNextX', () => {
    it('hops a percentage of remaining distance toward Giraffe', () => {
      const giraffeX = 145;
      const kittenX = 1045; // 900px away
      const res = computeKittenNextX(kittenX, giraffeX, 0.34, 58);

      // 1045 + (145 - 1045) * 0.34 = 1045 - 306 = 739
      expect(res.nextX).toBeCloseTo(739, 5);
      expect(res.reachedGiraffe).toBe(false);
    });

    it('snaps to melee reach distance and flags reachedGiraffe from either side', () => {
      // Approaching from right
      const fromRight = computeKittenNextX(220, 145, 0.5, 58);
      // raw next = 220 - 37.5 = 182.5 -> distance 37.5 <= 58 -> snaps to 145 + 58 = 203
      expect(fromRight.reachedGiraffe).toBe(true);
      expect(fromRight.nextX).toBe(145 + 58);

      // Approaching from left
      const fromLeft = computeKittenNextX(80, 145, 0.5, 58);
      // raw next = 80 + 32.5 = 112.5 -> distance 32.5 <= 58 -> snaps to 145 - 58 = 87
      expect(fromLeft.reachedGiraffe).toBe(true);
      expect(fromLeft.nextX).toBe(145 - 58);
    });

    it('clamps hopFraction to [MIN_KITTEN_HOP_FRACTION, MAX_KITTEN_HOP_FRACTION] and converges', () => {
      const tooSmall = computeKittenNextX(1000, 0, 0.001, 50);
      expect(tooSmall.nextX).toBeCloseTo(1000 * (1 - MIN_KITTEN_HOP_FRACTION), 5);
      expect(tooSmall.reachedGiraffe).toBe(false);

      const tooLarge = computeKittenNextX(1000, 100, 5.0, DEFAULT_KITTEN_REACH_DISTANCE_PX);
      expect(MAX_KITTEN_HOP_FRACTION).toBe(1.0);
      expect(tooLarge.reachedGiraffe).toBe(true);
      expect(tooLarge.nextX).toBe(100 + DEFAULT_KITTEN_REACH_DISTANCE_PX);

      // Multi-hop convergence from Dr. Claw's side to Giraffe
      let x = 1050;
      let reached = false;
      let hops = 0;
      while (!reached && hops < 25) {
        const step = computeKittenNextX(x, 145, 0.34, 58);
        x = step.nextX;
        reached = step.reachedGiraffe;
        hops += 1;
      }
      expect(reached).toBe(true);
      expect(x).toBe(145 + 58);
      expect(hops).toBeLessThan(15);
    });
  });

  describe('getCounterMoveLabel', () => {
    it('returns the exact kid-friendly counter move label for each defender', () => {
      expect(getCounterMoveLabel('giraffe')).toBe('Giraffe Kick!');
      expect(getCounterMoveLabel('stinky')).toBe('Stinky Tail Whip!');
      expect(getCounterMoveLabel('pinky')).toBe('Pinky Head Butt!');
    });
  });

  describe('applyDamage', () => {
    it('rounds positive damage, clamps HP at 0, and detects knockout', () => {
      expect(applyDamage(50, 14.6)).toEqual({ nextHp: 35, knockedOut: false });
      expect(applyDamage(10, 15)).toEqual({ nextHp: 0, knockedOut: true });
      expect(applyDamage(20, 0)).toEqual({ nextHp: 20, knockedOut: false });
      expect(applyDamage(20, -5)).toEqual({ nextHp: 20, knockedOut: false });
      expect(applyDamage(20, Number.NaN)).toEqual({ nextHp: 20, knockedOut: false });
    });
  });

  describe('shouldTriggerSuperStink', () => {
    it('returns true only for distinct Stinky + Pinky companion collisions when not already active', () => {
      expect(shouldTriggerSuperStink('companion', 'stinky', 'companion', 'pinky', false)).toBe(
        true,
      );
      expect(shouldTriggerSuperStink('companion', 'pinky', 'companion', 'stinky', false)).toBe(
        true,
      );
    });

    it('returns false for same toy, already active Super Stink, or non-companion entities', () => {
      expect(shouldTriggerSuperStink('companion', 'stinky', 'companion', 'stinky', false)).toBe(
        false,
      );
      expect(shouldTriggerSuperStink('companion', 'pinky', 'companion', 'pinky', false)).toBe(
        false,
      );
      expect(shouldTriggerSuperStink('companion', 'stinky', 'companion', 'pinky', true)).toBe(
        false,
      );
      expect(shouldTriggerSuperStink('companion', 'stinky', 'prop', 'pinky', false)).toBe(false);
      expect(shouldTriggerSuperStink('boss', 'stinky', 'companion', 'pinky', false)).toBe(false);
      expect(shouldTriggerSuperStink('giraffe', 'giraffe', 'companion', 'pinky', false)).toBe(
        false,
      );
    });
  });

  describe('findTargetsInShockRadius', () => {
    const candidates = [
      { id: 'center', x: 500, y: 400 },
      { id: 'inside', x: 600, y: 450 }, // dist = hypot(100, 50) ~= 111.8
      { id: 'boundary', x: 730, y: 400 }, // dist = 230 exactly
      { id: 'outside', x: 731, y: 400 }, // dist = 231
      { id: 'far', x: 100, y: 100 },
    ];

    it('includes entities within or exactly on the Lamp shock radius and excludes outside ones', () => {
      const hits = findTargetsInShockRadius({ x: 500, y: 400 }, 230, candidates);
      expect(hits.map((h) => h.id)).toEqual(['center', 'inside', 'boundary']);
    });

    it('returns empty array for negative or non-finite shock radii', () => {
      expect(findTargetsInShockRadius({ x: 500, y: 400 }, -10, candidates)).toEqual([]);
      expect(findTargetsInShockRadius({ x: 500, y: 400 }, Number.NaN, candidates)).toEqual([]);
      expect(findTargetsInShockRadius({ x: 500, y: 400 }, Number.POSITIVE_INFINITY, candidates)).toEqual(
        [],
      );
    });
  });

  describe('shouldShatterProp', () => {
    it('shatters breakable props at or above threshold and refuses unbreakable (0) thresholds', () => {
      expect(shouldShatterProp(4.5, 4.5)).toBe(true);
      expect(shouldShatterProp(7.2, 4.5)).toBe(true);
      expect(shouldShatterProp(4.49, 4.5)).toBe(false);

      // Threshold 0 means unbreakable (wood, pillow, heavy_box, etc.)
      expect(shouldShatterProp(0, 0)).toBe(false);
      expect(shouldShatterProp(999, 0)).toBe(false);
      expect(shouldShatterProp(10, -2)).toBe(false);
    });
  });

  describe('choosePowerUpEffect & computeReviveHp', () => {
    it('revives a sitting-out companion when revive is requested', () => {
      const decision = choosePowerUpEffect(
        'revive',
        [
          { id: 'stinky', hp: 40, maxHp: 45, sittingOut: false },
          { id: 'pinky', hp: 0, maxHp: 35, sittingOut: true },
        ],
        80,
        100,
      );

      expect(decision).toEqual({ type: 'revive', targetId: 'pinky' });
    });

    it('smartly falls back to heal when revive is requested but nobody is sitting out', () => {
      const decision = choosePowerUpEffect(
        'revive',
        [
          { id: 'stinky', hp: 45, maxHp: 45, sittingOut: false },
          { id: 'pinky', hp: 20, maxHp: 35, sittingOut: false }, // 57.1%
        ],
        90, // 90%
        100,
      );

      expect(decision).toEqual({ type: 'heal', targetId: 'pinky' });
    });

    it('heals the living ally with the lowest HP ratio', () => {
      // Giraffe is at 60/100 (60%), Stinky is at 20/45 (44.4%), Pinky is at 30/35 (85.7%)
      const decision = choosePowerUpEffect(
        'heal',
        [
          { id: 'stinky', hp: 20, maxHp: 45, sittingOut: false },
          { id: 'pinky', hp: 30, maxHp: 35, sittingOut: false },
        ],
        60,
        100,
      );
      expect(decision).toEqual({ type: 'heal', targetId: 'stinky' });

      // Giraffe is lowest ratio (20/100 = 20%)
      const giraffeLowest = choosePowerUpEffect(
        'heal',
        [
          { id: 'stinky', hp: 40, maxHp: 45, sittingOut: false },
          { id: 'pinky', hp: 0, maxHp: 35, sittingOut: true },
        ],
        20,
        100,
      );
      expect(giraffeLowest).toEqual({ type: 'heal', targetId: 'giraffe' });
    });

    it('defaults heal target to giraffe when all living allies are already at full HP', () => {
      const decision = choosePowerUpEffect(
        undefined,
        [
          { id: 'stinky', hp: 45, maxHp: 45, sittingOut: false },
          { id: 'pinky', hp: 35, maxHp: 35, sittingOut: false },
        ],
        100,
        100,
      );
      expect(decision).toEqual({ type: 'heal', targetId: 'giraffe' });
    });

    it('computes revived HP with a minimum of 1', () => {
      expect(computeReviveHp(45, 0.7)).toBe(Math.round(45 * 0.7));
      expect(computeReviveHp(35, 0.7)).toBe(25);
      expect(computeReviveHp(100, 0.7)).toBe(70);
      expect(computeReviveHp(10, 0)).toBe(1);
    });
  });

  describe('classifyHairballHit', () => {
    it('classifies cover (including fan, switch & litter_box), allies, friendly-fire kittens, and ignored entities accurately', () => {
      expect(classifyHairballHit('prop')).toBe('disintegrate_cover');
      expect(classifyHairballHit('wall')).toBe('disintegrate_cover');
      expect(classifyHairballHit('fan')).toBe('disintegrate_cover');
      expect(classifyHairballHit('switch')).toBe('disintegrate_cover');
      expect(classifyHairballHit('litter_box')).toBe('disintegrate_cover');
      expect(classifyHairballHit('giraffe')).toBe('damage_ally');
      expect(classifyHairballHit('companion')).toBe('damage_ally');
      expect(classifyHairballHit('kitten')).toBe('damage_kitten');

      const ignored: EntityKind[] = ['boss', 'shrapnel', 'hairball', 'powerup', 'litter_bit'];
      for (const kind of ignored) {
        expect(classifyHairballHit(kind)).toBe('ignore');
      }
    });
  });

  describe('evaluateBattleOutcome', () => {
    it('returns victory, defeat, ongoing, and favors player on mutual KO', () => {
      expect(evaluateBattleOutcome(80, 0)).toBe('victory');
      expect(evaluateBattleOutcome(80, -10)).toBe('victory');
      expect(evaluateBattleOutcome(0, 50)).toBe('defeat');
      expect(evaluateBattleOutcome(-5, 50)).toBe('defeat');
      expect(evaluateBattleOutcome(100, 120)).toBe('ongoing');
      // Both Stinky & Pinky at 0 HP ends the round in defeat even if Giraffe has HP left
      expect(evaluateBattleOutcome(100, 80, true)).toBe('defeat');
      // Mutual KO still favors the player!
      expect(evaluateBattleOutcome(0, 0)).toBe('victory');
      expect(evaluateBattleOutcome(100, 0, true)).toBe('victory');
      expect(evaluateBattleOutcome(-12, -4)).toBe('victory');
    });
  });

  describe('getHealthBarColor', () => {
    it('transitions cleanly from green (>55%) to yellow (>25%..55%) to red (<=25%)', () => {
      expect(getHealthBarColor(100, 100)).toEqual({
        hex: 0x22c55e,
        css: '#22c55e',
        tier: 'high',
      });
      expect(getHealthBarColor(56, 100).tier).toBe('high');
      expect(getHealthBarColor(55, 100)).toEqual({
        hex: 0xfacc15,
        css: '#eab308',
        tier: 'mid',
      });
      expect(getHealthBarColor(26, 100).tier).toBe('mid');
      expect(getHealthBarColor(25, 100)).toEqual({
        hex: 0xef4444,
        css: '#ef4444',
        tier: 'low',
      });
      expect(getHealthBarColor(0, 100).tier).toBe('low');
    });
  });

  describe('clampAimValue', () => {
    it('rounds and clamps values into [0, 100] and defaults non-finite inputs to 50', () => {
      expect(clampAimValue(0)).toBe(0);
      expect(clampAimValue(50)).toBe(50);
      expect(clampAimValue(100)).toBe(100);
      expect(clampAimValue(49.4)).toBe(49);
      expect(clampAimValue(49.6)).toBe(50);
      expect(clampAimValue(-15)).toBe(0);
      expect(clampAimValue(142)).toBe(100);
      expect(clampAimValue(Number.NaN)).toBe(50);
      expect(clampAimValue(Number.POSITIVE_INFINITY)).toBe(50);
      expect(clampAimValue(Number.NEGATIVE_INFINITY)).toBe(50);
    });
  });

  describe('stepAimValue', () => {
    it('applies positive and negative nudges, rounds, and clamps cleanly at 0 and 100', () => {
      expect(stepAimValue(50, 5)).toBe(55);
      expect(stepAimValue(50, -3)).toBe(47);
      expect(stepAimValue(50, 12.6)).toBe(63);
      expect(stepAimValue(98, 5)).toBe(100);
      expect(stepAimValue(100, 10)).toBe(100);
      expect(stepAimValue(2, -5)).toBe(0);
      expect(stepAimValue(0, -10)).toBe(0);
      expect(stepAimValue(Number.NaN, 5)).toBe(50);
    });
  });

  describe('stepDelayMode', () => {
    it('cycles launch delay mode forward and backward with wrap-around', () => {
      expect(stepDelayMode('none', 1)).toBe('auto');
      expect(stepDelayMode('auto', 1)).toBe('manual');
      expect(stepDelayMode('manual', 1)).toBe('none');

      expect(stepDelayMode('none', -1)).toBe('manual');
      expect(stepDelayMode('manual', -1)).toBe('auto');
      expect(stepDelayMode('auto', -1)).toBe('none');
    });
  });

  describe('cycleFanState', () => {
    it('cycles ceiling fan state off -> slow -> fast -> off', () => {
      expect(cycleFanState('off')).toBe('slow');
      expect(cycleFanState('slow')).toBe('fast');
      expect(cycleFanState('fast')).toBe('off');
    });
  });

  describe('getFanSpeedMultiplier', () => {
    it('maps off -> 1, slow -> slowMult, fast -> fastMult and clamps values < 1 safely to 1', () => {
      expect(getFanSpeedMultiplier('off', 2, 5)).toBe(1);
      expect(getFanSpeedMultiplier('slow', 2, 5)).toBe(2);
      expect(getFanSpeedMultiplier('fast', 2, 5)).toBe(5);

      expect(getFanSpeedMultiplier('slow', 0.4, 5)).toBe(1);
      expect(getFanSpeedMultiplier('fast', 2, -3)).toBe(1);
      expect(getFanSpeedMultiplier('slow', Number.NaN, 5)).toBe(1);
      expect(getFanSpeedMultiplier('fast', 2, Number.POSITIVE_INFINITY)).toBe(1);
    });
  });

  describe('applyFanAcceleration', () => {
    it('leaves velocity unchanged when multiplier <= 1 or non-finite', () => {
      expect(applyFanAcceleration(180, -240, 1, 2000)).toEqual({ x: 180, y: -240 });
      expect(applyFanAcceleration(180, -240, 0.5, 2000)).toEqual({ x: 180, y: -240 });
      expect(applyFanAcceleration(180, -240, -2, 2000)).toEqual({ x: 180, y: -240 });
      expect(applyFanAcceleration(180, -240, Number.NaN, 2000)).toEqual({ x: 180, y: -240 });
    });

    it('scales velocity by 2x and 5x cleanly while preserving direction', () => {
      // 3-4-5 right triangle -> speed = 100, direction = (0.6, -0.8)
      const slowBoost = applyFanAcceleration(60, -80, 2, 2000);
      expect(Math.hypot(slowBoost.x, slowBoost.y)).toBeCloseTo(200, 5);
      expect(slowBoost.x).toBeCloseTo(120, 5);
      expect(slowBoost.y).toBeCloseTo(-160, 5);

      const fastBoost = applyFanAcceleration(60, -80, 5, 2000);
      expect(Math.hypot(fastBoost.x, fastBoost.y)).toBeCloseTo(500, 5);
      expect(fastBoost.x).toBeCloseTo(300, 5);
      expect(fastBoost.y).toBeCloseTo(-400, 5);
      expect(Math.atan2(fastBoost.y, fastBoost.x)).toBeCloseTo(Math.atan2(-80, 60), 6);
    });

    it('clamps boosted speed to maxSpeedPx while preserving direction', () => {
      const clamped = applyFanAcceleration(300, -400, 5, 1200);
      expect(Math.hypot(clamped.x, clamped.y)).toBeCloseTo(1200, 5);
      expect(clamped.x).toBeCloseTo(720, 5);
      expect(clamped.y).toBeCloseTo(-960, 5);
      expect(Math.atan2(clamped.y, clamped.x)).toBeCloseTo(Math.atan2(-400, 300), 6);
    });

    it('applies a safe downward kick clamped to maxSpeedPx for near-zero speed', () => {
      const zeroKick = applyFanAcceleration(0, 0, 2, 2000);
      expect(zeroKick.x).toBe(0);
      expect(zeroKick.y).toBeGreaterThan(0);
      expect(zeroKick.y).toBeCloseTo(560, 5);

      const tinyCappedKick = applyFanAcceleration(0.0002, -0.0003, 5, 900);
      expect(tinyCappedKick.x).toBe(0);
      expect(tinyCappedKick.y).toBeCloseTo(900, 5);
    });
  });

  describe('computePersistentStatMultipliers', () => {
    it('computes base 1.0x / 1.0x / +0 at Lv 0 and scales damage, velocity, and maxHp accurately', () => {
      const base = computePersistentStatMultipliers(createInitialUpgrades());
      expect(base.damageMultiplier).toBeCloseTo(1.0, 6);
      expect(base.velocityMultiplier).toBeCloseTo(1.0, 6);
      expect(base.maxHpBonus).toBe(0);
      expect(base.damageBonusPct).toBe(0);
      expect(base.velocityBonusPct).toBe(0);

      const upgraded = computePersistentStatMultipliers({
        damageLevel: 2,
        velocityLevel: 3,
        maxHpLevel: 2,
      });
      expect(upgraded.damageMultiplier).toBeCloseTo(1.3, 6);
      expect(upgraded.damageBonusPct).toBe(30);
      expect(upgraded.velocityMultiplier).toBeCloseTo(1.3, 6);
      expect(upgraded.velocityBonusPct).toBe(30);
      expect(upgraded.maxHpBonus).toBe(20);
    });

    it('clamps negative and non-finite upgrade levels safely to 0', () => {
      const clamped = computePersistentStatMultipliers({
        damageLevel: -4,
        velocityLevel: -1,
        maxHpLevel: Number.NaN,
      });
      expect(clamped).toEqual({
        damageMultiplier: 1.0,
        velocityMultiplier: 1.0,
        maxHpBonus: 0,
        damageBonusPct: 0,
        velocityBonusPct: 0,
        superLaunchMultiplier: 1.0,
      });
    });
  });

  describe('applyPersistentUpgrade', () => {
    it('immutably increments damage_boost, velocity_boost, and max_hp_boost', () => {
      const initial = createInitialUpgrades();

      const afterDamage = applyPersistentUpgrade(initial, 'damage_boost');
      expect(afterDamage).toEqual({
        damageLevel: 1,
        velocityLevel: 0,
        maxHpLevel: 0,
        superLaunchUnlocked: false,
      });
      expect(initial).toEqual({
        damageLevel: 0,
        velocityLevel: 0,
        maxHpLevel: 0,
        superLaunchUnlocked: false,
      });

      const afterVelocity = applyPersistentUpgrade(afterDamage, 'velocity_boost');
      expect(afterVelocity).toEqual({
        damageLevel: 1,
        velocityLevel: 1,
        maxHpLevel: 0,
        superLaunchUnlocked: false,
      });

      const afterMaxHp = applyPersistentUpgrade(afterVelocity, 'max_hp_boost');
      expect(afterMaxHp).toEqual({
        damageLevel: 1,
        velocityLevel: 1,
        maxHpLevel: 1,
        superLaunchUnlocked: false,
      });

      const stackedDamage = applyPersistentUpgrade(afterMaxHp, 'damage_boost');
      expect(stackedDamage).toEqual({
        damageLevel: 2,
        velocityLevel: 1,
        maxHpLevel: 1,
        superLaunchUnlocked: false,
      });
      expect(afterMaxHp.damageLevel).toBe(1);
    });
  });

  describe('consumable inventory helpers (addConsumableItem, consumeInventoryItem, countTotalConsumables)', () => {
    it('immutably adds and consumes items while refusing to consume at count 0', () => {
      const empty = createEmptyConsumables();
      expect(countTotalConsumables(empty)).toBe(0);

      const addedOne = addConsumableItem(empty, 'cozy_shield');
      expect(addedOne.cozy_shield).toBe(1);
      expect(empty.cozy_shield).toBe(0); // original unmutated

      const addedMore = addConsumableItem(addedOne, 'double_damage', 2);
      expect(addedMore.double_damage).toBe(2);
      expect(addedMore.cozy_shield).toBe(1);

      // Consume an available item
      const consumeOk = consumeInventoryItem(addedMore, 'cozy_shield');
      expect(consumeOk.consumed).toBe(true);
      expect(consumeOk.next.cozy_shield).toBe(0);
      expect(addedMore.cozy_shield).toBe(1); // original unmutated

      // Refuses consuming when count is 0
      const consumeEmpty = consumeInventoryItem(consumeOk.next, 'cozy_shield');
      expect(consumeEmpty.consumed).toBe(false);
      expect(consumeEmpty.next.cozy_shield).toBe(0);
      expect(consumeEmpty.next).not.toBe(consumeOk.next);
    });

    it('sums counts accurately across all 7 consumable items including starter specials', () => {
      const starter = createStarterConsumables();
      expect(starter.stinky_brick_boom).toBe(1);
      expect(starter.pinky_bff).toBe(1);
      expect(countTotalConsumables(starter)).toBe(5);

      let inv = createEmptyConsumables();
      inv = addConsumableItem(inv, 'cozy_shield', 1);
      inv = addConsumableItem(inv, 'double_damage', 2);
      inv = addConsumableItem(inv, 'revive_kit', 3);
      inv = addConsumableItem(inv, 'freeze_enemies', 4);
      inv = addConsumableItem(inv, 'weak_enemies', 5);
      inv = addConsumableItem(inv, 'stinky_brick_boom', 2);
      inv = addConsumableItem(inv, 'pinky_bff', 3);

      expect(countTotalConsumables(inv)).toBe(20);
    });

    it('includes stinky_brick_boom and pinky_bff specials in CONSUMABLE_CATALOG', () => {
      const brickBoom = CONSUMABLE_CATALOG.find((item) => item.id === 'stinky_brick_boom');
      expect(brickBoom).toBeDefined();
      expect(brickBoom!.kind).toBe('special');
      expect(brickBoom!.companionId).toBe('stinky');

      const pinkyBff = CONSUMABLE_CATALOG.find((item) => item.id === 'pinky_bff');
      expect(pinkyBff).toBeDefined();
      expect(pinkyBff!.kind).toBe('special');
      expect(pinkyBff!.companionId).toBe('pinky');
    });
  });

  describe('computeBffKittenNextX', () => {
    it('hops right toward drClawX by hopFraction of remaining distance and clamps hopFraction to [0.05, 1.0]', () => {
      const drClawX = 1115;
      const startX = 215; // 900px away
      const res = computeBffKittenNextX(startX, drClawX, 0.34);

      // 215 + (1115 - 215) * 0.34 = 215 + 306 = 521
      expect(res.nextX).toBeCloseTo(521, 5);
      expect(res.reachedBoss).toBe(false);

      // Clamps below MIN_KITTEN_HOP_FRACTION (0.05)
      const tiny = computeBffKittenNextX(100, 1100, 0.001);
      expect(tiny.nextX).toBeCloseTo(100 + 1000 * MIN_KITTEN_HOP_FRACTION, 5);
      expect(tiny.reachedBoss).toBe(false);

      // Clamps above MAX_KITTEN_HOP_FRACTION (1.0)
      const huge = computeBffKittenNextX(100, 1100, 3.5);
      expect(huge.reachedBoss).toBe(true);
      expect(huge.nextX).toBe(1100 - DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX);
    });

    it('snaps to default reachDistancePx (72) with reachedBoss=true when within pounce range', () => {
      expect(DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX).toBe(72);

      // Approaching Dr. Claw from the left
      const fromLeft = computeBffKittenNextX(1015, 1115, 0.5);
      // raw next = 1065 -> dist 50 <= 72 -> snaps to 1115 - 72 = 1043
      expect(fromLeft.reachedBoss).toBe(true);
      expect(fromLeft.nextX).toBe(1115 - 72);

      // Approaching from the right
      const fromRight = computeBffKittenNextX(1215, 1115, 0.5);
      expect(fromRight.reachedBoss).toBe(true);
      expect(fromRight.nextX).toBe(1115 + 72);
    });

    it('converges across multiple hops from the left side of the bedroom to Dr. Claw', () => {
      const drClawX = 1115;
      let x = 220;
      let reached = false;
      let hops = 0;

      while (!reached && hops < 25) {
        const step = computeBffKittenNextX(x, drClawX, 0.34);
        expect(step.nextX).toBeGreaterThan(x);
        x = step.nextX;
        reached = step.reachedBoss;
        hops += 1;
      }

      expect(reached).toBe(true);
      expect(x).toBe(drClawX - DEFAULT_BFF_KITTEN_REACH_DISTANCE_PX);
      expect(hops).toBeLessThan(15);
    });
  });

  describe('canUseCompanionSpecial', () => {
    it('gates stinky_brick_boom on Stinky being awake regardless of enemy kitten count', () => {
      expect(canUseCompanionSpecial('stinky_brick_boom', false, false, 0)).toEqual({
        allowed: true,
      });
      expect(canUseCompanionSpecial('stinky_brick_boom', false, true, 0)).toEqual({
        allowed: true,
      });
      expect(canUseCompanionSpecial('stinky_brick_boom', true, false, 3)).toEqual({
        allowed: false,
        reason: 'Stinky resting',
      });
      expect(canUseCompanionSpecial('stinky_brick_boom', true, false, 0)).toEqual({
        allowed: false,
        reason: 'Stinky resting',
      });
    });

    it('gates pinky_bff on Pinky being awake and at least 1 enemy kitten being present', () => {
      expect(canUseCompanionSpecial('pinky_bff', false, false, 1)).toEqual({
        allowed: true,
      });
      expect(canUseCompanionSpecial('pinky_bff', true, false, 2)).toEqual({
        allowed: true,
      });
      expect(canUseCompanionSpecial('pinky_bff', false, true, 2)).toEqual({
        allowed: false,
        reason: 'Pinky resting',
      });
      expect(canUseCompanionSpecial('pinky_bff', false, true, 0)).toEqual({
        allowed: false,
        reason: 'Pinky resting',
      });
      expect(canUseCompanionSpecial('pinky_bff', false, false, 0)).toEqual({
        allowed: false,
        reason: 'Need minion',
      });
    });

    it('always allows non-companion consumables', () => {
      const standardItems = [
        'cozy_shield',
        'double_damage',
        'revive_kit',
        'freeze_enemies',
        'weak_enemies',
      ] as const;

      for (const item of standardItems) {
        expect(canUseCompanionSpecial(item, true, true, 0)).toEqual({ allowed: true });
      }
    });
  });

  describe('computeLevelBossHp', () => {
    it('scales boss HP as Level 1 = 1.0x, Level 2 = 1.2x, Level 3 = 1.4x and guards levels < 1', () => {
      expect(computeLevelBossHp(120, 1)).toBe(120);
      expect(computeLevelBossHp(120, 2)).toBe(144);
      expect(computeLevelBossHp(120, 3)).toBe(168);

      expect(computeLevelBossHp(100, 1)).toBe(100);
      expect(computeLevelBossHp(100, 2)).toBe(120);
      expect(computeLevelBossHp(100, 3)).toBe(140);

      expect(computeLevelBossHp(120, 0)).toBe(120);
      expect(computeLevelBossHp(120, -5)).toBe(120);
    });
  });

  describe('pickRandomPowerUpDrop', () => {
    it('deterministically produces both valid persistent upgrades and single-use consumables across 100 seeds', () => {
      const persistentIds = new Set<string>(PERSISTENT_UPGRADE_CATALOG.map((u) => u.id));
      const consumableIds = new Set<string>(CONSUMABLE_CATALOG.map((c) => c.id));

      // Identical seed produces identical drop
      expect(pickRandomPowerUpDrop(createSeededRng(42))).toBe(
        pickRandomPowerUpDrop(createSeededRng(42)),
      );

      let persistentCount = 0;
      let consumableCount = 0;
      const seenDrops = new Set<string>();

      for (let seed = 1; seed <= 100; seed++) {
        const drop = pickRandomPowerUpDrop(createSeededRng(seed));
        const isPersistent = persistentIds.has(drop);
        const isConsumable = consumableIds.has(drop);

        expect(isPersistent || isConsumable).toBe(true);
        if (isPersistent) {
          persistentCount += 1;
        }
        if (isConsumable) {
          consumableCount += 1;
        }
        seenDrops.add(drop);
      }

      expect(persistentCount).toBeGreaterThan(0);
      expect(consumableCount).toBeGreaterThan(0);
      expect(seenDrops.size).toBeGreaterThanOrEqual(5);
    });
  });

  describe('pickLitterBoxEffect', () => {
    it('deterministically returns all 3 valid Litter Box hazard effects across 100 seeds', () => {
      const validEffects = new Set(['spawn_kittens', 'poison_toy', 'kitty_litter_blast']);

      // Identical seed returns identical effect
      expect(pickLitterBoxEffect(createSeededRng(77))).toBe(
        pickLitterBoxEffect(createSeededRng(77)),
      );

      const seen = new Set<string>();
      for (let seed = 1; seed <= 100; seed++) {
        const effect = pickLitterBoxEffect(createSeededRng(seed));
        expect(validEffects.has(effect)).toBe(true);
        seen.add(effect);
      }

      expect(seen).toEqual(validEffects);
    });
  });

  describe('classifyLitterBitHit', () => {
    it('heals enemies, damages heroes (including allied BFF kittens), and bounces off room surfaces', () => {
      expect(classifyLitterBitHit('boss')).toBe('heal_enemy');
      expect(classifyLitterBitHit('kitten')).toBe('heal_enemy');
      expect(classifyLitterBitHit('kitten', false)).toBe('heal_enemy');
      expect(classifyLitterBitHit('kitten', true)).toBe('damage_hero');

      expect(classifyLitterBitHit('giraffe')).toBe('damage_hero');
      expect(classifyLitterBitHit('companion')).toBe('damage_hero');

      const bounceKinds: EntityKind[] = ['wall', 'prop', 'fan', 'switch', 'litter_box'];
      for (const kind of bounceKinds) {
        expect(classifyLitterBitHit(kind)).toBe('bounce');
      }
    });
  });

  describe('computePoisonedStatMultiplier', () => {
    it('returns 1.0 when poisonTurnsLeft <= 0 and clamps poisoned multiplier to [0.2, 1.0] when active', () => {
      expect(computePoisonedStatMultiplier(0, 0.65)).toBe(1.0);
      expect(computePoisonedStatMultiplier(-2, 0.65)).toBe(1.0);
      expect(computePoisonedStatMultiplier(Number.NaN, 0.65)).toBe(1.0);

      expect(computePoisonedStatMultiplier(1, 0.65)).toBeCloseTo(0.65, 6);
      expect(computePoisonedStatMultiplier(2, 0.65)).toBeCloseTo(0.65, 6);

      // Clamps within [0.2, 1.0]
      expect(computePoisonedStatMultiplier(2, 0.05)).toBeCloseTo(0.2, 6);
      expect(computePoisonedStatMultiplier(2, -1)).toBeCloseTo(0.2, 6);
      expect(computePoisonedStatMultiplier(2, 1.5)).toBeCloseTo(1.0, 6);
      expect(computePoisonedStatMultiplier(2, Number.NaN)).toBeCloseTo(1.0, 6);
    });
  });

  describe('computeKittenGuardJumpVelocity', () => {
    const drClawX = 1115;
    const gravityDown = 500; // 12.5 * 40 px/s^2

    it('computes an upward ballistic intercept jump for an incoming rightward attack near Dr. Claw', () => {
      const jump = computeKittenGuardJumpVelocity(
        { x: 960, y: 646 },
        { x: 820, y: 420 },
        { x: 760, y: -120 },
        drClawX,
        gravityDown,
      );

      expect(jump).not.toBeNull();
      expect(jump!.y).toBeLessThanOrEqual(-340);
      expect(jump!.y).toBeGreaterThanOrEqual(-780);
      expect(jump!.x).toBeGreaterThanOrEqual(-260);
      expect(jump!.x).toBeLessThanOrEqual(260);
    });

    it('returns null for leftward, slow, too-far, or already-past projectiles and non-finite inputs', () => {
      // Leftward / slow
      expect(
        computeKittenGuardJumpVelocity(
          { x: 960, y: 646 },
          { x: 820, y: 420 },
          { x: -300, y: -50 },
          drClawX,
          gravityDown,
        ),
      ).toBeNull();
      expect(
        computeKittenGuardJumpVelocity(
          { x: 960, y: 646 },
          { x: 820, y: 420 },
          { x: 110, y: -50 },
          drClawX,
          gravityDown,
        ),
      ).toBeNull();

      // Too far left (< drClawX - 440 = 675)
      expect(
        computeKittenGuardJumpVelocity(
          { x: 960, y: 646 },
          { x: 600, y: 400 },
          { x: 800, y: -100 },
          drClawX,
          gravityDown,
        ),
      ).toBeNull();

      // Already right next to / past Dr. Claw (> drClawX - 36 = 1079)
      expect(
        computeKittenGuardJumpVelocity(
          { x: 960, y: 646 },
          { x: 1090, y: 500 },
          { x: 800, y: 0 },
          drClawX,
          gravityDown,
        ),
      ).toBeNull();

      // Non-finite input
      expect(
        computeKittenGuardJumpVelocity(
          { x: 960, y: 646 },
          { x: Number.NaN, y: 420 },
          { x: 700, y: 0 },
          drClawX,
          gravityDown,
        ),
      ).toBeNull();
    });

    it('clamps extreme high or low intercept velocities within natural cat-leap bounds', () => {
      // Very high incoming projectile -> vy clamps at -780
      const highJump = computeKittenGuardJumpVelocity(
        { x: 850, y: 646 },
        { x: 800, y: 120 },
        { x: 950, y: -400 },
        drClawX,
        gravityDown,
      );
      expect(highJump).not.toBeNull();
      expect(highJump!.y).toBe(-780);
      expect(highJump!.x).toBeGreaterThanOrEqual(-260);
      expect(highJump!.x).toBeLessThanOrEqual(260);

      // Low ground-skimming projectile -> vy still leaps cleanly upward (<= -340)
      const lowJump = computeKittenGuardJumpVelocity(
        { x: 1020, y: 646 },
        { x: 900, y: 640 },
        { x: 600, y: 120 },
        drClawX,
        gravityDown,
      );
      expect(lowJump).not.toBeNull();
      expect(lowJump!.y).toBeLessThanOrEqual(-340);
      expect(lowJump!.y).toBeGreaterThanOrEqual(-780);
    });
  });

  describe('curtain wind cycle (createInitialCurtainWindState & stepCurtainWindState)', () => {
    it('starts resting flush on the wall (billow === 0) and cycles cleanly through all 4 phases', () => {
      const rng = createSeededRng(101);
      let state = createInitialCurtainWindState(rng);

      expect(state.phase).toBe('resting');
      expect(state.billow).toBe(0);
      expect(state.phaseDurationSec).toBeGreaterThanOrEqual(1.8);
      expect(state.phaseDurationSec).toBeLessThanOrEqual(4.2);

      const phaseOrder: string[] = [state.phase];
      let sawBillowingHigh = false;
      let restingStepsChecked = 0;

      // Simulate ~22 seconds at 60 FPS (enough for a full 4-phase loop back to resting)
      const dt = 1 / 60;
      for (let i = 0; i < 1400; i += 1) {
        const next = stepCurtainWindState(state, dt, rng);
        if (next.phase !== state.phase) {
          phaseOrder.push(next.phase);
        }
        state = next;

        if (state.phase === 'resting') {
          expect(state.billow).toBe(0);
          restingStepsChecked += 1;
        }
        if (state.phase === 'billowing') {
          expect(state.billow).toBeGreaterThan(0.6);
          sawBillowingHigh = true;
        }
        expect(state.billow).toBeGreaterThanOrEqual(0);
        expect(state.billow).toBeLessThanOrEqual(1);
      }

      expect(restingStepsChecked).toBeGreaterThan(100);
      expect(sawBillowingHigh).toBe(true);
      expect(phaseOrder.slice(0, 5)).toEqual([
        'resting',
        'blowing_out',
        'billowing',
        'falling_back',
        'resting',
      ]);
    });

    it('produces varied rest and billowing durations across different seeds and decays impactRipple', () => {
      const restDurations = new Set<number>();
      const blowDurations = new Set<number>();

      for (let seed = 1; seed <= 20; seed++) {
        const rng = createSeededRng(seed * 17);
        let state = createInitialCurtainWindState(rng);
        restDurations.add(Number(state.phaseDurationSec.toFixed(3)));

        // Step until entering billowing to capture randomized blow-out & billowing durations
        for (let step = 0; step < 600 && state.phase !== 'billowing'; step++) {
          state = stepCurtainWindState(state, 1 / 60, rng);
        }
        expect(state.phase).toBe('billowing');
        blowDurations.add(Number(state.phaseDurationSec.toFixed(3)));
      }

      expect(restDurations.size).toBeGreaterThan(10);
      expect(blowDurations.size).toBeGreaterThan(10);

      // Impact ripple decays smoothly back toward 0
      const rng = createSeededRng(55);
      let hitState = { ...createInitialCurtainWindState(rng), impactRipple: 1.0 };
      for (let i = 0; i < 90; i++) {
        hitState = stepCurtainWindState(hitState, 1 / 60, rng);
      }
      expect(hitState.impactRipple).toBeLessThan(0.05);
    });
  });

  describe('reaction slow-motion state machine', () => {
    it('drops timeScale during reaction hold and smoothly eases back to 1.0x', () => {
      let state = createInitialSlowMoState();
      expect(state.currentScale).toBe(1);

      state = triggerReactionSlowMo(state, 0.35, 0.5, 0.25);
      expect(state.currentScale).toBeCloseTo(0.35, 4);

      // Halfway through hold: stays at 0.35x
      state = stepReactionSlowMo(state, 0.25);
      expect(state.currentScale).toBeCloseTo(0.35, 4);

      // Mid-way through ease-out: strictly between 0.35 and 1.0
      state = stepReactionSlowMo(state, 0.375);
      expect(state.currentScale).toBeGreaterThan(0.35);
      expect(state.currentScale).toBeLessThan(1);

      // Past hold + ease-out: returns cleanly to 1.0x
      state = stepReactionSlowMo(state, 0.3);
      expect(state.currentScale).toBe(1);
      expect(state.holdRemainingSec).toBe(0);
      expect(state.easeOutRemainingSec).toBe(0);
    });

    it('extends and keeps the stronger slow-mo when overlapping reactions trigger', () => {
      let state = createInitialSlowMoState();
      state = triggerReactionSlowMo(state, 0.45, 0.4, 0.2);
      state = triggerReactionSlowMo(state, 0.32, 0.8, 0.25);
      expect(state.currentScale).toBeCloseTo(0.32, 4);
      expect(state.holdRemainingSec).toBeCloseTo(0.8, 4);
    });
  });

  describe('Kitchen Level, Liv Liv & Odie pure rules', () => {
    it('cycles room theme & default preset across 3 levels (bedroom -> kitchen -> family_room)', () => {
      expect(getLevelRoomTheme(1)).toBe('bedroom');
      expect(getLevelRoomTheme(2)).toBe('kitchen');
      expect(getLevelRoomTheme(3)).toBe('family_room');
      expect(getLevelRoomTheme(4)).toBe('dining_room');
      expect(getLevelRoomTheme(5)).toBe('bedroom');
      expect(getLevelRoomTheme(6)).toBe('kitchen');
      expect(getLevelRoomTheme(7)).toBe('family_room');
      expect(getLevelRoomTheme(8)).toBe('dining_room');
      expect(getLevelRoomTheme(0)).toBe('bedroom');

      expect(getLevelDefaultPreset(1)).toBe('classic_bedroom');
      expect(getLevelDefaultPreset(2)).toBe('kitchen');
      expect(getLevelDefaultPreset(3)).toBe('family_room');
      expect(getLevelDefaultPreset(4)).toBe('dining_room');
      expect(getLevelDefaultPreset(5)).toBe('classic_bedroom');
    });

    it('unlocks Liv Liv on Level 2+ OR whenever the kitchen preset is selected', () => {
      expect(isLivLivUnlocked(1, 'classic_bedroom')).toBe(false);
      expect(isLivLivUnlocked(1, 'super_stink_arena')).toBe(false);
      expect(isLivLivUnlocked(1, 'kitchen')).toBe(true);
      expect(isLivLivUnlocked(2, 'classic_bedroom')).toBe(true);
      expect(isLivLivUnlocked(2, 'kitchen')).toBe(true);
      expect(isLivLivUnlocked(5, 'super_stink_arena')).toBe(true);
    });

    it('advances and checks Liv Liv Dirty Diaper charge cleanly within [0, maxTurns]', () => {
      expect(isDiaperReady(0, 2)).toBe(false);
      expect(isDiaperReady(1, 2)).toBe(false);
      expect(isDiaperReady(2, 2)).toBe(true);
      expect(isDiaperReady(4, 2)).toBe(true);

      const c1 = advanceDiaperCharge(0, 2);
      expect(c1).toBe(1);
      expect(isDiaperReady(c1, 2)).toBe(false);

      const c2 = advanceDiaperCharge(c1, 2);
      expect(c2).toBe(2);
      expect(isDiaperReady(c2, 2)).toBe(true);

      // Does not overflow past maxTurns
      expect(advanceDiaperCharge(c2, 2)).toBe(2);
      // Handles negative/non-finite safely
      expect(advanceDiaperCharge(-5, 2)).toBe(0);
    });

    it('detects whether a companion is resting on Odie Kitchen Mat Shake Zone', () => {
      const odiePos = { x: 1095, y: 584 };
      // On the mat in front of Odie
      expect(isInsideOdieShakeZone({ x: 960, y: 584 }, odiePos, 220)).toBe(true);
      // Right on the left edge of the mat
      expect(isInsideOdieShakeZone({ x: 875, y: 584 }, odiePos, 220)).toBe(true);
      // Under/slightly right of Odie on the mat
      expect(isInsideOdieShakeZone({ x: 1125, y: 635 }, odiePos, 220)).toBe(true);
      // Just off the left edge of the mat -> safe!
      expect(isInsideOdieShakeZone({ x: 874, y: 584 }, odiePos, 220)).toBe(false);
      // Far left -> safe!
      expect(isInsideOdieShakeZone({ x: 500, y: 584 }, odiePos, 220)).toBe(false);
      // Past right edge of mat -> false
      expect(isInsideOdieShakeZone({ x: 1150, y: 584 }, odiePos, 220)).toBe(false);
      // Way up in the air (not on floor mat) -> false
      expect(isInsideOdieShakeZone({ x: 960, y: 260 }, odiePos, 220)).toBe(false);
      // Negative radius -> false
      expect(isInsideOdieShakeZone({ x: 1095, y: 584 }, odiePos, -10)).toBe(false);
    });

    it('computes radial knockback + upward pop for Liv Liv Diaper Blast and returns null outside radius', () => {
      const origin = { x: 700, y: 500 };

      // Outside radius -> null
      expect(computeDiaperBlastVelocity(origin, { x: 950, y: 500 }, 215, 780)).toBeNull();

      // Close right target -> strong rightward + upward pop
      const closeRight = computeDiaperBlastVelocity(origin, { x: 740, y: 500 }, 215, 780);
      expect(closeRight).not.toBeNull();
      expect(closeRight!.x).toBeGreaterThan(500);
      expect(closeRight!.y).toBeLessThan(-180);

      // Farther right target -> weaker due to distance falloff
      const farRight = computeDiaperBlastVelocity(origin, { x: 890, y: 500 }, 215, 780);
      expect(farRight).not.toBeNull();
      expect(farRight!.x).toBeGreaterThan(0);
      expect(farRight!.x).toBeLessThan(closeRight!.x);
      expect(farRight!.y).toBeLessThan(0);

      // Left target -> pushed leftward + upward
      const left = computeDiaperBlastVelocity(origin, { x: 640, y: 500 }, 215, 780);
      expect(left).not.toBeNull();
      expect(left!.x).toBeLessThan(-400);
      expect(left!.y).toBeLessThan(0);

      // Exact center -> pops straight up
      const center = computeDiaperBlastVelocity(origin, origin, 215, 780);
      expect(center).not.toBeNull();
      expect(center!.x).toBeCloseTo(0, 5);
      expect(center!.y).toBeLessThan(-700);
    });

    it('returns the Liv Liv counter move label cleanly', () => {
      expect(getCounterMoveLabel('livliv')).toBe('Liv Liv Diaper Toss!');
    });
  });

  describe('Level 3 Family Room, Pink Oogi & Wide-Room pure rules', () => {
    it('unlocks Permanent Super Launch on Level 3+ or Family Room preset and boosts velocity by 1.42x', () => {
      expect(shouldUnlockSuperLaunch(1, 'classic_bedroom', false)).toBe(false);
      expect(shouldUnlockSuperLaunch(2, 'kitchen', false)).toBe(false);
      expect(shouldUnlockSuperLaunch(3, 'classic_bedroom', false)).toBe(true);
      expect(shouldUnlockSuperLaunch(1, 'family_room', false)).toBe(true);
      expect(shouldUnlockSuperLaunch(3, 'family_room', true)).toBe(false);

      const boosted = computePersistentStatMultipliers({
        damageLevel: 0,
        velocityLevel: 0,
        maxHpLevel: 0,
        superLaunchUnlocked: true,
      });
      expect(boosted.superLaunchMultiplier).toBeCloseTo(1.42, 4);
      expect(boosted.velocityMultiplier).toBeCloseTo(1.42, 4);
      expect(boosted.velocityBonusPct).toBe(42);
    });

    it('picks unblinded Eye Surgery targets and maps Blind status to the right companions', () => {
      expect(pickBlindTarget(false, false, false)).toBe('giraffe');
      expect(pickBlindTarget(true, false, false)).toBeNull();
      expect(pickBlindTarget(true, false, true)).toBe('livliv');
      expect(pickBlindTarget(false, true, true)).toBe('giraffe');
      expect(pickBlindTarget(true, true, true)).toBeNull();

      expect(isCompanionBlinded('stinky', true, false)).toBe(true);
      expect(isCompanionBlinded('pinky', true, false)).toBe(true);
      expect(isCompanionBlinded('livliv', true, false)).toBe(false);
      expect(isCompanionBlinded('livliv', false, true)).toBe(true);
      expect(isCompanionBlinded('stinky', false, true)).toBe(false);
    });

    it('builds valid random Blind aims and chooses Belly Flop when enough Hairy Balls are active', () => {
      const blindAim = buildBlindRandomAim(
        [
          { id: 'dr_claw', label: 'Pink Oogi', icon: '🎀', kind: 'boss', x: 2350, y: 540 },
          { id: 'family_lamp_1', label: 'Lamp', icon: '💡', kind: 'prop', x: 1388, y: 450 },
        ],
        () => 0.4,
      );
      expect(blindAim.targetId).toBeTruthy();
      expect(blindAim.arcValue).toBeGreaterThanOrEqual(15);
      expect(blindAim.arcValue).toBeLessThanOrEqual(92);
      expect(blindAim.powerValue).toBeGreaterThanOrEqual(28);
      expect(blindAim.powerValue).toBeLessThanOrEqual(95);

      expect(shouldOogiBellyFlop(1, 2)).toBe(false);
      expect(shouldOogiBellyFlop(2, 2)).toBe(true);
      expect(computeOogiAttackChoice(2, 2, true)).toBe('belly_flop');
      expect(computeOogiAttackChoice(1, 2, true)).toBe('eye_surgery');
      expect(computeOogiAttackChoice(1, 2, false)).toBe('minion_march');
    });

    it('clamps wide-room camera scrollX cleanly and advances ceiling-crawling Blue Lizards until drop alignment', () => {
      expect(computeWideCameraScrollX(0, 2560, 1280)).toBe(0);
      expect(computeWideCameraScrollX(1280, 2560, 1280)).toBe(640);
      expect(computeWideCameraScrollX(2500, 2560, 1280)).toBe(1280);
      expect(computeWideCameraScrollX(900, 1280, 1280)).toBe(0);

      const far = computeBlueLizardNextCeilingX(2200, 145, 0.34);
      expect(far.nextX).toBeLessThan(2200);
      expect(far.shouldDrop).toBe(false);

      const near = computeBlueLizardNextCeilingX(240, 145, 0.34);
      expect(near.shouldDrop).toBe(true);
    });

    it('prevents environmental props from damaging Hairy Balls while still damaging kittens & lizards', () => {
      expect(canPropDamageMinion('hairy_ball')).toBe(false);
      expect(canPropDamageMinion('kitten')).toBe(true);
      expect(canPropDamageMinion('blue_lizard')).toBe(true);
    });

    it('follows the actively flying / most recently launched toy instead of averaging two opposite-side toys', () => {
      // Stinky bounced back left and slowed down, Pinky launched 2nd and cleared the table flying right!
      expect(
        pickCameraLaunchFocusX(
          [
            { id: 'stinky', x: 320, speedPx: 80 },
            { id: 'pinky', x: 2150, speedPx: 820 },
          ],
          'pinky',
        ),
      ).toBe(2150);

      // Even if Stinky is still rolling fast backwards left, Pinky (most recently launched fast toy) keeps focus!
      expect(
        pickCameraLaunchFocusX(
          [
            { id: 'stinky', x: 400, speedPx: 300 },
            { id: 'pinky', x: 1980, speedPx: 740 },
          ],
          'pinky',
        ),
      ).toBe(1980);

      // If Pinky stopped moving while Stinky is still soaring fast, camera switches to Stinky!
      expect(
        pickCameraLaunchFocusX(
          [
            { id: 'stinky', x: 1850, speedPx: 600 },
            { id: 'pinky', x: 520, speedPx: 40 },
          ],
          'pinky',
        ),
      ).toBe(1850);

      expect(pickCameraLaunchFocusX([], null)).toBeNull();
    });

    it('lets awake Stinky or Pinky block Pink Oogi Eye Surgery gravity wave on contact (ignoring Liv Liv & sitting-out toys)', () => {
      const blockers = [
        { id: 'stinky' as const, x: 920, y: 540, radiusPx: 34, sittingOut: false },
        { id: 'pinky' as const, x: 213, y: 636, radiusPx: 26, sittingOut: false },
        { id: 'livliv' as const, x: 269, y: 622, radiusPx: 26, sittingOut: false },
      ];

      // Wave hits Stinky hopping back mid-room -> blocked!
      expect(findEyeWaveBlocker({ x: 940, y: 545 }, 28, blockers)).toBe('stinky');
      // Wave aimed at Giraffe's eye level (y=552) passes safely over resting Pinky (y=636)
      expect(findEyeWaveBlocker({ x: 213, y: 552 }, 28, blockers)).toBeNull();
      // Wave passing directly through Pinky -> blocked!
      expect(findEyeWaveBlocker({ x: 225, y: 628 }, 28, blockers)).toBe('pinky');
      // Wave passing through Liv Liv is NOT blocked by Liv Liv
      expect(findEyeWaveBlocker({ x: 269, y: 622 }, 28, blockers)).toBeNull();
      // Sitting-out companion cannot block
      expect(
        findEyeWaveBlocker({ x: 920, y: 540 }, 28, [
          { id: 'stinky', x: 920, y: 540, radiusPx: 34, sittingOut: true },
        ]),
      ).toBeNull();
    });

    it('unlocks Liv Liv Blowout starting on Level 3 (Family Room & Dining Room) and keeps it locked on Level 2 Kitchen', () => {
      expect(isLivLivBlowoutUnlocked(1, 'classic_bedroom')).toBe(false);
      expect(isLivLivBlowoutUnlocked(2, 'kitchen')).toBe(false);
      expect(isLivLivBlowoutUnlocked(4, 'kitchen')).toBe(false);
      expect(isLivLivBlowoutUnlocked(3, 'family_room')).toBe(true);
      expect(isLivLivBlowoutUnlocked(2, 'family_room')).toBe(true);
      expect(isLivLivBlowoutUnlocked(4, 'dining_room')).toBe(true);
    });

    it('charges Liv Liv Blowout over 5 rounds, fires straight right when sighted, randomly left/right when blind, and computes 2.5x default damage', () => {
      let charge = 0;
      for (let i = 0; i < 4; i += 1) {
        charge = advanceBlowoutCharge(charge, 5);
        expect(isBlowoutReady(charge, 5)).toBe(false);
      }
      charge = advanceBlowoutCharge(charge, 5);
      expect(charge).toBe(5);
      expect(isBlowoutReady(charge, 5)).toBe(true);
      expect(advanceBlowoutCharge(charge, 5)).toBe(5);

      // Sighted always aims right toward enemies
      expect(pickBlowoutDirection(false, () => 0.01)).toBe('right');
      expect(pickBlowoutDirection(false, () => 0.99)).toBe('right');

      // Blind randomly selects left or right
      expect(pickBlowoutDirection(true, () => 0.1)).toBe('left');
      expect(pickBlowoutDirection(true, () => 0.8)).toBe('right');

      // 2.5x damage calculation (cut in half from 5x so it doesn't one-shot)
      expect(computeBlowoutDamage(24, 2.5, 1, false)).toBe(60);
      expect(computeBlowoutDamage(24, 2.5, 1, true)).toBe(120);
      expect(computeBlowoutDamage(24)).toBe(60);

      // Liv Liv is selectable whenever EITHER Diaper Bomb OR Blowout is ready (and not sitting out)
      expect(canSelectLivLiv(false, false, false)).toBe(false);
      expect(canSelectLivLiv(true, false, false)).toBe(true);
      expect(canSelectLivLiv(false, true, false)).toBe(true);
      expect(canSelectLivLiv(true, true, false)).toBe(true);
      expect(canSelectLivLiv(true, true, true)).toBe(false);

      // Attack mode ALWAYS uses Blowout when Blowout is ready (including when both are ready), else Diaper Bomb
      expect(resolveLivLivAttackMode(false, true)).toBe('blowout');
      expect(resolveLivLivAttackMode(true, true)).toBe('blowout');
      expect(resolveLivLivAttackMode(true, false)).toBe('diaper_bomb');
      expect(resolveLivLivAttackMode(false, false)).toBe('diaper_bomb');
    });
  });

  describe('Level 4 Dining Room & Mrs. Hass boss rules', () => {
    it('always strafes Mrs. Hass to a different lane than her current lane', () => {
      for (const startLane of [-340, 0, 340]) {
        for (const r of [0, 0.49, 0.51, 0.99]) {
          const next = pickMrsHassNextLane(startLane, () => r);
          expect(next).not.toBe(startLane);
        }
      }
    });

    it('only allows Mrs. Hass to duck behind the dining table when behind center lane', () => {
      expect(shouldMrsHassDuck(-340, 1.0, () => 0)).toBe(false);
      expect(shouldMrsHassDuck(340, 1.0, () => 0)).toBe(false);
      expect(shouldMrsHassDuck(0, 0.5, () => 0.1)).toBe(true);
      expect(shouldMrsHassDuck(0, 0.5, () => 0.9)).toBe(false);
    });

    it('blocks low shots when Mrs. Hass ducks behind the table, while letting high lobs and Blowout hit', () => {
      expect(isShotBlockedByTableDuck(true, 110, 142, false)).toBe(true);
      expect(isShotBlockedByTableDuck(true, 210, 142, false)).toBe(false);
      expect(isShotBlockedByTableDuck(true, 90, 142, true)).toBe(false);
      expect(isShotBlockedByTableDuck(false, 90, 142, false)).toBe(false);
    });

    it('avoids repeating smoke_screen while smoke is already active and rotates attacks', () => {
      for (const r of [0, 0.33, 0.66, 0.99]) {
        const atk = pickMrsHassAttack(2, null, () => r);
        expect(atk).not.toBe('smoke_screen');
      }
      const nextAfterBurp = pickMrsHassAttack(0, 'cat_food_burp', () => 0);
      expect(nextAfterBurp).not.toBe('cat_food_burp');
    });

    it('moves Mrs. Hass AFTER her attack only for smoke_screen so she relocates unseen', () => {
      expect(shouldMrsHassMoveAfterAttack('smoke_screen')).toBe(true);
      expect(shouldMrsHassMoveAfterAttack('cat_food_burp')).toBe(false);
      expect(shouldMrsHassMoveAfterAttack('bra_slingshot')).toBe(false);
      expect(shouldMrsHassMoveAfterAttack('litter_clumps')).toBe(false);
    });

    it('randomizes Dining Room YOLO aim widely and never cheats by peeking at Mrs. Hass during Smoke Screen', () => {
      // During Smoke Screen, output depends ONLY on RNG and is identical regardless of Mrs. Hass's true lane
      const seqA = [0.15, 0.72];
      let idxA = 0;
      const blindLeft = buildDiningYoloAim(2, -340, () => seqA[idxA++] ?? 0.5);

      const seqB = [0.15, 0.72];
      let idxB = 0;
      const blindRight = buildDiningYoloAim(2, 340, () => seqB[idxB++] ?? 0.5);

      expect(blindLeft).toEqual(blindRight);
      expect(blindLeft.aimX).toBeGreaterThanOrEqual(-440);
      expect(blindLeft.aimX).toBeLessThanOrEqual(440);
      expect(blindLeft.aimZ).toBeGreaterThanOrEqual(440);
      expect(blindLeft.aimZ).toBeLessThanOrEqual(960);

      // Even when clear, YOLO spreads widely across X and Z instead of always locking exact boss position
      const rng = createSeededRng(42);
      const xs: number[] = [];
      const zs: number[] = [];
      for (let i = 0; i < 30; i += 1) {
        const res = buildDiningYoloAim(0, 0, rng);
        xs.push(res.aimX);
        zs.push(res.aimZ);
      }
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(450);
      expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(300);
    });
  });

  describe('shouldSkipPlayerTurnNoActions', () => {
    it('skips player turn when Stinky and Pinky are sitting out and Liv Liv has no charged attack', () => {
      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'livliv', unlocked: true, sittingOut: false, hp: 40, canAct: false },
        ]),
      ).toBe(true);
    });

    it('does NOT skip when Liv Liv has an attack charged (diaper or blowout ready)', () => {
      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'livliv', unlocked: true, sittingOut: false, hp: 40, canAct: true },
        ]),
      ).toBe(false);
    });

    it('does NOT skip when Stinky or Pinky is revived / active even if Liv Liv is uncharged', () => {
      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: false, hp: 25, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'livliv', unlocked: true, sittingOut: false, hp: 40, canAct: false },
        ]),
      ).toBe(false);

      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: false, hp: 20, canAct: true },
          { id: 'livliv', unlocked: true, sittingOut: false, hp: 40, canAct: false },
        ]),
      ).toBe(false);
    });

    it('does NOT skip when all unlocked companions are down (that is defeat, not skip)', () => {
      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'livliv', unlocked: true, sittingOut: true, hp: 0, canAct: false },
        ]),
      ).toBe(false);

      expect(
        shouldSkipPlayerTurnNoActions([
          { id: 'stinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'pinky', unlocked: true, sittingOut: true, hp: 0, canAct: true },
          { id: 'livliv', unlocked: false, sittingOut: false, hp: 40, canAct: false },
        ]),
      ).toBe(false);
    });
  });

  describe('multi-playthrough 4-level cycling', () => {
    it('cycles Bedroom -> Kitchen -> Family Room -> Dining Room continuously across Level 1..12', () => {
      const expectedPresets = [
        'classic_bedroom', // Level 1: Dr. Claw
        'kitchen', // Level 2: Odie
        'family_room', // Level 3: Pink Oogi
        'dining_room', // Level 4: Mrs. Hass
        'classic_bedroom', // Level 5: Dr. Claw
        'kitchen', // Level 6: Odie
        'family_room', // Level 7: Pink Oogi
        'dining_room', // Level 8: Mrs. Hass
        'classic_bedroom', // Level 9: Dr. Claw
        'kitchen', // Level 10: Odie
        'family_room', // Level 11: Pink Oogi
        'dining_room', // Level 12: Mrs. Hass
      ];

      expectedPresets.forEach((preset, idx) => {
        const levelNumber = idx + 1;
        expect(getLevelDefaultPreset(levelNumber)).toBe(preset);
      });
    });
  });
});
