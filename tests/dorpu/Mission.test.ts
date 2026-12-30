// DTD: quests: the script runner, checked against Gramma Jo's real chain.

import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  available,
  MissionRun,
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
        : p,
    ...over,
  };
}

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
    cs = run.update(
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
});
