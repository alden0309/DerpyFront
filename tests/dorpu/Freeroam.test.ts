// DTD: races, stunt jumps, the Lizard Census, properties, street events.

import { describe, expect, it } from "vitest";
import {
  activeEvents,
  JumpWatch,
  lizardNear,
  payday,
  RaceRun,
  type PropertyDef,
  type RaceDef,
  type StreetEventDef,
} from "../../src/dorpu/engine/Freeroam";
import type { Place } from "../../src/dorpu/engine/Mission";

const xy = (p: Place) => ("x" in p ? p : { x: 0, y: 0 });
const race = (laps = 1, rivals = 2): RaceDef => ({
  id: "r",
  name: "R",
  kind: "street",
  start: { x: 0, y: 0 },
  checkpoints: [
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ],
  laps,
  rivals: Array.from({ length: rivals }, () => ({
    model: 0,
    color: 0,
    speed: 20,
  })),
  prize: 500,
});

describe("Races", () => {
  it("count down, then the checkpoints in order, then the finish: first wins", () => {
    const r = new RaceRun(race(), xy);
    const car = (x: number, y: number) => ({ x, y, inCar: true });
    const far = [
      { x: -500, y: 0 },
      { x: -500, y: 0 },
    ];
    expect(r.update(1, car(0, 0), far)).toEqual([]);
    expect(r.update(2.1, car(0, 0), far)).toEqual([{ e: "go" }]);
    // out of order doesn't count
    expect(r.update(0.1, car(100, 100), far)).toEqual([]);
    expect(r.update(0.1, car(100, 0), far)).toEqual([
      { e: "checkpoint", n: 1, of: 3 },
    ]);
    r.update(0.1, car(100, 100), far);
    const end = r.update(0.1, car(0, 100), far);
    expect(end).toEqual([
      { e: "finish", place: 1, time: expect.any(Number), won: true },
    ]);
  });

  it("rivals over the line first push you down the order", () => {
    const r = new RaceRun(race(1, 2), xy);
    r.update(3.1, { x: 0, y: 0, inCar: true }, []);
    // one rival goes round the whole course
    for (const p of [
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ])
      r.update(0.1, { x: 0, y: 0, inCar: true }, [p, { x: -500, y: 0 }]);
    expect(r.ahead).toBe(1);
    expect(
      r.position([
        { x: 0, y: 100 },
        { x: -500, y: 0 },
      ]),
    ).toBe(2);
    for (const p of [
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ])
      r.update(0.1, { ...p, inCar: true }, [
        { x: 0, y: 100 },
        { x: -500, y: 0 },
      ]);
    expect(r.state).toBe("done");
  });

  it("laps repeat the course, and getting out for too long is a forfeit", () => {
    const r = new RaceRun(race(2, 0), xy);
    expect(r.seq).toHaveLength(6);
    r.update(3.1, { x: 0, y: 0, inCar: true }, []);
    let out = r.update(5, { x: 0, y: 0, inCar: false }, []);
    expect(out).toEqual([]);
    out = r.update(4, { x: 0, y: 0, inCar: false }, []);
    expect(out[0]).toMatchObject({ e: "dnf" });
  });

  it("knows where you are in the field", () => {
    const r = new RaceRun(race(1, 2), xy);
    r.update(3.1, { x: 0, y: 0, inCar: true }, []);
    r.update(0.1, { x: 100, y: 0, inCar: true }, [
      { x: 50, y: 0 },
      { x: 10, y: 0 },
    ]);
    // you're through the first; they're on their way to it
    expect(
      r.position([
        { x: 60, y: 0 },
        { x: 20, y: 0 },
      ]),
    ).toBe(1);
  });
});

describe("Stunt jumps", () => {
  const jumps = [{ id: "jump_1", at: { x: 0, y: 0 }, air: 1.2 }];

  it("count a long enough jump off a ramp when you land", () => {
    const w = new JumpWatch();
    expect(w.update({ x: 5, y: 0, air: 0 }, jumps)).toBeNull();
    for (let t = 0.1; t < 1.6; t += 0.1)
      expect(w.update({ x: 5 + t * 20, y: 0, air: t }, jumps)).toBeNull();
    const landed = w.update({ x: 40, y: 0, air: 0 }, jumps);
    expect(landed).toMatchObject({ id: "jump_1", clean: true });
  });

  it("a short hop off the ramp isn't clean; a bump in a field is nothing", () => {
    const w = new JumpWatch();
    for (let t = 0.1; t < 0.8; t += 0.1)
      w.update({ x: 3, y: 0, air: t }, jumps);
    expect(w.update({ x: 10, y: 0, air: 0 }, jumps)).toMatchObject({
      clean: false,
    });
    for (let t = 0.1; t < 2; t += 0.1)
      w.update({ x: 900, y: 0, air: t }, jumps);
    expect(w.update({ x: 920, y: 0, air: 0 }, jumps)).toBeNull();
  });
});

describe("The Lizard Census, properties, street events", () => {
  it("ticks off a lizard you walk up to, once", () => {
    const lz = [
      { id: "lizard_1", x: 10, y: 0 },
      { id: "lizard_2", x: 50, y: 0 },
    ];
    expect(lizardNear({ x: 0, y: 0 }, lz, new Set())).toBeNull();
    expect(lizardNear({ x: 9, y: 1 }, lz, new Set())).toBe("lizard_1");
    expect(lizardNear({ x: 9, y: 1 }, lz, new Set(["lizard_1"]))).toBeNull();
  });

  it("pays each property once a day (and no more than three days back)", () => {
    const owned: PropertyDef[] = [
      { id: "a", name: "A", at: { x: 0, y: 0 }, price: 1000, income: 100 },
      { id: "b", name: "B", at: { x: 0, y: 0 }, price: 2000, income: 250 },
    ];
    expect(payday(0, 23.9, owned)).toEqual({ day: 0, pay: 0 });
    expect(payday(0, 24.1, owned)).toEqual({ day: 1, pay: 350 });
    expect(payday(1, 24 * 9, owned)).toEqual({ day: 9, pay: 1050 });
  });

  it("street events run off the clock, overnight ones too", () => {
    const ev: StreetEventDef[] = [
      {
        id: "g",
        kind: "gator",
        at: { x: 0, y: 0 },
        hour: 10,
        hours: 2,
        text: "",
      },
      {
        id: "m",
        kind: "mower",
        at: { x: 0, y: 0 },
        hour: 23,
        hours: 2,
        text: "",
      },
    ];
    expect(activeEvents(9.9, ev).map((e) => e.id)).toEqual([]);
    expect(activeEvents(10.5, ev).map((e) => e.id)).toEqual(["g"]);
    expect(activeEvents(24 * 3 + 11.9, ev).map((e) => e.id)).toEqual(["g"]);
    expect(activeEvents(23.5, ev).map((e) => e.id)).toEqual(["m"]);
    expect(activeEvents(0.5, ev).map((e) => e.id)).toEqual(["m"]);
    expect(activeEvents(1.5, ev).map((e) => e.id)).toEqual([]);
  });
});
