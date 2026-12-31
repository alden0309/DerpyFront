// DTD: people driving quest cars. Three ways: along the GPS's route to a
// place at their own pace (Walt, in the left lane, blinker on since 2019);
// away from whoever's after them, re-planning as they go (a thief in a
// stolen van); or after someone, to ram them off the road (road rage). A
// driver steers for a point a little way up the road (in the right-hand
// lane), slows for the bends, backs out when stuck, and gives up once the
// car's smoking. Pure logic on the engine's car physics, so the tests
// drive it as the game does.

import {
  type CarInput,
  type CarSpec,
  type CarState,
  carSpeed,
} from "./Physics";
import { planRoute } from "./Route";
import type { World } from "./World";

export type DriveMode = "route" | "flee" | "ram";

export interface Driver {
  mode: DriveMode;
  /** Cruising speed (m/s). */
  speed: number;
  /** Where a route driver is going. */
  dest: { x: number; y: number } | null;
  /** The road ahead, flat [x, y, ...], and how far along it they are. */
  path: number[];
  pi: number;
  /** Seconds till they plan again (fleeing, ramming). */
  replan: number;
  /** Stuck: how long, and how long they've left to back out; where they were. */
  stuck: number;
  reverse: number;
  lastX: number;
  lastY: number;
  /** Got there (route), or gave up (a wreck). */
  arrived: boolean;
  gaveUp: boolean;
  /** A route through several places in turn (a race course): those still to come. */
  via: { x: number; y: number }[];
}

/** Below this much health a driver pulls over and gives up. */
export const GIVE_UP_HP = 35;

export function newDriver(
  mode: DriveMode,
  speed: number,
  dest: { x: number; y: number } | null = null,
  via: { x: number; y: number }[] = [],
): Driver {
  return {
    via,
    mode,
    speed,
    dest,
    path: [],
    pi: 0,
    replan: 0,
    stuck: 0,
    reverse: 0,
    lastX: NaN,
    lastY: NaN,
    arrived: false,
    gaveUp: false,
  };
}

/** What the driver knows about this frame: who's after them, or whom they're after. */
export interface DriveContext {
  /** Fleeing: the nearest one chasing. */
  threat?: { x: number; y: number } | null;
  /** Ramming: the car they're after (z: up on the viaduct, or not). */
  target?: { x: number; y: number; vx: number; vy: number; z?: number } | null;
}

/** This frame's controls for a quest car's driver. */
export function drive(
  world: World,
  spec: CarSpec,
  s: CarState,
  d: Driver,
  dt: number,
  ctx: DriveContext = {},
): CarInput {
  const idle = { throttle: 0, steer: 0, handbrake: true };
  // the getaway driver or the road-rager gives up once the car's
  // smoking; someone just going somewhere carries on till it's a wreck
  if (s.sunk || s.hp <= (d.mode === "route" ? 0 : GIVE_UP_HP)) d.gaveUp = true;
  if (d.gaveUp || d.arrived) return idle;
  const v = carSpeed(s);
  d.replan -= dt;
  // a plan: where to, by road
  // a course: on to the next place as each is reached
  if (d.mode === "route" && d.dest && d.via.length) {
    if (Math.hypot(d.dest.x - s.x, d.dest.y - s.y) < 18) {
      d.dest = d.via.shift()!;
      d.path = [];
    }
  }
  if (d.mode === "route" && d.dest && !d.path.length) plan(world, s, d, d.dest);
  if (d.mode === "flee" && ctx.threat && (d.replan <= 0 || nearEnd(s, d))) {
    // somewhere well away from them, by road
    const ax = s.x - ctx.threat.x;
    const ay = s.y - ctx.threat.y;
    let best: { x: number; y: number } | null = null;
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 2.0, -2.0]) {
      const a = Math.atan2(ay, ax) + turn;
      const px = s.x + Math.cos(a) * 450;
      const py = s.y + Math.sin(a) * 450;
      if (world.inside(px, py)) {
        best = { x: px, y: py };
        break;
      }
    }
    if (best) plan(world, s, d, best);
    d.replan = 4;
  }
  if (d.mode === "ram" && ctx.target && d.replan <= 0) {
    plan(world, s, d, ctx.target, (ctx.target.z ?? 0) > 3);
    d.replan = 1.2;
  }
  if (d.mode === "flee" && !ctx.threat && !d.path.length) return idle;
  // stuck against something: back out, turned the other way
  if (d.reverse > 0) {
    d.reverse -= dt;
    return { throttle: -0.8, steer: d.pi % 2 ? 1 : -1, handbrake: false };
  }
  // the point to steer for: a little way up the road, or the target itself
  // when it's close (ramming)
  let aim: { x: number; y: number } | null = null;
  let want = d.speed;
  if (d.mode === "ram" && ctx.target) {
    const dist = Math.hypot(ctx.target.x - s.x, ctx.target.y - s.y);
    if (dist < 45) {
      aim = {
        x: ctx.target.x + ctx.target.vx * 0.6,
        y: ctx.target.y + ctx.target.vy * 0.6,
      };
      want = d.speed * 1.1;
    }
  }
  if (!aim) {
    const look = 7 + Math.abs(v) * 0.55;
    const p = ahead(world, s, d, look);
    if (!p) {
      if (d.mode === "route") d.arrived = true;
      return idle;
    }
    aim = p.at;
    // slow down for a bend coming up
    want = Math.min(want, Math.max(6, d.speed * (1 - p.bend * 0.9)));
    // a route driver slows to a stop at the end (of the last leg)
    if (d.mode === "route" && d.dest && !d.via.length) {
      const left = Math.hypot(d.dest.x - s.x, d.dest.y - s.y);
      if (left < 12) {
        d.arrived = true;
        return idle;
      }
      want = Math.min(want, 4 + left * 0.5);
    }
  }
  const da = wrap(Math.atan2(aim.y - s.y, aim.x - s.x) - s.heading);
  const steer = Math.max(
    -1,
    Math.min(1, -da / Math.max(0.2, spec.steer * 0.8)),
  );
  // a sharp turn: slower
  if (Math.abs(da) > 0.6) want = Math.min(want, 7);
  const throttle = Math.max(-1, Math.min(1, (want - v) / 3));
  // stuck: trying to go and not going (pressed against a wall the
  // wheels still turn, so it's where the car is that tells)
  const moved = Math.hypot(s.x - d.lastX, s.y - d.lastY);
  d.lastX = s.x;
  d.lastY = s.y;
  if (throttle > 0.3 && (Math.abs(v) < 0.8 || !(moved > dt * 1.2)))
    d.stuck += dt;
  else d.stuck = Math.max(0, d.stuck - dt);
  if (d.stuck > 1.5) {
    d.stuck = 0;
    d.reverse = 1.2;
  }
  return { throttle, steer, handbrake: false };
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function plan(
  world: World,
  s: CarState,
  d: Driver,
  to: { x: number; y: number },
  toRaised = false,
): void {
  const r = planRoute(world, s.x, s.y, to.x, to.y, {
    fromRaised: s.z > 3,
    toRaised,
  });
  d.path = r ? r.pts : [];
  d.pi = 0;
}

