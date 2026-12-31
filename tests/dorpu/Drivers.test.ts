// DTD: quest drivers: to a place by road, away from whoever's after them,
// after a car to ram it; and giving up when the car's smoking.

import { describe, expect, it } from "vitest";
import { drive, GIVE_UP_HP, newDriver } from "../../src/dorpu/engine/Drivers";
import {
  CARS,
  carSpeed,
  newCar,
  stepCar,
} from "../../src/dorpu/engine/Physics";
import { planRoute } from "../../src/dorpu/engine/Route";
import { World } from "../../src/dorpu/engine/World";
import { testWorld } from "./Fixture";

const world = () => new World(testWorld());
const sedan = CARS[0];
const DT = 1 / 30;

describe("Quest drivers", () => {
  it("drive a route to a place along the streets, and stop there", () => {
    const w = world();
    const s = newCar(0, 5, 0, 0);
    const d = newDriver("route", 14, { x: 300, y: 300 });
    let t = 0;
    let offRoad = 0;
    for (; t < 90 && !d.arrived; t += DT) {
      stepCar(w, sedan, s, drive(w, sedan, s, d, DT), DT);
      const n = w.nearestRoad(s.x, s.y, 50);
      if (!n || n.dist > 9) offRoad++;
    }
    expect(d.arrived).toBe(true);
    expect(Math.hypot(s.x - 300, s.y - 300)).toBeLessThan(16);
    // (about 600 m of streets at 14 m/s, with the corners)
    expect(t).toBeLessThan(75);
    expect(offRoad).toBe(0);
    // and it stays stopped
    for (let k = 0; k < 60; k++)
      stepCar(w, sedan, s, drive(w, sedan, s, d, DT), DT);
    expect(Math.abs(carSpeed(s))).toBeLessThan(1);
  });

  it("drive away from whoever's after them", () => {
    const w = world();
    const s = newCar(200, 100, 0, Math.PI);
    const d = newDriver("flee", 16);
    const threat = { x: 150, y: 100 };
    const before = Math.hypot(s.x - threat.x, s.y - threat.y);
    for (let t = 0; t < 15; t += DT)
      stepCar(w, sedan, s, drive(w, sedan, s, d, DT, { threat }), DT);
    // (it starts facing them, and has to turn round first)
    expect(Math.hypot(s.x - threat.x, s.y - threat.y)).toBeGreaterThan(
      before + 90,
    );
  });

  it("go after a car to ram it", () => {
    const w = world();
    const s = newCar(0, 5, 0, 0);
    const d = newDriver("ram", 18);
    const target = newCar(300, 200, 0, Math.PI / 2);
    let closest = Infinity;
    for (let t = 0; t < 40; t += DT) {
      stepCar(
        w,
        sedan,
        s,
        drive(w, sedan, s, d, DT, {
          target: { x: target.x, y: target.y, vx: 0, vy: 0 },
        }),
        DT,
      );
      closest = Math.min(closest, Math.hypot(s.x - target.x, s.y - target.y));
    }
    expect(closest).toBeLessThan(6);
  });

  it("give up once the car's smoking", () => {
    const w = world();
    const s = newCar(200, 100, 0, Math.PI);
    s.hp = GIVE_UP_HP - 1;
    const d = newDriver("flee", 16);
    const inp = drive(w, sedan, s, d, DT, { threat: { x: 150, y: 100 } });
    expect(d.gaveUp).toBe(true);
    expect(inp.throttle).toBe(0);
  });

  it("back out when they're trying to go and going nowhere", () => {
    const w = world();
    const s = newCar(0, 5, 0, Math.PI / 2);
    const d = newDriver("route", 12, { x: 300, y: 300 });
    // (the car never moves: something's in the way)
    let reversed = -1;
    for (let t = 0; t < 4 && reversed < 0; t += DT)
      if (drive(w, sedan, s, d, DT).throttle < 0) reversed = t;
    expect(reversed).toBeGreaterThan(1.2);
    expect(reversed).toBeLessThan(2);
  });
});

describe("Up on the viaduct", () => {
  it("a route from the highway starts on it, and one to it ends on it", () => {
    const w = world();
    // the fixture's highway runs at y = 450, 7 m up; the streets below stop at y = 300
    const up = planRoute(w, 150, 450, 300, 450, {
      fromRaised: true,
      toRaised: true,
    });
    expect(up).not.toBeNull();
    // it starts up there (not on the street the viaduct runs over)
    expect(up!.pts[1]).toBeCloseTo(450, 0);
    const down = planRoute(w, 150, 450, 300, 450);
    expect(down!.pts[1]).toBeLessThan(400);
  });

  it("a course: one place after another", () => {
    const w = world();
    const s = newCar(0, 5, 0, 0);
    const d = newDriver("route", 14, { x: 100, y: 0 }, [
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]);
    let passed = 0;
    for (let t = 0; t < 80 && !d.arrived; t += DT) {
      stepCar(w, sedan, s, drive(w, sedan, s, d, DT), DT);
      if (Math.hypot(s.x - 100, s.y - 100) < 20) passed = 1;
    }
    expect(passed).toBe(1);
    expect(d.arrived).toBe(true);
    expect(Math.hypot(s.x - 0, s.y - 100)).toBeLessThan(16);
  });
});
