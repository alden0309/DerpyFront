// PEOPLE (r27): prayer that eases a few points a month, not thirty; faces
// that open their profiles (ConquestPeopleUiR27); opinion that has to be built
// with real history; partnership terms that follow what each side brings.

import { describe, expect, test } from "vitest";
import {
  PRESET_ORDER,
  presetTerms,
} from "../../src/conquest/engine/BizPresets";
import { dayOf } from "../../src/conquest/engine/Calendar";
import { ConquestGame } from "../../src/conquest/engine/Game";
import { interactionView } from "../../src/conquest/engine/Interactions";
import {
  ACT_BY_KEY,
  actCheck,
  actLabel,
  doAct,
} from "../../src/conquest/engine/LifeActs";
import {
  meOf,
  opinionOf,
  peopleHere,
} from "../../src/conquest/engine/LifeQueries";
import { LOAN_THANKS } from "../../src/conquest/engine/LoanCore";
import {
  forgivenWorth,
  lendTo,
  meansFor,
} from "../../src/conquest/engine/Loans";
import {
  absurdWords,
  articlesAcceptance,
  BARGAIN,
  bargainRoom,
  fairShares,
  leastShare,
  WORK_SHARE,
  workWorth,
} from "../../src/conquest/engine/Partners";
import {
  easedThisMonth,
  PRAYER,
  prayerCap,
} from "../../src/conquest/engine/Prayer";
import { ageOf, hasTrait } from "../../src/conquest/engine/Queries";
import {
  HISTORY,
  historyOf,
  isFavour,
  metInPerson,
} from "../../src/conquest/engine/Regard";
import type {
  Character,
  FirmTerms,
  Life,
  PersonAct,
  TraitId,
} from "../../src/conquest/engine/Types";
import { lifeOf, map, plan, world } from "./LifeUtil";

/** Pray whenever you can for `days` days (stress held high so nothing floors it). */
function prayFor(
  g: ConquestGame,
  life: Life,
  days: number,
): { n: number; eased: number; each: number[]; xp: number } {
  const each: number[] = [];
  const xp0 = life.xp.faith + life.skills.faith * 1000;
  for (let d = 0; d < days; d++) {
    life.stress = 100;
    if (actCheck(g.s, g.w, life, "church", "pray").ok) {
      doAct(g, life, "church", "pray");
      each.push(100 - life.stress);
    }
    g.s.day++;
  }
  return {
    n: each.length,
    eased: each.reduce((m, v) => m + v, 0),
    each,
    xp: life.xp.faith + life.skills.faith * 1000 - xp0,
  };
}

/** A world at the first of a month, with nothing else going on. */
function quiet(): { g: ConquestGame; life: Life } {
  const g = world({ start: 1700 });
  g.aiEnabled = false;
  g.s.day = dayOf(1702, 2, 1);
  return { g, life: lifeOf(g) };
}

