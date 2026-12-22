import { afterEach, describe, expect, it } from 'vitest';
import {
  COLLISION_CATEGORY,
  COLLISION_MASK,
} from '../src/physics/collisionLayers.ts';
import {
  PhysicsWorld,
  type PhysicsContactEvent,
} from '../src/physics/physicsWorld.ts';

describe('PhysicsWorld (headless Box2D v3 integration)', () => {
  const createdWorlds: PhysicsWorld[] = [];

  function makeWorld(gravityY = -12.5, pixelsPerMeter = 40): PhysicsWorld {
    const world = new PhysicsWorld(gravityY, pixelsPerMeter);
    createdWorlds.push(world);
    return world;
  }

  afterEach(() => {
    while (createdWorlds.length > 0) {
      createdWorlds.pop()?.destroy();
    }
  });

  it('round-trips screen <-> world position and velocity conversions with flipped Y axis', () => {
    const world = makeWorld(-12.5, 40);

    const wp = world.screenToWorld(640, 320);
    expect(wp).toEqual({ x: 16, y: -8 });
    expect(world.worldToScreen(wp.x, wp.y)).toEqual({ x: 640, y: 320 });

    const wv = world.screenVelToWorld(200, -400);
    expect(wv).toEqual({ x: 5, y: 10 });
    expect(world.worldVelToScreen(wv.x, wv.y)).toEqual({ x: 200, y: -400 });
  });

  it('steps using a fixed 1/60s timestep and makes dynamic bodies fall downward (+Y in screen coords)', () => {
    const world = makeWorld(-12.5, 40);

    world.createDynamicBox(
      { id: 'falling_box', kind: 'prop', isStatic: false },
      400,
      120,
      48,
      48,
      {
        density: 1.0,
        friction: 0.5,
        restitution: 0.1,
        linearDamping: 0,
      },
    );

    const start = world.getBodyTransformScreen('falling_box');
    expect(start).not.toBeNull();
    expect(start!.y).toBeCloseTo(120, 3);

    // Sub-step smaller than FIXED_DT (1/60 ~= 0.01667s) should not advance the simulation yet
    world.step(0.005);
    const beforeFixedTick = world.getBodyTransformScreen('falling_box');
    expect(beforeFixedTick!.y).toBeCloseTo(120, 3);

    // Step 30 frames (0.5s total) -> object should fall substantially (+Y increases!)
    for (let i = 0; i < 30; i++) {
      world.step(1 / 60);
    }

    const afterHalfSec = world.getBodyTransformScreen('falling_box');
    const velAfterHalfSec = world.getBodyVelocityScreen('falling_box');

    expect(afterHalfSec).not.toBeNull();
    expect(velAfterHalfSec).not.toBeNull();
    // In Phaser screen coordinates, downward gravity increases y and produces positive vy
    expect(afterHalfSec!.y).toBeGreaterThan(start!.y + 50);
    expect(velAfterHalfSec!.y).toBeGreaterThan(150);
  });

  it('delivers floor collision begin and hit events with approachSpeedMps > 0', () => {
    const world = makeWorld(-12.5, 40);

    world.createStaticBox(
      { id: 'floor', kind: 'wall', isStatic: true },
      640,
      680,
      1280,
      40,
      {
        friction: 0.6,
        restitution: 0.1,
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    world.createDynamicCircle(
      { id: 'pinky', kind: 'companion', isStatic: false },
      640,
      360,
      22,
      {
        density: 0.95,
        friction: 0.2,
        restitution: 0.3,
        categoryBits: COLLISION_CATEGORY.COMPANION,
        maskBits: COLLISION_MASK.COMPANION,
      },
    );

    const collected: PhysicsContactEvent[] = [];
    for (let i = 0; i < 90; i++) {
      collected.push(...world.step(1 / 60));
    }

    const floorEvents = collected.filter(
      (ev) =>
        (ev.a.id === 'floor' && ev.b.id === 'pinky') ||
        (ev.a.id === 'pinky' && ev.b.id === 'floor'),
    );

    const beginEvent = floorEvents.find((ev) => ev.type === 'begin');
    const hitEvent = floorEvents.find((ev) => ev.type === 'hit');

    expect(beginEvent).toBeDefined();
    expect(beginEvent!.approachSpeedMps).toBeGreaterThan(0);

    expect(hitEvent).toBeDefined();
    expect(hitEvent!.approachSpeedMps).toBeGreaterThan(0.6);
    expect(hitEvent!.pointScreen).toBeDefined();
    expect(hitEvent!.normalWorld).toBeDefined();

    // Ball should rest above the floor rather than tunneling through it
    const finalTransform = world.getBodyTransformScreen('pinky');
    expect(finalTransform).not.toBeNull();
    expect(finalTransform!.y).toBeLessThan(680);
  });

  it('enforces collision mask filtering so shrapnel never collides with shrapnel, while still hitting walls', () => {
    const world = makeWorld(0, 40); // zero gravity for clean head-on test

    world.createDynamicBox(
      { id: 'shard_1', kind: 'shrapnel', isStatic: false },
      300,
      300,
      24,
      24,
      {
        density: 0.5,
        friction: 0.2,
        restitution: 0.2,
        categoryBits: COLLISION_CATEGORY.SHRAPNEL,
        maskBits: COLLISION_MASK.SHRAPNEL,
      },
    );
    world.createDynamicBox(
      { id: 'shard_2', kind: 'shrapnel', isStatic: false },
      420,
      300,
      24,
      24,
      {
        density: 0.5,
        friction: 0.2,
        restitution: 0.2,
        categoryBits: COLLISION_CATEGORY.SHRAPNEL,
        maskBits: COLLISION_MASK.SHRAPNEL,
      },
    );

    // Static right wall to confirm shrapnel DOES collide with WALL
    world.createStaticBox(
      { id: 'right_wall', kind: 'wall', isStatic: true },
      560,
      300,
      32,
      200,
      {
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );

    // Launch shards directly toward each other
    world.setBodyVelocityScreen('shard_1', 420, 0);
    world.setBodyVelocityScreen('shard_2', -420, 0);

    const events: PhysicsContactEvent[] = [];
    for (let i = 0; i < 60; i++) {
      events.push(...world.step(1 / 60));
    }

    const shardToShardEvents = events.filter(
      (ev) => ev.a.kind === 'shrapnel' && ev.b.kind === 'shrapnel',
    );
    expect(shardToShardEvents).toHaveLength(0);

    // Verify they passed straight through one another: shard_2 is now left of shard_1
    const pos1 = world.getBodyTransformScreen('shard_1');
    const pos2 = world.getBodyTransformScreen('shard_2');
    expect(pos1).not.toBeNull();
    expect(pos2).not.toBeNull();
    expect(pos2!.x).toBeLessThan(pos1!.x);

    // Verify shard_1 DID hit the right wall
    const wallHit = events.some(
      (ev) =>
        (ev.a.id === 'shard_1' && ev.b.id === 'right_wall') ||
        (ev.a.id === 'right_wall' && ev.b.id === 'shard_1'),
    );
    expect(wallHit).toBe(true);
  });

  it('enforces LITTER_BIT collision mask so litter bits pass through each other while colliding with walls, companions, and boss', () => {
    const world = makeWorld(0, 40);

    world.createDynamicCircle(
      { id: 'litter_1', kind: 'litter_bit', isStatic: false },
      360,
      300,
      9,
      {
        density: 0.4,
        friction: 0.2,
        restitution: 0.6,
        categoryBits: COLLISION_CATEGORY.LITTER_BIT,
        maskBits: COLLISION_MASK.LITTER_BIT,
      },
    );
    world.createDynamicCircle(
      { id: 'litter_2', kind: 'litter_bit', isStatic: false },
      460,
      300,
      9,
      {
        density: 0.4,
        friction: 0.2,
        restitution: 0.6,
        categoryBits: COLLISION_CATEGORY.LITTER_BIT,
        maskBits: COLLISION_MASK.LITTER_BIT,
      },
    );

    // Targets for separate litter bits to hit: wall, companion, and boss
    world.createStaticBox(
      { id: 'wall_target', kind: 'wall', isStatic: true },
      600,
      300,
      32,
      160,
      {
        categoryBits: COLLISION_CATEGORY.WALL,
        maskBits: COLLISION_MASK.WALL,
      },
    );
    world.createDynamicCircle(
      { id: 'companion_target', kind: 'companion', isStatic: false },
      240,
      300,
      22,
      {
        density: 1.0,
        friction: 0.3,
        restitution: 0.2,
        categoryBits: COLLISION_CATEGORY.COMPANION,
        maskBits: COLLISION_MASK.COMPANION,
      },
    );
    world.createDynamicCircle(
      { id: 'litter_boss_probe', kind: 'litter_bit', isStatic: false },
      360,
      480,
      9,
      {
        density: 0.4,
        friction: 0.2,
        restitution: 0.6,
        categoryBits: COLLISION_CATEGORY.LITTER_BIT,
        maskBits: COLLISION_MASK.LITTER_BIT,
      },
    );
    world.createStaticBox(
      { id: 'boss_target', kind: 'boss', isStatic: true },
      500,
      480,
      64,
      80,
      {
        categoryBits: COLLISION_CATEGORY.BOSS,
        maskBits: COLLISION_MASK.BOSS,
      },
    );

    // Launch litter_1 right (toward wall_target) and litter_2 left (toward companion_target) through each other
    world.setBodyVelocityScreen('litter_1', 420, 0);
    world.setBodyVelocityScreen('litter_2', -420, 0);
    world.setBodyVelocityScreen('litter_boss_probe', 420, 0);

    const events: PhysicsContactEvent[] = [];
    for (let i = 0; i < 50; i++) {
      events.push(...world.step(1 / 60));
    }

    // Zero litter-to-litter contacts
    const litterToLitterEvents = events.filter(
      (ev) => ev.a.kind === 'litter_bit' && ev.b.kind === 'litter_bit',
    );
    expect(litterToLitterEvents).toHaveLength(0);

    // litter_1 and litter_2 crossed paths cleanly (litter_2 is now left of litter_1)
    const p1 = world.getBodyTransformScreen('litter_1');
    const p2 = world.getBodyTransformScreen('litter_2');
    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p2!.x).toBeLessThan(p1!.x);

    // Confirm LITTER_BIT DOES collide with WALL, COMPANION, and BOSS
    const hasContact = (idA: string, idB: string) =>
      events.some(
        (ev) =>
          (ev.a.id === idA && ev.b.id === idB) ||
          (ev.a.id === idB && ev.b.id === idA),
      );

    expect(hasContact('litter_1', 'wall_target')).toBe(true);
    expect(hasContact('litter_2', 'companion_target')).toBe(true);
    expect(hasContact('litter_boss_probe', 'boss_target')).toBe(true);
  });

  it('safely destroys individual bodies and handles double-destroy / post-destroy queries', () => {
    const world = makeWorld(-12.5, 40);

    world.createStaticBox({ id: 'floor', kind: 'wall', isStatic: true }, 640, 680, 1280, 40);
    world.createDynamicBox(
      { id: 'box_a', kind: 'prop', isStatic: false },
      400,
      300,
      40,
      40,
      { density: 1, friction: 0.5, restitution: 0.1 },
    );
    world.createDynamicCircle(
      { id: 'ball_b', kind: 'prop', isStatic: false },
      520,
      300,
      20,
      { density: 1, friction: 0.5, restitution: 0.1 },
    );

    expect(world.hasBody('box_a')).toBe(true);
    expect(world.getDynamicBodyCount()).toBe(2);

    world.destroyBody('box_a');
    expect(world.hasBody('box_a')).toBe(false);
    expect(world.getDynamicBodyCount()).toBe(1);
    expect(world.getBodyTransformScreen('box_a')).toBeNull();
    expect(world.getBodyVelocityScreen('box_a')).toBeNull();

    // Repeated destruction and operations on destroyed body must not throw
    expect(() => world.destroyBody('box_a')).not.toThrow();
    expect(() => world.setBodyVelocityScreen('box_a', 100, 0)).not.toThrow();
    expect(() => world.applyImpulseScreen('box_a', 50, 0)).not.toThrow();
    expect(() => world.setBodyPositionScreen('box_a', 10, 10)).not.toThrow();

    // Stepping with remaining body continues cleanly
    expect(() => world.step(1 / 60)).not.toThrow();

    // Destroying the entire world neutralizes all subsequent queries safely
    world.destroy();
    expect(() => world.destroy()).not.toThrow();
    expect(world.step(1 / 60)).toEqual([]);
    expect(world.getDynamicBodyCount()).toBe(0);
    expect(world.hasBody('ball_b')).toBe(false);
    expect(world.areDynamicBodiesSettled(0.2)).toBe(true);
  });

  it('reports areDynamicBodiesSettled as false while moving and true once objects come to rest', () => {
    const world = makeWorld(-12.5, 40);

    world.createStaticBox({ id: 'floor', kind: 'wall', isStatic: true }, 640, 680, 1280, 40, {
      friction: 0.8,
      restitution: 0.05,
    });

    world.createDynamicBox(
      { id: 'block', kind: 'prop', isStatic: false },
      640,
      540,
      50,
      50,
      {
        density: 1.1,
        friction: 0.8,
        restitution: 0.05,
        linearDamping: 0.4,
        angularDamping: 0.6,
      },
    );

    // Step a few frames so the block is actively falling
    for (let i = 0; i < 8; i++) {
      world.step(1 / 60);
    }
    expect(world.areDynamicBodiesSettled(0.28)).toBe(false);

    // Ignoring the moving body returns settled=true
    expect(world.areDynamicBodiesSettled(0.28, new Set(['block']))).toBe(true);

    // Step long enough for the block to land on the floor and settle cleanly
    for (let i = 0; i < 180; i++) {
      world.step(1 / 60);
    }
    expect(world.areDynamicBodiesSettled(0.28)).toBe(true);
  });
});
