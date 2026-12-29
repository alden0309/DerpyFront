// DTD: the city's traffic and pedestrians. Every car and walker follows a
// timetable that comes from the room's seed and clock alone: trip after trip
// of random turns through the road network, each trip starting where the last
// one ended. So every client in a room sees the same car at the same corner
// without a byte sent about it.
//
// The one thing a timetable can't know is a player in the way. A car held
// up runs a little behind its timetable, then catches up at a third over
// its usual pace, so every client's city comes back together within
// moments. Someone shot (or a car wrecked) stays down where it fell for a
// while, then is gone until its next trip: that's a shared event, so it
// happens the same everywhere.

import { CARS, TRAFFIC_MODELS } from "./Physics";
import { hash, rng, type Rand } from "./Rng";
import type { Edge, World } from "./World";
import { ROAD_SPEC } from "./WorldData";

/** One stretch of a trip: an edge, in one direction. */
interface Step {
  e: number;
  /** +1 from a to b, -1 from b to a. */
  dir: 1 | -1;
  /** Timetable seconds when it starts and ends. */
  t0: number;
  t1: number;
}

interface Cursor {
  trip: number;
  steps: Step[];
  /** index into steps */
  i: number;
  /** where the next trip starts */
  endNode: number;
  endEdge: number;
}

export interface Mover {
  id: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  /** m/s along the road right now. */
  speed: number;
  /** Seconds behind the timetable. */
  lag: number;
  /** Down until this clock time (s), or 0. */
  koUntil: number;
  /** Gets back up then (knocked out), or gone (shot dead, wrecked). */
  getsUp: boolean;
  /** Taken by a player until this trip number. */
  goneUntilTrip: number;
  visible: boolean;
}

export interface TrafficCar extends Mover {
  model: number;
  color: number;
  lane: number;
}

export interface Walker extends Mover {
  look: number;
  side: 1 | -1;
}

const TRIP_SECONDS = 150;
const LANE_W = 3.3;
const CATCH_UP = 0.35;

export interface Blocker {
  x: number;
  y: number;
  /** Bigger for cars. */
  r: number;
}

/** Car paint, a cheerful set. */
export const CAR_COLORS = [
  0xd94141, 0x3a6fd8, 0xf2f2f2, 0x2b2b2b, 0x9aa0a6, 0xf2c14e, 0x3fa34d,
  0x7b4fb0, 0xf78154, 0x2ab7ca, 0x8b5a2b, 0xe86bb0,
];

abstract class Timetable<M extends Mover> {
  readonly movers: M[] = [];
  protected readonly cursors: Cursor[] = [];
  protected clock = 0;

  constructor(
    protected readonly world: World,
    protected readonly seed: number,
  ) {}

  protected abstract speedOn(e: Edge, m: M): number;
  protected abstract canUse(e: Edge): boolean;
  protected abstract place(m: M, e: Edge, along: number, dir: 1 | -1): void;

  /** A trip: random turns from (node, edge), filling TRIP_SECONDS. */
  protected makeTrip(m: M, trip: number, node: number, fromEdge: number, t0: number): Cursor {
    const r = rng(hash(this.seed, m.id, trip, 0x7a1b));
    const steps: Step[] = [];
    let at = node;
    let came = fromEdge;
    let t = t0;
    while (t < t0 + TRIP_SECONDS || steps.length === 0) {
      const e = this.pickNext(r, at, came);
      if (e < 0) break;
      const E = this.world.edges[e];
      const dir: 1 | -1 = E.a === at ? 1 : -1;
      const d = E.len / this.speedOn(E, m);
      steps.push({ e, dir, t0: t, t1: t + d });
      t += d;
      at = dir === 1 ? E.b : E.a;
      came = e;
      if (steps.length > 400) break;
    }
    return { trip, steps, i: 0, endNode: at, endEdge: came };
  }

