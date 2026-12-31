// DTD: Derp Theft Dorpu's engine: the world's surfaces, the physics, the
// deterministic traffic, the GPS.

import { describe, expect, it } from "vitest";
import {
  CARS,
  carSpeed,
  newCar,
  newWalker,
  stepCar,
  stepWalker,
  TRAFFIC_MODELS,
} from "../../src/dorpu/engine/Physics";
import { planRoute } from "../../src/dorpu/engine/Route";
import { Pedestrians, Traffic } from "../../src/dorpu/engine/Traffic";
import { GOLF_MOUNTAIN, poiPoint, World } from "../../src/dorpu/engine/World";
import { testWorld } from "./Fixture";

const world = () => new World(testWorld());

describe("World", () => {
  it("knows the street, the viaduct above it, and the ramp between", () => {
    const w = world();
    expect(w.surface(50, 0, 0).h).toBe(0);
    expect(w.surface(50, 0, 0).e).toBeGreaterThanOrEqual(0);
    // on the highway deck
    expect(w.surface(150, 450, 7).h).toBeCloseTo(7, 5);
    // under it: the deck is overhead, so it's the ground
    expect(w.surface(150, 450, 0).h).toBe(0);
    // halfway up the ramp
    expect(w.surface(0, 375, 3.5).h).toBeCloseTo(3.5, 1);
  });

  it("has lakes and solid buildings", () => {
    const w = world();
    expect(w.inWater(250, 250)).toBe(true);
    expect(w.inWater(150, 150)).toBe(false);
    expect(w.solidAt(50, 50, 5)).toBe(true);
    expect(w.solidAt(50, 50, 11)).toBe(false);
    const p = w.pushOut(39.8, 50, 0, 0.5);
    expect(p).not.toBeNull();
    expect(p!.x).toBeLessThan(0);
  });

  it("the mini golf's mountain is solid, the greens around it aren't", () => {
    const data = testWorld();
    const golf = {
      id: "bongo_golf",
      name: "Bongo River Golf",
      kind: "golf",
      x: 150,
      y: 150,
      w: 110,
      d: 80,
      rot: 0.6,
    };
    data.pois.push(golf);
    const w = new World(data);
    const m = poiPoint(golf, GOLF_MOUNTAIN.u, GOLF_MOUNTAIN.v);
    expect(w.solidAt(m.x, m.y, 5)).toBe(true);
    const tee = poiPoint(golf, -50, 30);
    expect(w.solidAt(tee.x, tee.y, 1)).toBe(false);
  });

  it("the lake fountain's island is solid out to its edge, open water past it", () => {
    const data = testWorld();
    data.pois.push({
      id: "eola_fountain",
      name: "The Fountain",
      kind: "fountain",
      x: 150,
      y: 150,
      w: 22,
      d: 22,
      rot: 0,
    });
    const w = new World(data);
    expect(w.solidAt(150 + 7.5, 150, 1)).toBe(true);
    expect(w.solidAt(150, 150 - 7.5, 1)).toBe(true);
    expect(w.solidAt(150 + 11, 150, 1)).toBe(false);
  });

  it("a front yard: the house at the back is solid, the lawn isn't", () => {
    const data = testWorld();
    const yard = {
      id: "duane_house",
      name: "Duane's Place",
      kind: "yard",
      x: 150,
      y: 150,
      w: 30,
      d: 28,
      rot: 1.1,
    };
    data.pois.push(yard);
    const w = new World(data);
    const house = poiPoint(yard, 0, yard.d / 2 - 6);
    expect(w.solidAt(house.x, house.y, 2)).toBe(true);
    const lawn = poiPoint(yard, 0, -8);
    expect(w.solidAt(lawn.x, lawn.y, 1)).toBe(false);
  });

  it("a supermarket's store and Earl's shack are solid; the car park and the yard aren't", () => {
    const data = testWorld();
    const market = {
      id: "grove_market_1",
      name: "Grove Market",
      kind: "market",
      x: 150,
      y: 150,
      w: 48,
      d: 40,
      rot: 0.4,
    };
    const shack = {
      id: "earl_shack",
      name: "Big Earl's",
      kind: "shack",
      x: 250,
      y: 250,
      w: 34,
      d: 26,
      rot: -0.3,
    };
    data.pois.push(market, shack);
    const w = new World(data);
    const store = poiPoint(market, 0, market.d / 2 - 9);
    expect(w.solidAt(store.x, store.y, 2)).toBe(true);
    const lot = poiPoint(market, 0, -12);
    expect(w.solidAt(lot.x, lot.y, 1)).toBe(false);
    const hut = poiPoint(shack, -shack.w / 4, shack.d / 2 - 5);
    expect(w.solidAt(hut.x, hut.y, 2)).toBe(true);
    const yard = poiPoint(shack, shack.w / 4, -5);
    expect(w.solidAt(yard.x, yard.y, 1)).toBe(false);
  });

  it("Brenda's and Gary's houses are solid; their lawns aren't", () => {
    const data = testWorld();
    const hoa = {
      id: "brenda_house",
      name: "LPPE",
      kind: "hoa",
      x: 150,
      y: 150,
      w: 32,
      d: 30,
      rot: 1.6,
    };
    const gary = {
      id: "lawn_42",
      name: "42",
      kind: "overgrown",
      x: 300,
      y: 300,
      w: 30,
      d: 34,
      rot: -1.6,
    };
    data.pois.push(hoa, gary);
    const w = new World(data);
    const a = poiPoint(hoa, 0, hoa.d / 2 - 7);
    expect(w.solidAt(a.x, a.y, 3)).toBe(true);
    const b = poiPoint(gary, 0, gary.d / 2 - 6);
    expect(w.solidAt(b.x, b.y, 2)).toBe(true);
    for (const [p, v] of [
      [hoa, -8],
      [gary, -10],
    ] as const) {
      const lawn = poiPoint(p, 0, v);
      expect(w.solidAt(lawn.x, lawn.y, 1)).toBe(false);
    }
  });

  it("clubhouses, the buffet, the offices and the drop tower are solid; their fronts aren't", () => {
    const data = testWorld();
    const mk = (kind: string, x: number, w: number, d: number) => ({
      id: kind,
      name: kind,
      kind,
      x,
      y: 150,
      w,
      d,
      rot: 0.3,
    });
    const pois = [
      mk("village", 120, 40, 30),
      mk("village2", 180, 46, 40),
      mk("buffet", 240, 50, 40),
      mk("hq", 300, 40, 34),
      mk("droptower", 360, 30, 30),
    ];
    data.pois.push(...pois);
    const w = new World(data);
    for (const [p, v] of [
      [pois[0], 15 - 4.5],
      [pois[1], 20 - 7],
      [pois[2], 20 - 9],
      [pois[3], 17 - 9],
      [pois[4], 4],
    ] as const) {
      const b = poiPoint(p, 0, v);
      expect(w.solidAt(b.x, b.y, 2), p.kind).toBe(true);
      const front = poiPoint(p, 0, -p.d / 2 + 1);
      expect(w.solidAt(front.x, front.y, 1), p.kind).toBe(false);
    }
  });

  it("Pam's house and the coaster's show building are solid", () => {
    const data = testWorld();
    const pam = {
      id: "pam_house",
      name: "Pam's Place",
      kind: "fanhouse",
      x: 150,
      y: 150,
      w: 30,
      d: 28,
      rot: 1.5,
    };
    const coaster = {
      id: "coaster",
      name: "The Sunburn Coaster",
      kind: "coaster",
      x: 300,
      y: 300,
      w: 120,
      d: 60,
      rot: -0.6,
    };
    data.pois.push(pam, coaster);
    const w = new World(data);
    const house = poiPoint(pam, 0, pam.d / 2 - 6);
    expect(w.solidAt(house.x, house.y, 2)).toBe(true);
    const lawn = poiPoint(pam, 0, -8);
    expect(w.solidAt(lawn.x, lawn.y, 1)).toBe(false);
    // the show building on the track's outer side; the track itself is open
    const show = poiPoint(coaster, 10, -(coaster.d / 2 + 14));
    expect(w.solidAt(show.x, show.y, 5)).toBe(true);
    const door = poiPoint(coaster, 0, -(coaster.d / 2 + 21.5));
    expect(w.solidAt(door.x, door.y, 1)).toBe(false);
    const track = poiPoint(coaster, 0, 0);
    expect(w.solidAt(track.x, track.y, 1)).toBe(false);
  });

  it("names where you are", () => {
    const w = world();
    expect(w.districtAt(150, 150)).toBe("Downtown");
    expect(w.streetAt(100, 50)).toBe("Orange Ave");
  });
});

