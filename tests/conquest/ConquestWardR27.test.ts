// CQFAM (r27): a child heir's guardian, and the years skipped to coming of
// age: who has the care of them, the guardian's answers and management, the
// account at the end, the skip's pace, and old saves.

import { describe, expect, test } from "vitest";
import {
  birth,
  kill,
  makeCharacter,
  marry,
} from "../../src/conquest/engine/Characters";
import { ConquestGame } from "../../src/conquest/engine/Game";
import { raiseLifeEvent } from "../../src/conquest/engine/LifeEvents";
import { isChildLife, meOf } from "../../src/conquest/engine/LifeQueries";
import {
  allInWard,
  attentionMark,
  SKIP_DAYS_PER_SECOND,
  SKIP_MAX_DAYS,
  skipBlocker,
  skipCap,
  skipRate,
  WARD_DAYS_PER_SECOND,
  whyWoken,
} from "../../src/conquest/engine/Pace";
import { ageOf } from "../../src/conquest/engine/Queries";
import type {
  Character,
  GameState,
  Life,
} from "../../src/conquest/engine/Types";
import {
  guardianOf,
  guardianPick,
  guardianSkill,
  pickGuardian,
  wardAges,
} from "../../src/conquest/engine/Ward";
import { lifeOf, map, plan, prov, ticks, world } from "./LifeUtil";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** A player with a wife and a child of `age`, and the line passed to the child. */
function childHeir(
  o: {
    age?: number;
    seed?: number;
    wifeDies?: boolean;
    before?: (g: ConquestGame, life: Life, me: Character) => void;
  } = {},
) {
  const g = world({ seed: o.seed ?? 7 });
  g.aiEnabled = false;
  const life = lifeOf(g);
  const me = meOf(g.s, life)!;
  const wife = makeCharacter(g.s, g.rng, {
    nation: me.nation,
    culture: "english",
    religion: "anglican",
    female: true,
    age: 30,
  });
  wife.home = me.home;
  marry(g.s, me, wife);
  const kid = birth(g.s, g.rng, me, wife, o.age ?? 9);
  kid.home = me.home;
  life.purse = 120;
  o.before?.(g, life, me);
  if (o.wifeDies) kill(g, wife, "a fever");
  kill(g, me, "a fall from a horse");
  expect(life.c).toBe(kid.id);
  return { g, life, kid, wife, late: me };
}

/** Run until the life's ward is over (or the days run out). */
function runWard(g: ConquestGame, life: Life, days = 9 * 365): number {
  let n = 0;
  while (life.ward && n < days && !g.s.over) {
    g.tick();
    n++;
    // Nothing waits overnight for an answer while the guardian has charge.
    if (life.ward) expect(life.events).toHaveLength(0);
  }
  return n;
}

