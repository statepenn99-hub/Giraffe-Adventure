import {
  DINING_CAMERA_CONFIG,
  DINING_TABLE_BOUNDS,
  isOverDiningTable,
  type DiningTableBounds3D,
  type PerspectiveCameraConfig,
  type Vec3,
} from './perspective.ts';

export type ArenaBodyKind =
  | 'companion'
  | 'diaper'
  | 'prop'
  | 'shrapnel'
  | 'boss_proj'
  | 'litter_clump';

export interface ArenaBody3D {
  id: string;
  kind: ArenaBodyKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  height: number;
  mass: number;
  restitution: number;
  /** Fraction of maxReferenceSpeed subtracted per surface bounce (prevents infinite bouncing) */
  bounceDecayFractionOfMax: number;
  maxReferenceSpeed: number;
  /** Horizontal friction damping when resting on floor/tabletop */
  groundFriction: number;
  /** Air drag per second */
  airDamping: number;
  /** Gravity multiplier (0 for straight-line Blowout diaper rocket or smoke) */
  gravityScale: number;
  /** Whether body is static/immovable */
  isStatic: boolean;
  /** Whether body is currently resting on floor or tabletop */
  grounded: boolean;
  /** True once body has settled below settle threshold */
  sleeping: boolean;
  /** Optional custom tag for scene lookup */
  meta?: string;
}

export interface ArenaCollisionEvent3D {
  kind: 'body_body' | 'floor' | 'table_top' | 'table_front' | 'wall' | 'back_wall';
  bodyAId: string;
  bodyBId?: string;
  impactSpeed: number;
  point: Vec3;
}

/**
 * Deterministic, pure-TypeScript 3D arcade rigid-body stepper for the
 * third-person 2.5D Dining Room arena.
 *
 * Handles:
 * - True 3D ballistic motion `(x, y, z)` + gravity on `y`
 * - Hardwood floor (`y = 0`), raised dining tabletop slab (`y = topY`, open underneath!),
 *   and room walls (`±roomHalfWidth`, `0..roomDepth`, `ceilingHeight`)
 * - Linear velocity-decay bouncing (matching Pinky & Bouncy Ball rules)
 * - Elastic 3D cylinder/sphere impulse collisions between dynamic bodies
 */
export class Arena3DWorld {
  private readonly bodies = new Map<string, ArenaBody3D>();
  private readonly camera: PerspectiveCameraConfig;
  private readonly table: DiningTableBounds3D;
  private gravityY: number;

  public constructor(
    gravityY = 980,
    camera: PerspectiveCameraConfig = DINING_CAMERA_CONFIG,
    table: DiningTableBounds3D = DINING_TABLE_BOUNDS,
  ) {
    this.gravityY = gravityY;
    this.camera = camera;
    this.table = table;
  }

  public setGravity(gravityY: number): void {
    this.gravityY = gravityY;
  }

  public addBody(body: ArenaBody3D): void {
    this.bodies.set(body.id, { ...body });
  }

  public getBody(id: string): ArenaBody3D | undefined {
    return this.bodies.get(id);
  }

  public removeBody(id: string): void {
    this.bodies.delete(id);
  }

  public getAllBodies(): ArenaBody3D[] {
    return Array.from(this.bodies.values());
  }

  public clear(): void {
    this.bodies.clear();
  }

  public applyImpulse(id: string, ix: number, iy: number, iz: number): void {
    const b = this.bodies.get(id);
    if (!b || b.isStatic) {
      return;
    }
    const invMass = 1 / Math.max(0.1, b.mass);
    b.vx += ix * invMass;
    b.vy += iy * invMass;
    b.vz += iz * invMass;
    b.sleeping = false;
    if (b.vy > 10) {
      b.grounded = false;
    }
  }