describe("Physics", () => {
  it("a car speeds up to its top speed and no further", () => {
    const w = world();
    const spec = CARS[0];
    const s = newCar(0, 100, 0, 0);
    for (let i = 0; i < 60 * 6; i++)
      stepCar(w, spec, s, { throttle: 1, steer: 0, handbrake: false }, 1 / 60);
    expect(carSpeed(s)).toBeGreaterThan(spec.maxSpeed * 0.6);
    expect(carSpeed(s)).toBeLessThanOrEqual(spec.maxSpeed + 0.01);
  });

  it("Gramma Jo's golf cart clears the stunt ramp with nearly a second in the air", () => {
    const w = world();
    // a ramp on the street along y = 0, rising east
    w.addRamp(200, 0, 0);
    const spec = CARS[7];
    const s = newCar(110, 0, 0, 0);
    let air = 0;
    for (let i = 0; i < 60 * 12; i++) {
      stepCar(w, spec, s, { throttle: 1, steer: 0, handbrake: false }, 1 / 60);
      air = Math.max(air, s.air);
    }
    // the quest asks for 0.7 s; flat out there is room to spare
    expect(air).toBeGreaterThan(0.85);
  });

  it("the viaduct's barriers hold", () => {
    const w = world();
    const spec = CARS[4];
    // on the deck, steering hard off its side
    const s = newCar(150, 450, 7, 0);
    for (let i = 0; i < 60 * 3; i++)
      stepCar(w, spec, s, { throttle: 1, steer: 1, handbrake: false }, 1 / 60);
    expect(s.z).toBeGreaterThan(6);
    expect(Math.abs(s.y - 450)).toBeLessThan(13);
  });

  it("a car bounces off a building", () => {
    const w = world();
    const s = newCar(20, 50, 0, 0);
    s.vx = 20;
    for (let i = 0; i < 90; i++)
      stepCar(
        w,
        CARS[0],
        s,
        { throttle: 1, steer: 0, handbrake: false },
        1 / 60,
      );
    expect(s.x).toBeLessThan(40);
    expect(s.hp).toBeLessThan(100);
  });

  it("people walk, jump, land and swim", () => {
    const w = world();
    const p = newWalker(150, 150, 0);
    stepWalker(w, p, { mx: 1, my: 0, run: false, jump: true }, 1 / 60);
    expect(p.onGround).toBe(false);
    for (let i = 0; i < 120; i++)
      stepWalker(w, p, { mx: 1, my: 0, run: false, jump: false }, 1 / 60);
    expect(p.onGround).toBe(true);
    expect(p.x).toBeGreaterThan(155);
    const s = newWalker(250, 250, 0);
    for (let i = 0; i < 60; i++)
      stepWalker(w, s, { mx: 0, my: 0, run: false, jump: false }, 1 / 60);
    expect(s.swimming).toBe(true);
  });
});