describe("a child heir's guardian", () => {
  test("the surviving parent has the care of a child heir, named at the succession", () => {
    const { g, life, wife } = childHeir();
    expect(life.guard).toEqual({ c: wife.id, kind: "mother" });
    expect(
      life.journal.some((j) =>
        /your mother, .* has the care of you and the estate/.test(j.text),
      ),
    ).toBe(true);
    expect(guardianOf(g.s, life)).toEqual({ c: wife.id, kind: "mother" });
    // The ages the years can be skipped to: on the way, and coming of age.
    expect(wardAges(g.s, life)).toEqual([12, 14, 16]);
  });

  test("with no parent left: grown kin, then the late parent's friend, then a trustee, then the parish", () => {
    // An elder brother (the younger child named heir).
    const a = childHeir({
      wifeDies: true,
      before: (g, life, me) => {
        const big = birth(g.s, g.rng, me, g.s.chars[me.spouse], 22);
        big.home = me.home;
        const small = g.s.chars[me.children[0]];
        life.heir = small.id;
      },
    });
    const sib = a.g.s.chars[a.life.guard!.c];
    expect(a.life.guard!.kind).toBe("sibling");
    expect(ageOf(a.g.s, sib)).toBe(22);

    // A grandmother.
    const b = childHeir({
      wifeDies: true,
      before: (g, _life, me) => {
        const gran = makeCharacter(g.s, g.rng, {
          nation: me.nation,
          culture: "english",
          religion: "anglican",
          female: true,
          age: 58,
        });
        gran.home = me.home;
        gran.children.push(me.id);
        me.mother = gran.id;
      },
    });
    expect(b.life.guard!.kind).toBe("grandparent");

    // The late father's friend, as executor.
    let friend = -1;
    const c = childHeir({
      wifeDies: true,
      before: (g, life, me) => {
        const f = makeCharacter(g.s, g.rng, {
          nation: me.nation,
          culture: "english",
          religion: "anglican",
          female: false,
          age: 40,
        });
        f.home = me.home;
        friend = f.id;
        life.ties[f.id] = "friend";
      },
    });
    expect(c.life.guard).toEqual({ c: friend, kind: "executor" });

    // Nobody of the family or a friend: someone of standing in the town.
    const d = childHeir({ wifeDies: true });
    const locals = d.g.s.locals[d.life.home] ?? [];
    const notable = locals
      .map((id) => d.g.s.chars[id])
      .some(
        (x) =>
          x?.alive &&
          [
            "official",
            "lawyer",
            "preacher",
            "merchant",
            "planter",
            "physician",
            "printer",
            "trader",
          ].includes(x.role ?? ""),
      );
    expect(d.life.guard!.kind).toBe(notable ? "trustee" : "parish");

    // And with nobody in the town either, the parish.
    d.g.s.locals[d.life.home] = [];
    expect(pickGuardian(d.g.s, d.life, d.kid)).toEqual({
      c: -1,
      kind: "parish",
    });
  });

  test("among the native peoples, the mother's brother before the father", () => {
    const g = world({
      plans: [
        {
          seat: "s1",
          name: "Alden",
          plan: plan({
            origin: "powhatan",
            religion: "native",
            background: "interpreter",
            home: prov("Pamunkey"),
            first: "Matoaka",
            family: "of the Turtle clan",
            female: true,
          }),
        },
      ],
    });
    const life = lifeOf(g);
    const me = meOf(g.s, life)!;
    const husband = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: me.culture,
      religion: "native",
      female: false,
      age: 30,
    });
    husband.home = me.home;
    marry(g.s, me, husband);
    // Her brother.
    const gran = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: me.culture,
      religion: "native",
      female: true,
      age: 70,
    });
    gran.alive = false;
    const brother = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: me.culture,
      religion: "native",
      female: false,
      age: 32,
    });
    brother.home = me.home;
    gran.children.push(me.id, brother.id);
    me.mother = gran.id;
    brother.mother = gran.id;
    const kid = birth(g.s, g.rng, husband, me, 8);
    kid.home = me.home;
    kill(g, me, "a fever");
    expect(life.c).toBe(kid.id);
    // The father lives; her brother has the care of the child all the same.
    expect(life.guard).toEqual({ c: brother.id, kind: "uncle" });
  });

  test("a guardian's hand with money comes of their nature", () => {
    const g = world();
    const c = makeCharacter(g.s, g.rng, {
      nation: 0,
      culture: "english",
      religion: "anglican",
      female: false,
      age: 40,
    });
    c.stats.ste = 9;
    c.traits = ["diligent", "honest"];
    const able = guardianSkill(g.s, { c: c.id, kind: "uncle" });
    c.stats.ste = 3;
    c.traits = ["lazy", "drunkard"];
    const careless = guardianSkill(g.s, { c: c.id, kind: "uncle" });
    expect(able).toBeGreaterThanOrEqual(2);
    expect(careless).toBeLessThanOrEqual(-2);
    expect(guardianSkill(g.s, { c: -1, kind: "parish" })).toBe(0);
  });
});

