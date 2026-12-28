import { describe, expect, it } from 'vitest';
import { Arena3DWorld, type ArenaBody3D } from '../src/physics/arena3dWorld.ts';
import { DINING_CAMERA_CONFIG, DINING_TABLE_BOUNDS } from '../src/physics/perspective.ts';

function makeBody(overrides: Partial<ArenaBody3D> = {}): ArenaBody3D {
  return {
    id: 'toy_1',
    kind: 'companion',
    x: 0,
    y: 40,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 32,
    height: 54,
    mass: 1.5,
    restitution: 0.65,
    bounceDecayFractionOfMax: 0.16,
    maxReferenceSpeed: 900,
    groundFriction: 2.2,
    airDamping: 0.12,
    gravityScale: 1,
    isStatic: false,
    grounded: false,
    sleeping: false,
    ...overrides,
  };
}

describe('Arena3DWorld (Level 4 3D Arcade Physics)', () => {
  it('lands an airborne body onto the dining tabletop and lets it slide off onto the floor', () => {
    const world = new Arena3DWorld(980);
    world.addBody(
      makeBody({
        id: 'cup',
        kind: 'prop',
        x: DINING_TABLE_BOUNDS.halfWidth - 95,
        y: DINING_TABLE_BOUNDS.topY + 18,
        z: 600,
        vx: 420,
        vy: -80,
        vz: 0,
        restitution: 0.1,
        groundFriction: 0.4,
      }),
    );

    let landedOnTable = false;
    for (let i = 0; i < 120; i += 1) {
      const ev = world.step(1 / 60);
      if (ev.some((e) => e.kind === 'table_top')) {
        landedOnTable = true;
      }
    }

    const cup = world.getBody('cup')!;
    expect(landedOnTable).toBe(true);
    // Sliding off the right edge of the table should drop it down to the hardwood floor (y = 0)
    expect(cup.x).toBeGreaterThan(DINING_TABLE_BOUNDS.halfWidth);
    expect(cup.y).toBeCloseTo(0, 1);
  });

  it('allows low rolling toys to travel underneath the open dining table', () => {
    const world = new Arena3DWorld(980);
    world.addBody(
      makeBody({
        id: 'pinky',
        x: 0,
        y: 0,
        z: 100,
        vx: 0,
        vy: 0,
        vz: 950,
        height: 44,
        grounded: true,
        groundFriction: 0.15,
      }),
    );

    for (let i = 0; i < 55; i += 1) {
      world.step(1 / 60);
    }

    const pinky = world.getBody('pinky')!;
    expect(pinky.z).toBeGreaterThan(DINING_TABLE_BOUNDS.nearZ + 120);
    expect(pinky.y).toBe(0);
  });

  it('reduces bounce speed via linear decay so bouncing toys always settle cleanly', () => {
    const world = new Arena3DWorld(980);
    world.addBody(
      makeBody({
        id: 'bouncy_pinky',
        x: -360,
        y: 260,
        z: 200,
        vx: 0,
        vy: 0,
        vz: 0,
        restitution: 0.85,
        bounceDecayFractionOfMax: 0.2,
        maxReferenceSpeed: 700,
      }),
    );

    for (let i = 0; i < 240; i += 1) {
      world.step(1 / 60);
    }

    expect(world.areDynamicBodiesSettled()).toBe(true);
    expect(world.getBody('bouncy_pinky')!.y).toBe(0);
  });

  it('resolves 3D toy-to-prop collisions and scatters knocked props', () => {
    const world = new Arena3DWorld(980);
    world.addBody(
      makeBody({
        id: 'stinky',
        x: 0,
        y: DINING_TABLE_BOUNDS.topY,
        z: 480,
        vx: 0,
        vy: 0,
        vz: 650,
        mass: 2.5,
      }),
    );
    world.addBody(
      makeBody({
        id: 'gingerbread',
        kind: 'prop',
        x: 10,
        y: DINING_TABLE_BOUNDS.topY,
        z: 560,
        vx: 0,
        vy: 0,
        vz: 0,
        mass: 1.0,
        grounded: true,
        sleeping: true,
      }),
    );

    let hit = false;
    for (let i = 0; i < 30; i += 1) {
      const ev = world.step(1 / 60);
      if (ev.some((e) => e.kind === 'body_body')) {
        hit = true;
      }
    }

    expect(hit).toBe(true);
    const prop = world.getBody('gingerbread')!;
    expect(prop.z).toBeGreaterThan(580);
  });

  it('knocks a tabletop prop added BEFORE a companion cleanly off the table onto the floor and settles', () => {
    const world = new Arena3DWorld(980);
    // Add prop FIRST (exact runtime insertion order!)
    world.addBody(
      makeBody({
        id: 'dining_gingerbread',
        kind: 'prop',
        x: 160,
        y: DINING_TABLE_BOUNDS.topY,
        z: 540,
        vx: 0,
        vy: 0,
        vz: 0,
        radius: 40,
        height: 64,
        mass: 1.0,
        restitution: 0.15,
        grounded: true,
        sleeping: true,
      }),
    );
    // Add launched companion AFTER prop
    world.addBody(
      makeBody({
        id: 'pinky',
        kind: 'companion',
        x: 115,
        y: DINING_TABLE_BOUNDS.topY + 10,
        z: 480,
        vx: 360,
        vy: 60,
        vz: 540,
        radius: 30,
        height: 44,
        mass: 1.5,
      }),
    );

    for (let i = 0; i < 240; i += 1) {
      world.step(1 / 60);
    }

    const gb = world.getBody('dining_gingerbread')!;
    // Must have flown off the tabletop onto the hardwood floor and settled cleanly!
    expect(gb.x).toBeGreaterThan(DINING_TABLE_BOUNDS.halfWidth);
    expect(gb.y).toBe(0);
    expect(gb.sleeping).toBe(true);
  });

  it('keeps bodies contained within the Dining Room walls and back window wall', () => {
    const world = new Arena3DWorld(980);
    world.addBody(
      makeBody({
        id: 'rocket',
        x: 700,
        y: 120,
        z: 950,
        vx: 1200,
        vy: 0,
        vz: 1400,
        restitution: 0.5,
      }),
    );

    let hitWall = false;
    let hitBack = false;
    for (let i = 0; i < 40; i += 1) {
      const ev = world.step(1 / 60);
      if (ev.some((e) => e.kind === 'wall')) hitWall = true;
      if (ev.some((e) => e.kind === 'back_wall')) hitBack = true;
    }

    expect(hitWall).toBe(true);
    expect(hitBack).toBe(true);
    const b = world.getBody('rocket')!;
    expect(Math.abs(b.x)).toBeLessThanOrEqual(DINING_CAMERA_CONFIG.roomHalfWidth);
    expect(b.z).toBeLessThanOrEqual(DINING_CAMERA_CONFIG.roomDepth);
  });
});
