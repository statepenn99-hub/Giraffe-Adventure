import * as PhaserBox2D from 'phaser-box2d/dist/PhaserBox2D.js';
import {
  b2Body_ApplyLinearImpulseToCenter,
  b2Body_GetLinearVelocity,
  b2Body_GetTransform,
  b2Body_IsAwake,
  b2Body_IsValid,
  b2Body_SetAwake,
  b2Body_SetGravityScale,
  b2Body_SetLinearVelocity,
  b2Body_SetTransform,
  b2BodyType,
  b2Circle,
  b2CreateBody,
  b2CreateCircleShape,
  b2CreatePolygonShape,
  b2CreateWorld,
  b2DefaultBodyDef,
  b2DefaultFilter,
  b2DefaultShapeDef,
  b2DefaultWorldDef,
  b2DestroyBody,
  b2DestroyWorld,
  b2MakeBox,
  b2MakeRot,
  b2Rot_GetAngle,
  b2Shape_IsValid,
  b2Shape_SetRestitution,
  b2Vec2,
  b2World_EnableContinuous,
  b2World_EnableSleeping,
  b2World_GetContactEvents,
  b2World_IsValid,
  b2World_SetGravity,
  b2World_SetHitEventThreshold,
  b2World_SetRestitutionThreshold,
  b2World_Step,
  type b2BodyId,
  type b2ShapeId,
  type b2WorldId,
} from 'phaser-box2d/dist/PhaserBox2D.js';
import type { EntityKind, Vec2 } from '../types/game.ts';

export interface PhysicsBodyMeta {
  id: string;
  kind: EntityKind;
  isStatic: boolean;
  tag?: string;
}

export interface PhysicsContactEvent {
  type: 'begin' | 'hit';
  a: PhysicsBodyMeta;
  b: PhysicsBodyMeta;
  approachSpeedMps: number;
  pointScreen?: Vec2;
  normalWorld?: Vec2;
}

export interface StaticBoxOptions {
  friction?: number;
  restitution?: number;
  categoryBits?: number;
  maskBits?: number;
}

export interface DynamicBodyOptions {
  density: number;
  friction: number;
  restitution: number;
  linearDamping?: number;
  angularDamping?: number;
  fixedRotation?: boolean;
  isBullet?: boolean;
  categoryBits?: number;
  maskBits?: number;
  gravityScale?: number;
}

interface BodyRecord {
  meta: PhysicsBodyMeta;
  bodyId: b2BodyId;
  shapeId: b2ShapeId;
  shapeKey: string;
}

const FIXED_DT = 1 / 60;
const SUBSTEPS = 4;
const MAX_DELTA_SEC = 0.05;
const MAX_STEPS_PER_FRAME = 4;
const MIN_HALF_EXTENT_METERS = 0.05;

function ensureWorldArrayInitialized(): void {
  const internal = PhaserBox2D as unknown as { b2CreateWorldArray?: () => void };
  internal.b2CreateWorldArray?.();
}

function makeShapeKey(shapeId: b2ShapeId): string {
  return `${shapeId.index1}:${shapeId.revision}`;
}

function makePairKey(type: 'begin' | 'hit', idA: string, idB: string): string {
  return idA < idB ? `${type}:${idA}|${idB}` : `${type}:${idB}|${idA}`;
}

export class PhysicsWorld {
  private readonly worldId: b2WorldId;
  private readonly pixelsPerMeter: number;
  private accumulator = 0;
  private destroyed = false;

  private readonly bodies = new Map<string, BodyRecord>();
  private readonly shapeMetaMap = new Map<string, PhysicsBodyMeta>();

  constructor(gravityY: number, pixelsPerMeter = 40) {
    this.pixelsPerMeter = Math.max(1, pixelsPerMeter);

    ensureWorldArrayInitialized();

    const worldDef = b2DefaultWorldDef();
    worldDef.gravity = new b2Vec2(0, gravityY);
    worldDef.hitEventThreshold = 0.6;
    worldDef.restitutionThreshold = 0.25;
    worldDef.enableContinuous = true;
    worldDef.enableSleep = true;

    this.worldId = b2CreateWorld(worldDef);
    b2World_EnableContinuous(this.worldId, true);
    b2World_EnableSleeping(this.worldId, true);
    b2World_SetHitEventThreshold(this.worldId, 0.6);
    b2World_SetRestitutionThreshold(this.worldId, 0.25);
  }

