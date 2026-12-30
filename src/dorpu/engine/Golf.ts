// DTD: mini golf (Bongo River Golf on I-Drive). A hole is a winding lane
// (a centre line and a width) from the tee to the cup, walled both sides,
// with rocks to bank off, water to fall in, and slopes that push the ball.
// The ball rolls on a flat green with friction; it drops in the cup if it's
// slow enough when it gets there, and lips out if not. Pure logic, metres,
// in the hole's own frame (the course places the holes in the world).

export interface HoleDef {
  par: number;
  /** The lane's centre line, tee first, cup last: [x, y, ...]. */
  path: number[];
  /** How wide the lane is. */
  width: number;
  /** Rocks: [x, y, radius]. */
  rocks?: number[][];
  /** Water: circles [x, y, radius] (a stroke, and back where you were). */
  water?: number[][];
  /** Slopes: circles [x, y, radius, ax, ay] that push the ball (m/s²). */
  slopes?: number[][];
  /** Just for the scenery: a cave over this stretch, a bridge, a waterfall. */
  props?: { kind: string; x: number; y: number; a?: number; s?: number }[];
  name?: string;
}

export interface CourseDef {
  name: string;
  holes: HoleDef[];
}

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface Hole {
  def: HoleDef;
  tee: { x: number; y: number };
  cup: { x: number; y: number };
  walls: Seg[];
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it last came to rest (for water). */
  restX: number;
  restY: number;
  inCup: boolean;
  /** Going over the cup too fast right now (it can't drop this time). */
  lip?: boolean;
}

export const BALL_R = 0.06;
export const CUP_R = 0.14;
/** The hardest putt (m/s). */
export const MAX_PUTT = 9;
/** Rolling friction (m/s²). */
export const FRICTION = 1.5;
/** How fast a ball may cross the cup and still drop. */
export const CUP_SPEED = 2.6;
/** Strokes before the hole's given up on (and you take this many). */
export const MAX_STROKES = 7;

/** The walls: each side of the lane, offset from its centre line, and the ends. */
export function buildHole(def: HoleDef): Hole {
  const p = def.path;
  const n = p.length / 2;
  const half = def.width / 2;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = p[i * 2];
    const y = p[i * 2 + 1];
    const ia = Math.max(0, i - 1);
    const ib = Math.min(n - 1, i + 1);
    let dx1 = x - p[ia * 2];
    let dy1 = y - p[ia * 2 + 1];
    let dx2 = p[ib * 2] - x;
    let dy2 = p[ib * 2 + 1] - y;
    const l1 = Math.hypot(dx1, dy1) || 1;
    const l2 = Math.hypot(dx2, dy2) || 1;
    dx1 /= l1;
    dy1 /= l1;
    dx2 /= l2;
    dy2 /= l2;
    if (i === 0) {
      dx1 = dx2;
      dy1 = dy2;
    }
    if (i === n - 1) {
      dx2 = dx1;
      dy2 = dy1;
    }
    let tx = dx1 + dx2;
    let ty = dy1 + dy2;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    const miter = Math.min(2.5, 1 / Math.max(0.4, tx * dx1 + ty * dy1));
    // left of travel is (-ty, tx)
    left.push([x - ty * half * miter, y + tx * half * miter]);
    right.push([x + ty * half * miter, y - tx * half * miter]);
  }
  const walls: Seg[] = [];
  const add = (a: [number, number], b: [number, number]) =>
    walls.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1] });
  for (let i = 1; i < n; i++) {
    add(left[i - 1], left[i]);
    add(right[i - 1], right[i]);
  }
  add(left[0], right[0]);
  add(left[n - 1], right[n - 1]);
  // the tee sits a little in from the end; the cup likewise
  const tee = inset(p, 0, Math.min(1.2, def.width * 0.4));
  const cup = inset(p, n - 1, Math.min(1.6, def.width * 0.45));
  return { def, tee, cup, walls };
}

function inset(p: number[], i: number, d: number): { x: number; y: number } {
  const n = p.length / 2;
  const j = i === 0 ? 1 : n - 2;
  const dx = p[j * 2] - p[i * 2];
  const dy = p[j * 2 + 1] - p[i * 2 + 1];
  const L = Math.hypot(dx, dy) || 1;
  return { x: p[i * 2] + (dx / L) * d, y: p[i * 2 + 1] + (dy / L) * d };
}

export function newBall(h: Hole): Ball {
  return {
    x: h.tee.x,
    y: h.tee.y,
    vx: 0,
    vy: 0,
    restX: h.tee.x,
    restY: h.tee.y,
    inCup: false,
  };
}

export function moving(b: Ball): boolean {
  return !b.inCup && Math.hypot(b.vx, b.vy) > 0.02;
}

/** A putt: `angle` (radians, 0 = +x), `power` 0..1. */
export function putt(b: Ball, angle: number, power: number): void {
  const p = Math.max(0, Math.min(1, power));
  // a gentle curve, so short putts can be judged
  const v = MAX_PUTT * (0.08 + 0.92 * p * p);
  b.vx = Math.cos(angle) * v;
  b.vy = Math.sin(angle) * v;
  b.restX = b.x;
  b.restY = b.y;
}