  private pickNext(r: Rand, node: number, came: number): number {
    const N = this.world.nodes[node];
    const opts = N.edges.filter((e) => e !== came && this.canUse(this.world.edges[e]));
    if (opts.length === 0) {
      return came >= 0 && this.canUse(this.world.edges[came]) ? came : -1;
    }
    // a preference for staying on the bigger road
    const cameKind = came >= 0 ? this.world.edges[came].kind : null;
    const w = opts.map((e) => {
      const E = this.world.edges[e];
      let x = 1;
      if (E.kind === cameKind) x += 1.5;
      if (E.kind === "hwy") x += 1;
      return x;
    });
    let sum = w.reduce((a, b) => a + b, 0) * r();
    for (let i = 0; i < opts.length; i++) {
      sum -= w[i];
      if (sum <= 0) return opts[i];
    }
    return opts[opts.length - 1];
  }

  /** Where mover i's timetable has it at time t (advancing its cursor). */
  protected seek(i: number, t: number): { step: Step; frac: number } {
    let c = this.cursors[i];
    for (;;) {
      while (c.i < c.steps.length - 1 && c.steps[c.i].t1 <= t) c.i++;
      const last = c.steps[c.steps.length - 1];
      if (c.i === c.steps.length - 1 && last.t1 <= t) {
        c = this.makeTrip(this.movers[i], c.trip + 1, c.endNode, c.endEdge, last.t1);
        this.cursors[i] = c;
        continue;
      }
      break;
    }
    const step = c.steps[c.i];
    const frac = Math.max(0, Math.min(1, (t - step.t0) / (step.t1 - step.t0 || 1)));
    return { step, frac };
  }

  tripOf(i: number): number {
    return this.cursors[i].trip;
  }

  /** Moves everything to clock time `t` (seconds), given who's in the way. */
  update(t: number, blockers: Blocker[], near?: { x: number; y: number; r: number }): void {
    const dt = Math.max(0, Math.min(0.25, t - this.clock));
    this.clock = t;
    for (let i = 0; i < this.movers.length; i++) {
      const m = this.movers[i];
      const cursorTrip = this.cursors[i].trip;
      if (m.goneUntilTrip > cursorTrip) {
        m.visible = false;
        this.seek(i, t - m.lag);
        continue;
      }
      if (m.koUntil > t) {
        // down (or wrecked): it stays where it fell, the timetable waits
        m.lag += dt;
        m.speed = 0;
        m.visible = true;
        continue;
      }
      if (m.koUntil > 0) {
        m.koUntil = 0;
        if (!m.getsUp) {
          // ...and then it's gone, until its next trip starts somewhere else
          m.goneUntilTrip = cursorTrip + 1;
          m.visible = false;
          continue;
        }
        // knocked out: up again, a little behind, and on their way
      }
      const far = near && Math.hypot(m.x - near.x, m.y - near.y) > near.r;
      const blocked = !far && dt > 0 && this.isBlocked(m, blockers);
      if (blocked) m.lag += dt;
      else m.lag = Math.max(0, m.lag - CATCH_UP * dt);
      const { step, frac } = this.seek(i, t - m.lag);
      const E = this.world.edges[step.e];
      const along = step.dir === 1 ? frac * E.len : (1 - frac) * E.len;
      const ox = m.x;
      const oy = m.y;
      this.place(m, E, along, step.dir);
      m.speed = blocked ? 0 : (E.len / (step.t1 - step.t0)) * (m.lag > 0 ? 1 + CATCH_UP : 1);
      if (dt > 0 && Math.hypot(m.x - ox, m.y - oy) > 40) m.speed = 0; // a jump (new trip)
      m.visible = true;
    }
  }

  protected abstract isBlocked(m: M, blockers: Blocker[]): boolean;

