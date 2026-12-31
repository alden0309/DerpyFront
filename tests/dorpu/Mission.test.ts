// DTD: quests: the script runner, checked against Gramma Jo's real chain.

import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  available,
  MissionRun,
  mowGrid,
  spots,
  tally,
  type Command,
  type Facts,
  type MissionDef,
  type Place,
} from "../../src/dorpu/engine/Mission";

const DIR = path.resolve(__dirname, "../../src/dorpu/story/missions");
const load = (id: string) =>
  JSON.parse(
    fs.readFileSync(path.join(DIR, `${id}.json`), "utf8"),
  ) as MissionDef;

const POIS: Record<string, { x: number; y: number }> = {
  gramma_jo: { x: 0, y: 0 },
  sunset_shuffle: { x: 500, y: 0 },
  comeback_ramp: { x: 0, y: 200 },
  eola_fountain: { x: 900, y: 900 },
  opera: { x: 800, y: 700 },
  city_hall: { x: 700, y: 800 },
  timeshare: { x: -300, y: 0 },
  wheel: { x: -400, y: 100 },
  souvenirs: { x: -500, y: -100 },
  flip_house: { x: -350, y: -200 },
  spinster_plaza: { x: -420, y: 180 },
  duane_house: { x: 300, y: -300 },
  church_street: { x: 600, y: 600 },
  earl_shack: { x: -17, y: -1276 },
  darlene_house: { x: -526, y: 1090 },
  bongo_golf: { x: -2256, y: -2286 },
  lazy_river: { x: -2088, y: -4170 },
  park_lot: { x: -1408, y: -3680 },
  grove_market_1: { x: 925, y: 276 },
  grove_market_2: { x: -515, y: -374 },
  grove_market_3: { x: -23, y: 596 },
  pam_house: { x: 218, y: 802 },
  park_gate: { x: -1571, y: -3851 },
  coaster: { x: -1715, y: -4463 },
  brenda_house: { x: 467, y: -569 },
  lawn_42: { x: 585, y: -516 },
  buffet: { x: -914, y: -1491 },
  palm_vista: { x: -2574, y: -1836 },
  ww_hq: { x: -1075, y: -3480 },
  grinder: { x: -1911, y: -2382 },
  flamingo_spire: { x: -1786, y: -4165 },
};

function facts(over: Partial<Facts> = {}): Facts {
  return {
    players: [{ x: 0, y: 0, car: null, air: 0 }],
    cars: {},
    standing: {},
    stars: 0,
    place: (p: Place) =>
      "poi" in p
        ? { x: POIS[p.poi].x + (p.dx ?? 0), y: POIS[p.poi].y + (p.dy ?? 0) }
        : "car" in p
          ? {
              x: (over.cars?.[p.car]?.x ?? 0) + (p.dx ?? 0),
              y: (over.cars?.[p.car]?.y ?? 0) + (p.dy ?? 0),
            }
          : p,
    ...over,
  };
}

/** A place as plain x, y (a test's own landmarks; quest cars at 0, 0). */
const xy = (p: Place, at = (_id: string) => ({ x: 0, y: 0 })) =>
  "poi" in p
    ? { x: at(p.poi).x + (p.dx ?? 0), y: at(p.poi).y + (p.dy ?? 0) }
    : "car" in p
      ? { x: 0, y: 0 }
      : p;

const kinds = (cs: Command[]) => cs.map((c) => c.c);