describe("prayer eases a few points a month", () => {
  // Measured before the change: praying whenever it was off its week's
  // cooldown, 5 prayers in 30 days eased 35 stress (60 for the zealous).
  test("a month of prayer eases 4 at most, the first prayers most, and still teaches faith", () => {
    const { g, life } = quiet();
    const r = prayFor(g, life, 31); // March: 31 days, 5 prayers
    expect(r.n).toBe(5);
    expect(r.each).toEqual([2, 1, 1, 0, 0]);
    expect(r.eased).toBe(PRAYER.month);
    expect(r.xp).toBeGreaterThan(0);
    // The last prayers say why they gave no ease.
    expect(life.journal.some((j) => /rise no lighter/.test(j.text))).toBe(true);
  });

  test("a pious nature and deep faith raise the month's most a little (5, then 6)", () => {
    const a = quiet();
    meOf(a.g.s, a.life)!.traits.push("zealous");
    expect(prayerCap(a.g.s, a.life).cap).toBe(5);
    expect(prayFor(a.g, a.life, 31).each).toEqual([3, 1, 1, 0, 0]);
    const b = quiet();
    meOf(b.g.s, b.life)!.traits.push("zealous");
    b.life.skills.faith = PRAYER.faithAt;
    expect(prayerCap(b.g.s, b.life).cap).toBe(6);
    const r = prayFor(b.g, b.life, 31);
    expect(r.each).toEqual([3, 2, 1, 0, 0]);
    expect(r.eased).toBeLessThanOrEqual(6);
  });

  test("the ease comes again with the new month, and the button says what the next prayer eases", () => {
    const { g, life } = quiet();
    const def = ACT_BY_KEY.get("pray")!;
    expect(actLabel(g.s, life, def)).toBe("Pray: eases 2 stress");
    prayFor(g, life, 31);
    // April the 1st now.
    expect(easedThisMonth(g.s, life)).toBe(0);
    expect(actLabel(g.s, life, def)).toBe("Pray: eases 2 stress");
    const april = prayFor(g, life, 30);
    expect(april.eased).toBe(PRAYER.month);
    life.cooldowns["act:pray"] = 0;
    expect(actLabel(g.s, life, def)).toBe("Pray: eases 2 stress"); // May
    g.s.day -= 1; // back to the end of April: spent
    expect(actLabel(g.s, life, def)).toBe("Pray: no more ease this month");
  });

  test("an old save (no tally of prayers) loads and prays as a fresh month", () => {
    const { g, life } = quiet();
    prayFor(g, life, 10);
    const saved = JSON.parse(JSON.stringify(g.s));
    for (const l of saved.lives) delete l.prayed;
    const g2 = new ConquestGame(map, saved);
    const l2 = lifeOf(g2);
    expect(l2.prayed).toBeUndefined();
    expect(easedThisMonth(g2.s, l2)).toBe(0);
    l2.cooldowns["act:pray"] = 0;
    l2.stress = 50;
    doAct(g2, l2, "church", "pray");
    expect(l2.stress).toBe(48);
    expect(l2.prayed?.n).toBe(1);
  });
});

// ---------------------------------------------------------------- opinion

/** A grown townsman here, a stranger: your faith and people, of no great means, nobody's sour or soft touch, not played. */
function stranger(
  g: ConquestGame,
  life: Life,
  skip: number[] = [],
  suitor = false,
): Character {
  const me = meOf(g.s, life)!;
  const c = peopleHere(g.s, life.prov, life).find(
    (c) =>
      !skip.includes(c.id) &&
      (!suitor || (c.female !== me.female && c.spouse < 0)) &&
      ageOf(g.s, c) >= 20 &&
      ageOf(g.s, c) <= 40 &&
      !g.s.lives.some((l) => l.c === c.id) &&
      c.religion === me.religion &&
      c.culture === me.culture &&
      !hasTrait(c, "generous") &&
      !hasTrait(c, "cruel") &&
      meansFor(g.s, c) <= 20,
  );
  if (!c) throw new Error("no stranger here");
  return c;
}

/** Everything you can do to win someone over, every day you can, for `days` days. */
function push(
  g: ConquestGame,
  life: Life,
  c: Character,
  days: number,
  court = false,
): { friends: number; lovers: number } {
  let friends = -1;
  let lovers = -1;
  let lent = false;
  const p = (act: PersonAct, arg?: number): boolean => {
    const v = interactionView(g.s, g.w, life, c.id, act, arg);
    if (!v.check.ok || v.will === false) return false;
    g.lifeCommand("s1", { k: "person", c: c.id, act, arg });
    return true;
  };
  for (let d = 0; d <= days; d++) {
    p("talk");
    p("flatter");
    p("gift", 20);
    if (!lent)
      lent =
        g.lifeCommand("s1", {
          k: "econ",
          act: "lend",
          c: c.id,
          sum: 20,
          months: 12,
          free: true,
        }) === null;
    if (court) {
      p("court");
      if (life.ties[c.id] === "lover" && lovers < 0) lovers = d;
    } else if (p("befriend") && friends < 0) friends = d;
    g.s.day++;
  }
  return { friends, lovers };
}

