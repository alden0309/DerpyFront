// Derpy Conquest (cq-trade), HIRING: notices for places to fill. You post one
// (the pay, the least skill you'll take); letters come in from other towns
// over the weeks, more and better for better pay and a better name; you send
// for one and they travel to you, and are taken on by the same flows as
// anyone hired on the spot (a ship's company, a business's staff, your own
// people); you can decline them or take the notice down; old saves load.

import { describe, expect, test } from "vitest";
import { ConquestGame } from "../../src/conquest/engine/Game";
import {
  comeDays,
  letterRate,
  NOTICE,
  noticesOf,
  payDraw,
  placesFor,
} from "../../src/conquest/engine/Notices";
import { hiresAboard, officer } from "../../src/conquest/engine/Ships";
import type {
  GameState,
  JobNotice,
  Life,
  LifeCommand,
} from "../../src/conquest/engine/Types";
import { map, prov } from "./LifeUtil";
import { merchantWorld, shipFor, step } from "./sim/TradeSim";

const BOSTON = prov("Massachusetts Bay");

function cmd(g: ConquestGame, c: LifeCommand): string | null {
  return g.lifeCommand("s1", c);
}

/** Days on, until `until` is true (or the days run out). */
function daysUntil(
  g: ConquestGame,
  life: Life,
  n: number,
  until: () => boolean = () => false,
): void {
  for (let i = 0; i < n && !until(); i++) step(g, life);
}

function shipNotice(seed: number, pay: number, renown = 10) {
  const { g, life } = merchantWorld(seed, 1700, "Massachusetts Bay");
  life.renown = renown;
  const b = shipFor(g, life, "sloop");
  const err = cmd(g, {
    k: "notice",
    act: "post",
    for: { kind: "ship", id: b.id },
    role: "captain",
    pay,
    need: 9,
  });
  expect(err).toBeNull();
  return { g, life, b, n: noticesOf(life)[0] };
}

