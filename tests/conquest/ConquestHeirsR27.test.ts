// CQFAM (r27): who a line goes on as. A player's colonies (and a
// settlement's proprietorship) go to the heir the player goes on as, not to
// the eldest child; with no children, a brother or sister (the nearest in
// age), then a nephew or niece, before the line ends; a child sibling has a
// guardian, and a skip to coming of age goes on for them if the ward dies.

import { describe, expect, test } from "vitest";
import {
  birth,
  kill,
  makeCharacter,
  marry,
} from "../../src/conquest/engine/Characters";
import { ConquestGame } from "../../src/conquest/engine/Game";
import { heirOf, meOf, ruledBy } from "../../src/conquest/engine/LifeQueries";
import { ageOf } from "../../src/conquest/engine/Queries";
import { officesIn } from "../../src/conquest/engine/SocietyCore";
import type {
  Character,
  GameState,
  Life,
} from "../../src/conquest/engine/Types";
import { plantChartered, plantFree } from "./ColonyUtil";
import { lifeOf, map, plan, ticks, toNextMonth, world } from "./LifeUtil";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The player's parents, and brothers and sisters of these ages (the player is 22). */
function withSiblings(ages: number[], o: { seed?: number; start?: 1700 } = {}) {
  const g = world({
    seed: o.seed ?? 7,
    start: o.start,
    plans: [{ seat: "s1", name: "Alden", plan: plan({ age: 22 }) }],
  });
  g.aiEnabled = false;
  const life = lifeOf(g);
  const me = meOf(g.s, life)!;
  const mk = (female: boolean, age: number) => {
    const c = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female,
      age,
    });
    c.home = me.home;
    return c;
  };
  const father = mk(false, 55);
  const mother = mk(true, 50);
  marry(g.s, father, mother);
  me.father = father.id;
  me.mother = mother.id;
  father.children.push(me.id);
  mother.children.push(me.id);
  const sibs = ages.map((a) => {
    const c = birth(g.s, g.rng, father, mother, a);
    c.home = me.home;
    return c;
  });
  return { g, s: g.s, life, me, father, mother, sibs };
}

describe("brothers and sisters inherit", () => {
  test("with no children, the line goes on as the brother or sister nearest in age", () => {
    const { g, life, me, sibs } = withSiblings([30, 18, 25]);
    // 25 is three years from 22; 18 is four; 30 is eight.
    expect(heirOf(g.s, life)).toBe(sibs[2].id);
    const gens = life.tally.generations;
    kill(g, me, "a fever");
    expect(life.c).toBe(sibs[2].id);
    expect(life.watching).toBe(false);
    // The same generation, said so.
    expect(life.tally.generations).toBe(gens);
    expect(
      life.milestones.some(
        (m) =>
          m.kind === "heir" &&
          / his (brother|sister), 25, became head of the family/.test(m.text),
      ),
    ).toBe(true);
  });

  test("between two as near, the elder; with none living, a nephew or niece; with nobody, the line ends", () => {
    const a = withSiblings([24, 20]);
    expect(heirOf(a.s, a.life)).toBe(a.sibs[0].id);
    // The brothers dead; one left a child.
    const b = withSiblings([26, 19]);
    const wife = makeCharacter(b.s, b.g.rng, {
      nation: b.me.nation,
      culture: "english",
      religion: "anglican",
      female: !b.sibs[1].female,
      age: 20,
    });
    marry(b.s, b.sibs[1], wife);
    const [m, f] = b.sibs[1].female ? [wife, b.sibs[1]] : [b.sibs[1], wife];
    const nephew = birth(b.s, b.g.rng, m, f, 1);
    kill(b.g, b.sibs[0], "the smallpox");
    kill(b.g, b.sibs[1], "the smallpox");
    expect(heirOf(b.s, b.life)).toBe(nephew.id);
    kill(b.g, b.me, "a fever");
    expect(b.life.c).toBe(nephew.id);
    // A child of one: a guardian.
    expect(b.life.guard).toBeTruthy();
    // Nobody at all: the story ends, as ever.
    const c = withSiblings([]);
    kill(c.g, c.me, "a fever");
    expect(c.life.watching).toBe(true);
  });

  test("a child heir who dies childless: the line goes on as their brother or sister, in a guardian's care", () => {
    const g = world({ seed: 11 });
    g.aiEnabled = false;
    const life = lifeOf(g);
    const me = meOf(g.s, life)!;
    const wife = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 32,
    });
    wife.home = me.home;
    marry(g.s, me, wife);
    const elder = birth(g.s, g.rng, me, wife, 10);
    const younger = birth(g.s, g.rng, me, wife, 7);
    elder.home = younger.home = me.home;
    kill(g, me, "a fall from a horse");
    expect(life.c).toBe(elder.id);
    kill(g, elder, "the measles");
    expect(life.c).toBe(younger.id);
    expect(life.watching).toBe(false);
    expect(life.guard).toEqual({ c: wife.id, kind: "mother" });
  });
});