function persuader(trait?: TraitId): { g: ConquestGame; life: Life } {
  const g = world({
    start: 1700,
    plans: [
      { seat: "s1", name: "A", plan: plan({ traits: trait ? [trait] : [] }) },
    ],
  });
  g.aiEnabled = false;
  const life = lifeOf(g);
  life.skills.persuasion = 20;
  life.purse = 2000;
  return { g, life };
}

describe("opinion has to be built with real history", () => {
  // Measured before the change, the same push: 85 within the month (91 for
  // the charming), friends inside three weeks.
  test("the best month's push on a stranger comes to the thirties or forties, and no friendship", () => {
    for (const trait of [undefined, "charming" as TraitId]) {
      const { g, life } = persuader(trait);
      const c = stranger(g, life);
      const start = opinionOf(g.s, c, life).total;
      const r = push(g, life, c, 30);
      const op = opinionOf(g.s, c, life);
      expect(r.friends).toBe(-1);
      expect(op.total).toBeLessThanOrEqual(50);
      expect(op.total).toBeGreaterThanOrEqual(trait ? 35 : 25);
      // Honest effort still shows: well up on where it began.
      expect(op.total - start).toBeGreaterThanOrEqual(15);
      expect(
        op.parts.some((p) => p.label.startsWith("Favours only go so far")),
      ).toBe(true);
      // A loan without interest is a modest favour.
      expect(
        c.memories.find(
          (m) =>
            m.of === life.c && m.why === "Lent me money, and asked no interest",
        )?.value,
      ).toBe(LOAN_THANKS.near[1]);
    }
  });

  // Measured before the owner's word on courting (bf676f49): a month's
  // courtship came to 46 (56 for the charming), 71 (81) at three months.
  test("a courtship wins someone over as slowly as a friendship: the forties at a month, 80 only after most of a year", () => {
    const at: Record<string, number[]> = {};
    for (const trait of [undefined, "charming" as TraitId]) {
      const { g, life } = persuader(trait);
      const c = stranger(g, life, [], true);
      const marks: number[] = [];
      let lovers = -1;
      // A month, two, three and six (each push runs a day more than it's told).
      for (const days of [30, 29, 29, 89]) {
        const r = push(g, life, c, days, true);
        if (r.lovers >= 0 && lovers < 0) lovers = r.lovers;
        marks.push(opinionOf(g.s, c, life).total);
      }
      at[trait ?? "plain"] = marks;
      // Sweethearts are in reach of a plain suitor within the season, and
      // never before the weeks it takes.
      expect(life.ties[c.id]).toBe("lover");
      expect(
        c.memories.find((m) => m.of === life.c && m.why === "Courted me"),
      ).toBeDefined();
      expect(isFavour("Courted me")).toBe(true);
    }
    const [p1, , p3] = at.plain;
    const [c1, , c3, c6] = at.charming;
    expect(p1).toBeLessThanOrEqual(40);
    expect(c1).toBeLessThanOrEqual(50);
    expect(c3).toBeLessThanOrEqual(72);
    expect(c6).toBeLessThan(80);
    expect(p3).toBeGreaterThan(p1);
  });

  test("80 and more takes a year and more of real acquaintance", () => {
    const { g, life } = persuader();
    const c = stranger(g, life);
    push(g, life, c, 180);
    const half = opinionOf(g.s, c, life).total;
    expect(half).toBeLessThan(80);
    push(g, life, c, 220);
    const year = opinionOf(g.s, c, life);
    expect(life.ties[c.id]).toBe("friend");
    expect(year.total).toBeGreaterThanOrEqual(75);
    expect(year.parts.find((p) => p.label === "Friends")?.value).toBe(
      HISTORY.friendYear,
    );
  });

  test("what favours count to grows with the months and days you meet; deeds count in full", () => {
    const { g, life } = persuader();
    const c = stranger(g, life);
    expect(historyOf(g.s, c, life).cap).toBe(HISTORY.never);
    metInPerson(g, life, c.id);
    metInPerson(g, life, c.id); // the same day counts once
    let h = historyOf(g.s, c, life);
    expect(h.n).toBe(1);
    expect(h.months).toBe(1);
    expect(h.cap).toBeCloseTo(
      HISTORY.base + HISTORY.perMonth + HISTORY.perMeeting,
      0,
    );
    for (let m = 0; m < 14; m++) {
      g.s.day += 31;
      metInPerson(g, life, c.id);
    }
    h = historyOf(g.s, c, life);
    expect(h.months).toBe(15);
    expect(h.cap).toBeCloseTo(
      HISTORY.base +
        HISTORY.months * HISTORY.perMonth +
        HISTORY.meetings * HISTORY.perMeeting,
      0,
    );
    // A deed isn't a favour: it counts in full, and it's history together.
    c.memories.push({ of: life.c, why: "Saved my life", value: 40, until: 0 });
    expect(isFavour("Saved my life")).toBe(false);
    expect(historyOf(g.s, c, life).shared).toBe(1);
    expect(
      opinionOf(g.s, c, life).parts.find((p) => p.label === "Saved my life")
        ?.value,
    ).toBe(40);
  });

  test("by post it counts for less: a loan by post, and the lower most of never having met", () => {
    const { g, life } = persuader();
    // Someone grown in another town, never met.
    const far = Object.values(g.s.chars).find(
      (c) =>
        c.alive &&
        !c.abroad &&
        ageOf(g.s, c) >= 25 &&
        c.home !== undefined &&
        c.home !== life.prov &&
        !g.s.lives.some((l) => l.c === c.id) &&
        !peopleHere(g.s, life.prov, life).some((x) => x.id === c.id),
    )!;
    expect(far).toBeDefined();
    const r = lendTo(g, life, far.id, 10, 12, true);
    if (r === null) {
      const m = far.memories.find((x) => x.of === life.c);
      if (m) {
        expect(m.why).toBe("Lent me money by post, and asked no interest");
        expect(m.value).toBe(LOAN_THANKS.far[1]);
      }
    }
    far.memories.push(
      { of: life.c, why: "A kind letter", value: 4, until: 0 },
      { of: life.c, why: "Introduced by letter", value: 5, until: 0 },
    );
    const op = opinionOf(g.s, far, life);
    const line = op.parts.find((p) =>
      p.label.startsWith("Favours only go so far"),
    );
    expect(line?.label).toMatch(/never met in person/);
    expect(historyOf(g.s, far, life).cap).toBe(HISTORY.never);
  });

  test("a small debt forgiven is a favour; a big one, for them, is a deed", () => {
    expect(forgivenWorth(5, 40)).toEqual({
      why: "Forgave me a small debt",
      value: 5,
      years: 3,
    });
    expect(isFavour("Forgave me a small debt")).toBe(true);
    const big = forgivenWorth(40, 40);
    expect(big.why).toBe("Forgave my debt");
    expect(big.value).toBe(30);
    expect(isFavour(big.why)).toBe(false);
  });

  test("friendship and sweethearts wait on weeks of acquaintance", () => {
    const { g, life } = persuader("charming");
    const c = stranger(g, life);
    metInPerson(g, life, c.id);
    c.memories.push({ of: life.c, why: "Saved my life", value: 60, until: 0 });
    const v = interactionView(g.s, g.w, life, c.id, "befriend");
    expect(
      v.accept?.parts.find((p) => /known each other/.test(p.label))?.value,
    ).toBe(HISTORY.friendWeeks[0][1]);
    g.s.day += 7 * 40;
    metInPerson(g, life, c.id);
    expect(
      interactionView(g.s, g.w, life, c.id, "befriend").accept?.parts.some(
        (p) => /known each other/.test(p.label),
      ),
    ).toBe(false);
    expect(HISTORY.sweetWeeks).toBeGreaterThan(4);
  });

  test("an old save: whoever remembered you counts as long known, and talking keeps it so", () => {
    const { g, life } = persuader();
    const c = stranger(g, life);
    const d = stranger(g, life, [c.id]);
    c.memories.push(
      { of: life.c, why: "A generous gift", value: 12, until: 0 },
      { of: life.c, why: "Flattered me", value: 8, until: 0 },
      { of: life.c, why: "A true friend", value: 10, until: 0 },
    );
    life.ties[c.id] = "friend";
    const saved = JSON.parse(JSON.stringify(g.s));
    delete saved.acqFrom;
    for (const ch of Object.values(saved.chars) as Character[]) delete ch.acq;
    const g2 = new ConquestGame(map, saved);
    g2.aiEnabled = false;
    const l2 = lifeOf(g2);
    expect(g2.s.acqFrom).toBe(g2.s.day);
    const c2 = g2.s.chars[c.id];
    const h = historyOf(g2.s, c2, l2);
    expect(h.months).toBe(HISTORY.months);
    expect(
      opinionOf(g2.s, c2, l2).parts.find((p) => p.label === "Friends")?.value,
    ).toBe(HISTORY.friendYear);
    expect(
      opinionOf(g2.s, c2, l2).parts.some((p) =>
        p.label.startsWith("Favours only go so far"),
      ),
    ).toBe(false);
    // Talking to them now keeps the long acquaintance (not a fresh one).
    g2.lifeCommand("s1", { k: "person", c: c.id, act: "talk" });
    expect(c2.acq?.find((a) => a.of === l2.c)?.months).toBeGreaterThanOrEqual(
      HISTORY.months,
    );
    // Someone who'd never heard of you is a stranger still.
    expect(historyOf(g2.s, g2.s.chars[d.id], l2).months).toBe(0);
    // A new game keeps them from the start.
    expect(world().s.acqFrom).toBe(0);
  });
});

