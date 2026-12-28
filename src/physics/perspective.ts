export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PerspectiveCameraConfig {
  /** Vanishing point X on the 1280x720 canvas (centered under twin windows) */
  vpX: number;
  /** Vanishing point Y on the 1280x720 canvas */
  vpY: number;
  /** Pinhole focal length (distance from camera to z = 0 launch plane) */
  focalLength: number;
  /** Camera elevation above the floor (y = 0) in world units */
  cameraHeight: number;
  /** Room half-width along X (world units) */
  roomHalfWidth: number;
  /** Room ceiling height along Y (world units) */
  ceilingHeight: number;
  /** Room depth along Z from foreground launch line (z = 0) to back wall */
  roomDepth: number;
}

export interface ProjectedPoint {
  screenX: number;
  screenY: number;
  scale: number;
  /** Render depth for Phaser setDepth: higher values render in front */
  depth: number;
}

export interface DiningTableBounds3D {
  halfWidth: number;
  nearZ: number;
  farZ: number;
  topY: number;
  /** Thickness of tabletop + apron; space from y = 0..(topY - apronThickness) is open underneath */
  apronThickness: number;
}

export const DINING_CAMERA_CONFIG: PerspectiveCameraConfig = {
  vpX: 640,
  vpY: 260,
  focalLength: 760,
  cameraHeight: 405,
  roomHalfWidth: 820,
  ceilingHeight: 520,
  roomDepth: 1080,
};

export const DINING_TABLE_BOUNDS: DiningTableBounds3D = {
  halfWidth: 285,
  nearZ: 380,
  farZ: 820,
  topY: 142,
  apronThickness: 32,
};

/**
 * Projects a 3D dining room world point `(x, y, z)` onto the 2D Phaser canvas
 * using a true pinhole perspective transform matching the Dining Room vanishing point.
 *
 * Coordinate convention:
 * - `x`: left (-) to right (+), 0 is room center
 * - `y`: height above hardwood floor (0 = floor, +y = up)
 * - `z`: depth into the room (0 = foreground hero line, +z = toward Mrs. Hass / windows)
 */
export function project3D(
  x: number,
  y: number,
  z: number,
  camera: PerspectiveCameraConfig = DINING_CAMERA_CONFIG,
): ProjectedPoint {
  const safeZ = Math.max(-camera.focalLength + 80, z);
  const scale = camera.focalLength / (camera.focalLength + safeZ);
  const screenX = camera.vpX + x * scale;
  const screenY = camera.vpY + (camera.cameraHeight - y) * scale;
  const depth = computeDepthOrder(safeZ, y);
  return { screenX, screenY, scale, depth };
}

/**
 * Converts a 2D screen tap/pointer position into `(x, z)` on a horizontal plane at height `planeY`.
 * Useful for click/tap-to-aim in third-person perspective!
 */
export function unprojectHorizontalPlane(
  screenX: number,
  screenY: number,
  planeY = 0,
  camera: PerspectiveCameraConfig = DINING_CAMERA_CONFIG,
): { x: number; z: number } {
  const dy = Math.max(18, screenY - camera.vpY);
  const heightDiff = Math.max(10, camera.cameraHeight - planeY);
  const scale = dy / heightDiff;
  const rawZ = camera.focalLength / scale - camera.focalLength;
  const z = Math.max(0, Math.min(camera.roomDepth, rawZ));
  const clampedScale = camera.focalLength / (camera.focalLength + z);
  const rawX = (screenX - camera.vpX) / clampedScale;
  const x = Math.max(-camera.roomHalfWidth, Math.min(camera.roomHalfWidth, rawX));
  return { x, z };
}

/**
 * Computes Phaser render depth so farther objects (`larger z`) render behind closer objects (`smaller z`),
 * with a subtle tie-breaker so elevated objects resting on a surface render cleanly above it.
 */
export function computeDepthOrder(z: number, y = 0, bias = 0): number {
  return 2000 - z + y * 0.02 + bias;
}

/**
 * Returns whether an `(x, z)` point lies over the dining table footprint (with optional margin).
 */
export function isOverDiningTable(
  x: number,
  z: number,
  table: DiningTableBounds3D = DINING_TABLE_BOUNDS,
  margin = 0,
): boolean {
  return (
    Math.abs(x) <= table.halfWidth + margin &&
    z >= table.nearZ - margin &&
    z <= table.farZ + margin
  );
}

/**
 * Computes the height of the supporting surface directly beneath `(x, y, z)`
 * for grounded marker shadows (tabletop when above the table, hardwood floor otherwise).
 */
