// DTD: Bongo River Golf: the ball, the walls, the cup, and the real course
// (every hole can be finished by a simple bot well within the stroke limit).

import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  buildHole,
  coursePar,
  MAX_STROKES,
  moving,
  newBall,
  putt,
  roundScores,
  stepBall,
  toPar,
  type CourseDef,
  type Hole,
} from "../../src/dorpu/engine/Golf";

const course = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, "../../src/dorpu/world/bongo.json"),
    "utf8",
  ),
) as CourseDef;

/** Rolls until the ball stops (or drops). */
function roll(h: Hole, b: ReturnType<typeof newBall>): string[] {
  const evs: string[] = [];
  for (let i = 0; i < 60 * 30; i++) {
    const e = stepBall(h, b, 1 / 60);
    if (e) evs.push(e);
    if (e === "cup" || e === "water" || !moving(b)) break;
  }
  return evs;
}

/** A simple player: aims at the next bend it can see, or the cup. */
function bot(h: Hole): number {
  const b = newBall(h);
  const p = h.def.path;
  let strokes = 0;
  while (!b.inCup && strokes < MAX_STROKES + 5) {
    strokes++;
    // the furthest path point (or the cup) along the lane from here
    let tx = h.cup.x;
    let ty = h.cup.y;
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < p.length / 2; i++) {
      const d = Math.hypot(p[i * 2] - b.x, p[i * 2 + 1] - b.y);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    if (at < p.length / 2 - 1) {
      const next = at + 1;
      if (
        next < p.length / 2 - 1 ||
        Math.hypot(p[next * 2] - b.x, p[next * 2 + 1] - b.y) > 0.5
      ) {
        if (next < p.length / 2 - 1) {
          tx = p[next * 2];
          ty = p[next * 2 + 1];
        }
      }
    }
    const d = Math.hypot(tx - b.x, ty - b.y);
    // enough to roll about that far on the green (v² = 2 a d), a little extra
    const v = Math.sqrt(2 * 1.5 * d) * 1.02;
    const power = Math.sqrt(Math.max(0, (v / 9 - 0.08) / 0.92));
    putt(b, Math.atan2(ty - b.y, tx - b.x), Math.min(1, power));
    roll(h, b);
  }
  return strokes;
}

describe("Bongo River Golf", () => {
  it("the course has 18 holes and a par of its own", () => {
    expect(course.holes.length).toBe(18);
    expect(coursePar(course)).toBeGreaterThanOrEqual(45);
    expect(coursePar(course)).toBeLessThanOrEqual(54);
  });

  it("a gentle straight putt drops; a screamer lips out", () => {
    const h = buildHole(course.holes[0]);
    const b = newBall(h);
    const d = Math.hypot(h.cup.x - b.x, h.cup.y - b.y);
    const v = Math.sqrt(2 * 1.5 * d) + 0.4;
    putt(
      b,
      Math.atan2(h.cup.y - b.y, h.cup.x - b.x),
      Math.sqrt((v / 9 - 0.08) / 0.92),
    );
    expect(roll(h, b)).toContain("cup");
    // across the cup at speed: over it, not in
    const c = newBall(h);
    c.x = h.cup.x - 0.6;
    c.y = h.cup.y;
    c.vx = 6;
    for (let i = 0; i < 9; i++) stepBall(h, c, 1 / 60);
    expect(c.x).toBeGreaterThan(h.cup.x);
    expect(c.inCup).toBe(false);
  });

  it("the walls keep the ball on the lane", () => {
    for (const def of course.holes) {
      const h = buildHole(def);
      for (let k = 0; k < 12; k++) {
        const b = newBall(h);
        putt(b, (k / 12) * Math.PI * 2, 1);
        roll(h, b);
        // still inside the lane's bounding box (with a little room)
        const xs = def.path.filter((_, i) => i % 2 === 0);
        const ys = def.path.filter((_, i) => i % 2 === 1);
        expect(b.x).toBeGreaterThan(Math.min(...xs) - def.width * 2);
        expect(b.x).toBeLessThan(Math.max(...xs) + def.width * 2);
        expect(b.y).toBeGreaterThan(Math.min(...ys) - def.width * 2);
        expect(b.y).toBeLessThan(Math.max(...ys) + def.width * 2);
      }
    }
  });

  it("water costs a stroke and puts the ball back", () => {
    const def = course.holes[0];
    const base = buildHole(def);
    // a pond a metre down the lane from the tee
    const dx = def.path[2] - def.path[0];
    const dy = def.path[3] - def.path[1];
    const L = Math.hypot(dx, dy);
    const w = [base.tee.x + (dx / L) * 1.5, base.tee.y + (dy / L) * 1.5, 0.4];
    const h = buildHole({ ...def, water: [w] });
    const b = newBall(h);
    putt(b, Math.atan2(w[1] - b.y, w[0] - b.x), 0.5);
    expect(roll(h, b)).toContain("water");
    expect(b.x).toBeCloseTo(h.tee.x, 5);
    expect(b.y).toBeCloseTo(h.tee.y, 5);
  });

  it("every hole can be finished within the stroke limit", () => {
    const strokes = course.holes.map((def) => bot(buildHole(def)));
    for (const [i, s] of strokes.entries())
      expect(s, `hole ${i + 1} (${course.holes[i].name})`).toBeLessThanOrEqual(
        MAX_STROKES,
      );
  });

  it("scores: totals, best ball, against par", () => {
    const cards = new Map([
      [1, [2, 3, 4]],
      [2, [3, 2, 5]],
    ]);
    const s = roundScores("coop", cards);
    expect(s.total.get(1)).toBe(9);
    expect(s.team).toEqual([2, 2, 4]);
    expect(roundScores("versus", cards).team).toEqual([]);
    expect(toPar(50, 48)).toBe("+2");
    expect(toPar(48, 48)).toBe("E");
    expect(toPar(45, 48)).toBe("-3");
  });
});