// ---------------------------------------------------------------- partnership terms

/** A player as charming as can be, and a merchant here who thinks the world of them. */
function charmer(max = true): { g: ConquestGame; life: Life; c: Character } {
  const g = world({
    start: 1700,
    plans: [
      {
        seat: "s1",
        name: "A",
        plan: plan({ traits: max ? ["charming"] : [] }),
      },
    ],
  });
  g.aiEnabled = false;
  const life = lifeOf(g);
  life.purse = 5000;
  if (max) {
    for (const sk of ["persuasion", "trade", "craft", "letters"] as const)
      life.skills[sk] = 30;
    life.renown = 100;
    meOf(g.s, life)!.traits.push("famous", "honest");
  }
  life.property = [
    ...(life.property ?? []),
    {
      id: 9001,
      kind: "business",
      prov: life.prov,
      level: 2,
      job: "craftsman",
      hands: [],
      since: 0,
      name: "Shop",
    },
  ];
  const c = peopleHere(g.s, life.prov, life).find(
    (x) =>
      x.role === "merchant" &&
      ageOf(g.s, x) >= 20 &&
      !g.s.lives.some((l) => l.c === x.id),
  )!;
  if (max) {
    c.memories.push({ of: life.c, why: "Saved my life", value: 100, until: 0 });
    life.ties[c.id] = "friend";
  }
  return { g, life, c };
}

