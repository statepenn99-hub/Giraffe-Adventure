import { describe, expect, it } from 'vitest';
import {
  createDefaultTuningConfig,
  FLOOR_Y,
  WORLD_WIDTH,
} from '../src/config/defaults.ts';
import {
  applyLinearBounceDecay,
  arcValueToApexOffsetPx,
  computeLaunchVelocity,
  computeVelocityScaledImpact,
  MAX_ARC_APEX_PX,
  MAX_POWER_MULTIPLIER,
  MID_ARC_APEX_PX,
  MID_POWER_MULTIPLIER,
  MIN_ARC_APEX_PX,
  MIN_POWER_MULTIPLIER,
  powerValueToMultiplier,
  sampleTrajectoryPoints,
} from '../src/physics/trajectory.ts';
import type { Vec2 } from '../src/types/game.ts';

function evaluateBallisticPosition(
  origin: Vec2,
  velocity: Vec2,
  gravityDownPxPerSec2: number,
  t: number,
): Vec2 {
  return {
    x: origin.x + velocity.x * t,
    y: origin.y + velocity.y * t + 0.5 * gravityDownPxPerSec2 * t * t,
  };
}

describe('trajectory math', () => {
  const gravityPx = 12.5 * 40; // 500 px/s^2 downward in Phaser screen coordinates

  describe('arcValueToApexOffsetPx', () => {
    it('maps anchor values 0 -> 25, 50 -> 155, 100 -> 340 and interpolates smoothly', () => {
      expect(arcValueToApexOffsetPx(0)).toBeCloseTo(MIN_ARC_APEX_PX, 6);
      expect(arcValueToApexOffsetPx(0)).toBeCloseTo(25, 6);
      expect(arcValueToApexOffsetPx(50)).toBeCloseTo(MID_ARC_APEX_PX, 6);
      expect(arcValueToApexOffsetPx(50)).toBeCloseTo(155, 6);
      expect(arcValueToApexOffsetPx(100)).toBeCloseTo(MAX_ARC_APEX_PX, 6);
      expect(arcValueToApexOffsetPx(100)).toBeCloseTo(340, 6);

      // Midpoints of each piecewise linear half
      expect(arcValueToApexOffsetPx(25)).toBeCloseTo(90, 6);
      expect(arcValueToApexOffsetPx(75)).toBeCloseTo(247.5, 6);
    });

    it('clamps below 0 and above 100, and defaults non-finite inputs to 50', () => {
      expect(arcValueToApexOffsetPx(-25)).toBeCloseTo(25, 6);
      expect(arcValueToApexOffsetPx(150)).toBeCloseTo(340, 6);
      expect(arcValueToApexOffsetPx(Number.NaN)).toBeCloseTo(155, 6);
      expect(arcValueToApexOffsetPx(Number.POSITIVE_INFINITY)).toBeCloseTo(155, 6);
      expect(arcValueToApexOffsetPx(Number.NEGATIVE_INFINITY)).toBeCloseTo(155, 6);
    });

    it('increases strictly monotonically across 0..100', () => {
      let prev = arcValueToApexOffsetPx(0);
      for (let v = 1; v <= 100; v++) {
        const next = arcValueToApexOffsetPx(v);
        expect(next).toBeGreaterThan(prev);
        prev = next;
      }
    });
  });

  describe('powerValueToMultiplier', () => {
    it('maps anchor values 0 -> 0.55, 50 -> 1.0, 100 -> 1.45 and interpolates smoothly', () => {
      expect(powerValueToMultiplier(0)).toBeCloseTo(MIN_POWER_MULTIPLIER, 6);
      expect(powerValueToMultiplier(0)).toBeCloseTo(0.55, 6);
      expect(powerValueToMultiplier(50)).toBeCloseTo(MID_POWER_MULTIPLIER, 6);
      expect(powerValueToMultiplier(50)).toBeCloseTo(1.0, 6);
      expect(powerValueToMultiplier(100)).toBeCloseTo(MAX_POWER_MULTIPLIER, 6);
      expect(powerValueToMultiplier(100)).toBeCloseTo(1.45, 6);

      expect(powerValueToMultiplier(25)).toBeCloseTo(0.775, 6);
      expect(powerValueToMultiplier(75)).toBeCloseTo(1.225, 6);
    });

    it('clamps below 0 and above 100, and defaults non-finite inputs to 50', () => {
      expect(powerValueToMultiplier(-50)).toBeCloseTo(0.55, 6);
      expect(powerValueToMultiplier(250)).toBeCloseTo(1.45, 6);
      expect(powerValueToMultiplier(Number.NaN)).toBeCloseTo(1.0, 6);
      expect(powerValueToMultiplier(Number.POSITIVE_INFINITY)).toBeCloseTo(1.0, 6);
      expect(powerValueToMultiplier(Number.NEGATIVE_INFINITY)).toBeCloseTo(1.0, 6);
    });

    it('increases strictly monotonically across 0..100', () => {
      let prev = powerValueToMultiplier(0);
      for (let v = 1; v <= 100; v++) {
        const next = powerValueToMultiplier(v);
        expect(next).toBeGreaterThan(prev);
        prev = next;
      }
    });
  });

  describe('computeLaunchVelocity & sampleTrajectoryPoints', () => {
    it.each([0, 25, 50, 75, 100])(
      'accurately hits target at arcValue=%i and powerValue=50 when unclamped',
      (arcValue) => {
        const origin: Vec2 = { x: 145, y: 590 };
        const target: Vec2 = { x: 860, y: 560 };
        const maxSpeedPx = 3000;

        const vel = computeLaunchVelocity(
          origin,
          target,
          gravityPx,
          maxSpeedPx,
          arcValue,
          50,
        );

        expect(vel.x).toBeGreaterThan(0);
        expect(vel.y).toBeLessThan(0); // launched upward in +Y-down screen space

        // Exact flight time to target x
        const tHit = (target.x - origin.x) / vel.x;
        expect(tHit).toBeGreaterThan(0);

        const posAtHit = evaluateBallisticPosition(origin, vel, gravityPx, tHit);
        expect(posAtHit.x).toBeCloseTo(target.x, 4);
        expect(posAtHit.y).toBeCloseTo(target.y, 4);

        // Verify apex height matches expected arcValueToApexOffsetPx(arcValue)
        const tApex = -vel.y / gravityPx;
        const apexPos = evaluateBallisticPosition(origin, vel, gravityPx, tApex);
        const expectedApexY = Math.max(
          45,
          Math.min(origin.y, target.y) - arcValueToApexOffsetPx(arcValue),
        );
        expect(apexPos.y).toBeCloseTo(expectedApexY, 4);
      },
    );

    it('produces progressively higher apexes (smaller screen Y) as arcValue increases from 0 to 100', () => {
      const origin: Vec2 = { x: 145, y: 590 };
      const target: Vec2 = { x: 750, y: 590 };
      const maxSpeedPx = 3000;

      const apexYFor = (arcValue: number): number => {
        const vel = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx, arcValue, 50);
        const tApex = -vel.y / gravityPx;
        return evaluateBallisticPosition(origin, vel, gravityPx, tApex).y;
      };

      const sampleArcs = [0, 25, 50, 75, 100];
      const apexYs = sampleArcs.map(apexYFor);

      // In screen coords (+Y down), higher arc = strictly smaller Y
      for (let i = 1; i < apexYs.length; i++) {
        expect(apexYs[i]).toBeLessThan(apexYs[i - 1]);
      }
    });

    it('scales velocity magnitude smoothly across powerValue (10, 50, 90) while preserving launch direction', () => {
      const origin: Vec2 = { x: 145, y: 590 };
      const target: Vec2 = { x: 720, y: 520 };
      const maxSpeedPx = 5000; // high enough to avoid clamping

      const v10 = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx, 50, 10);
      const v50 = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx, 50, 50);
      const v90 = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx, 50, 90);

      const s10 = Math.hypot(v10.x, v10.y);
      const s50 = Math.hypot(v50.x, v50.y);
      const s90 = Math.hypot(v90.x, v90.y);

      expect(s10).toBeLessThan(s50);
      expect(s50).toBeLessThan(s90);
      expect(s10 / s50).toBeCloseTo(powerValueToMultiplier(10), 5);
      expect(s90 / s50).toBeCloseTo(powerValueToMultiplier(90), 5);

      // Default omitted args match (50, 50)
      const vDefault = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx);
      expect(vDefault.x).toBeCloseTo(v50.x, 6);
      expect(vDefault.y).toBeCloseTo(v50.y, 6);

      // Launch direction is identical across power values when unclamped
      const angle10 = Math.atan2(v10.y, v10.x);
      const angle50 = Math.atan2(v50.y, v50.x);
      const angle90 = Math.atan2(v90.y, v90.x);
      expect(angle10).toBeCloseTo(angle50, 6);
      expect(angle90).toBeCloseTo(angle50, 6);
    });

    it('clamps speed to maxSpeedPx while preserving launch direction', () => {
      const origin: Vec2 = { x: 145, y: 590 };
      const target: Vec2 = { x: 1120, y: 200 };

      const unclamped = computeLaunchVelocity(origin, target, gravityPx, 10000, 100, 90);
      const unclampedSpeed = Math.hypot(unclamped.x, unclamped.y);
      const maxSpeedPx = 750;
      expect(unclampedSpeed).toBeGreaterThan(maxSpeedPx);

      const clamped = computeLaunchVelocity(origin, target, gravityPx, maxSpeedPx, 100, 90);
      const clampedSpeed = Math.hypot(clamped.x, clamped.y);

      expect(clampedSpeed).toBeCloseTo(maxSpeedPx, 5);
      expect(Math.atan2(clamped.y, clamped.x)).toBeCloseTo(
        Math.atan2(unclamped.y, unclamped.x),
        6,
      );
    });

    it('clamps apex safely below the ceiling for high targets', () => {
      const origin: Vec2 = { x: 145, y: 120 };
      const target: Vec2 = { x: 500, y: 80 };
      const vel = computeLaunchVelocity(origin, target, gravityPx, 3000, 100, 50);
      const tApex = -vel.y / gravityPx;
      const apexY = evaluateBallisticPosition(origin, vel, gravityPx, tApex).y;

      expect(apexY).toBeGreaterThanOrEqual(45 - 1e-4);
    });

    it('handles zero gravity and zero-distance targets cleanly', () => {
      const zeroDist = computeLaunchVelocity(
        { x: 200, y: 300 },
        { x: 200, y: 300 },
        0,
        1000,
        50,
        50,
      );
      expect(zeroDist).toEqual({ x: 0, y: 0 });

      const straight = computeLaunchVelocity(
        { x: 100, y: 300 },
        { x: 400, y: 300 },
        0,
        1000,
        50,
        50,
      );
      expect(straight.x).toBeGreaterThan(0);
      expect(straight.y).toBeCloseTo(0, 6);
    });

    it('samples trajectory points matching ballistic kinematics and stops at room bounds', () => {
      const origin: Vec2 = { x: 145, y: 590 };
      const target: Vec2 = { x: 760, y: 560 };
      const vel = computeLaunchVelocity(origin, target, gravityPx, 3000, 50, 50);

      const stepSec = 0.05;
      const points = sampleTrajectoryPoints(origin, vel, gravityPx, 40, stepSec);

      expect(points.length).toBeGreaterThan(5);
      points.forEach((pt, idx) => {
        const t = (idx + 1) * stepSec;
        const expected = evaluateBallisticPosition(origin, vel, gravityPx, t);
        expect(pt.x).toBeCloseTo(expected.x, 5);
        expect(pt.y).toBeCloseTo(expected.y, 5);
        expect(pt.x).toBeGreaterThanOrEqual(0);
        expect(pt.x).toBeLessThanOrEqual(WORLD_WIDTH);
        expect(pt.y).toBeLessThanOrEqual(FLOOR_Y + 20);
      });

      // Closest sampled point should pass very close to the target
      const minDistToTarget = Math.min(
        ...points.map((p) => Math.hypot(p.x - target.x, p.y - target.y)),
      );
      expect(minDistToTarget).toBeLessThan(25);
    });

    it('stops sampling immediately when trajectory exits left/right/floor bounds', () => {
      const rightExit = sampleTrajectoryPoints(
        { x: WORLD_WIDTH - 10, y: 300 },
        { x: 800, y: 0 },
        gravityPx,
        24,
        0.1,
      );
      expect(rightExit).toHaveLength(0);

      const leftExit = sampleTrajectoryPoints(
        { x: 10, y: 300 },
        { x: -800, y: 0 },
        gravityPx,
        24,
        0.1,
      );
      expect(leftExit).toHaveLength(0);

      const floorExit = sampleTrajectoryPoints(
        { x: 400, y: FLOOR_Y },
        { x: 0, y: 600 },
        gravityPx,
        24,
        0.1,
      );
      expect(floorExit).toHaveLength(0);
    });
  });

  describe('applyLinearBounceDecay', () => {
    it('subtracts an exact linear fraction of maxSpeedPx per bounce while preserving direction', () => {
      const maxSpeed = 1000;
      const decayFraction = 0.2;
      // 3-4-5 right triangle -> speed = 1000, direction = (0.6, -0.8)
      const first = applyLinearBounceDecay(600, -800, maxSpeed, decayFraction);
      const firstSpeed = Math.hypot(first.x, first.y);

      expect(firstSpeed).toBeCloseTo(800, 5);
      expect(first.x / firstSpeed).toBeCloseTo(0.6, 5);
      expect(first.y / firstSpeed).toBeCloseTo(-0.8, 5);

      const second = applyLinearBounceDecay(first.x, first.y, maxSpeed, decayFraction);
      expect(Math.hypot(second.x, second.y)).toBeCloseTo(600, 5);
    });

    it('strictly reaches 0 in a finite number of bounces for Pinky and Bouncy Ball (no infinite bounce loop)', () => {
      const config = createDefaultTuningConfig();
      const testCases = [
        {
          name: 'Pinky',
          maxSpeedPx: config.pinky.maxLaunchSpeedPx,
          decayFraction: config.pinky.bounceDecayFractionOfMax,
        },
        {
          name: 'Bouncy Ball',
          maxSpeedPx: config.materials.rubber.maxReferenceSpeedPx,
          decayFraction: config.materials.rubber.bounceDecayFractionOfMax,
        },
      ];

      for (const tc of testCases) {
        expect(tc.decayFraction).toBeGreaterThan(0);

        // Start at full max speed at a diagonal angle
        let vx = tc.maxSpeedPx * Math.cos(Math.PI / 5);
        let vy = -tc.maxSpeedPx * Math.sin(Math.PI / 5);
        const expectedMaxBounces = Math.ceil(1 / tc.decayFraction);

        let bounces = 0;
        let prevSpeed = Math.hypot(vx, vy);

        while (prevSpeed > 0 && bounces < 100) {
          const next = applyLinearBounceDecay(vx, vy, tc.maxSpeedPx, tc.decayFraction);
          const nextSpeed = Math.hypot(next.x, next.y);
          expect(nextSpeed).toBeLessThan(prevSpeed);

          if (nextSpeed > 0) {
            // Direction preserved on every non-zero bounce
            expect(Math.atan2(next.y, next.x)).toBeCloseTo(Math.atan2(vy, vx), 6);
          }

          vx = next.x;
          vy = next.y;
          prevSpeed = nextSpeed;
          bounces += 1;
        }

        expect(prevSpeed).toBe(0);
        expect(Math.abs(vx)).toBe(0);
        expect(Math.abs(vy)).toBe(0);
        expect(bounces).toBe(expectedMaxBounces);
      }
    });

    it('returns velocity unchanged when decayFraction <= 0 or speed is near zero', () => {
      expect(applyLinearBounceDecay(300, -400, 1000, 0)).toEqual({ x: 300, y: -400 });
      expect(applyLinearBounceDecay(300, -400, 1000, -0.1)).toEqual({ x: 300, y: -400 });
      expect(applyLinearBounceDecay(0, 0, 1000, 0.2)).toEqual({ x: 0, y: 0 });
    });
  });

  describe('computeVelocityScaledImpact', () => {
    it('scales impact monotonically with speed and respects min/max bounds', () => {
      const maxRef = 800;
      const base = 20;

      const crawl = computeVelocityScaledImpact(10, maxRef, base); // clamped to 0.2x = 4
      const slow = computeVelocityScaledImpact(320, maxRef, base); // 0.4x = 8
      const ref = computeVelocityScaledImpact(800, maxRef, base); // 1.0x = 20
      const fast = computeVelocityScaledImpact(1200, maxRef, base); // 1.5x = 30
      const supersonic = computeVelocityScaledImpact(5000, maxRef, base); // clamped to 1.75x = 35

      expect(crawl).toBeCloseTo(base * 0.2, 5);
      expect(slow).toBeCloseTo(8, 5);
      expect(ref).toBeCloseTo(20, 5);
      expect(fast).toBeCloseTo(30, 5);
      expect(supersonic).toBeCloseTo(base * 1.75, 5);

      expect(crawl).toBeLessThan(slow);
      expect(slow).toBeLessThan(ref);
      expect(ref).toBeLessThan(fast);
      expect(fast).toBeLessThan(supersonic);
    });

    it('supports custom minFactor/maxFactor and guards against zero maxRefSpeedPx', () => {
      expect(computeVelocityScaledImpact(0, 1000, 50, 0.5, 2.0)).toBeCloseTo(25, 5);
      expect(computeVelocityScaledImpact(9999, 1000, 50, 0.5, 2.0)).toBeCloseTo(100, 5);
      expect(computeVelocityScaledImpact(10, 0, 10, 0.2, 1.5)).toBeCloseTo(15, 5);
    });
  });
});