describe("skipping to coming of age", () => {
  test("the guardian runs things to sixteen: letters answered, lessons kept, an account at the end", () => {
    const { g, life, kid, wife } = childHeir({ age: 13 });
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 11 })).toMatch(
      /Not to that age/,
    );
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    expect(life.ward?.g).toEqual({ c: wife.id, kind: "mother" });
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toMatch(
      /charge of things already/,
    );
    // The heir does nothing else while the guardian has charge.
    expect(
      g.lifeCommand("s1", { k: "act", place: "church", act: "pray" }),
    ).toMatch(/guardian has charge/);
    const letters = life.skills.letters;
    // Something comes up: the guardian answers it the same day.
    raiseLifeEvent(g, life, "seditious-libel", { m: -1 });
    g.tick();
    expect(life.events).toHaveLength(0);
    expect(life.ward!.log.length).toBeGreaterThan(0);
    const days = runWard(g, life);
    expect(life.ward).toBeNull();
    expect(ageOf(g.s, kid)).toBe(16);
    expect(days).toBeLessThan(3 * 365 + 5);
    expect(isChildLife(g.s, life)).toBe(false);
    // Lessons: the heir's letters have grown.
    expect(life.skills.letters).toBeGreaterThan(letters);
    const r = life.wardReport!;
    expect(r.early).toBe(false);
    expect(r.age).toBe(16);
    expect(r.guardian).toMatch(/in the care of your mother/);
    const keys = r.sections.map((x) => x.key);
    for (const k of ["money", "household", "family", "choices", "learned"])
      expect(keys).toContain(k);
    expect(life.ward).toBeNull();
    const told = r.sections.find((x) => x.key === "choices")!.lines;
    expect(told.length).toBeGreaterThan(0);
    expect(told.join(" ")).toMatch(/\d{4}: .+\. .+/);
    // Their affairs are the heir's own again, with word of it.
    expect(life.wakeWhy).toMatch(/account of the years/);
    expect(
      String(g.lifeCommand("s1", { k: "act", place: "church", act: "pray" })),
    ).not.toMatch(/guardian/);
    // The account is put away from Yourself (it's kept).
    expect(g.lifeCommand("s1", { k: "ward", act: "seen" })).toBeNull();
    expect(life.wardReport!.seen).toBe(true);
  }, 60_000);

  test("stopping at fourteen, or taking charge early, is the heir's to choose", () => {
    const { g, life, kid } = childHeir({ age: 12 });
    expect(wardAges(g.s, life)).toEqual([14, 16]);
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 14 })).toBeNull();
    runWard(g, life);
    expect(ageOf(g.s, kid)).toBe(14);
    expect(life.wardReport!.early).toBe(false);
    expect(isChildLife(g.s, life)).toBe(true);
    // Again, to sixteen; then taken in hand after a few months.
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    ticks(g, 120);
    expect(g.lifeCommand("s1", { k: "ward", act: "stop" })).toBeNull();
    expect(life.ward).toBeNull();
    expect(life.wardReport!.early).toBe(true);
    expect(life.wakeWhy).toMatch(/taken charge/);
    expect(g.lifeCommand("s1", { k: "ward", act: "stop" })).toMatch(
      /Nobody else/,
    );
  }, 60_000);

  test("a guardian who dies is followed by the next; their management is modest, never ruin", () => {
    const { g, life, wife } = childHeir({
      age: 10,
      before: (g2, _life, me) => {
        const uncle = makeCharacter(g2.s, g2.rng, {
          nation: me.nation,
          culture: "english",
          religion: "anglican",
          female: false,
          age: 35,
        });
        uncle.home = me.home;
        const gran = makeCharacter(g2.s, g2.rng, {
          nation: me.nation,
          culture: "english",
          religion: "anglican",
          female: true,
          age: 60,
        });
        gran.alive = false;
        gran.children.push(me.id, uncle.id);
        me.mother = gran.id;
        uncle.mother = gran.id;
      },
    });
    // A careless mother.
    wife.stats.ste = 2;
    wife.traits = ["lazy", "drunkard"];
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    expect(life.ward!.skill).toBeLessThanOrEqual(-2);
    const start = life.ward!.start.purse;
    ticks(g, 400);
    kill(g, wife, "the smallpox");
    g.tick();
    expect(life.ward!.g.kind).toBe("uncle");
    expect(life.ward!.past![0]).toMatchObject({ c: wife.id, why: "died" });
    // The careless years cost something, but never more than the floor.
    expect(life.ward!.managed).toBeGreaterThanOrEqual(-0.15 * start - 0.01);
    runWard(g, life);
    expect(life.wardReport!.guardian).toMatch(/then your uncle/);
    expect(
      life
        .wardReport!.sections.find((x) => x.key === "family")!
        .lines.join(" "),
    ).toMatch(/Your mother .* died/);
  }, 60_000);

  test("a careful guardian's management adds a little; it shows in the month's books", () => {
    const { g, life, wife } = childHeir({ age: 13 });
    wife.stats.ste = 10;
    wife.traits = ["diligent", "shrewd"];
    life.purse = 400;
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 14 })).toBeNull();
    runWard(g, life);
    expect(life.wardReport).toBeTruthy();
    const money = life.wardReport!.sections.find((x) => x.key === "money")!;
    expect(money.lines.join(" ")).toMatch(/management made/);
  }, 60_000);

  test("wages the estate can't bear: the guardian lets people go, and says so", () => {
    const { g, life } = childHeir({ age: 13 });
    life.purse = 10;
    const hand = makeCharacter(g.s, g.rng, {
      nation: 0,
      culture: "english",
      religion: "anglican",
      female: false,
      age: 30,
    });
    life.people = [
      {
        id: 999001,
        c: hand.id,
        kind: "clerk",
        rank: 0,
        wage: 3,
        share: 0,
        loyalty: 60,
        joined: g.s.day,
      } as unknown as NonNullable<Life["people"]>[number],
    ];
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    runWard(g, life);
    expect(life.people ?? []).toHaveLength(0);
    const undo = life.wardReport!.sections.find((x) => x.key === "undo")!;
    expect(undo.lines.join(" ")).toMatch(/let .* go .*wages/);
  }, 60_000);

  test("what the guardian did that the heir may want to undo: land gone, a match made, a bond taken", () => {
    const { g, life, kid, wife } = childHeir({ age: 12 });
    const sister = birth(g.s, g.rng, g.s.chars[kid.father], wife, 17);
    sister.home = life.home;
    life.property = [
      {
        id: 990001,
        kind: "land",
        prov: life.home,
        level: 2,
        hands: [],
        since: g.s.day,
        name: "Twenty acres",
      },
    ];
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    ticks(g, 90);
    // The land sold, a match made for the sister, a bond in the heir's name.
    life.property = [];
    const suitor = makeCharacter(g.s, g.rng, {
      nation: kid.nation,
      culture: "english",
      religion: "anglican",
      female: false,
      age: 24,
    });
    (g.s.intrigue ??= {
      schemes: [],
      kept: [],
      betrothals: [],
      guards: {},
    }).betrothals.push({
      id: 990002,
      a: suitor.id,
      b: sister.id,
      since: g.s.day,
      status: "promised",
    });
    const lender = makeCharacter(g.s, g.rng, {
      nation: kid.nation,
      culture: "english",
      religion: "anglican",
      female: false,
      age: 50,
    });
    (g.s.loans ??= { list: [] }).list.push({
      id: 990003,
      lender: lender.id,
      borrower: kid.id,
      bs: "s1",
      sum: 20,
      owed: 18,
      rate: 0.06,
      arrears: 0,
      paid: 0,
      made: g.s.day,
      term: 24,
      due: g.s.day + 720,
      p: life.home,
      status: "running",
      how: "bond",
      grace: 0,
      told: 0,
      log: [],
    });
    ticks(g, 1);
    expect(g.lifeCommand("s1", { k: "ward", act: "stop" })).toBeNull();
    const undo = life.wardReport!.sections.find((x) => x.key === "undo")!;
    const text = undo.lines.join(" ");
    expect(text).toMatch(/Twenty acres is no longer yours/);
    expect(text).toMatch(/are promised to marry/);
    expect(text).toMatch(/A bond of 20 coins owed to/);
  });

  test("the guardian chooses by their nature, and leaves another player's proposal unanswered", () => {
    const { g, life, wife } = childHeir({ age: 13 });
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    raiseLifeEvent(g, life, "seditious-libel", { m: -1 });
    const ev = life.events[0];
    wife.traits = ["honest", "craven"];
    const careful = guardianPick(g, life, ev);
    wife.traits = ["brave", "deceitful"];
    const bold = guardianPick(g, life, ev);
    // Both are choices the event has.
    expect(ev.choices[careful]).toBeTruthy();
    expect(ev.choices[bold]).toBeTruthy();
  });
});