function nearEnd(s: CarState, d: Driver): boolean {
  const n = d.path.length / 2;
  if (!n) return true;
  return Math.hypot(d.path[n * 2 - 2] - s.x, d.path[n * 2 - 1] - s.y) < 40;
}

/**
 * The point `look` metres up the path from the nearest point on it, moved
 * into the right-hand lane; and how sharply the road bends between here
 * and there (0 straight .. 1 a right angle or more).
 */
function ahead(
  world: World,
  s: CarState,
  d: Driver,
  look: number,
): { at: { x: number; y: number }; bend: number } | null {
  const P = d.path;
  const n = P.length / 2;
  if (n < 2) return null;
  // move along to the nearest point on the road ahead (never back)
  let best = d.pi;
  let bt = 0;
  let bd = Infinity;
  for (let k = d.pi; k < Math.min(n - 1, d.pi + 12); k++) {
    const ax = P[k * 2];
    const ay = P[k * 2 + 1];
    const ex = P[k * 2 + 2] - ax;
    const ey = P[k * 2 + 3] - ay;
    const L2 = ex * ex + ey * ey || 1;
    const t = Math.max(
      0,
      Math.min(1, ((s.x - ax) * ex + (s.y - ay) * ey) / L2),
    );
    const dd = Math.hypot(ax + ex * t - s.x, ay + ey * t - s.y);
    if (dd < bd) {
      bd = dd;
      best = k;
      bt = t;
    }
  }
  d.pi = best;
  let left = look;
  let i = best;
  let x = P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * bt;
  let y = P[i * 2 + 1] + (P[i * 2 + 3] - P[i * 2 + 1]) * bt;
  let dirX = 0;
  let dirY = 0;
  let firstDir: number | null = null;
  let lastDir = 0;
  while (i < n - 1 && left > 0) {
    const nx = P[i * 2 + 2];
    const ny = P[i * 2 + 3];
    const L = Math.hypot(nx - x, ny - y);
    if (L > 1e-6) {
      dirX = (nx - x) / L;
      dirY = (ny - y) / L;
      lastDir = Math.atan2(dirY, dirX);
      if (firstDir === null) firstDir = lastDir;
    }
    if (L >= left) {
      x += dirX * left;
      y += dirY * left;
      left = 0;
      break;
    }
    left -= L;
    x = nx;
    y = ny;
    i++;
  }
  if (left > 0 && i >= n - 1 && Math.hypot(x - s.x, y - s.y) < 3) return null;
  // keep right: a lane's width to the right of the way the road goes,
  // unless that's off the road (onto a ramp, say, the viaduct's barrier
  // in between): then down the middle
  const lane = 2.2;
  const bend =
    firstDir === null
      ? 0
      : Math.min(1, Math.abs(wrap(lastDir - firstDir)) / 1.5);
  const rx = x + dirY * lane;
  const ry = y - dirX * lane;
  const mid = world.surface(x, y, s.z + 3);
  const right = world.surface(rx, ry, s.z + 3);
  if (right.e < 0 || Math.abs(right.h - mid.h) > 0.6)
    return { at: { x, y }, bend };
  return { at: { x: rx, y: ry }, bend };
}