describe("Traffic", () => {
  it("every client sees the same cars, however its frames fall", () => {
    const w = world();
    const a = new Traffic(w, 42, 20);
    const b = new Traffic(w, 42, 20);
    for (let t = 0; t <= 300; t += 1 / 60) a.update(t, []);
    for (let t = 0; t <= 300; t += 0.25) b.update(t, []);
    a.update(300, []);
    b.update(300, []);
    a.movers.forEach((m, i) => {
      expect(m.x).toBeCloseTo(b.movers[i].x, 4);
      expect(m.y).toBeCloseTo(b.movers[i].y, 4);
    });
  });

  it("someone joining late sees the same city", () => {
    const w = world();
    const early = new Traffic(w, 7, 15);
    for (let t = 0; t <= 400; t += 0.1) early.update(t, []);
    const late = new Traffic(w, 7, 15);
    late.update(400, []);
    early.update(400, []);
    early.movers.forEach((m, i) => {
      expect(m.x).toBeCloseTo(late.movers[i].x, 4);
      expect(m.y).toBeCloseTo(late.movers[i].y, 4);
    });
  });

  it("a different seed is a different city", () => {
    const w = world();
    const a = new Traffic(w, 1, 10);
    const b = new Traffic(w, 2, 10);
    a.update(10, []);
    b.update(10, []);
    expect(a.movers.map((m) => m.x)).not.toEqual(b.movers.map((m) => m.x));
  });

  it("a car waits for a player in the road, then catches up", () => {
    const w = world();
    const t = new Traffic(w, 3, 1);
    const free = new Traffic(w, 3, 1);
    t.update(5, []);
    const m = t.movers[0];
    const blocker = {
      x: m.x + Math.cos(m.heading) * 4,
      y: m.y + Math.sin(m.heading) * 4,
      r: 0.6,
    };
    const at = { x: m.x, y: m.y };
    for (let k = 1; k <= 60; k++) t.update(5 + k / 30, [blocker]);
    expect(Math.hypot(t.movers[0].x - at.x, t.movers[0].y - at.y)).toBeLessThan(
      0.01,
    );
    expect(t.movers[0].lag).toBeGreaterThan(1.5);
    // gone: it makes up the time and rejoins its timetable
    for (let k = 0; k <= 30 * 60; k++) t.update(7 + k / 30, []);
    free.update(7 + 60, []);
    expect(t.movers[0].lag).toBe(0);
    expect(t.movers[0].x).toBeCloseTo(free.movers[0].x, 3);
  });

  it("a car someone takes is gone until its next trip", () => {
    const w = world();
    const t = new Traffic(w, 5, 3);
    t.update(1, []);
    t.take(1);
    t.update(2, []);
    expect(t.movers[1].visible).toBe(false);
    for (let s = 2; s < 500; s += 0.5) t.update(s, []);
    expect(t.movers[1].visible).toBe(true);
  });

  it("someone knocked out gets back up; someone down for good is gone", () => {
    const w = world();
    const p = new Pedestrians(w, 9, 4);
    p.update(1, []);
    p.knock(0, 20, true);
    p.knock(1, 20, false);
    p.update(10, []);
    expect(p.isDown(0)).toBe(true);
    expect(p.movers[0].visible).toBe(true);
    const lying = { x: p.movers[0].x, y: p.movers[0].y };
    p.update(15, []);
    expect(p.movers[0].x).toBe(lying.x);
    p.update(21, []);
    p.update(22, []);
    expect(p.isDown(0)).toBe(false);
    expect(p.movers[0].visible).toBe(true);
    expect(p.movers[1].visible).toBe(false);
  });
});

