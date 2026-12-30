// DTD: where a bullet goes: the first building, the ground, or a person
// along a ray (game metres, z up). Pure maths on the World, so the tests
// can check it.

import type { World } from "./World";

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export interface WorldHit {
  dist: number;
  point: Vec;
  /** The surface's normal (up for the ground). */
  normal: Vec;
  ground: boolean;
}

/** The first solid thing (or the ground) along the ray, within `max` metres. */
export function rayWorld(
  world: World,
  o: Vec,
  d: Vec,
  max: number,
): WorldHit | null {
  const step = 0.5;
  let prev = 0;
  for (let t = step; t <= max; t += step) {
    const x = o.x + d.x * t;
    const y = o.y + d.y * t;
    const z = o.z + d.z * t;
    const g = world.surface(x, y, z + 0.5, 1).h;
    const solid = world.solidAt(x, y, z);
    if (z <= g || solid) {
      // refine between prev and t
      let lo = prev;
      let hi = t;
      for (let k = 0; k < 8; k++) {
        const m = (lo + hi) / 2;
        const mx = o.x + d.x * m;
        const my = o.y + d.y * m;
        const mz = o.z + d.z * m;
        if (
          mz <= world.surface(mx, my, mz + 0.5, 1).h ||
          world.solidAt(mx, my, mz)
        )
          hi = m;
        else lo = m;
      }
      const p = { x: o.x + d.x * hi, y: o.y + d.y * hi, z: o.z + d.z * hi };
      if (!solid && z <= g)
        return {
          dist: hi,
          point: p,
          normal: { x: 0, y: 0, z: 1 },
          ground: true,
        };
      // a wall: its normal from the building's nearest side
      const n = world.pushOut(p.x - d.x * 0.05, p.y - d.y * 0.05, p.z, 0.3);
      const nx = n ? n.nx : -d.x;
      const ny = n ? n.ny : -d.y;
      const L = Math.hypot(nx, ny) || 1;
      return {
        dist: hi,
        point: p,
        normal: { x: nx / L, y: ny / L, z: 0 },
        ground: false,
      };
    }
    prev = t;
  }
  return null;
}

/**
 * The distance along the ray (o, d: unit) to a capsule from a to b of
 * radius r, or null if it misses.
 */
export function rayCapsule(
  o: Vec,
  d: Vec,
  a: Vec,
  b: Vec,
  r: number,
): number | null {
  // closest points between the ray and the segment
  const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const w = { x: o.x - a.x, y: o.y - a.y, z: o.z - a.z };
  const A = d.x * d.x + d.y * d.y + d.z * d.z;
  const B = d.x * u.x + d.y * u.y + d.z * u.z;
  const C = u.x * u.x + u.y * u.y + u.z * u.z;
  const D = d.x * w.x + d.y * w.y + d.z * w.z;
  const E = u.x * w.x + u.y * w.y + u.z * w.z;
  const den = A * C - B * B;
  let s = 0;
  let t = 0;
  if (den > 1e-9) {
    s = (B * E - C * D) / den;
    t = (A * E - B * D) / den;
  } else {
    s = 0;
    t = C > 0 ? E / C : 0;
  }
  t = Math.max(0, Math.min(1, t));
  // with t clamped, the best s again
  s =
    Math.max(
      0,
      (u.x * t - w.x) * d.x + (u.y * t - w.y) * d.y + (u.z * t - w.z) * d.z,
    ) / A;
  const px = o.x + d.x * s - (a.x + u.x * t);
  const py = o.y + d.y * s - (a.y + u.y * t);
  const pz = o.z + d.z * s - (a.z + u.z * t);
  const dist2 = px * px + py * py + pz * pz;
  if (dist2 > r * r) return null;
  // back along the ray to the capsule's surface
  return Math.max(0, s - Math.sqrt(r * r - dist2));
}

/** A person's capsule: standing (feet at z), or lying along `heading`. */
export function personCapsule(
  x: number,
  y: number,
  z: number,
  lying: boolean,
  heading: number,
): [Vec, Vec, number] {
  if (!lying) return [{ x, y, z: z + 0.35 }, { x, y, z: z + 1.55 }, 0.34];
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return [
    { x: x - c * 0.2, y: y - s * 0.2, z: z + 0.2 },
    { x: x - c * 1.5, y: y - s * 1.5, z: z + 0.2 },
    0.28,
  ];
}

/** Whether a can see b (no building in between), checked every few metres. */
export function lineOfSight(world: World, a: Vec, b: Vec): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const L = Math.hypot(dx, dy, dz);
  const n = Math.ceil(L / 3);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (world.solidAt(a.x + dx * t, a.y + dy * t, a.z + dz * t)) return false;
  }
  return true;
}