export type BallEvent = "cup" | "water" | "stopped" | "wall" | null;

/** Rolls the ball for dt (in small steps); what happened, if anything. */
export function stepBall(h: Hole, b: Ball, dt: number): BallEvent {
  if (b.inCup) return null;
  let ev: BallEvent = null;
  const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 0.03));
  const d = dt / steps;
  for (let k = 0; k < steps; k++) {
    // slopes push
    for (const s of h.def.slopes ?? []) {
      if (Math.hypot(b.x - s[0], b.y - s[1]) < s[2]) {
        b.vx += s[3] * d;
        b.vy += s[4] * d;
      }
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const f = Math.min(sp, FRICTION * d);
      b.vx -= (b.vx / sp) * f;
      b.vy -= (b.vy / sp) * f;
    }
    b.x += b.vx * d;
    b.y += b.vy * d;
    // walls and rocks: reflect, losing a little
    for (const w of h.walls) {
      if (bounceSeg(b, w)) ev = ev ?? "wall";
    }
    for (const r of h.def.rocks ?? []) {
      const dx = b.x - r[0];
      const dy = b.y - r[1];
      const dist = Math.hypot(dx, dy);
      const min = r[2] + BALL_R;
      if (dist < min && dist > 1e-6) {
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = r[0] + nx * min;
        b.y = r[1] + ny * min;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= 1.7 * vn * nx;
          b.vy -= 1.7 * vn * ny;
          ev = ev ?? "wall";
        }
      }
    }
    // the cup: in if slow enough, a lip-out (a nudge) if not
    const cd = Math.hypot(b.x - h.cup.x, b.y - h.cup.y);
    if (cd >= CUP_R) b.lip = false;
    else if (!b.lip) {
      if (Math.hypot(b.vx, b.vy) < CUP_SPEED) {
        b.inCup = true;
        b.x = h.cup.x;
        b.y = h.cup.y;
        b.vx = b.vy = 0;
        return "cup";
      }
      // over the lip: it jumps a little sideways and slows
      const nx = (b.x - h.cup.x) / (cd || 1);
      const ny = (b.y - h.cup.y) / (cd || 1);
      b.vx = b.vx * 0.8 + nx * 0.4;
      b.vy = b.vy * 0.8 + ny * 0.4;
      b.lip = true;
    }
    // water: a stroke, and back where it was
    for (const w of h.def.water ?? []) {
      if (Math.hypot(b.x - w[0], b.y - w[1]) < w[2]) {
        b.x = b.restX;
        b.y = b.restY;
        b.vx = b.vy = 0;
        return "water";
      }
    }
  }
  if (!moving(b)) {
    b.vx = b.vy = 0;
    return ev === "wall" ? "wall" : "stopped";
  }
  return ev;
}

function bounceSeg(b: Ball, w: Seg): boolean {
  const ex = w.bx - w.ax;
  const ey = w.by - w.ay;
  const L2 = ex * ex + ey * ey || 1;
  const t = Math.max(
    0,
    Math.min(1, ((b.x - w.ax) * ex + (b.y - w.ay) * ey) / L2),
  );
  const px = w.ax + ex * t;
  const py = w.ay + ey * t;
  const dx = b.x - px;
  const dy = b.y - py;
  const d = Math.hypot(dx, dy);
  if (d >= BALL_R || d < 1e-9) return false;
  const nx = dx / d;
  const ny = dy / d;
  b.x = px + nx * BALL_R;
  b.y = py + ny * BALL_R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= 1.7 * vn * nx;
    b.vy -= 1.7 * vn * ny;
    return true;
  }
  return false;
}

/** The course's par. */
export function coursePar(c: CourseDef): number {
  return c.holes.reduce((s, h) => s + h.par, 0);
}

/** "+3", "E", "-2": a score against par. */
export function toPar(strokes: number, par: number): string {
  const d = strokes - par;
  return d === 0 ? "E" : d > 0 ? `+${d}` : String(d);
}

export type GolfMode = "solo" | "coop" | "versus";

/**
 * A round's scores. Versus: each player's own total. Co-op ("best ball"):
 * everyone putts, the team keeps the best score on each hole.
 */
export function roundScores(
  mode: GolfMode,
  cards: Map<number, number[]>,
): { total: Map<number, number>; team: number[] } {
  const total = new Map<number, number>();
  for (const [pid, holes] of cards)
    total.set(
      pid,
      holes.reduce((a, b) => a + b, 0),
    );
  const team: number[] = [];
  if (mode === "coop") {
    const n = Math.max(0, ...[...cards.values()].map((h) => h.length));
    for (let i = 0; i < n; i++)
      team.push(
        Math.min(...[...cards.values()].map((h) => h[i] ?? MAX_STROKES)),
      );
  }
  return { total, team };
}