/** The most of the profit they'd sign away to you on these terms. */
function bestFor(
  g: ConquestGame,
  life: Life,
  c: Character,
  t: FirmTerms,
): number {
  const x: FirmTerms = JSON.parse(JSON.stringify(t));
  x.lawyer = 1;
  for (let sh = 95; sh >= 5; sh--) {
    x.sides[0].share = sh;
    x.sides[1].share = 100 - sh;
    if (articlesAcceptance(g.s, x, c, life, undefined, g.w).total > 0)
      return sh;
  }
  return -1;
}

describe("partnership terms follow what each side brings", () => {
  // Measured before the change, the most charming player there could be got
  // 95 in a hundred on every kind of deal (fair: 22, 42, 70, 55, 55).
  test("charm moves a computer partner ten points off fair at most, on every kind of deal", () => {
    const { g, life, c } = charmer();
    let n = 0;
    for (const key of PRESET_ORDER) {
      const t = presetTerms(g.s, g.w, life, c, key);
      if (!t) continue;
      n++;
      const fair = fairShares(g.s, t)[0];
      const best = bestFor(g, life, c, t);
      expect(best).toBeLessThanOrEqual(fair + BARGAIN.most);
      expect(best).toBeGreaterThanOrEqual(fair);
    }
    expect(n).toBe(5);
  });

  test("and without charm, a fair split is about what you get", () => {
    const { g, life, c } = charmer(false);
    const t = presetTerms(g.s, g.w, life, c, "found")!;
    const fair = fairShares(g.s, t)[0];
    const room = bargainRoom(g.s, life, c).total;
    expect(Math.abs(room)).toBeLessThanOrEqual(2);
    expect(bestFor(g, life, c, t)).toBeLessThanOrEqual(fair + 2);
  });

  test("absurd terms are refused, saying why, in person and by post", () => {
    const { g, life, c } = charmer();
    const t = presetTerms(g.s, g.w, life, c, "silent")!;
    t.sides[0].share = 95;
    t.sides[1].share = 5;
    const b = articlesAcceptance(g.s, t, c, life, undefined, g.w);
    expect(b.total).toBeLessThan(0);
    const line = b.parts.find((p) => p.label.startsWith("Absurd terms"));
    expect(line?.label).toContain(c.first);
    expect(absurdWords(g.s, t, c, life)).toMatch(/won't hear of it/);
    expect(absurdWords(g.s, t, c, life, undefined, true)).toMatch(
      /I wonder that you sent them/,
    );
    expect(
      g.lifeCommand("s1", { k: "partners", act: "propose", terms: t }),
    ).toBeNull();
    expect(
      life.journal.some((j) =>
        j.text.startsWith(`${c.first} won't hear of it`),
      ),
    ).toBe(true);
    // Fair terms are a different matter.
    const fair = presetTerms(g.s, g.w, life, c, "silent")!;
    expect(absurdWords(g.s, fair, c, life)).toBeNull();
  });

  test("the split follows capital, the business brought, and the manager's skill", () => {
    const { g, life, c } = charmer(false);
    const t = presetTerms(g.s, g.w, life, c, "cargo")!;
    t.sides[0].role = "managing";
    t.sides[1].role = "silent";
    t.sides[0].cap = 20;
    t.sides[1].cap = 20;
    const even = fairShares(g.s, t)[0];
    expect(even).toBeGreaterThan(50); // the work counts
    t.sides[1].cap = 60;
    expect(fairShares(g.s, t)[0]).toBeLessThan(even); // their money counts
    t.sides[1].cap = 20;
    life.skills.trade = 0;
    const novice = fairShares(g.s, t)[0];
    life.skills.trade = WORK_SHARE.master;
    expect(fairShares(g.s, t)[0]).toBeGreaterThan(novice); // and your skill at it
    expect(workWorth(g.s, t)).toBeCloseTo(
      WORK_SHARE.cargo.least + WORK_SHARE.cargo.skilled,
      5,
    );
  });

  test("someone who dislikes you wants more than fair; the room is ten points either way", () => {
    const { g, life, c } = charmer(false);
    c.memories.push({ of: life.c, why: "Insulted me", value: -100, until: 0 });
    c.traits.push("greedy");
    const room = bargainRoom(g.s, life, c);
    expect(room.total).toBeLessThan(0);
    expect(room.total).toBeGreaterThanOrEqual(-BARGAIN.most);
    const t = presetTerms(g.s, g.w, life, c, "cargo")!;
    const { fair, least } = leastShare(g.s, t, c, life);
    expect(least).toBeGreaterThan(fair);
  });

  test("an old save's offer by post is answered by the same rules when it arrives", () => {
    const { g, life, c } = charmer();
    const t = presetTerms(g.s, g.w, life, c, "silent")!;
    t.sides[0].share = 95;
    t.sides[1].share = 5;
    const saved = JSON.parse(JSON.stringify(g.s));
    const g2 = new ConquestGame(map, saved);
    const l2 = lifeOf(g2);
    const c2 = g2.s.chars[c.id];
    expect(fairShares(g2.s, t)[0]).toBe(fairShares(g.s, t)[0]);
    expect(
      articlesAcceptance(g2.s, t, c2, l2, undefined, g2.w).total,
    ).toBeLessThan(0);
  });
});