describe("Quests", () => {
  it("every quest on the server parses and its jumps go somewhere", () => {
    for (const f of fs.readdirSync(DIR)) {
      const def = JSON.parse(
        fs.readFileSync(path.join(DIR, f), "utf8"),
      ) as MissionDef;
      expect(def.id).toBe(f.replace(/\.json$/, ""));
      const labels = new Set(def.steps.map((s) => s.label).filter(Boolean));
      for (const s of def.steps) {
        if (s.k === "if") {
          expect(labels.has(s.then), `${def.id}: ${s.then}`).toBe(true);
          if (s.else) expect(labels.has(s.else)).toBe(true);
        }
        if (s.k === "talk")
          for (const c of s.choices ?? [])
            if (c.goto) expect(labels.has(c.goto)).toBe(true);
      }
      expect(def.steps[def.steps.length - 1].k).toBe("end");
    }
  });

  it("Test Drive: talk, a choice, the cart, the drive, paid", () => {
    const run = new MissionRun(load("gramma_jo_1"));
    let cs = run.start(facts());
    expect(kinds(cs)).toEqual(["say"]);
    expect((cs[0] as Extract<Command, { c: "say" }>).choices.length).toBe(3);
    // "Is this legal?"
    cs = run.advance(facts(), 1);
    expect(run.flags.careful).toBe(1);
    expect((cs[0] as Extract<Command, { c: "say" }>).lines[0].say).toMatch(
      /Legal-ish/,
    );
    cs = run.advance(facts());
    // the cart appears, then Jo explains it
    expect(kinds(cs)).toEqual(["spawnCar", "say"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["objective"]);
    // in the cart
    const cart = { cart: { x: 12, y: -4, wrecked: false, stopped: true } };
    cs = run.update(
      0.1,
      facts({ cars: cart, players: [{ x: 12, y: -4, car: "cart", air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["objective"]);
    expect(run.timer).toBe(90);
    // driving, not there yet
    expect(
      run.update(
        30,
        facts({ cars: cart, players: [{ x: 300, y: 0, car: "cart", air: 0 }] }),
      ),
    ).toEqual([]);
    // there (on foot doesn't count: it has to be in the cart)
    expect(
      run.update(
        1,
        facts({ cars: cart, players: [{ x: 500, y: 18, car: null, air: 0 }] }),
      ),
    ).toEqual([]);
    cs = run.update(
      1,
      facts({ cars: cart, players: [{ x: 500, y: 18, car: "cart", air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    cs = run.advance(facts());
    expect(cs).toEqual([
      { c: "passed", money: 350, headline: expect.stringMatching(/Golf Cart/) },
    ]);
    expect(run.state).toBe("passed");
  });

  it("the battery runs out", () => {
    const run = new MissionRun(load("gramma_jo_1"));
    run.start(facts());
    run.advance(facts(), 0); // brag
    run.advance(facts()); // Ha. Last fella...
    run.advance(facts()); // the cart
    const cart = { cart: { x: 12, y: -4, wrecked: false, stopped: true } };
    run.update(
      0.1,
      facts({ cars: cart, players: [{ x: 12, y: -4, car: "cart", air: 0 }] }),
    );
    const cs = run.update(
      91,
      facts({ cars: cart, players: [{ x: 100, y: 0, car: "cart", air: 0 }] }),
    );
    expect(cs).toEqual([
      { c: "failed", why: expect.stringMatching(/battery died/) },
    ]);
  });

  it("a friend in the cart can finish it", () => {
    const run = new MissionRun(load("gramma_jo_1"));
    run.start(facts());
    run.advance(facts(), 2);
    run.advance(facts());
    run.advance(facts());
    const cart = { cart: { x: 500, y: 18, wrecked: false, stopped: false } };
    run.update(
      0.1,
      facts({
        cars: cart,
        players: [
          { x: 0, y: 0, car: null, air: 0 },
          { x: 500, y: 10, car: "cart", air: 0 },
        ],
      }),
    );
    const cs = run.update(
      0.1,
      facts({
        cars: cart,
        players: [
          { x: 0, y: 0, car: null, air: 0 },
          { x: 500, y: 18, car: "cart", air: 0 },
        ],
      }),
    );
    expect(kinds(cs)).toEqual(["say"]);
  });

  it("The Comeback: the ramp, enough air, a cutscene", () => {
    const run = new MissionRun(load("gramma_jo_3"));
    run.start(facts());
    let cs = run.advance(facts(), 1); // "Let's do it."
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const stunt = { stunt: { x: 12, y: -4, wrecked: false, stopped: false } };
    cs = run.update(
      0.1,
      facts({ cars: stunt, players: [{ x: 12, y: -4, car: "stunt", air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["ramp", "objective"]);
    // a little hop isn't enough
    expect(
      run.update(
        0.1,
        facts({
          cars: stunt,
          players: [{ x: 0, y: 200, car: "stunt", air: 0.4 }],
        }),
      ),
    ).toEqual([]);
    cs = run.update(
      0.1,
      facts({
        cars: stunt,
        players: [{ x: 0, y: 210, car: "stunt", air: 0.9 }],
      }),
    );
    expect(kinds(cs)).toEqual(["cutscene"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Repo Gramma: three carts, each brought home", () => {
    const run = new MissionRun(load("gramma_jo_2"));
    run.start(facts());
    let cs = run.advance(facts(), 0);
    expect(kinds(cs)).toEqual([
      "spawnCar",
      "spawnCar",
      "spawnCar",
      "objective",
    ]);
    for (const id of ["repo1", "repo2", "repo3"]) {
      const cars = { [id]: { x: 0, y: 0, wrecked: false, stopped: true } };
      cs = run.update(
        0.1,
        facts({ cars, players: [{ x: 900, y: 900, car: id, air: 0 }] }),
      );
      expect(kinds(cs)).toEqual(["say"]);
      run.advance(facts());
      cs = run.update(
        0.1,
        facts({ cars, players: [{ x: 0, y: 22, car: id, air: 0 }] }),
      );
      expect(kinds(cs)[0]).toBe(id === "repo3" ? "say" : "objective");
    }
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("a wrecked quest car fails the quest", () => {
    const run = new MissionRun(load("gramma_jo_2"));
    run.start(facts());
    run.advance(facts(), 0);
    const cs = run.update(
      0.1,
      facts({ cars: { repo1: { x: 0, y: 0, wrecked: true, stopped: true } } }),
    );
    expect(kinds(cs)).toEqual(["failed"]);
  });

  it("votes: the most votes win, a tie goes to the host", () => {
    expect(
      tally(
        new Map([
          [1, 0],
          [2, 1],
          [3, 1],
        ]),
        1,
        3,
      ),
    ).toBe(1);
    expect(
      tally(
        new Map([
          [1, 0],
          [2, 1],
        ]),
        1,
        2,
      ),
    ).toBe(0);
    expect(
      tally(
        new Map([
          [1, 0],
          [2, 1],
        ]),
        2,
        2,
      ),
    ).toBe(1);
    expect(tally(new Map(), 1, 2)).toBe(0);
  });

  it("a giver offers the next quest in the chain", () => {
    const all = ["gramma_jo_1", "gramma_jo_2", "gramma_jo_3"].map(load);
    expect(available(all, new Set(), "gramma_jo")?.id).toBe("gramma_jo_1");
    expect(available(all, new Set(["gramma_jo_1"]), "gramma_jo")?.id).toBe(
      "gramma_jo_2",
    );
    expect(
      available(
        all,
        new Set(["gramma_jo_1", "gramma_jo_2", "gramma_jo_3"]),
        "gramma_jo",
      ),
    ).toBeNull();
  });

  it("Free Breakfast: find the tourists, and they have to come too", () => {
    const run = new MissionRun(load("dez_1"));
    run.start(facts());
    // "Five tourists. Easy."
    let cs = run.advance(facts(), 1);
    expect(kinds(cs)).toEqual([
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    const spawns = cs.filter((c) => c.c === "spawnNpcs") as Extract<
      Command,
      { c: "spawnNpcs" }
    >[];
    expect(spawns.reduce((n, c) => n + c.def.count, 0)).toBe(5);
    expect(spawns.every((c) => c.def.kind === "tourist")).toBe(true);
    // the three spots, one after another
    for (const [x, y] of [
      [-400, 140],
      [-508, -72],
      [-350, -176],
    ])
      cs = run.update(0.1, facts({ players: [{ x, y, car: null, air: 0 }] }));
    expect((cs[0] as Extract<Command, { c: "objective" }>).text).toMatch(
      /kiosk/,
    );
    const kiosk = { x: -300, y: 9 };
    const tourists = (n: number) => ({
      tourists: Array.from({ length: n }, (_, i) => ({
        x: kiosk.x + i,
        y: kiosk.y + 2,
      })),
    });
    // there, but four of them got lost on the way
    expect(
      run.update(
        0.1,
        facts({
          players: [{ ...kiosk, car: null, air: 0 }],
          npcs: tourists(4),
        }),
      ),
    ).toEqual([]);
    // all five
    cs = run.update(
      0.1,
      facts({ players: [{ ...kiosk, car: null, air: 0 }], npcs: tourists(5) }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Kiosk Wars: the goons go down one by one, the count says so", () => {
    const run = new MissionRun(load("dez_2"));
    run.start(facts());
    let cs = run.advance(facts(), 0);
    expect(kinds(cs)).toEqual(["spawnNpcs", "objective"]);
    const goons = cs[0] as Extract<Command, { c: "spawnNpcs" }>;
    expect(goons.def.armed).toBe(true);
    cs = run.update(
      0.1,
      facts({ players: [{ x: -420, y: 170, car: null, air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    cs = run.advance(facts({ standing: { rivals: 4 } }));
    expect(kinds(cs)).toEqual(["objective"]);
    cs = run.update(0.1, facts({ standing: { rivals: 3 } }));
    expect((cs[0] as Extract<Command, { c: "objective" }>).text).toMatch(
      /3 left/,
    );
    expect(run.update(0.1, facts({ standing: { rivals: 3 } }))).toEqual([]);
    cs = run.update(0.1, facts({ standing: { rivals: 0 } }));
    expect(kinds(cs)).toEqual(["say"]);
  });

  it("The Deed: the alarm goes up, lose the police, then home", () => {
    const run = new MissionRun(load("dez_3"));
    run.start(facts());
    let cs = run.advance(facts(), 0);
    expect(kinds(cs)).toEqual(["objective"]);
    run.update(
      0.1,
      facts({ players: [{ x: -400, y: 172, car: null, air: 0 }] }),
    );
    cs = run.update(
      0.1,
      facts({ players: [{ x: -396, y: 170, car: null, air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    cs = run.advance(facts());
    // the button: two stars
    expect(cs).toContainEqual({ c: "wanted", stars: 2 });
    // still hot, then lost them
    expect(run.update(1, facts({ stars: 2 }))).toEqual([]);
    cs = run.update(1, facts({ stars: 0 }));
    expect(kinds(cs)).toEqual(["objective"]);
    cs = run.update(
      0.1,
      facts({ players: [{ x: -300, y: 9, car: null, air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Cone Rescue: the cones lie about until picked up, then home", () => {
    const run = new MissionRun(load("duane_1"));
    run.start(facts());
    let cs = run.advance(facts(), 2); // "On it."
    expect(kinds(cs)).toEqual(["spawnNpcs", "objective"]);
    expect((cs[0] as Extract<Command, { c: "spawnNpcs" }>).def.hostile).toBe(
      true,
    );
    const place = facts().place;
    expect(run.props(place)).toHaveLength(8);
    expect(run.props(place).every((p) => p.prop === "cone")).toBe(true);
    // pick up two
    const [a, b] = run.props(place);
    run.update(
      0.1,
      facts({ players: [{ x: a.x, y: a.y, car: null, air: 0 }] }),
    );
    run.update(
      0.1,
      facts({ players: [{ x: b.x, y: b.y, car: null, air: 0 }] }),
    );
    expect(run.props(place)).toHaveLength(6);
    for (const p of run.props(place))
      cs = run.update(
        0.1,
        facts({ players: [{ x: p.x, y: p.y, car: null, air: 0 }] }),
      );
    expect(run.props(place)).toHaveLength(0);
    expect((cs[0] as Extract<Command, { c: "objective" }>).text).toMatch(
      /yard/,
    );
    cs = run.update(
      0.1,
      facts({ players: [{ x: 300, y: -306, car: null, air: 0 }] }),
    );
    expect(kinds(cs)).toEqual(["say"]);
    expect(run.advance(facts())).toEqual([
      {
        c: "passed",
        money: 500,
        headline: expect.stringMatching(/^Florida Man/),
      },
    ]);
  });

  it("Melt Run: the alarm the moment you're in, and the ice cream melts on a clock", () => {
    const run = new MissionRun(load("duane_2"));
    run.start(facts());
    let cs = run.advance(facts(), 1);
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const truck = { truck: { x: 600, y: 616, wrecked: false, stopped: true } };
    cs = run.update(
      0.1,
      facts({
        cars: truck,
        players: [{ x: 600, y: 616, car: "truck", air: 0 }],
      }),
    );
    expect(cs[0]).toEqual({ c: "wanted", stars: 2 });
    expect(run.timer).toBe(150);
    cs = run.update(
      151,
      facts({
        cars: truck,
        stars: 2,
        players: [{ x: 700, y: 700, car: "truck", air: 0 }],
      }),
    );
    expect(cs).toEqual([{ c: "failed", why: expect.stringMatching(/melted/) }]);
  });

  it("Sovereign Yard: only time in the yard counts", () => {
    const run = new MissionRun(load("duane_3"));
    run.start(facts());
    let cs = run.advance(facts(), 1);
    expect(kinds(cs)).toEqual(["spawnNpcs", "say"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["wanted", "objective"]);
    const inYard = facts({ players: [{ x: 300, y: -300, car: null, air: 0 }] });
    const outside = facts({
      players: [{ x: 360, y: -300, car: null, air: 0 }],
    });
    for (let i = 0; i < 30; i++) run.update(1, inYard);
    // chased out for a while: the clock stops
    for (let i = 0; i < 30; i++)
      expect(kinds(run.update(1, outside))).toEqual([]);
    expect(run.held).toBeCloseTo(30);
    for (let i = 0; i < 14; i++) run.update(1, inYard);
    cs = run.update(1, inYard);
    expect(kinds(cs)).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });
});

describe("Gators, loads and weather", () => {
  const def = (steps: MissionDef["steps"]): MissionDef => ({
    id: "t",
    giver: "t",
    chain: "t",
    order: 1,
    title: "T",
    blurb: "",
    reward: { money: 10 },
    steps,
  });

  it("nooses a gator by staying close long enough, then it's caught", () => {
    const run = new MissionRun(
      def([
        {
          k: "noose",
          text: "Noose it",
          group: "g",
          seconds: 3,
          into: "caught",
        },
        { k: "end" },
      ]),
    );
    const at = { g: [{ x: 10, y: 0 }] };
    run.start(facts({ standing: { g: 1 }, npcs: at }));
    // far off: nothing
    for (let k = 0; k < 20; k++)
      run.update(0.25, facts({ standing: { g: 1 }, npcs: at }));
    expect(run.state).toBe("running");
    // close: three seconds of it
    let out: Command[] = [];
    for (let k = 0; k < 13 && run.state === "running"; k++)
      out = run.update(
        0.25,
        facts({
          players: [{ x: 9, y: 0, car: null, air: 0 }],
          standing: { g: 1 },
          npcs: at,
        }),
      );
    expect(kinds(out)).toEqual(["caught", "passed"]);
    expect(out[0]).toEqual({ c: "caught", group: "g", into: "caught" });
  });

  it("fails if the gator it was after is dead", () => {
    const run = new MissionRun(
      def([
        { k: "noose", text: "Noose it", group: "g", seconds: 3 },
        { k: "end" },
      ]),
    );
    run.start(facts({ standing: { g: 1 } }));
    const out = run.update(0.1, facts({ standing: { g: 0 } }));
    expect(kinds(out)).toEqual(["failed"]);
  });

  it("stows the caught ones in the truck when they're brought to it", () => {
    const run = new MissionRun(
      def([
        {
          k: "goto",
          text: "To the truck",
          at: { x: 0, y: 0 },
          radius: 5,
          with: { group: "caught", count: 2, stow: true },
        },
        { k: "end" },
      ]),
    );
    run.start(facts());
    // one with you: not yet
    expect(
      run.update(0.1, facts({ npcs: { caught: [{ x: 2, y: 0 }] } })),
    ).toEqual([]);
    const out = run.update(
      0.1,
      facts({
        npcs: {
          caught: [
            { x: 2, y: 0 },
            { x: 0, y: 3 },
          ],
        },
      }),
    );
    expect(kinds(out)).toEqual(["stow", "passed"]);
  });

  it("loses a piece of the load for speeding or a bump, and fails when it's all gone", () => {
    const run = new MissionRun(
      def([
        {
          k: "goto",
          text: "Get the plywood home",
          at: { x: 1000, y: 0 },
          car: "truck",
          cargo: { count: 2, maxSpeed: 20, what: "sheets" },
        },
        { k: "end" },
      ]),
    );
    const car = (speed: number, impact = 0) =>
      facts({
        players: [{ x: 0, y: 0, car: "truck", air: 0 }],
        cars: {
          truck: { x: 0, y: 0, wrecked: false, stopped: false, speed, impact },
        },
      });
    run.start(car(0));
    // under the limit: fine
    for (let k = 0; k < 20; k++) expect(run.update(0.1, car(18))).toEqual([]);
    // a blip over it isn't enough; keeping it up is
    expect(run.update(0.3, car(25))).toEqual([]);
    const out = run.update(0.4, car(25));
    expect(out[0]).toEqual({
      c: "cargo",
      car: "truck",
      left: 1,
      what: "sheets",
    });
    // a moment's grace, then a bump takes the last one
    expect(run.update(0.5, car(10, 9))).toEqual([]);
    run.update(1.0, car(10));
    const last = run.update(0.1, car(10, 9));
    expect(kinds(last)).toEqual(["cargo", "failed"]);
  });

  it("turns the weather", () => {
    const run = new MissionRun(
      def([
        { k: "weather", storm: 1 },
        { k: "goto", text: "Go", at: { x: 50, y: 0 } },
        { k: "end" },
      ]),
    );
    const out = run.start(facts());
    expect(kinds(out)).toEqual(["weather", "objective"]);
    expect(out[0]).toEqual({ c: "weather", storm: 1 });
  });
});

describe("Big Earl and Darlene", () => {
  const at = (x: number, y: number, car: string | null = null) => ({
    x,
    y,
    car,
    air: 0,
  });

  it("Retention Pond Patrol: three nooses, then all three to the truck", () => {
    const run = new MissionRun(load("earl_1"));
    expect(kinds(run.start(facts()))).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["say"]);
    // "Let's go."
    let cs = run.advance(facts(), 2);
    expect(kinds(cs)).toEqual([
      "spawnCar",
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    const ponds = {
      g1: [{ x: -25, y: -1570 }],
      g2: [{ x: -138, y: -1626 }],
      g3: [{ x: -253, y: -1508 }],
    };
    const standing = { g1: 1, g2: 1, g3: 1, caught: 0 };
    for (const g of ["g1", "g2", "g3"] as const) {
      const p = ponds[g][0];
      let out: Command[] = [];
      for (let k = 0; k < 20 && !out.some((c) => c.c === "caught"); k++)
        out = run.update(
          0.25,
          facts({ players: [at(p.x + 1, p.y)], standing, npcs: ponds }),
        );
      expect(out[0]).toEqual({ c: "caught", group: g, into: "caught" });
    }
    // back at the truck with the three behind on their ropes
    const truck = { x: POIS.earl_shack.x - 6.5, y: POIS.earl_shack.y + 8.4 };
    const behind = [0, 1, 2].map((k) => ({ x: truck.x + k, y: truck.y + 2 }));
    cs = run.update(
      0.1,
      facts({ players: [at(truck.x, truck.y)], npcs: { caught: behind } }),
    );
    expect(kinds(cs)).toEqual(["stow", "say"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["passed"]);
  });

  it("Plywood Run: drive gently and the plywood arrives", () => {
    const run = new MissionRun(load("darlene_2"));
    run.start(facts());
    let cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const truck = (x: number, y: number, speed: number) =>
      facts({
        players: [at(x, y, "truck")],
        cars: {
          truck: { x, y, wrecked: false, stopped: speed < 1, speed, impact: 0 },
        },
      });
    cs = run.update(0.1, truck(0, 0, 0));
    expect(kinds(cs)).toEqual(["objective"]);
    expect(run.cargoLeft).toBe(8);
    for (let k = 0; k < 50; k++) run.update(0.1, truck(k, 0, 15));
    expect(run.cargoLeft).toBe(8);
    const home = { x: POIS.darlene_house.x + 9, y: POIS.darlene_house.y - 0.3 };
    cs = run.update(0.1, truck(home.x, home.y, 2));
    expect(kinds(cs)).toEqual(["say"]);
  });

  it("Flamingo Recovery brings the storm in", () => {
    const run = new MissionRun(load("darlene_3"));
    run.start(facts());
    run.advance(facts());
    const cs = run.advance(facts(), 1);
    expect(kinds(cs)).toEqual(["weather", "objective"]);
  });
});

describe("Work zones, barriers, guards and a runner", () => {
  const def = (steps: MissionDef["steps"]): MissionDef => ({
    id: "t",
    giver: "t",
    chain: "t",
    order: 1,
    title: "T",
    blurb: "",
    reward: { money: 10 },
    steps,
  });
  const van = (x: number, y: number, speed: number) =>
    facts({
      players: [{ x, y, car: "van", air: 0 }],
      cars: { van: { x, y, wrecked: false, stopped: false, speed } },
    });

  it("a work zone: a note going in, a star for speeding, one per zone", () => {
    const run = new MissionRun(
      def([
        {
          k: "goto",
          text: "Go",
          at: { x: 1000, y: 0 },
          car: "van",
          zones: {
            at: [
              { x: 100, y: 0 },
              { x: 300, y: 0 },
            ],
            radius: 40,
            maxSpeed: 20,
          },
        },
        { k: "end" },
      ]),
    );
    run.start(van(0, 0, 30));
    // into the first zone, slowly: just the note
    let out = run.update(0.1, van(80, 0, 15));
    expect(out).toEqual([
      { c: "note", text: "Work zone: 45 mph. Fines doubled." },
    ]);
    // speeding in it: one star, once
    out = run.update(0.1, van(100, 0, 30));
    expect(kinds(out)).toEqual(["wanted", "note"]);
    expect(out[0]).toEqual({ c: "wanted", stars: 1 });
    expect(run.update(0.1, van(110, 0, 30))).toEqual([]);
    // out, and into the next: speeding there too makes two
    expect(run.update(0.1, van(200, 0, 30))).toEqual([]);
    out = run.update(0.1, van(290, 0, 30));
    expect(kinds(out)).toEqual(["note", "wanted", "note"]);
    expect(out[1]).toEqual({ c: "wanted", stars: 2 });
    expect(run.tickets).toBe(2);
    // and the trip still ends
    expect(kinds(run.update(0.1, van(1000, 0, 30)))).toEqual(["passed"]);
  });

  it("a barrier only counts if you hit it fast", () => {
    const run = new MissionRun(
      def([
        {
          k: "goto",
          text: "Through the gate",
          at: { x: 50, y: 0 },
          radius: 6,
          car: "van",
          minSpeed: 15,
        },
        { k: "end" },
      ]),
    );
    run.start(van(0, 0, 0));
    let out = run.update(0.1, van(50, 0, 8));
    expect(kinds(out)).toEqual(["note"]);
    expect(run.update(0.1, van(50, 0, 8))).toEqual([]);
    expect(run.state).toBe("running");
    out = run.update(0.1, van(50, 0, 18));
    expect(kinds(out)).toEqual(["passed"]);
  });

  it("guards see you close by, or in front of them, not behind", () => {
    const g = { x: 0, y: 0, h: 0 }; // facing +x
    expect(spots(g, 2, 2, 3.5, 12)).toBe(true); // close: any side
    expect(spots(g, 10, 1, 3.5, 12)).toBe(true); // in front
    expect(spots(g, 8, 7, 3.5, 12)).toBe(true); // 41 degrees off
    expect(spots(g, 5, 9, 3.5, 12)).toBe(false); // 61 degrees off
    expect(spots(g, -8, 0, 3.5, 12)).toBe(false); // behind
    expect(spots(g, 14, 0, 3.5, 12)).toBe(false); // too far
    expect(spots({ x: 0, y: 0 }, 10, 0, 3.5, 12)).toBe(false); // no facing
  });

  it("sneaking: being seen fails it; getting there unseen passes", () => {
    const steps: MissionDef["steps"] = [
      {
        k: "goto",
        text: "Sneak to the door",
        at: { x: 0, y: 40 },
        radius: 3,
        avoid: {
          group: "guards",
          radius: 3.5,
          sight: 12,
          failText: "Spotted.",
        },
      },
      { k: "end" },
    ];
    const guards = { guards: [{ x: 0, y: 20, h: -Math.PI / 2 }] }; // facing -y
    const me = (x: number, y: number) =>
      facts({ players: [{ x, y, car: null, air: 0 }], npcs: guards });
    let run = new MissionRun(def(steps));
    run.start(me(0, 0));
    expect(run.update(0.1, me(0, 0))).toEqual([]); // 20 m off: fine
    expect(run.update(0.1, me(0, 10))).toEqual([
      { c: "failed", why: "Spotted." },
    ]);
    // round the back of him
    run = new MissionRun(def(steps));
    run.start(me(0, 0));
    for (const [x, y] of [
      [-12, 5],
      [-12, 25],
      [-4, 28],
      [0, 39],
    ])
      run.update(0.1, me(x, y));
    expect(run.state).toBe("passed");
  });

  it("a runner: the marker follows him; knocked out passes, shot fails", () => {
    const steps: MissionDef["steps"] = [
      {
        k: "defeat",
        text: "Catch the thief",
        group: "thief",
        mark: true,
        alive: true,
        failText: "Over a pin?",
      },
      { k: "end" },
    ];
    let run = new MissionRun(def(steps));
    const at = (x: number) =>
      facts({ standing: { thief: 1 }, npcs: { thief: [{ x, y: 0 }] } });
    const first = run.start(at(30));
    expect(first[0]).toMatchObject({ c: "objective", marker: { x: 30, y: 0 } });
    // the count first, then every half second, the marker's moved with him
    expect(kinds(run.update(0.1, at(31)))).toEqual(["objective"]);
    expect(run.update(0.2, at(32))).toEqual([]);
    const out = run.update(0.4, at(35));
    expect(out[0]).toMatchObject({ c: "objective", marker: { x: 35, y: 0 } });
    // knocked out (not standing, not down for good): passed
    expect(
      kinds(run.update(0.1, facts({ standing: { thief: 0 }, downed: {} }))),
    ).toEqual(["passed"]);
    // shot: failed
    run = new MissionRun(def(steps));
    run.start(at(30));
    expect(
      run.update(0.1, facts({ standing: { thief: 0 }, downed: { thief: 1 } })),
    ).toEqual([{ c: "failed", why: "Over a pin?" }]);
  });

  it("scenery goes out at once and the next step follows", () => {
    const run = new MissionRun(
      def([
        {
          k: "scenery",
          items: [
            { prop: "cone", at: { x: 1, y: 2 } },
            { prop: "sign", at: { x: 3, y: 4 }, heading: 1, text: "HI" },
          ],
        },
        { k: "goto", text: "Go", at: { x: 50, y: 0 } },
        { k: "end" },
      ]),
    );
    const out = run.start(facts());
    expect(kinds(out)).toEqual(["scenery", "objective"]);
  });
});

describe("Pass-Holder Pam", () => {
  const pamAt = (x: number, y: number) => ({ pam: [{ x, y }] });

  it("Rope Drop: Pam rides along through the work zones and gets there in time", () => {
    const run = new MissionRun(load("pam_1"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts(), 1); // "Get in."
    expect(kinds(cs)).toEqual([
      "spawnCar",
      "spawnNpcs",
      "scenery",
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    const scenery = cs.find((c) => c.c === "scenery");
    expect(
      scenery?.c === "scenery" && scenery.def.items.length,
    ).toBeGreaterThan(60);
    const van = (x: number, y: number, speed: number) =>
      facts({
        players: [{ x, y, car: "van", air: 0 }],
        cars: { van: { x, y, wrecked: false, stopped: false, speed } },
        npcs: pamAt(x, y),
      });
    expect(kinds(run.update(0.1, van(0, 0, 0)))).toEqual(["objective"]);
    // speeding through the first work zone: a star
    cs = run.update(0.1, van(-301, -900, 28));
    expect(kinds(cs)).toEqual(["note", "wanted", "note"]);
    // at the gate with Pam aboard: she's off through it, and paid
    const gate = { x: -1571, y: -3851 + 14 };
    cs = run.update(0.1, van(gate.x, gate.y, 5));
    expect(kinds(cs)).toEqual(["stow", "say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Rope Drop: not without Pam", () => {
    const run = new MissionRun(load("pam_1"));
    run.start(facts());
    run.advance(facts());
    run.advance(facts(), 1);
    const gate = { x: -1571, y: -3851 + 14 };
    run.update(
      0.1,
      facts({
        players: [{ x: 0, y: 0, car: "van", air: 0 }],
        cars: { van: { x: 0, y: 0, wrecked: false, stopped: false } },
      }),
    );
    const cs = run.update(
      0.1,
      facts({
        players: [{ ...gate, car: "van", air: 0 }],
        cars: { van: { ...gate, wrecked: false, stopped: false } },
        npcs: pamAt(218, 802),
      }),
    );
    expect(cs).toEqual([]);
    expect(run.state).toBe("running");
  });

  it("Blackout Dates: the loud way smashes the toll gates, then the police", () => {
    const run = new MissionRun(load("pam_3"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts(), 1); // "The other way."
    expect(kinds(cs)).toEqual(["spawnCar", "spawnNpcs", "scenery", "say"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["objective"]);
    const van = (x: number, y: number, speed: number, stars = 0) =>
      facts({
        players: [{ x, y, car: "van", air: 0 }],
        cars: { van: { x, y, wrecked: false, stopped: false, speed } },
        npcs: pamAt(x, y),
        stars,
      });
    run.update(0.1, van(0, 0, 0));
    // the toll plaza (park_lot dx 0, dy 38: the test map has no rotations)
    cs = run.update(0.1, van(-1408, -3680 + 38, 20));
    expect(kinds(cs)).toEqual(["wanted", "objective"]);
    cs = run.update(0.1, van(-1571, -3851 + 6, 4, 2));
    expect(kinds(cs)).toEqual(["stow", "say"]);
    cs = run.advance(facts({ stars: 2 }));
    expect(kinds(cs)).toEqual(["objective"]);
    run.update(0.1, facts({ stars: 2 }));
    expect(kinds(run.update(0.1, facts({ stars: 0 })))).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Blackout Dates: the quiet way fails if a guard sees you", () => {
    const run = new MissionRun(load("pam_3"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts(), 0);
    expect(kinds(cs)).toEqual(["spawnCar", "spawnNpcs", "say"]);
    run.advance(facts()); // enter the van
    const back = { x: -1715, y: -4463 + 112 };
    const inVan = facts({
      players: [{ ...back, car: "van", air: 0 }],
      cars: { van: { ...back, wrecked: false, stopped: false } },
      npcs: pamAt(back.x, back.y),
    });
    run.update(0.1, inVan);
    cs = run.update(0.1, inVan);
    expect(kinds(cs)).toEqual([
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    // a guard right in front of you
    cs = run.update(
      0.1,
      facts({
        players: [{ x: 0, y: 0, car: null, air: 0 }],
        npcs: { guards: [{ x: 0, y: -8, h: Math.PI / 2 }] },
      }),
    );
    expect(kinds(cs)).toEqual(["failed"]);
  });
});

describe("Brenda's mechanics: notices, mowing, a branch's headline", () => {
  const def = (steps: MissionDef["steps"]): MissionDef => ({
    id: "t",
    giver: "t",
    chain: "t",
    order: 1,
    title: "T",
    blurb: "",
    reward: { money: 10, headline: "Default" },
    steps,
  });
  const me = (x: number, y: number, more: Partial<Facts> = {}) =>
    facts({ players: [{ x, y, car: null, air: 0 }], ...more });

  it("dropping: every spot is shown, the ones done stay put", () => {
    const run = new MissionRun(
      def([
        {
          k: "collect",
          text: "Tape them",
          at: [
            { x: 10, y: 0, h: 1 },
            { x: 20, y: 0, h: 2 },
          ],
          radius: 1.5,
          prop: "notice",
          drop: true,
        },
        { k: "end" },
      ]),
    );
    run.start(me(0, 0));
    const place = (p: Place) => xy(p);
    expect(run.props(place)).toEqual([
      { x: 10, y: 0, h: 1, prop: "notice", placed: false },
      { x: 20, y: 0, h: 2, prop: "notice", placed: false },
    ]);
    // the count goes up once (no new objective every frame after)
    expect(kinds(run.update(0.1, me(10, 0)))).toEqual(["objective"]);
    expect(run.update(0.1, me(10, 0))).toEqual([]);
    expect(run.props(place).map((p) => p.placed)).toEqual([true, false]);
    expect(kinds(run.update(0.1, me(20, 0)))).toEqual(["passed"]);
  });

  it("what's been put down stays put through the next steps", () => {
    const run = new MissionRun(
      def([
        {
          k: "collect",
          text: "Plant them",
          at: [{ x: 10, y: 0 }],
          prop: "flamingo",
          drop: true,
        },
        { k: "goto", text: "Away", at: { x: 100, y: 0 } },
        { k: "talk", lines: [{ who: "R", say: "Look at them." }] },
        { k: "end" },
      ]),
    );
    const place = (p: Place) => xy(p);
    run.start(me(0, 0));
    run.update(0.1, me(10, 0));
    const planted = [{ x: 10, y: 0, prop: "flamingo", placed: true }];
    expect(run.props(place)).toEqual(planted); // on the way
    run.update(0.1, me(100, 0));
    expect(run.state).toBe("talking");
    expect(run.props(place)).toEqual(planted); // and while they talk
  });

  it("dropping unseen: the watch spots you and it fails", () => {
    const run = new MissionRun(
      def([
        {
          k: "collect",
          text: "Tape them",
          at: [{ x: 10, y: 0 }],
          prop: "notice",
          drop: true,
          avoid: { group: "watch", radius: 3, sight: 11, failText: "Seen." },
        },
        { k: "end" },
      ]),
    );
    run.start(me(0, 0));
    const watch = { watch: [{ x: 0, y: 8, h: -Math.PI / 2 }] };
    expect(run.update(0.1, me(-20, 0, { npcs: watch }))).toEqual([]);
    expect(run.update(0.1, me(0, 1, { npcs: watch }))).toEqual([
      { c: "failed", why: "Seen." },
    ]);
  });

  it("mowing: only the cells the mower passes over, and only on the mower", () => {
    const lawn: MissionDef["steps"][number] = {
      k: "mow",
      text: "Mow it",
      at: { x: 0, y: 0 },
      w: 10,
      d: 5,
      need: 0.8,
      car: "mower",
    };
    const run = new MissionRun(def([lawn, { k: "end" }]));
    const g = mowGrid({ w: 10, d: 5 });
    const on = (x: number, y: number, car: string | null = "mower") =>
      facts({
        players: [{ x, y, car, air: 0 }],
        cars: { mower: { x, y, wrecked: false, stopped: false } },
      });
    run.start(on(-20, 0));
    // walking over it doesn't count
    expect(run.update(0.1, on(0, 0, null))).toEqual([]);
    expect(run.mown!.reduce((a, b) => a + b, 0)).toBe(0);
    // one pass down the middle cuts a strip
    let out: Command[] = [];
    for (let x = -5; x <= 5; x += 0.5) out = run.update(0.1, on(x, 0));
    const cut = run.mown!.reduce((a, b) => a + b, 0);
    expect(cut).toBeGreaterThan(g.cols);
    expect(cut).toBeLessThan(g.cols * g.rows * 0.8);
    expect(run.state).toBe("running");
    void out;
    // back and forth till it's done
    let passed = false;
    for (const y of [-2, -1, 1, 2])
      for (let x = -5; x <= 5; x += 0.5)
        if (run.update(0.1, on(x, y)).some((c) => c.c === "passed"))
          passed = true;
    expect(passed).toBe(true);
  });

  it("a mow step's lawn is turned with its landmark", () => {
    const run = new MissionRun(
      def([
        {
          k: "mow",
          text: "Mow it",
          at: { poi: "lawn_42", dx: 0, dy: 0 },
          w: 10,
          d: 4,
          need: 0.9,
        },
        { k: "end" },
      ]),
    );
    // the test map has no rotations: turn it a quarter by hand
    const f = (x: number, y: number) =>
      facts({
        players: [{ x, y, car: null, air: 0 }],
        rot: () => Math.PI / 2,
      });
    run.start(f(0, 0));
    // along its width is along y now
    for (let y = -5; y <= 5; y += 0.5) run.update(0.1, f(585, -516 + y));
    // a whole row's worth (were it still across, it'd be a couple of cells)
    const along = run.mown!.reduce((a, b) => a + b, 0);
    expect(along).toBeGreaterThanOrEqual(mowGrid({ w: 10, d: 4 }).cols);
    expect(
      run.lawn({ place: f(0, 0).place, rot: () => Math.PI / 2 })?.rot,
    ).toBe(Math.PI / 2);
  });

  it("a branch can end with a headline of its own", () => {
    const run = new MissionRun(
      def([
        {
          k: "talk",
          lines: [{ who: "B", say: "?" }],
          choices: [{ text: "a" }, { text: "b", goto: "b" }],
        },
        { k: "end" },
        { k: "end", label: "b", headline: "Branch B" },
      ]),
    );
    run.start(facts());
    expect(run.advance(facts(), 1)).toEqual([
      { c: "passed", money: 10, headline: "Branch B" },
    ]);
    const run2 = new MissionRun(run.def);
    run2.start(facts());
    expect(run2.advance(facts(), 0)).toEqual([
      { c: "passed", money: 10, headline: "Default" },
    ]);
  });
});

describe("Brenda", () => {
  it("Notices: ten doors, a notice on each, and back to Brenda", () => {
    const run = new MissionRun(load("brenda_1"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts(), 1); // "Ten doors. Got it."
    expect(kinds(cs)).toEqual([
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    const doors = run.props((p) => xy(p));
    expect(doors).toHaveLength(10);
    expect(doors.every((d) => d.prop === "notice" && d.placed === false)).toBe(
      true,
    );
    // nobody watching: tape them all
    for (const d of doors)
      cs = run.update(
        0.1,
        facts({ players: [{ x: d.x, y: d.y, car: null, air: 0 }] }),
      );
    expect(kinds(cs)).toEqual(["objective"]); // now report back
    const b = { x: 467 + 5, y: -569 + 7 };
    cs = run.update(0.1, facts({ players: [{ ...b, car: null, air: 0 }] }));
    expect(kinds(cs)).toEqual(["say"]);
    expect(kinds(run.advance(facts()))).toEqual(["passed"]);
  });

  it("Three Inches Over: the mower, the lawn, mown", () => {
    const run = new MissionRun(load("brenda_2"));
    run.start(facts());
    let cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["spawnCar", "scenery", "objective"]);
    const at = { x: 585, y: -516 + 6 };
    const on = (x: number, y: number) =>
      facts({
        players: [{ x, y, car: "mower", air: 0 }],
        cars: { mower: { x, y, wrecked: false, stopped: false } },
      });
    run.update(0.1, on(at.x, at.y + 40));
    // up and down the lawn (the test map isn't turned: rows run along y)
    let passed = false;
    for (let y = -10; y <= 10 && !passed; y += 1.6)
      for (let x = -14; x <= 14 && !passed; x += 0.8) {
        cs = run.update(0.05, on(at.x + x, at.y + y));
        if (cs.some((c) => c.c === "say")) passed = true;
      }
    expect(passed).toBe(true);
  });

  it("The Flamingo War: each side has its own ending", () => {
    for (const side of [0, 1]) {
      const run = new MissionRun(load("brenda_3"));
      run.start(facts());
      run.advance(facts());
      run.advance(facts());
      const cs = run.advance(facts(), side);
      const spots = run.props((p) =>
        xy(p, (id) =>
          id === "lawn_42" ? { x: 585, y: -516 } : { x: 467, y: -569 },
        ),
      );
      if (side === 0) {
        expect(kinds(cs)).toEqual(["spawnNpcs", "objective"]);
        expect(spots.every((s) => s.placed === undefined)).toBe(true);
      } else {
        expect(kinds(cs)).toEqual(["spawnNpcs", "say"]);
        run.advance(facts());
        const plant = run.props((p) => xy(p, () => ({ x: 467, y: -569 })));
        expect(plant.every((s) => s.placed === false)).toBe(true);
      }
    }
  });
});

describe("Escorts, patience, a getaway, fireworks", () => {
  const def = (steps: MissionDef["steps"]): MissionDef => ({
    id: "t",
    giver: "t",
    chain: "t",
    order: 1,
    title: "T",
    blurb: "",
    reward: { money: 10 },
    steps,
  });
  const car = (x: number, y: number, more = {}) => ({
    x,
    y,
    wrecked: false,
    stopped: false,
    ...more,
  });

  it("an escort: done when the car gets there, failed if it's wrecked", () => {
    const steps: MissionDef["steps"] = [
      {
        k: "escort",
        text: "Follow Walt",
        car: "walt",
        at: { x: 500, y: 0 },
        radius: 10,
      },
      { k: "end" },
    ];
    let run = new MissionRun(def(steps));
    const f = (wx: number, more = {}, px = wx - 20) =>
      facts({
        players: [{ x: px, y: 0, car: null, air: 0 }],
        cars: { walt: car(wx, 0, more) },
      });
    const first = run.start(f(0));
    expect(first[0]).toMatchObject({ c: "objective", marker: { x: 0, y: 0 } });
    expect(run.update(0.1, f(100))).toEqual([]);
    expect(kinds(run.update(0.1, f(495)))).toEqual(["passed"]);
    run = new MissionRun(def(steps));
    run.start(f(0));
    expect(kinds(run.update(0.1, f(50, { wrecked: true })))).toEqual([
      "failed",
    ]);
  });

  it("an escort fails if nobody keeps up", () => {
    const run = new MissionRun(
      def([
        {
          k: "escort",
          text: "Follow",
          car: "walt",
          at: { x: 5000, y: 0 },
          maxGap: 100,
        },
        { k: "end" },
      ]),
    );
    const f = facts({
      players: [{ x: 0, y: 0, car: null, air: 0 }],
      cars: { walt: car(300, 0) },
    });
    run.start(f);
    let out: Command[] = [];
    for (let k = 0; k < 90 && run.state === "running"; k++)
      out = run.update(0.1, f);
    expect(out).toEqual([
      { c: "failed", why: "You lost them. They're on their own now." },
    ]);
  });

  it("patience: nothing falls off, they say something instead, then fail", () => {
    const run = new MissionRun(
      def([
        {
          k: "goto",
          text: "Drive",
          at: { x: 9999, y: 0 },
          car: "suv",
          cargo: {
            count: 2,
            maxSpeed: 20,
            what: "patience",
            lines: ["Slow down.", "That's it."],
            failText: "Out you get.",
          },
        },
        { k: "end" },
      ]),
    );
    const fast = facts({
      players: [{ x: 0, y: 0, car: "suv", air: 0 }],
      cars: { suv: car(0, 0, { speed: 30 }) },
    });
    run.start(fast);
    let said: Command[] = [];
    for (let k = 0; k < 80 && run.state === "running"; k++)
      said = said.concat(
        run.update(0.1, fast).filter((c) => c.c !== "objective"),
      );
    expect(said).toEqual([
      { c: "cargo", car: "suv", left: 1, what: "patience", line: "Slow down." },
      { c: "cargo", car: "suv", left: 0, what: "patience", line: "That's it." },
      { c: "failed", why: "Out you get." },
    ]);
  });

  it("people can be put where a quest car is now", () => {
    const run = new MissionRun(
      def([
        {
          k: "spawnNpcs",
          group: "g",
          kind: "goon",
          count: 1,
          at: { car: "van", dx: 3 },
        },
        { k: "fireworks", at: { x: 10, y: 20 }, seconds: 5 },
        { k: "goto", text: "Go", at: { x: 99, y: 0 } },
        { k: "end" },
      ]),
    );
    const out = run.start(facts({ cars: { van: car(40, 50) } }));
    expect(kinds(out)).toEqual(["spawnNpcs", "fireworks", "objective"]);
    expect(out[1]).toEqual({
      c: "fireworks",
      at: { x: 10, y: 20 },
      seconds: 5,
    });
  });
});

describe("Walt & Doris, and Velvetine", () => {
  const car = (x: number, y: number, more = {}) => ({
    x,
    y,
    wrecked: false,
    stopped: false,
    ...more,
  });
  const at = (poi: string, dx = 0, dy = 0) => ({
    x: POIS[poi].x + dx,
    y: POIS[poi].y + dy,
  });

  it("Early Bird: the pharmacy, then the buffet with both of them aboard", () => {
    const run = new MissionRun(load("walt_1"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts(), 1);
    expect(kinds(cs)).toEqual([
      "spawnCar",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    const suv = (p: { x: number; y: number }, speed = 10) =>
      facts({
        players: [{ ...p, car: "suv", air: 0 }],
        cars: { suv: car(p.x, p.y, { speed }) },
        npcs: { brubakers: [p, p] },
      });
    run.update(0.1, suv({ x: 0, y: 0 }));
    const gm = at("grove_market_2", -3, 23);
    expect(kinds(run.update(0.1, suv(gm)))).toEqual(["objective"]);
    for (let k = 0; k < 90 && run.def.steps[run.step].k === "hold"; k++)
      run.update(0.1, suv(gm, 0));
    const b = at("buffet", 0, 18);
    cs = run.update(0.1, suv(b, 5));
    expect(kinds(cs)).toEqual(["stow", "say"]);
  });

  it("Blinker: Walt onto I-4, the ragers turn up, Walt to City Hall", () => {
    const run = new MissionRun(load("walt_2"));
    run.start(facts());
    run.advance(facts());
    let cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const both = (w: { x: number; y: number }) =>
      facts({
        players: [{ x: w.x - 20, y: w.y, car: "ride", air: 0 }],
        cars: { walt: car(w.x, w.y), ride: car(w.x - 20, w.y) },
      });
    cs = run.update(0.1, both({ x: 0, y: 0 }));
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const spawned = cs[0];
    expect(spawned.c === "spawnCar" && spawned.def.drive?.mode).toBe("route");
    cs = run.update(0.1, both({ x: -300, y: -965 }));
    expect(kinds(cs)).toEqual(["spawnCar", "spawnCar", "say"]);
    cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["objective"]);
    cs = run.update(0.1, both(at("city_hall", 0, 22)));
    expect(kinds(cs)).toEqual(["say"]);
  });

  it("Shuffleboard Showdown: the cup, the cart, home", () => {
    const run = new MissionRun(load("walt_3"));
    run.start(facts());
    run.advance(facts());
    run.advance(facts(), 1);
    const me = (p: { x: number; y: number }, c: string | null = null) =>
      facts({
        players: [{ ...p, car: c, air: 0 }],
        cars: { cart: car(p.x, p.y) },
      });
    let cs = run.update(0.1, me(at("palm_vista", 0, 25)));
    expect(kinds(cs)).toEqual([
      "spawnNpcs",
      "spawnNpcs",
      "spawnNpcs",
      "objective",
    ]);
    cs = run.update(0.1, me(at("palm_vista", 0, -5)));
    expect(kinds(cs)).toEqual(["spawnCar", "spawnCar", "spawnCar", "say"]);
    run.advance(facts());
    run.update(0.1, me({ x: 0, y: 0 }, "cart"));
    cs = run.update(0.1, me(at("sunset_shuffle", 0, 12), "cart"));
    expect(kinds(cs)).toEqual(["spawnNpcs", "say"]);
  });

  it("Mascot Retrieval: chase the van, then Flappy on foot", () => {
    const run = new MissionRun(load("velvetine_2"));
    run.start(facts());
    let cs = run.advance(facts());
    expect(kinds(cs)).toEqual(["spawnCar", "objective"]);
    const near = at("spinster_plaza", 20, 30);
    cs = run.update(
      0.1,
      facts({
        players: [{ ...near, car: null, air: 0 }],
        cars: { van: car(near.x, near.y) },
      }),
    );
    expect(kinds(cs)).toEqual(["objective"]);
    // the van gives up
    cs = run.update(
      0.1,
      facts({
        players: [{ ...near, car: null, air: 0 }],
        cars: { van: car(10, 10, { stopped: true }) },
      }),
    );
    expect(kinds(cs)).toEqual(["spawnNpcs", "say"]);
  });

  it("The Fireworks Heist: the truck, the drive, the show", () => {
    const run = new MissionRun(load("velvetine_3"));
    run.start(facts());
    run.advance(facts());
    const p = at("grinder", 12, 20);
    const f = (c: string | null, more = {}) =>
      facts({
        players: [{ ...p, car: c, air: 0 }],
        cars: { truck: car(p.x, p.y, more) },
      });
    run.update(0.1, f(null));
    let cs = run.update(0.1, f(null, { stopped: true }));
    expect(kinds(cs)).toEqual(["spawnNpcs", "objective"]);
    run.update(0.1, f("truck"));
    const lot = at("park_lot");
    cs = run.update(
      0.1,
      facts({
        players: [{ ...lot, car: "truck", air: 0 }],
        cars: { truck: car(lot.x, lot.y, { speed: 3 }) },
      }),
    );
    expect(kinds(cs)).toEqual(["fireworks", "cutscene"]);
  });
});