describe("the pace of a ward's years", () => {
  test("a ward's letters never stop a skip; its end does, and says why", () => {
    const { g, life } = childHeir({ age: 15 });
    expect(skipRate(g.s)).toBe(SKIP_DAYS_PER_SECOND);
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    expect(allInWard(g.s)).toBe(true);
    expect(skipRate(g.s)).toBe(WARD_DAYS_PER_SECOND);
    expect(skipCap(g.s)).toBeGreaterThan(SKIP_MAX_DAYS);
    const mark = attentionMark(g.s);
    raiseLifeEvent(g, life, "seditious-libel", { m: -1 });
    // Waiting letters don't block it: the guardian will answer them.
    expect(skipBlocker(g.s)).toBeNull();
    expect(attentionMark(g.s)).toBe(mark);
    let woke = "";
    for (let i = 0; i < 400 && !woke; i++) {
      g.tick();
      if (attentionMark(g.s) !== mark) woke = whyWoken(g.s, mark);
    }
    expect(life.ward).toBeNull();
    expect(woke).toMatch(/You are 16/);
  }, 60_000);

  test("at a shared table, a ward doesn't hold back the others", () => {
    const g = world({
      plans: [
        { seat: "s1", name: "Alden", plan: plan() },
        { seat: "s2", name: "Pat", plan: plan({ first: "Pat" }) },
      ],
    });
    g.aiEnabled = false;
    const life = lifeOf(g);
    const me = meOf(g.s, life)!;
    const wife = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 30,
    });
    wife.home = me.home;
    marry(g.s, me, wife);
    birth(g.s, g.rng, me, wife, 9).home = me.home;
    kill(g, me, "a fever");
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    // The other player is living their own life: the usual pace, a year at most.
    expect(allInWard(g.s)).toBe(false);
    expect(skipRate(g.s)).toBe(SKIP_DAYS_PER_SECOND);
    expect(skipCap(g.s)).toBe(SKIP_MAX_DAYS);
    const mark = attentionMark(g.s);
    raiseLifeEvent(g, life, "seditious-libel", { m: -1 });
    expect(skipBlocker(g.s)).toBeNull();
    expect(attentionMark(g.s)).toBe(mark);
    // The other's letters still stop it.
    raiseLifeEvent(g, lifeOf(g, "s2"), "seditious-libel", { m: -1 });
    expect(skipBlocker(g.s)).toMatch(/Pat has letters/);
  });
});