describe("Route", () => {
  it("finds the drive across the grid", () => {
    const w = world();
    const r = planRoute(w, 0, 0, 300, 300);
    expect(r).not.toBeNull();
    expect(r!.length).toBeGreaterThan(590);
    expect(r!.length).toBeLessThan(620);
    expect(r!.pts.slice(0, 2)).toEqual([0, 0]);
  });
});

describe("Car models", () => {
  it("are numbered by their place in the list, with invented names", () => {
    CARS.forEach((c, i) => expect(c.id).toBe(i));
    expect(new Set(CARS.map((c) => c.name)).size).toBe(CARS.length);
  });

  it("puts only everyday cars in traffic (no cruisers, carts or the ice-cream truck)", () => {
    for (const m of TRAFFIC_MODELS) {
      expect(CARS[m]).toBeDefined();
      expect(["cop", "cart", "truck"]).not.toContain(CARS[m].kind);
    }
    expect(TRAFFIC_MODELS.some((m) => CARS[m].kind === "suv")).toBe(true);
  });

  it("drives the ice-cream truck slower than a sedan, and it still goes", () => {
    const truck = CARS.find((c) => c.kind === "truck")!;
    expect(truck.maxSpeed).toBeLessThan(CARS[0].maxSpeed);
    const w = world();
    const s = newCar(0, 100, 0, 0);
    for (let i = 0; i < 120; i++)
      stepCar(w, truck, s, { throttle: 1, steer: 0, handbrake: false }, 1 / 60);
    expect(carSpeed(s)).toBeGreaterThan(3);
  });
});