describe("notices for places to fill", { timeout: 180_000 }, () => {
  test("a notice for a captain: letters from other towns, each fit for it, asking near the pay", () => {
    const { g, life, b, n } = shipNotice(3, 6);
    expect(n.role).toBe("captain");
    expect(n.p).toBe(BOSTON);
    expect(
      life.journal.some((j) => /put a notice in the gazettes/.test(j.text)),
    ).toBe(true);
    daysUntil(g, life, 60);
    expect(n.apps.length).toBeGreaterThan(0);
    for (const a of n.apps) {
      expect(a.fit).toBeGreaterThanOrEqual(9);
      expect(a.ask).toBeLessThanOrEqual(6 * 1.06);
      expect(a.ask).toBeGreaterThan(0);
      expect(map.provinces[a.from]).toBeTruthy();
    }
    expect(n.apps.some((a) => a.from !== BOSTON)).toBe(true);
    expect(
      life.journal.some((j) =>
        /A letter from .* in answer to your notice for a captain/.test(j.text),
      ),
    ).toBe(true);
    // The places a ship has room for.
    expect(
      placesFor(g.s, life, { kind: "ship", id: b.id }).map((x) => x.key),
    ).toContain("captain");
  });

  test("better pay and a better name bring more letters, and better people", () => {
    expect(payDraw(8, 5)).toBeGreaterThan(payDraw(5, 5));
    expect(payDraw(3, 5)).toBeLessThan(1);
    const count = (pay: number, renown: number) => {
      let n = 0;
      let fit = 0;
      for (const seed of [3, 4, 5, 6]) {
        const r = shipNotice(seed, pay, renown);
        // Count every letter, even those that would be kept waiting.
        for (let d = 0; d < 90; d++) {
          step(r.g, r.life);
          for (const a of r.n.apps) {
            if ((a as { seen?: boolean }).seen) continue;
            (a as { seen?: boolean }).seen = true;
            n++;
            fit += a.fit;
          }
          r.n.apps = r.n.apps.filter((a) => a.comes !== undefined);
        }
      }
      return { n, fit: n ? fit / n : 0 };
    };
    const low = count(5, 0);
    const high = count(8, 0);
    const famous = count(5, 50);
    expect(high.n).toBeGreaterThan(low.n);
    expect(high.fit).toBeGreaterThan(low.fit);
    expect(famous.n).toBeGreaterThan(low.n);
    const { g, life, n } = shipNotice(3, 5, 0);
    const base = letterRate(g.s, g.w, life, n);
    life.renown = 60;
    expect(letterRate(g.s, g.w, life, n)).toBeGreaterThan(base);
  });

  test("send for a captain: they travel, then sign on as her captain at their ask", () => {
    const { g, life, b, n } = shipNotice(4, 7);
    daysUntil(g, life, 120, () => n.apps.length > 0);
    const a = n.apps[0];
    expect(a).toBeTruthy();
    expect(
      cmd(g, { k: "notice", act: "take", id: n.id, app: a.id }),
    ).toBeNull();
    expect(a.comes).toBe(g.s.day + comeDays(g.w, a.from, n.p));
    // Room is kept: no second captain while one's on the way.
    expect(n.closed).toBe(true);
    expect(hiresAboard(b).some((h) => h.role === "captain")).toBe(false);
    expect(
      cmd(g, {
        k: "notice",
        act: "post",
        for: { kind: "ship", id: b.id },
        role: "captain",
        pay: 6,
        need: 9,
      }),
    ).toMatch(/no more room|already/);
    daysUntil(g, life, 120, () => !noticesOf(life).length);
    const h = hiresAboard(b).find((x) => x.role === "captain");
    expect(h).toBeTruthy();
    expect(h!.pay).toBe(a.ask);
    const c = g.s.chars[h!.c];
    expect(`${c.first} ${c.family}`).toBe(`${a.first} ${a.family}`);
    expect(c.home).toBe(BOSTON);
    expect(officer(g.s, life, b, "captain")?.c).toBe(c.id);
    expect(noticesOf(life).length).toBe(0);
  });

  test("your own people: a clerk sent for comes into your service", () => {
    const { g, life } = merchantWorld(7, 1700, "Massachusetts Bay");
    life.renown = 20;
    expect(
      cmd(g, {
        k: "notice",
        act: "post",
        for: { kind: "people" },
        role: "clerk",
        pay: 4,
        need: 5,
      }),
    ).toBeNull();
    const n = noticesOf(life)[0];
    daysUntil(g, life, 150, () => n.apps.length > 0);
    const a = n.apps[0];
    expect(a).toBeTruthy();
    expect(a.fit).toBeGreaterThanOrEqual(5);
    const before = (life.people ?? []).length;
    expect(
      cmd(g, { k: "notice", act: "take", id: n.id, app: a.id }),
    ).toBeNull();
    // Not with you until they've come.
    expect((life.people ?? []).length).toBe(before);
    daysUntil(g, life, 120, () => (life.people ?? []).length > before);
    const f = life.people!.find(
      (x) =>
        g.s.chars[x.c]?.first === a.first &&
        g.s.chars[x.c]?.family === a.family,
    );
    expect(f?.kind).toBe("clerk");
    expect(f?.wage).toBe(a.ask);
    expect(
      life.journal.some((j) =>
        /in answer to your notice, and signs on as your clerk/.test(j.text),
      ),
    ).toBe(true);
  });

  test("a business's staff: a clerk for your store", () => {
    const { g, life } = merchantWorld(8, 1700, "Massachusetts Bay");
    cmd(g, { k: "quit" } as LifeCommand);
    life.purse = 900;
    expect(
      cmd(g, { k: "business", act: "found", job: "shopkeeper", level: 1 }),
    ).toBeNull();
    const pr = life.property!.find((p) => p.kind === "business")!;
    const f = { kind: "biz", id: pr.id };
    expect(placesFor(g.s, life, f).map((x) => x.key)).toContain("clerk");
    expect(
      cmd(g, {
        k: "notice",
        act: "post",
        for: f,
        role: "clerk",
        pay: 3.5,
        need: 4,
      }),
    ).toBeNull();
    const n = noticesOf(life)[0];
    daysUntil(g, life, 150, () => n.apps.length > 0);
    const a = n.apps[0];
    expect(a).toBeTruthy();
    expect(
      cmd(g, { k: "notice", act: "take", id: n.id, app: a.id }),
    ).toBeNull();
    daysUntil(
      g,
      life,
      120,
      () => !!pr.biz?.roster?.hires.some((h) => h.role === "clerk"),
    );
    const h = pr.biz!.roster!.hires.find((x) => x.role === "clerk")!;
    expect(h.pay).toBe(a.ask);
  });

  test("decline an applicant, take a notice down; letters left unanswered lapse", () => {
    const { g, life, n } = shipNotice(5, 7);
    daysUntil(g, life, 120, () => n.apps.length >= 2);
    expect(n.apps.length).toBeGreaterThanOrEqual(2);
    const [a, z] = n.apps;
    expect(
      cmd(g, { k: "notice", act: "decline", id: n.id, app: a.id }),
    ).toBeNull();
    expect(n.apps.includes(a)).toBe(false);
    // Waiting too long, they find other places.
    const wrote = z.wrote;
    daysUntil(g, life, NOTICE.wait + 2, () => !n.apps.includes(z));
    expect(n.apps.includes(z)).toBe(false);
    expect(g.s.day - wrote).toBeGreaterThan(NOTICE.wait - 1);
    expect(cmd(g, { k: "notice", act: "withdraw", id: n.id })).toBeNull();
    expect(noticesOf(life).length).toBe(0);
    // Nothing for a place you can't fill, nor an overseer with no household.
    expect(
      cmd(g, {
        k: "notice",
        act: "post",
        for: { kind: "overseer" },
        role: "overseer",
        pay: 3,
        need: 4,
      }),
    ).toMatch(/no one to oversee/);
    expect(
      cmd(g, {
        k: "notice",
        act: "post",
        for: { kind: "people" },
        role: "rogue",
        pay: 3,
        need: 4,
      }),
    ).toMatch(/No such place/);
  });

  test("old saves load; a save with someone on the way still brings them", () => {
    // A save from before notices: no `notices` on the life.
    const { g, life, b, n } = shipNotice(6, 7);
    const bare = JSON.parse(JSON.stringify(g.s)) as GameState;
    for (const l of bare.lives) delete (l as { notices?: JobNotice[] }).notices;
    const g0 = new ConquestGame(map, bare);
    const l0 = g0.s.lives[0];
    daysUntil(g0, l0, 10);
    expect(noticesOf(l0).length).toBe(0);
    // Mid-journey.
    daysUntil(g, life, 150, () => n.apps.length > 0);
    expect(
      cmd(g, { k: "notice", act: "take", id: n.id, app: n.apps[0].id }),
    ).toBeNull();
    const saved = JSON.parse(JSON.stringify(g.s)) as GameState;
    const g2 = new ConquestGame(map, saved);
    const l2 = g2.s.lives[0];
    const b2 = l2.boats!.find((x) => x.id === b.id)!;
    daysUntil(g2, l2, 120, () => !noticesOf(l2).length);
    expect(hiresAboard(b2).some((h) => h.role === "captain")).toBe(true);
  });
});