  /**
   * Down (a shared event): it lies there until `until`, then gets up and
   * carries on (knocked out) or is gone (`getsUp` false).
   */
  knock(id: number, until: number, getsUp: boolean): void {
    const m = this.movers[id];
    if (!m) return;
    m.getsUp = m.koUntil > this.clock ? m.getsUp && getsUp : getsUp;
    m.koUntil = Math.max(m.koUntil, until);
  }

  /** Whether it's lying there now. */
  isDown(id: number): boolean {
    const m = this.movers[id];
    return !!m && m.koUntil > this.clock;
  }

  /** Taken (a car a player drove off in): gone until its next trip. */
  take(id: number): void {
    const m = this.movers[id];
    if (m) m.goneUntilTrip = this.cursors[id].trip + 1;
  }
}

export class Traffic extends Timetable<TrafficCar> {
  private grid = new Map<number, TrafficCar[]>();

  constructor(world: World, seed: number, count: number) {
    super(world, seed);
    const usable = world.edges.filter((e) => this.canUse(e));
    const hint = idriveHint(world);
    const weights = usable.map((e) => e.len * zoneWeight(e, hint) * (e.kind === "hwy" ? 2 : 1));
    for (let id = 0; id < count; id++) {
      const r = rng(hash(seed, id, 0xca75));
      const model = TRAFFIC_MODELS[Math.floor(r() * TRAFFIC_MODELS.length)];
      const car: TrafficCar = {
        id,
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        speed: 0,
        lag: 0,
        koUntil: 0,
        getsUp: true,
        goneUntilTrip: 0,
        visible: true,
        model,
        color: CAR_COLORS[Math.floor(r() * CAR_COLORS.length)],
        lane: Math.floor(r() * 3),
      };
      if (CARS[model].kind === "taxi") car.color = 0xf2c14e;
      this.movers.push(car);
      const e = usable[weighted(r, weights)];
      const start = r() < 0.5 ? e.a : e.b;
      // a random point in the first trip: everyone's mid-journey at 0
      const c = this.makeTrip(car, 0, start, -1, -r() * 60);
      this.cursors.push(c);
    }
  }

  protected canUse(e: Edge): boolean {
    return e.kind !== "path";
  }

  protected speedOn(e: Edge, m: TrafficCar): number {
    return ROAD_SPEC[e.kind].speed * (0.9 + 0.1 * ((m.id * 7) % 3) / 2);
  }

  protected place(m: TrafficCar, e: Edge, along: number, dir: 1 | -1): void {
    const lanes = ROAD_SPEC[e.kind].lanes;
    const lane = Math.min(m.lane, lanes - 1);
    const lat = (lane + 0.5) * LANE_W;
    const p = this.world.pointOn(e, along, dir === 1 ? lat : -lat);
    m.x = p.x;
    m.y = p.y;
    m.z = p.h;
    m.heading = dir === 1 ? p.heading : p.heading + Math.PI;
  }

  update(t: number, blockers: Blocker[], near?: { x: number; y: number; r: number }): void {
    // NPCs queue behind each other near players: a grid of last frame's cars
    this.grid.clear();
    for (const m of this.movers) {
      if (!m.visible) continue;
      if (near && Math.hypot(m.x - near.x, m.y - near.y) > near.r) continue;
      const k = gridKey(m.x, m.y);
      let l = this.grid.get(k);
      if (!l) this.grid.set(k, (l = []));
      l.push(m);
    }
    super.update(t, blockers, near);
  }

  protected isBlocked(m: TrafficCar, blockers: Blocker[]): boolean {
    const fx = Math.cos(m.heading);
    const fy = Math.sin(m.heading);
    const ahead = (x: number, y: number, r: number) => {
      const dx = x - m.x;
      const dy = y - m.y;
      const f = dx * fx + dy * fy;
      if (f < 1 || f > 8 + r) return false;
      const l = Math.abs(-dx * fy + dy * fx);
      return l < 1.4 + r * 0.5;
    };
    for (const b of blockers) if (ahead(b.x, b.y, b.r)) return true;
    const gx = Math.floor(m.x / 16);
    const gy = Math.floor(m.y / 16);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const o of this.grid.get((gx + dx) * 100003 + (gy + dy)) ?? []) {
          if (o === m || Math.abs(o.z - m.z) > 2) continue;
          // only a car going the same way (not oncoming traffic)
          if (Math.cos(o.heading - m.heading) < 0.5) continue;
          if (ahead(o.x, o.y, 1.6)) return true;
        }
      }
    }
    return false;
  }
}