  public screenToWorld(x: number, y: number): Vec2 {
    return {
      x: x / this.pixelsPerMeter,
      y: -y / this.pixelsPerMeter,
    };
  }

  public worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: wx * this.pixelsPerMeter,
      y: -wy * this.pixelsPerMeter,
    };
  }

  public screenVelToWorld(vx: number, vy: number): Vec2 {
    return {
      x: vx / this.pixelsPerMeter,
      y: -vy / this.pixelsPerMeter,
    };
  }

  public worldVelToScreen(vwx: number, vwy: number): Vec2 {
    return {
      x: vwx * this.pixelsPerMeter,
      y: -vwy * this.pixelsPerMeter,
    };
  }

  public createStaticBox(
    meta: PhysicsBodyMeta,
    x: number,
    y: number,
    widthPx: number,
    heightPx: number,
    opts?: StaticBoxOptions,
  ): string {
    if (this.destroyed) {
      return meta.id;
    }
    if (this.bodies.has(meta.id)) {
      this.destroyBody(meta.id);
    }

    const storedMeta: PhysicsBodyMeta = { ...meta, isStatic: true };
    const worldPos = this.screenToWorld(x, y);

    const bodyDef = b2DefaultBodyDef();
    bodyDef.type = b2BodyType.b2_staticBody;
    bodyDef.position = new b2Vec2(worldPos.x, worldPos.y);
    bodyDef.userData = storedMeta;

    const bodyId = b2CreateBody(this.worldId, bodyDef);

    const shapeDef = b2DefaultShapeDef();
    shapeDef.friction = opts?.friction ?? 0.6;
    shapeDef.restitution = opts?.restitution ?? 0.1;
    shapeDef.enableContactEvents = true;
    shapeDef.enableHitEvents = true;
    shapeDef.userData = storedMeta;

    const filter = b2DefaultFilter();
    if (opts?.categoryBits !== undefined) {
      filter.categoryBits = opts.categoryBits;
    }
    if (opts?.maskBits !== undefined) {
      filter.maskBits = opts.maskBits;
    }
    shapeDef.filter = filter;

    const hx = Math.max(MIN_HALF_EXTENT_METERS, (widthPx * 0.5) / this.pixelsPerMeter);
    const hy = Math.max(MIN_HALF_EXTENT_METERS, (heightPx * 0.5) / this.pixelsPerMeter);
    const polygon = b2MakeBox(hx, hy);
    const shapeId = b2CreatePolygonShape(bodyId, shapeDef, polygon);

    this.registerBody(storedMeta, bodyId, shapeId);
    return storedMeta.id;
  }

  public createDynamicBox(
    meta: PhysicsBodyMeta,
    x: number,
    y: number,
    widthPx: number,
    heightPx: number,
    opts: DynamicBodyOptions,
  ): string {
    if (this.destroyed) {
      return meta.id;
    }
    if (this.bodies.has(meta.id)) {
      this.destroyBody(meta.id);
    }

    const storedMeta: PhysicsBodyMeta = { ...meta, isStatic: false };
    const { bodyId, shapeDef } = this.createDynamicBodyAndShapeDef(storedMeta, x, y, opts);

    const hx = Math.max(MIN_HALF_EXTENT_METERS, (widthPx * 0.5) / this.pixelsPerMeter);
    const hy = Math.max(MIN_HALF_EXTENT_METERS, (heightPx * 0.5) / this.pixelsPerMeter);
    const polygon = b2MakeBox(hx, hy);
    const shapeId = b2CreatePolygonShape(bodyId, shapeDef, polygon);

    this.registerBody(storedMeta, bodyId, shapeId);
    return storedMeta.id;
  }

  public createDynamicCircle(
    meta: PhysicsBodyMeta,
    x: number,
    y: number,
    radiusPx: number,
    opts: DynamicBodyOptions,
  ): string {
    if (this.destroyed) {
      return meta.id;
    }
    if (this.bodies.has(meta.id)) {
      this.destroyBody(meta.id);
    }

    const storedMeta: PhysicsBodyMeta = { ...meta, isStatic: false };
    const { bodyId, shapeDef } = this.createDynamicBodyAndShapeDef(storedMeta, x, y, opts);

    const circle = new b2Circle();
    circle.center = new b2Vec2(0, 0);
    circle.radius = Math.max(MIN_HALF_EXTENT_METERS, radiusPx / this.pixelsPerMeter);
    const shapeId = b2CreateCircleShape(bodyId, shapeDef, circle);

    this.registerBody(storedMeta, bodyId, shapeId);
    return storedMeta.id;
  }

  public step(deltaSec: number): PhysicsContactEvent[] {
    if (this.destroyed || !b2World_IsValid(this.worldId)) {
      return [];
    }

    const clampedDelta = Math.min(Math.max(0, deltaSec), MAX_DELTA_SEC);
    this.accumulator += clampedDelta;

    const frameEvents = new Map<string, PhysicsContactEvent>();
    let steps = 0;

    while (this.accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
      b2World_Step(this.worldId, FIXED_DT, SUBSTEPS);
      this.accumulator -= FIXED_DT;
      steps += 1;

      this.drainContactEventsInto(frameEvents);
    }

    if (steps >= MAX_STEPS_PER_FRAME && this.accumulator > FIXED_DT) {
      this.accumulator = 0;
    }

    return Array.from(frameEvents.values());
  }

  public getBodyTransformScreen(id: string): { x: number; y: number; rotationRad: number } | null {
    const rec = this.getValidRecord(id);
    if (!rec) {
      return null;
    }
    const transform = b2Body_GetTransform(rec.bodyId);
    const screenPos = this.worldToScreen(transform.p.x, transform.p.y);
    const worldAngle = b2Rot_GetAngle(transform.q);
    return {
      x: screenPos.x,
      y: screenPos.y,
      rotationRad: -worldAngle,
    };
  }

  public getBodyVelocityScreen(id: string): Vec2 | null {
    const rec = this.getValidRecord(id);
    if (!rec) {
      return null;
    }
    const vel = b2Body_GetLinearVelocity(rec.bodyId);
    return this.worldVelToScreen(vel.x, vel.y);
  }

  public setBodyVelocityScreen(id: string, vx: number, vy: number): void {
    const rec = this.getValidRecord(id);
    if (!rec) {
      return;
    }
    const wv = this.screenVelToWorld(vx, vy);
    b2Body_SetLinearVelocity(rec.bodyId, new b2Vec2(wv.x, wv.y));
    if (!rec.meta.isStatic) {
      b2Body_SetAwake(rec.bodyId, true);
    }
  }

  public applyImpulseScreen(id: string, ix: number, iy: number): void {
    const rec = this.getValidRecord(id);
    if (!rec || rec.meta.isStatic) {
      return;
    }
    const wi = this.screenVelToWorld(ix, iy);
    b2Body_ApplyLinearImpulseToCenter(rec.bodyId, new b2Vec2(wi.x, wi.y), true);
  }

  public setBodyPositionScreen(id: string, x: number, y: number, rotationRad = 0): void {
    const rec = this.getValidRecord(id);
    if (!rec) {
      return;
    }
    const wp = this.screenToWorld(x, y);
    b2Body_SetTransform(rec.bodyId, new b2Vec2(wp.x, wp.y), b2MakeRot(-rotationRad));
    if (!rec.meta.isStatic) {
      b2Body_SetAwake(rec.bodyId, true);
    }
  }

  public setBodyRestitution(id: string, restitution: number): void {
    const rec = this.getValidRecord(id);
    if (!rec || !b2Shape_IsValid(rec.shapeId)) {
      return;
    }
    b2Shape_SetRestitution(rec.shapeId, restitution);
  }

  public setBodyGravityScale(id: string, scale: number): void {
    const rec = this.getValidRecord(id);
    if (!rec || rec.meta.isStatic) {
      return;
    }
    b2Body_SetGravityScale(rec.bodyId, scale);
    b2Body_SetAwake(rec.bodyId, true);
  }

  public setGravity(gravityY: number): void {
    if (this.destroyed || !b2World_IsValid(this.worldId)) {
      return;
    }
    b2World_SetGravity(this.worldId, new b2Vec2(0, gravityY));
    for (const rec of this.bodies.values()) {
      if (!rec.meta.isStatic && b2Body_IsValid(rec.bodyId)) {
        b2Body_SetAwake(rec.bodyId, true);
      }
    }
  }

  public hasBody(id: string): boolean {
    return this.getValidRecord(id) !== null;
  }

  public destroyBody(id: string): void {
    const rec = this.bodies.get(id);
    if (!rec) {
      return;
    }
    this.bodies.delete(id);
    this.shapeMetaMap.delete(rec.shapeKey);

    if (!this.destroyed && b2Body_IsValid(rec.bodyId)) {
      b2DestroyBody(rec.bodyId);
    }
  }

  public getDynamicBodyCount(): number {
    if (this.destroyed) {
      return 0;
    }
    let count = 0;
    for (const rec of this.bodies.values()) {
      if (!rec.meta.isStatic && b2Body_IsValid(rec.bodyId)) {
        count += 1;
      }
    }
    return count;
  }

  public areDynamicBodiesSettled(speedThresholdMps: number, ignoreIds?: Set<string>): boolean {
    return this.getFastestAwakeDynamicBody(speedThresholdMps, ignoreIds) === null;
  }

  public getFastestAwakeDynamicBody(
    minSpeedMps = 0,
    ignoreIds?: Set<string>,
  ): { id: string; kind: EntityKind; x: number; y: number; speedMps: number } | null {
    if (this.destroyed) {
      return null;
    }
    let best: { id: string; kind: EntityKind; x: number; y: number; speedMps: number } | null =
      null;
    for (const rec of this.bodies.values()) {
      if (rec.meta.isStatic) {
        continue;
      }
      if (ignoreIds?.has(rec.meta.id)) {
        continue;
      }
      if (!b2Body_IsValid(rec.bodyId) || !b2Body_IsAwake(rec.bodyId)) {
        continue;
      }
      const vel = b2Body_GetLinearVelocity(rec.bodyId);
      const speedMps = Math.hypot(vel.x, vel.y);
      if (speedMps > minSpeedMps && (!best || speedMps > best.speedMps)) {
        const transform = b2Body_GetTransform(rec.bodyId);
        const pos = this.worldToScreen(transform.p.x, transform.p.y);
        best = {
          id: rec.meta.id,
          kind: rec.meta.kind,
          x: pos.x,
          y: pos.y,
          speedMps,
        };
      }
    }
    return best;
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.bodies.clear();
    this.shapeMetaMap.clear();
    if (b2World_IsValid(this.worldId)) {
      b2DestroyWorld(this.worldId);
    }
  }

  private createDynamicBodyAndShapeDef(
    meta: PhysicsBodyMeta,
    x: number,
    y: number,
    opts: DynamicBodyOptions,
  ) {
    const worldPos = this.screenToWorld(x, y);

    const bodyDef = b2DefaultBodyDef();
    bodyDef.type = b2BodyType.b2_dynamicBody;
    bodyDef.position = new b2Vec2(worldPos.x, worldPos.y);
    bodyDef.linearDamping = opts.linearDamping ?? 0.2;
    bodyDef.angularDamping = opts.angularDamping ?? 0.3;
    bodyDef.fixedRotation = opts.fixedRotation ?? false;
    bodyDef.isBullet = opts.isBullet ?? false;
    bodyDef.gravityScale = opts.gravityScale ?? 1;
    bodyDef.enableSleep = true;
    bodyDef.isAwake = true;
    bodyDef.userData = meta;

    const bodyId = b2CreateBody(this.worldId, bodyDef);

    const shapeDef = b2DefaultShapeDef();
    shapeDef.density = opts.density;
    shapeDef.friction = opts.friction;
    shapeDef.restitution = opts.restitution;
    shapeDef.enableContactEvents = true;
    shapeDef.enableHitEvents = true;
    shapeDef.userData = meta;

    const filter = b2DefaultFilter();
    if (opts.categoryBits !== undefined) {
      filter.categoryBits = opts.categoryBits;
    }
    if (opts.maskBits !== undefined) {
      filter.maskBits = opts.maskBits;
    }
    shapeDef.filter = filter;

    return { bodyId, shapeDef };
  }

  private registerBody(meta: PhysicsBodyMeta, bodyId: b2BodyId, shapeId: b2ShapeId): void {
    const shapeKey = makeShapeKey(shapeId);
    this.bodies.set(meta.id, { meta, bodyId, shapeId, shapeKey });
    this.shapeMetaMap.set(shapeKey, meta);
  }

  private getValidRecord(id: string): BodyRecord | null {
    if (this.destroyed) {
      return null;
    }
    const rec = this.bodies.get(id);
    if (!rec || !b2Body_IsValid(rec.bodyId)) {
      return null;
    }
    return rec;
  }

  private drainContactEventsInto(frameEvents: Map<string, PhysicsContactEvent>): void {
    const events = b2World_GetContactEvents(this.worldId);

    if (events.beginEvents && events.beginCount > 0) {
      for (let i = 0; i < events.beginCount; i++) {
        const ev = events.beginEvents[i];
        if (!ev) {
          continue;
        }
        const metaA = this.shapeMetaMap.get(makeShapeKey(ev.shapeIdA));
        const metaB = this.shapeMetaMap.get(makeShapeKey(ev.shapeIdB));
        if (!metaA || !metaB || metaA.id === metaB.id) {
          continue;
        }

        const speedMps = this.computeRelativeSpeedMps(metaA.id, metaB.id);
        const key = makePairKey('begin', metaA.id, metaB.id);
        const existing = frameEvents.get(key);
        if (!existing || speedMps > existing.approachSpeedMps) {
          frameEvents.set(key, {
            type: 'begin',
            a: metaA,
            b: metaB,
            approachSpeedMps: speedMps,
          });
        }
      }
    }

    if (events.hitEvents && events.hitCount > 0) {
      for (let i = 0; i < events.hitCount; i++) {
        const ev = events.hitEvents[i];
        if (!ev) {
          continue;
        }
        const metaA = this.shapeMetaMap.get(makeShapeKey(ev.shapeIdA));
        const metaB = this.shapeMetaMap.get(makeShapeKey(ev.shapeIdB));
        if (!metaA || !metaB || metaA.id === metaB.id) {
          continue;
        }

        const key = makePairKey('hit', metaA.id, metaB.id);
        const existing = frameEvents.get(key);
        if (!existing || ev.approachSpeed > existing.approachSpeedMps) {
          frameEvents.set(key, {
            type: 'hit',
            a: metaA,
            b: metaB,
            approachSpeedMps: ev.approachSpeed,
            pointScreen: this.worldToScreen(ev.pointX, ev.pointY),
            normalWorld: { x: ev.normalX, y: ev.normalY },
          });
        }
      }
    }
  }

  private computeRelativeSpeedMps(idA: string, idB: string): number {
    const recA = this.getValidRecord(idA);
    const recB = this.getValidRecord(idB);
    const va = recA && !recA.meta.isStatic ? b2Body_GetLinearVelocity(recA.bodyId) : null;
    const vb = recB && !recB.meta.isStatic ? b2Body_GetLinearVelocity(recB.bodyId) : null;
    const dvx = (va?.x ?? 0) - (vb?.x ?? 0);
    const dvy = (va?.y ?? 0) - (vb?.y ?? 0);
    return Math.hypot(dvx, dvy);
  }
}
