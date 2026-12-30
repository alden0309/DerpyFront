// DTD: Derp Theft Dorpu's traffic signals: the shared cycle, which junctions
// have lights, and traffic that waits at a red one.

import { describe, expect, it } from "vitest";
import {
  AMBER_END,
  approachPhase,
  goTime,
  GREEN_END,
  junctionRadius,
  lightAt,
  SIGNAL_CYCLE,
  signalNodes,
  stopBack,
  stopNodes,
} from "../../src/dorpu/engine/Signals";
import { Traffic } from "../../src/dorpu/engine/Traffic";
import { World } from "../../src/dorpu/engine/World";
import { testWorld } from "./Fixture";

const world = () => new World(testWorld());

describe("Signal cycle", () => {
  it("goes green, amber, red, and the cross road is never green at the same time", () => {
    expect(lightAt(0, 0)).toBe("green");
    expect(lightAt(SIGNAL_CYCLE * (GREEN_END + 0.01), 0)).toBe("amber");
    expect(lightAt(SIGNAL_CYCLE * (AMBER_END + 0.01), 0)).toBe("red");
    for (let t = 0; t < SIGNAL_CYCLE * 3; t += 0.25)
      expect(lightAt(t, 0) === "green" && lightAt(t, 0.5) === "green").toBe(
        false,
      );
  });

  it("lets a car go at once on green, at the next green otherwise", () => {
    expect(goTime(1, 0)).toBe(1);
    const red = SIGNAL_CYCLE * 0.7;
    const go = goTime(red, 0);
    expect(go).toBeCloseTo(SIGNAL_CYCLE, 6);
    expect(lightAt(go + 0.01, 0)).toBe("green");
    const amber = SIGNAL_CYCLE * (GREEN_END + 0.02);
    expect(lightAt(goTime(amber, 0) + 0.01, 0)).toBe("green");
  });
});

describe("Signalled junctions", () => {
  it("puts lights where an avenue meets streets, stop signs where only streets meet", () => {
    const w = world();
    const lights = signalNodes(w);
    const stops = stopNodes(w);
    // the grid's middle corners are on the avenues (x = 100 or y = 100)
    const nodeAt = (x: number, y: number) =>
      w.nodes.findIndex((n) => Math.hypot(n.x - x, n.y - y) < 0.5);
    expect(lights.has(nodeAt(100, 100))).toBe(true);
    expect(lights.has(nodeAt(100, 200))).toBe(true);
    expect(stops.has(nodeAt(200, 200))).toBe(true);
    // corners of the grid: only two roads meet
    expect(lights.has(nodeAt(0, 0))).toBe(false);
    expect(stops.has(nodeAt(0, 0))).toBe(false);
    for (const n of lights.keys()) expect(stops.has(n)).toBe(false);
  });

  it("runs east-west roads and north-south roads half a cycle apart", () => {
    const w = world();
    const n = w.nodes.findIndex((p) => Math.hypot(p.x - 100, p.y - 100) < 0.5);
    const phases = w.nodes[n].edges.map((id) => {
      const e = w.edges[id];
      const other = w.nodes[e.a === n ? e.b : e.a];
      const ew = Math.abs(other.y - 100) < 1;
      return { ew, phase: approachPhase(w, e, n) };
    });
    for (const p of phases) expect(p.phase).toBe(p.ew ? 0 : 0.5);
  });
});

describe("Traffic at the lights", () => {
  it("waits at the stop line on red, and only crosses on green", () => {
    const w = world();
    const lights = signalNodes(w);
    const traffic = new Traffic(w, 1234, 60);
    let waits = 0;
    let crossings = 0;
    for (let t = 0; t < 400; t += 0.2) {
      traffic.update(t, []);
      traffic.movers.forEach((m, i) => {
        const st = traffic.stepOf(i);
        const e = w.edges[st.e];
        const node = st.dir === 1 ? e.b : e.a;
        if (!lights.get(node)?.has(e.id)) return;
        const phase = approachPhase(w, e, node);
        if (st.a0 === st.a1) {
          // waiting: stopped, short of the junction, and not on green
          waits++;
          expect(m.speed).toBe(0);
          expect(st.a0).toBeCloseTo(e.len - stopBack(w, node), 6);
          expect(lightAt(st.t0 + 0.01, phase)).not.toBe("green");
          const n = w.nodes[node];
          expect(Math.hypot(m.x - n.x, m.y - n.y)).toBeGreaterThan(
            junctionRadius(w, node),
          );
        } else if (st.a0 > 0 && st.a1 === e.len) {
          // the last stretch after a wait: it set off on green
          crossings++;
          expect(lightAt(st.t0 + 0.01, phase)).toBe("green");
        }
      });
    }
    expect(waits).toBeGreaterThan(0);
    expect(crossings).toBeGreaterThan(0);
  });

  it("is the same on every client: same seed, same cars in the same places", () => {
    const w = world();
    const a = new Traffic(w, 77, 40);
    const b = new Traffic(w, 77, 40);
    for (let t = 0; t < 300; t += 0.5) a.update(t, []);
    // b jumps straight there, in bigger steps
    for (let t = 0; t < 300; t += 0.25) b.update(t, []);
    a.update(300, []);
    b.update(300, []);
    a.movers.forEach((m, i) => {
      expect(b.movers[i].x).toBeCloseTo(m.x, 6);
      expect(b.movers[i].y).toBeCloseTo(m.y, 6);
    });
  });
});
