import { describe, expect, it } from 'vitest';
import {
  DINING_CAMERA_CONFIG,
  DINING_TABLE_BOUNDS,
  computeDepthOrder,
  computeLaunchVelocity3D,
  getShadowSurfaceY,
  isOverDiningTable,
  project3D,
  sampleTrajectory3D,
  unprojectHorizontalPlane,
} from '../src/physics/perspective.ts';

describe('2.5D Perspective Projection (Level 4 Dining Room)', () => {
  it('projects foreground z = 0 at scale 1.0 and shrinks monotonically with depth z', () => {
    const near = project3D(0, 0, 0);
    const mid = project3D(0, 0, 500);
    const far = project3D(0, 0, 1000);

    expect(near.scale).toBeCloseTo(1.0, 4);
    expect(near.screenX).toBeCloseTo(DINING_CAMERA_CONFIG.vpX, 4);
    expect(mid.scale).toBeLessThan(near.scale);
    expect(far.scale).toBeLessThan(mid.scale);
    // Floor recedes upward toward vanishing point as z grows
    expect(mid.screenY).toBeLessThan(near.screenY);
    expect(far.screenY).toBeLessThan(mid.screenY);
    expect(far.screenY).toBeGreaterThan(DINING_CAMERA_CONFIG.vpY);
  });

  it('converges lateral x coordinates toward the vanishing point as z increases', () => {
    const nearRight = project3D(300, 0, 0);
    const farRight = project3D(300, 0, 900);
    const nearLeft = project3D(-300, 0, 0);
    const farLeft = project3D(-300, 0, 900);

    expect(farRight.screenX).toBeLessThan(nearRight.screenX);
    expect(farRight.screenX).toBeGreaterThan(DINING_CAMERA_CONFIG.vpX);
    expect(farLeft.screenX).toBeGreaterThan(nearLeft.screenX);
    expect(farLeft.screenX).toBeLessThan(DINING_CAMERA_CONFIG.vpX);
  });

  it('raises screenY upward as height y increases at the same depth z', () => {
    const floor = project3D(0, 0, 500);
    const tabletop = project3D(0, DINING_TABLE_BOUNDS.topY, 500);
    const highAir = project3D(0, 320, 500);

    expect(tabletop.screenY).toBeLessThan(floor.screenY);
    expect(highAir.screenY).toBeLessThan(tabletop.screenY);
    // Scale depends on depth z, NOT height y (key advantage over naive linear scaling!)
    expect(highAir.scale).toBeCloseTo(floor.scale, 5);
  });

  it('sorts depth back-to-front (smaller z renders in front with higher depth)', () => {
    expect(computeDepthOrder(100)).toBeGreaterThan(computeDepthOrder(600));
    expect(computeDepthOrder(600)).toBeGreaterThan(computeDepthOrder(950));
  });

  it('round-trips project3D -> unprojectHorizontalPlane accurately on floor and tabletop', () => {
    const pt = project3D(210, 0, 540);
    const recovered = unprojectHorizontalPlane(pt.screenX, pt.screenY, 0);
    expect(recovered.x).toBeCloseTo(210, 1);
    expect(recovered.z).toBeCloseTo(540, 1);

    const tablePt = project3D(-120, DINING_TABLE_BOUNDS.topY, 620);
    const recoveredTable = unprojectHorizontalPlane(
      tablePt.screenX,
      tablePt.screenY,
      DINING_TABLE_BOUNDS.topY,
    );
    expect(recoveredTable.x).toBeCloseTo(-120, 1);
    expect(recoveredTable.z).toBeCloseTo(620, 1);
  });

  it('snaps drop shadow height onto tabletop when above the dining table, and floor otherwise', () => {
    expect(isOverDiningTable(0, 600)).toBe(true);
    expect(isOverDiningTable(500, 600)).toBe(false);

    // Flying above the table -> shadow sits on tabletop
    expect(getShadowSurfaceY(0, 220, 600)).toBe(DINING_TABLE_BOUNDS.topY);
    // Rolling underneath the table -> shadow stays on the floor
    expect(getShadowSurfaceY(0, 35, 600)).toBe(0);
    // Beside the table -> shadow stays on the floor
    expect(getShadowSurfaceY(420, 220, 600)).toBe(0);
  });

  it('solves 3D launch velocity and produces a forward arcing trajectory preview', () => {
    const origin = { x: -100, y: 36, z: 0 };
    const vel = computeLaunchVelocity3D(origin, 0, 900, 60, 75, 1100, 980, 140);
    expect(vel.vz).toBeGreaterThan(350);
    expect(vel.vy).toBeGreaterThan(250);

    const preview = sampleTrajectory3D(origin, vel, 980);
    expect(preview.points.length).toBeGreaterThan(4);
    const peakY = Math.max(...preview.points.map((p) => p.y));
    expect(peakY).toBeGreaterThan(DINING_TABLE_BOUNDS.topY);
    expect(preview.landingPoint.z).toBeGreaterThan(300);
  });
});
