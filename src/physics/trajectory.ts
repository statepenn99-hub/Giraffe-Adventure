import { FLOOR_Y, WORLD_WIDTH } from '../config/defaults.ts';
import { DEFAULT_ARC_VALUE, DEFAULT_POWER_VALUE, type Vec2 } from '../types/game.ts';

export const MIN_ARC_APEX_PX = 25;
export const MID_ARC_APEX_PX = 155;
export const MAX_ARC_APEX_PX = 340;

export const MIN_POWER_MULTIPLIER = 0.55;
export const MID_POWER_MULTIPLIER = 1.0;
export const MAX_POWER_MULTIPLIER = 1.45;

const MIN_APEX_Y_PX = 45;
const MIN_VERTICAL_DELTA_PX = 4;

/**
 * Maps a continuous 0..100 arc setting to an apex offset in pixels above min(origin.y, target.y).
 * 0 -> 25px (flat/direct), 50 -> 155px (comfortable normal), 100 -> 340px (high lob).
 */
export function arcValueToApexOffsetPx(arcValue: number): number {
  const safe = Number.isFinite(arcValue) ? arcValue : DEFAULT_ARC_VALUE;
  const clamped = Math.min(100, Math.max(0, safe));
  if (clamped <= 50) {
    const t = clamped / 50;
    return MIN_ARC_APEX_PX + (MID_ARC_APEX_PX - MIN_ARC_APEX_PX) * t;
  }
  const t = (clamped - 50) / 50;
  return MID_ARC_APEX_PX + (MAX_ARC_APEX_PX - MID_ARC_APEX_PX) * t;
}

/**
 * Maps a continuous 0..100 power setting to a launch speed multiplier.
 * 0 -> 0.55 (soft), 50 -> 1.00 (normal), 100 -> 1.45 (max fast).
 */
export function powerValueToMultiplier(powerValue: number): number {
  const safe = Number.isFinite(powerValue) ? powerValue : DEFAULT_POWER_VALUE;
  const clamped = Math.min(100, Math.max(0, safe));
  if (clamped <= 50) {
    const t = clamped / 50;
    return MIN_POWER_MULTIPLIER + (MID_POWER_MULTIPLIER - MIN_POWER_MULTIPLIER) * t;
  }
  const t = (clamped - 50) / 50;
  return MID_POWER_MULTIPLIER + (MAX_POWER_MULTIPLIER - MID_POWER_MULTIPLIER) * t;
}

/**
 * Pure kinematic ballistic solver in Phaser screen space (+Y down, gravityDownPxPerSec2 > 0).
 * Solves exact (vx, vy) to pass through `target` with apex height at
 * `min(origin.y, target.y) - arcValueToApexOffsetPx(arcValue)` (clamped safely so `yApex >= 45`),
 * then scales by `powerValueToMultiplier(powerValue)` and clamps total speed to `maxSpeedPx`
 * while preserving launch direction.
 */
export function computeLaunchVelocity(
  origin: Vec2,
  target: Vec2,
  gravityDownPxPerSec2: number,
  maxSpeedPx: number,
  arcValue: number = DEFAULT_ARC_VALUE,
  powerValue: number = DEFAULT_POWER_VALUE,
): Vec2 {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const powerMult = powerValueToMultiplier(powerValue);

  let vx: number;
  let vy: number;

  if (gravityDownPxPerSec2 <= 1e-4) {
    const dist = Math.hypot(dx, dy);
    if (dist <= 1e-4) {
      return { x: 0, y: 0 };
    }
    const baseSpeed = Math.min(maxSpeedPx, Math.max(240, dist * 1.4));
    vx = (dx / dist) * baseSpeed * powerMult;
    vy = (dy / dist) * baseSpeed * powerMult;
  } else {
    const minY = Math.min(origin.y, target.y);
    const apexOffsetPx = arcValueToApexOffsetPx(arcValue);
    const desiredApexY = minY - apexOffsetPx;
    const yApex = Math.min(minY - MIN_VERTICAL_DELTA_PX, Math.max(MIN_APEX_Y_PX, desiredApexY));

    const riseUp = Math.max(MIN_VERTICAL_DELTA_PX, origin.y - yApex);
    const fallDown = Math.max(MIN_VERTICAL_DELTA_PX, target.y - yApex);

    const vyBase = -Math.sqrt(2 * gravityDownPxPerSec2 * riseUp);
    const timeUp = Math.sqrt((2 * riseUp) / gravityDownPxPerSec2);
    const timeDown = Math.sqrt((2 * fallDown) / gravityDownPxPerSec2);
    const totalTime = Math.max(1e-3, timeUp + timeDown);

    vx = (dx / totalTime) * powerMult;
    vy = vyBase * powerMult;
  }

  const speed = Math.hypot(vx, vy);
  if (speed > maxSpeedPx && speed > 1e-6) {
    const scale = maxSpeedPx / speed;
    vx *= scale;
    vy *= scale;
  }

  return { x: vx, y: vy };
}

/**
 * Samples ballistic trajectory preview points in screen space (+Y down),
 * stopping early if the curve leaves the room bounds.
 */
export function sampleTrajectoryPoints(
  origin: Vec2,
  velocity: Vec2,
  gravityDownPxPerSec2: number,
  count = 24,
  stepSec = 0.065,
  worldWidth = WORLD_WIDTH,
): Vec2[] {
  const points: Vec2[] = [];
  const maxX = Math.max(WORLD_WIDTH, worldWidth);
  for (let i = 1; i <= count; i++) {
    const t = i * stepSec;
    const x = origin.x + velocity.x * t;
    const y = origin.y + velocity.y * t + 0.5 * gravityDownPxPerSec2 * t * t;
    if (y > FLOOR_Y + 20 || x < 0 || x > maxX) {
      break;
    }
    points.push({ x, y });
  }
  return points;
}

/**
 * Applies a strictly linear velocity decay (fraction of maxSpeedPx subtracted per bounce),
 * guaranteeing finite bounce termination.
 */
export function applyLinearBounceDecay(
  vx: number,
  vy: number,
  maxSpeedPx: number,
  decayFractionOfMax: number,
): Vec2 {
  const speed = Math.hypot(vx, vy);
  if (speed <= 1e-4 || decayFractionOfMax <= 0) {
    return { x: vx, y: vy };
  }
  const nextSpeed = Math.max(0, speed - decayFractionOfMax * maxSpeedPx);
  const scale = nextSpeed / speed;
  return {
    x: vx * scale,
    y: vy * scale,
  };
}

/**
 * Scales an impact damage or knockback base value by clamped impact speed ratio.
 */
export function computeVelocityScaledImpact(
  speedPx: number,
  maxRefSpeedPx: number,
  baseValue: number,
  minFactor = 0.2,
  maxFactor = 1.75,
): number {
  const raw = speedPx / Math.max(1, maxRefSpeedPx);
  const ratio = Math.min(maxFactor, Math.max(minFactor, raw));
  return baseValue * ratio;
}