describe("a ward who dies while the years go by", () => {
  test("the skip goes on for the brother or sister, and the account tells of it", () => {
    const g = world({ seed: 11 });
    g.aiEnabled = false;
    const life = lifeOf(g);
    const me = meOf(g.s, life)!;
    const wife = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 32,
    });
    wife.home = me.home;
    marry(g.s, me, wife);
    const elder = birth(g.s, g.rng, me, wife, 13);
    const younger = birth(g.s, g.rng, me, wife, 11);
    elder.home = younger.home = me.home;
    kill(g, me, "a fall from a horse");
    expect(life.c).toBe(elder.id);
    expect(g.lifeCommand("s1", { k: "ward", act: "start", to: 16 })).toBeNull();
    ticks(g, 200);
    kill(g, elder, "the measles");
    // The younger carries on, still in their mother's care, to their own sixteenth.
    expect(life.c).toBe(younger.id);
    expect(life.ward).toBeTruthy();
    expect(life.ward!.g).toEqual({ c: wife.id, kind: "mother" });
    expect(life.ward!.until).toBe(younger.born + 16 * 365);
    let n = 0;
    while (life.ward && n < 7 * 365) {
      g.tick();
      n++;
    }
    expect(life.ward).toBeNull();
    expect(ageOf(g.s, younger)).toBe(16);
    const r = life.wardReport!;
    expect(r.age).toBe(16);
    expect(r.early).toBe(false);
    expect(r.sections.find((x) => x.key === "family")!.lines.join(" ")).toMatch(
      /Your (brother|sister) .* died in \d{4} \(the measles\)/,
    );
  }, 90_000);
});

describe("what's ruled goes to the heir you play", () => {
  /** A founder with two children, the younger named heir. */
  function founder() {
    const g = world({
      start: 1700,
      seed: 7,
      plans: [{ seat: "s1", name: "Alden", plan: plan({ age: 30 }) }],
    });
    g.aiEnabled = false;
    const a = lifeOf(g);
    const me = meOf(g.s, a)!;
    const wife = makeCharacter(g.s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 28,
    });
    wife.home = me.home;
    marry(g.s, me, wife);
    const eldest = birth(g.s, g.rng, me, wife, 20);
    const named = birth(g.s, g.rng, me, wife, 18);
    eldest.home = named.home = me.home;
    a.heir = named.id;
    return { g, s: g.s, a, me, wife, eldest, named };
  }

  test("a free colony goes to the named heir you go on as, not the eldest", () => {
    const f = founder();
    const n = plantFree(f.g, f.a);
    for (const k of [f.wife, f.eldest, f.named]) k.home = f.a.home;
    kill(f.g, f.me, "a fever");
    expect(f.a.c).toBe(f.named.id);
    expect(f.s.nations[n].ruler).toBe(f.named.id);
    expect(ruledBy(f.s, f.a)).toContain(n);
  });

  test("sailing for Europe and leaving the heir: the colony is theirs", () => {
    const f = founder();
    const n = plantFree(f.g, f.a);
    f.a.purse = 2000;
    const port = f.g.s.provinces.findIndex(
      (p) => (p.b.port ?? 0) > 0 && p.owner === n,
    );
    if (port >= 0) f.a.prov = port;
    else f.s.provinces[f.a.prov].b.port = 1;
    expect(f.g.lifeCommand("s1", { k: "europe", takeHeir: false })).toBeNull();
    expect(f.a.c).toBe(f.named.id);
    expect(f.s.nations[n].ruler).toBe(f.named.id);
  });

  test("a settlement's proprietorship goes down the line too (held in trust for a child)", () => {
    const f = founder();
    const p = plantChartered(f.g, f.a);
    const office = () => officesIn(f.s, p).find((o) => o.key === "founder")!;
    expect(office().holder).toBe(f.me.id);
    kill(f.g, f.me, "a fever");
    toNextMonth(f.g);
    expect(office().holder).toBe(f.named.id);
    // A child heir: kept until they're sixteen.
    const named = f.named;
    const spouse = makeCharacter(f.s, f.g.rng, {
      nation: named.nation,
      culture: "english",
      religion: "anglican",
      female: !named.female,
      age: 20,
    });
    const [pa, ma] = named.female ? [spouse, named] : [named, spouse];
    const kid = birth(f.s, f.g.rng, pa, ma, 12);
    kid.home = f.a.home;
    f.a.heir = kid.id;
    kill(f.g, named, "a fever");
    expect(f.a.c).toBe(kid.id);
    toNextMonth(f.g);
    expect(office().holder).toBe(-1);
    expect(office().trust).toBe("s1");
    kid.born -= 5 * 365;
    toNextMonth(f.g);
    expect(office().holder).toBe(kid.id);
    expect(office().trust).toBeUndefined();
  });
});

describe("old saves", () => {
  test("a save from before brothers and sisters inherited loads, and the line goes on", () => {
    const { g } = withSiblings([19]);
    const old = clone(g.state) as GameState;
    for (const pr of Object.values(old.society?.offices ?? {}))
      for (const o of pr) delete (o as { trust?: string }).trust;
    const back = new ConquestGame(map, old);
    back.aiEnabled = false;
    const l: Life = lifeOf(back);
    const me = meOf(back.s, l)!;
    const sib = back.s.chars[me.father].children.find((id) => id !== me.id)!;
    kill(back, me as Character, "a fever");
    expect(l.c).toBe(sib);
  });
});