export class Pedestrians extends Timetable<Walker> {
  constructor(world: World, seed: number, count: number) {
    super(world, seed ^ 0x9ed);
    const usable = world.edges.filter((e) => this.canUse(e));
    const hint = idriveHint(world);
    const weights = usable.map((e) => e.len * zoneWeight(e, hint) ** 2);
    for (let id = 0; id < count; id++) {
      const r = rng(hash(this.seed, id, 0x9ed));
      const w: Walker = {
        id,
        x: 0,
        y: 0,
        z: 0,
        heading: 0,
        speed: 0,
        lag: 0,
        koUntil: 0,
        getsUp: true,
        goneUntilTrip: 0,
        visible: true,
        look: Math.floor(r() * 1e6),
        side: r() < 0.5 ? 1 : -1,
      };
      this.movers.push(w);
      const e = usable[weighted(r, weights)];
      this.cursors.push(this.makeTrip(w, 0, r() < 0.5 ? e.a : e.b, -1, -r() * 100));
    }
  }

  protected canUse(e: Edge): boolean {
    return !e.raised && e.kind !== "hwy" && e.kind !== "ramp";
  }

  protected speedOn(_e: Edge, m: Walker): number {
    return 1.15 + ((m.look % 7) / 7) * 0.5;
  }

  protected place(m: Walker, e: Edge, along: number, dir: 1 | -1): void {
    const lat = (e.half + 1.6) * m.side;
    const p = this.world.pointOn(e, along, dir === 1 ? lat : -lat);
    m.x = p.x;
    m.y = p.y;
    m.z = 0;
    m.heading = dir === 1 ? p.heading : p.heading + Math.PI;
  }

  protected isBlocked(m: Walker, blockers: Blocker[]): boolean {
    const fx = Math.cos(m.heading);
    const fy = Math.sin(m.heading);
    for (const b of blockers) {
      const dx = b.x - m.x;
      const dy = b.y - m.y;
      const f = dx * fx + dy * fy;
      if (f > 0 && f < 1.2 + b.r && Math.abs(-dx * fy + dy * fx) < 0.6 + b.r * 0.5) return true;
    }
    return false;
  }
}

const gridKey = (x: number, y: number) => Math.floor(x / 16) * 100003 + Math.floor(y / 16);

function weighted(r: Rand, w: number[]): number {
  let total = 0;
  for (const x of w) total += x;
  let v = r() * total;
  for (let i = 0; i < w.length; i++) {
    v -= w[i];
    if (v <= 0) return i;
  }
  return w.length - 1;
}

/** More of everything Downtown and on I-Drive. */
function zoneWeight(e: Edge, hint: { x: number; y: number }): number {
  const mx = e.pts[Math.floor(e.pts.length / 4) * 2];
  const my = e.pts[Math.floor(e.pts.length / 4) * 2 + 1];
  const dt = Math.hypot(mx, my);
  if (dt < 700) return 3;
  // I-Drive's middle (the wheel's neighbourhood)
  const di = Math.hypot(mx - hint.x, my - hint.y);
  if (di < 1000) return 2.5;
  return 0.6;
}

/** Roughly where I-Drive's middle is: at the wheel. */
function idriveHint(world: World): { x: number; y: number } {
  const w = world.data.pois.find((p) => p.kind === "wheel");
  return w ? { x: w.x, y: w.y } : { x: 0, y: 0 };
}