export function getShadowSurfaceY(
  x: number,
  y: number,
  z: number,
  table: DiningTableBounds3D = DINING_TABLE_BOUNDS,
): number {
  if (isOverDiningTable(x, z, table, -6) && y >= table.topY - 12) {
    return table.topY;
  }
  return 0;
}

/**
 * Solves a 3D ballistic launch velocity `(vx, vy, vz)` from `origin` to `target`
 * with a smooth kid-friendly parabolic arc height controlled by `arcValue` (0..100)
 * and throw speed scaling controlled by `powerValue` (0..100).
 */
export function computeLaunchVelocity3D(
  origin: Vec3,
  aimX: number,
  aimZ: number,
  arcValue: number,
  powerValue: number,
  maxSpeed: number,
  gravityY: number,
  targetY = 0,
): { vx: number; vy: number; vz: number; flightTimeSec: number } {
  const clampedArc = Math.max(0, Math.min(100, arcValue));
  const clampedPower = Math.max(0, Math.min(100, powerValue));
  const dx = aimX - origin.x;
  const dz = Math.max(80, aimZ - origin.z);
  const horizDist = Math.hypot(dx, dz);

  // Power controls base horizontal speed & throw reach; arc controls peak lob height.
  const powerFrac = 0.42 + (clampedPower / 100) * 0.58;
  const desiredHorizSpeed = Math.max(320, maxSpeed * powerFrac);
  const baseTime = horizDist / desiredHorizSpeed;
  const arcTimeScale = 0.78 + (clampedArc / 100) * 0.62;
  const flightTimeSec = Math.max(0.32, Math.min(1.85, baseTime * arcTimeScale));

  const vx = dx / flightTimeSec;
  const vz = dz / flightTimeSec;

  // Classic parabolic formula: y(t) = y0 + vy*t - 0.5*g*t^2
  // Guarantee enough lift to clear the front of the dining table when arc is mid-to-high!
  const arcLiftBonus = (clampedArc / 100) * 145;
  const vy =
    (targetY - origin.y + 0.5 * gravityY * flightTimeSec * flightTimeSec) /
      flightTimeSec +
    arcLiftBonus;

  return { vx, vy, vz, flightTimeSec };
}

/**
 * Samples points along a 3D ballistic trajectory for rendering the dotted 2.5D aim preview
 * and landing target ring on the floor or tabletop.
 */
export function sampleTrajectory3D(
  origin: Vec3,
  velocity: { vx: number; vy: number; vz: number },
  gravityY: number,
  table: DiningTableBounds3D = DINING_TABLE_BOUNDS,
  camera: PerspectiveCameraConfig = DINING_CAMERA_CONFIG,
  steps = 22,
  maxTimeSec = 2.0,
): { points: Vec3[]; landingPoint: Vec3 } {
  const points: Vec3[] = [];
  const dt = maxTimeSec / steps;
  let prev: Vec3 = { ...origin };
  points.push({ ...origin });

  let landingPoint: Vec3 = { x: origin.x, y: 0, z: origin.z };

  for (let i = 1; i <= steps; i += 1) {
    const t = i * dt;
    const x = origin.x + velocity.vx * t;
    const y = origin.y + velocity.vy * t - 0.5 * gravityY * t * t;
    const z = origin.z + velocity.vz * t;

    // Stop preview at room walls or back wall
    if (Math.abs(x) >= camera.roomHalfWidth || z >= camera.roomDepth) {
      const clampedX = Math.max(-camera.roomHalfWidth, Math.min(camera.roomHalfWidth, x));
      const clampedZ = Math.max(0, Math.min(camera.roomDepth, z));
      const clampedY = Math.max(0, y);
      landingPoint = { x: clampedX, y: clampedY, z: clampedZ };
      points.push(landingPoint);
      return { points, landingPoint };
    }

    // Check tabletop landing while descending
    if (
      prev.y >= table.topY &&
      y <= table.topY &&
      isOverDiningTable(x, z, table, 0)
    ) {
      landingPoint = { x, y: table.topY, z };
      points.push(landingPoint);
      return { points, landingPoint };
    }

    // Check floor landing
    if (y <= 0) {
      const frac = prev.y > 0 ? prev.y / Math.max(0.001, prev.y - y) : 0;
      landingPoint = {
        x: prev.x + (x - prev.x) * frac,
        y: 0,
        z: prev.z + (z - prev.z) * frac,
      };
      points.push(landingPoint);
      return { points, landingPoint };
    }

    const curr = { x, y, z };
    points.push(curr);
    prev = curr;
  }

  landingPoint = { ...prev, y: Math.max(0, prev.y) };
  return { points, landingPoint };
}
