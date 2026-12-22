declare module 'phaser-box2d/dist/PhaserBox2D.js' {
  export class b2Vec2 {
    x: number;
    y: number;
    constructor(x?: number, y?: number);
  }

  export class b2Rot {
    c: number;
    s: number;
    constructor(c?: number, s?: number);
  }

  export class b2Transform {
    p: b2Vec2;
    q: b2Rot;
  }

  export interface b2WorldId {
    index1: number;
    revision: number;
  }

  export interface b2BodyId {
    index1: number;
    world0: number;
    revision: number;
  }

  export interface b2ShapeId {
    index1: number;
    world0: number;
    revision: number;
  }

  export interface b2Filter {
    categoryBits: number;
    maskBits: number;
    groupIndex: number;
  }

  export interface b2WorldDef {
    gravity: b2Vec2;
    restitutionThreshold: number;
    hitEventThreshold: number;
    enableSleep: boolean;
    enableContinuous: boolean;
    [key: string]: unknown;
  }

  export interface b2BodyDef {
    type: number;
    position: b2Vec2;
    rotation: b2Rot;
    linearVelocity: b2Vec2;
    angularVelocity: number;
    linearDamping: number;
    angularDamping: number;
    gravityScale: number;
    sleepThreshold: number;
    enableSleep: boolean;
    isAwake: boolean;
    fixedRotation: boolean;
    isBullet: boolean;
    isEnabled: boolean;
    userData: unknown;
    [key: string]: unknown;
  }

  export interface b2ShapeDef {
    userData: unknown;
    friction: number;
    restitution: number;
    density: number;
    filter: b2Filter;
    isSensor: boolean;
    enableSensorEvents: boolean;
    enableContactEvents: boolean;
    enableHitEvents: boolean;
    enablePreSolveEvents: boolean;
    [key: string]: unknown;
  }

  export class b2Circle {
    center: b2Vec2;
    radius: number;
    constructor(center?: b2Vec2, radius?: number);
  }

  export class b2Capsule {
    center1: b2Vec2;
    center2: b2Vec2;
    radius: number;
  }

  export interface b2Polygon {
    [key: string]: unknown;
  }

  export interface b2ContactBeginTouchEvent {
    shapeIdA: b2ShapeId;
    shapeIdB: b2ShapeId;
    manifold: unknown;
  }

  export interface b2ContactEndTouchEvent {
    shapeIdA: b2ShapeId;
    shapeIdB: b2ShapeId;
  }

  export interface b2ContactHitEvent {
    shapeIdA: b2ShapeId;
    shapeIdB: b2ShapeId;
    pointX: number;
    pointY: number;
    normalX: number;
    normalY: number;
    approachSpeed: number;
  }

  export interface b2ContactEvents {
    beginEvents: b2ContactBeginTouchEvent[] | null;
    endEvents: b2ContactEndTouchEvent[] | null;
    hitEvents: b2ContactHitEvent[] | null;
    beginCount: number;
    endCount: number;
    hitCount: number;
  }

  export const STATIC: number;
  export const KINEMATIC: number;
  export const DYNAMIC: number;

  export const b2BodyType: {
    b2_staticBody: number;
    b2_kinematicBody: number;
    b2_dynamicBody: number;
  };

  export function b2DefaultWorldDef(): b2WorldDef;
  export function b2DefaultBodyDef(): b2BodyDef;
  export function b2DefaultShapeDef(): b2ShapeDef;
  export function b2DefaultFilter(): b2Filter;

  export function b2CreateWorld(def: b2WorldDef): b2WorldId;
  export function b2DestroyWorld(worldId: b2WorldId): void;
  export function b2World_IsValid(worldId: b2WorldId): boolean;
  export function b2World_Step(worldId: b2WorldId, timeStep: number, subStepCount: number): void;
  export function b2World_SetGravity(worldId: b2WorldId, gravity: b2Vec2): void;
  export function b2World_GetGravity(worldId: b2WorldId): b2Vec2;
  export function b2World_GetContactEvents(worldId: b2WorldId): b2ContactEvents;
  export function b2World_SetHitEventThreshold(worldId: b2WorldId, value: number): void;
  export function b2World_SetRestitutionThreshold(worldId: b2WorldId, value: number): void;
  export function b2World_EnableContinuous(worldId: b2WorldId, flag: boolean): void;
  export function b2World_EnableSleeping(worldId: b2WorldId, flag: boolean): void;

  export function b2CreateBody(worldId: b2WorldId, def: b2BodyDef): b2BodyId;
  export function b2DestroyBody(bodyId: b2BodyId): void;
  export function b2Body_IsValid(bodyId: b2BodyId): boolean;
  export function b2Body_GetType(bodyId: b2BodyId): number;
  export function b2Body_SetType(bodyId: b2BodyId, type: number): void;
  export function b2Body_GetPosition(bodyId: b2BodyId): b2Vec2;
  export function b2Body_GetRotation(bodyId: b2BodyId): b2Rot;
  export function b2Body_GetTransform(bodyId: b2BodyId): b2Transform;
  export function b2Body_SetTransform(bodyId: b2BodyId, position: b2Vec2, rotation: b2Rot): void;
  export function b2Body_GetLinearVelocity(bodyId: b2BodyId): b2Vec2;
  export function b2Body_SetLinearVelocity(bodyId: b2BodyId, velocity: b2Vec2): void;
  export function b2Body_GetAngularVelocity(bodyId: b2BodyId): number;
  export function b2Body_SetAngularVelocity(bodyId: b2BodyId, angularVelocity: number): void;
  export function b2Body_ApplyLinearImpulseToCenter(bodyId: b2BodyId, impulse: b2Vec2, wake: boolean): void;
  export function b2Body_GetMass(bodyId: b2BodyId): number;
  export function b2Body_SetLinearDamping(bodyId: b2BodyId, damping: number): void;
  export function b2Body_SetAngularDamping(bodyId: b2BodyId, damping: number): void;
  export function b2Body_SetGravityScale(bodyId: b2BodyId, scale: number): void;
  export function b2Body_IsAwake(bodyId: b2BodyId): boolean;
  export function b2Body_SetAwake(bodyId: b2BodyId, awake: boolean): void;
  export function b2Body_SetBullet(bodyId: b2BodyId, flag: boolean): void;
  export function b2Body_SetFixedRotation(bodyId: b2BodyId, flag: boolean): void;
  export function b2Body_SetUserData(bodyId: b2BodyId, userData: unknown): void;
  export function b2Body_GetUserData(bodyId: b2BodyId): unknown;
  export function b2Body_EnableHitEvents(bodyId: b2BodyId, enable: boolean): void;

  export function b2CreatePolygonShape(bodyId: b2BodyId, def: b2ShapeDef, polygon: b2Polygon): b2ShapeId;
  export function b2CreateCircleShape(bodyId: b2BodyId, def: b2ShapeDef, circle: b2Circle): b2ShapeId;
  export function b2CreateCapsuleShape(bodyId: b2BodyId, def: b2ShapeDef, capsule: b2Capsule): b2ShapeId;
  export function b2Shape_IsValid(shapeId: b2ShapeId): boolean;
  export function b2Shape_GetBody(shapeId: b2ShapeId): b2BodyId;
  export function b2Shape_GetUserData(shapeId: b2ShapeId): unknown;
  export function b2Shape_SetUserData(shapeId: b2ShapeId, userData: unknown): void;
  export function b2Shape_SetRestitution(shapeId: b2ShapeId, restitution: number): void;
  export function b2Shape_SetFriction(shapeId: b2ShapeId, friction: number): void;
  export function b2Shape_SetFilter(shapeId: b2ShapeId, filter: b2Filter): void;

  export function b2MakeBox(hx: number, hy: number): b2Polygon;
  export function b2MakeRoundedBox(hx: number, hy: number, radius: number): b2Polygon;
  export function b2Rot_GetAngle(rot: b2Rot): number;
  export function b2MakeRot(angle: number): b2Rot;

  export function SetWorldScale(scale: number): void;
  export function GetWorldScale(): number;
  export function mpx(meters: number): number;
  export function pxm(pixels: number): number;
  export function pxmVec2(x: number, y: number): b2Vec2;
}