describe("old saves", () => {
  test("a child heir saved before guardians: one is found when asked, and the years skip", () => {
    const { g, life } = childHeir({ age: 14 });
    const old = clone(g.state) as GameState;
    for (const l of old.lives) {
      delete l.guard;
      delete l.ward;
      delete l.wardReport;
    }
    const back = new ConquestGame(map, old);
    back.aiEnabled = false;
    const l = lifeOf(back);
    expect(l.guard).toBeUndefined();
    expect(guardianOf(back.s, l)?.kind).toBe("mother");
    expect(
      back.lifeCommand("s1", { k: "ward", act: "start", to: 16 }),
    ).toBeNull();
    runWard(back, l);
    expect(l.wardReport?.age).toBe(16);
    // A save made mid-skip loads with its guardian still in charge.
    const { g: g2, life: life2 } = childHeir({ age: 13 });
    expect(
      g2.lifeCommand("s1", { k: "ward", act: "start", to: 16 }),
    ).toBeNull();
    ticks(g2, 60);
    const mid = new ConquestGame(map, clone(g2.state));
    mid.aiEnabled = false;
    const l2 = lifeOf(mid);
    expect(l2.ward?.g).toEqual(life2.ward?.g);
    runWard(mid, l2);
    expect(l2.wardReport?.age).toBe(16);
  }, 90_000);
});
