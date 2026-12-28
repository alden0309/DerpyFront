// PEOPLE (r27): prayer that eases a few points a month, not thirty; faces
// that open their profiles (ConquestPeopleUiR27); opinion that has to be built
// with real history; partnership terms that follow what each side brings.

import { describe, expect, test } from "vitest";
import { dayOf } from "../../src/conquest/engine/Calendar";
import { ConquestGame } from "../../src/conquest/engine/Game";
import {
  ACT_BY_KEY,
  actCheck,
  actLabel,
  doAct,
} from "../../src/conquest/engine/LifeActs";
import { meOf } from "../../src/conquest/engine/LifeQueries";
import {
  easedThisMonth,
  PRAYER,
  prayerCap,
} from "../../src/conquest/engine/Prayer";
import type { Life } from "../../src/conquest/engine/Types";
import { lifeOf, map, world } from "./LifeUtil";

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