  public step(dtSec: number, settleSpeedThreshold = 34): ArenaCollisionEvent3D[] {
    const clampedDt = Math.min(0.05, Math.max(0.001, dtSec));
    const events: ArenaCollisionEvent3D[] = [];
    const list = Array.from(this.bodies.values());

    // 1. Integrate motion + environment collisions (floor, table, walls)
    for (const b of list) {
      if (b.isStatic || b.sleeping) {
        continue;
      }

      const prevX = b.x;
      const prevY = b.y;
      const prevZ = b.z;

      // Apply gravity when not resting on a surface
      if (b.gravityScale !== 0) {
        b.vy -= this.gravityY * b.gravityScale * clampedDt;
      }

      // Air drag
      const drag = Math.max(0, 1 - b.airDamping * clampedDt);
      b.vx *= drag;
      b.vz *= drag;

      b.x += b.vx * clampedDt;
      b.y += b.vy * clampedDt;
      b.z += b.vz * clampedDt;

      b.grounded = false;

      // Table slab collision (top surface + front/side apron block; OPEN underneath!)
      const tableBottomY = this.table.topY - this.table.apronThickness;
      const overNow = isOverDiningTable(b.x, b.z, this.table, b.radius * 0.45);
      const wasOver = isOverDiningTable(prevX, prevZ, this.table, b.radius * 0.45);

      if (overNow) {
        // Landing on top of the dining table from above
        if (prevY >= this.table.topY - 6 && b.y <= this.table.topY && b.vy <= 0) {
          const impactSpeed = Math.abs(b.vy);
          b.y = this.table.topY;
          if (impactSpeed > 45 && b.restitution > 0.04) {
            b.vy = this.applyBounceDecay(impactSpeed * b.restitution, b);
            if (b.vy < 28) {
              b.vy = 0;
              b.grounded = true;
            }
          } else {
            b.vy = 0;
            b.grounded = true;
          }
          if (impactSpeed > 35) {
            events.push({
              kind: 'table_top',
              bodyAId: b.id,
              impactSpeed,
              point: { x: b.x, y: this.table.topY, z: b.z },
            });
          }
        } else if (
          !wasOver &&
          prevY < this.table.topY - 12 &&
          b.y + b.height > tableBottomY &&
          b.y < this.table.topY - 4
        ) {
          // Hit the solid front/back/side wooden apron of the tabletop!
          const impactSpeed = Math.hypot(b.vx, b.vz);
          if (prevZ < this.table.nearZ) {
            b.z = this.table.nearZ - b.radius * 0.5;
            b.vz = -this.applyBounceDecay(Math.abs(b.vz) * Math.max(0.15, b.restitution), b);
          } else if (prevZ > this.table.farZ) {
            b.z = this.table.farZ + b.radius * 0.5;
            b.vz = this.applyBounceDecay(Math.abs(b.vz) * Math.max(0.15, b.restitution), b);
          } else if (prevX < 0) {
            b.x = -this.table.halfWidth - b.radius * 0.5;
            b.vx = -this.applyBounceDecay(Math.abs(b.vx) * Math.max(0.15, b.restitution), b);
          } else {
            b.x = this.table.halfWidth + b.radius * 0.5;
            b.vx = this.applyBounceDecay(Math.abs(b.vx) * Math.max(0.15, b.restitution), b);
          }
          events.push({
            kind: 'table_front',
            bodyAId: b.id,
            impactSpeed,
            point: { x: b.x, y: b.y, z: b.z },
          });
        } else if (prevY + b.height <= tableBottomY + 4 && b.y + b.height > tableBottomY && b.vy > 0) {
          // Bonked the underside of the table while flying underneath!
          b.y = Math.max(0, tableBottomY - b.height);
          b.vy = -Math.abs(b.vy) * Math.max(0.1, b.restitution);
        }
      }

      // Floor collision (y = 0)
      if (b.y <= 0) {
        const impactSpeed = Math.abs(b.vy);
        b.y = 0;
        if (impactSpeed > 45 && b.restitution > 0.04) {
          b.vy = this.applyBounceDecay(impactSpeed * b.restitution, b);
          if (b.vy < 28) {
            b.vy = 0;
            b.grounded = true;
          }
        } else {
          b.vy = 0;
          b.grounded = true;
        }
        if (impactSpeed > 35) {
          events.push({
            kind: 'floor',
            bodyAId: b.id,
            impactSpeed,
            point: { x: b.x, y: 0, z: b.z },
          });
        }
      }

      // Ceiling collision
      if (b.y + b.height > this.camera.ceilingHeight) {
        b.y = this.camera.ceilingHeight - b.height;
        b.vy = -Math.abs(b.vy) * Math.max(0.15, b.restitution);
      }

      // Left / right walls
      const maxX = this.camera.roomHalfWidth - b.radius;
      if (b.x < -maxX) {
        const impactSpeed = Math.abs(b.vx);
        b.x = -maxX;
        b.vx = this.applyBounceDecay(impactSpeed * b.restitution, b);
        events.push({
          kind: 'wall',
          bodyAId: b.id,
          impactSpeed,
          point: { x: b.x, y: b.y, z: b.z },
        });
      } else if (b.x > maxX) {
        const impactSpeed = Math.abs(b.vx);
        b.x = maxX;
        b.vx = -this.applyBounceDecay(impactSpeed * b.restitution, b);
        events.push({
          kind: 'wall',
          bodyAId: b.id,
          impactSpeed,
          point: { x: b.x, y: b.y, z: b.z },
        });
      }

      // Back wall (windows) & front boundary
      const maxZ = this.camera.roomDepth - b.radius;
      if (b.z > maxZ) {
        const impactSpeed = Math.abs(b.vz);
        b.z = maxZ;
        b.vz = -this.applyBounceDecay(impactSpeed * b.restitution, b);
        events.push({
          kind: 'back_wall',
          bodyAId: b.id,
          impactSpeed,
          point: { x: b.x, y: b.y, z: b.z },
        });
      } else if (b.z < -20) {
        const impactSpeed = Math.abs(b.vz);
        b.z = -20;
        b.vz = this.applyBounceDecay(impactSpeed * b.restitution, b);
      }

      // Ground rolling friction
      if (b.grounded) {
        const frictionFactor = Math.max(0, 1 - b.groundFriction * clampedDt);
        b.vx *= frictionFactor;
        b.vz *= frictionFactor;
      }
    }

    // 2. Pairwise 3D cylinder/sphere collisions
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (a.isStatic && b.isStatic) {
          continue;
        }
        if (a.sleeping && b.sleeping) {
          continue;
        }
        // Check vertical overlap first
        const aTop = a.y + a.height;
        const bTop = b.y + b.height;
        if (aTop < b.y || bTop < a.y) {
          continue;
        }

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        const minDist = a.radius + b.radius;
        if (distSq >= minDist * minDist) {
          continue;
        }

        const dist = Math.max(0.001, Math.sqrt(distSq));
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;

        // Positional separation
        const invMassA = a.isStatic ? 0 : 1 / Math.max(0.1, a.mass);
        const invMassB = b.isStatic ? 0 : 1 / Math.max(0.1, b.mass);
        const invMassSum = invMassA + invMassB;
        if (invMassSum <= 0) {
          continue;
        }

        a.x -= nx * overlap * (invMassA / invMassSum);
        a.z -= nz * overlap * (invMassA / invMassSum);
        b.x += nx * overlap * (invMassB / invMassSum);
        b.z += nz * overlap * (invMassB / invMassSum);

        // Relative velocity along normal
        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        const impactSpeed = Math.hypot(rvx, b.vy - a.vy, rvz);

        if (velAlongNormal < 0) {
          const e = Math.max(a.restitution, b.restitution, 0.25);
          const impulseMag = (-(1 + e) * velAlongNormal) / invMassSum;

          if (!a.isStatic) {
            a.vx -= impulseMag * invMassA * nx;
            a.vz -= impulseMag * invMassA * nz;
            if (a.kind === 'prop' && impactSpeed > 110) {
              // Ensure knocked tabletop props genuinely pop up and fly off the table!
              a.vy = Math.max(a.vy, Math.min(320, Math.max(150, impactSpeed * 0.34)));
              const hSpd = Math.hypot(a.vx, a.vz);
              if (hSpd < 260) {
                const boost = 280 / Math.max(1, hSpd);
                a.vx *= boost;
                a.vz *= boost;
              }
              a.grounded = false;
            }
            a.sleeping = false;
          }
          if (!b.isStatic) {
            b.vx += impulseMag * invMassB * nx;
            b.vz += impulseMag * invMassB * nz;
            // Give knocked props a juicy upward hop + knock-off speed so they visibly fly off the table!
            if (b.kind === 'prop' && impactSpeed > 110) {
              b.vy = Math.max(b.vy, Math.min(320, Math.max(150, impactSpeed * 0.34)));
              const hSpd = Math.hypot(b.vx, b.vz);
              if (hSpd < 260) {
                const boost = 280 / Math.max(1, hSpd);
                b.vx *= boost;
                b.vz *= boost;
              }
              b.grounded = false;
            }
            b.sleeping = false;
          }
        }

        events.push({
          kind: 'body_body',
          bodyAId: a.id,
          bodyBId: b.id,
          impactSpeed,
          point: {
            x: (a.x + b.x) * 0.5,
            y: Math.min(aTop, bTop) * 0.5 + Math.max(a.y, b.y) * 0.5,
            z: (a.z + b.z) * 0.5,
          },
        });
      }
    }

    // 3. Sleep check for settled bodies
    for (const b of list) {
      if (b.isStatic || b.sleeping) {
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy, b.vz);
      if (b.grounded && speed < settleSpeedThreshold) {
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.sleeping = true;
      }
    }

    return events;
  }

  public areDynamicBodiesSettled(settleSpeedThreshold = 34): boolean {
    for (const b of this.bodies.values()) {
      if (b.isStatic || b.sleeping) {
        continue;
      }
      const speed = Math.hypot(b.vx, b.vy, b.vz);
      if (!b.grounded || speed >= settleSpeedThreshold) {
        return false;
      }
    }
    return true;
  }

  private applyBounceDecay(reboundSpeed: number, body: ArenaBody3D): number {
    const decay = body.bounceDecayFractionOfMax * body.maxReferenceSpeed;
    return Math.max(0, reboundSpeed - decay);
  }
}
