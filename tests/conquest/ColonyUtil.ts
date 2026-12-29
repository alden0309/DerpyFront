// CQFAM (r27): helpers for tests of a player with colonies of their own.

import { expect } from "vitest";
import {
  completeSettlement,
  settlementSites,
} from "../../src/conquest/engine/Founding";
import type { ConquestGame } from "../../src/conquest/engine/Game";
import type { Life } from "../../src/conquest/engine/Types";
import { lifeOf, plan, ticks, world } from "./LifeUtil";

/** Plant a free colony of the player's own at the nearest empty place. */
export function plantFree(g: ConquestGame, a: Life): number {
  const s = g.s;
  a.purse = Math.max(a.purse, 900);
  const site = settlementSites(s, g.w, a)[0];
  expect(
    g.lifeCommand(a.seat, {
      k: "society",
      act: "found",
      p: site.p,
      arg: 1,
      free: true,
    } as never),
  ).toBeNull();
  const me = s.chars[a.c];
  a.founding!.settlers = Object.values(s.chars)
    .filter(
      (c) =>
        c?.alive &&
        c.nation === me.nation &&
        c.home !== undefined &&
        c.id !== a.c,
    )
    .slice(0, 3)
    .map((c) => c.id);
  a.prov = site.p;
  a.travel = null;
  completeSettlement(g, a);
  a.events = [];
  return s.chars[a.c].nation;
}

export function twoColonies() {
  const g = world({
    start: 1700,
    seed: 7,
    plans: [{ seat: "s1", name: "Alden", plan: plan({ age: 30 }) }],
  });
  g.aiEnabled = false;
  const a = lifeOf(g);
  const first = plantFree(g, a);
  ticks(g, 30);
  a.events = [];
  const second = plantFree(g, a);
  return { g, s: g.s, a, first, second };
}

/** Plant a chartered settlement under the player's crown (they're its proprietor); its province. */
export function plantChartered(g: ConquestGame, a: Life): number {
  const s = g.s;
  a.purse = Math.max(a.purse, 900);
  const site = settlementSites(s, g.w, a)[0];
  expect(
    g.lifeCommand(a.seat, {
      k: "society",
      act: "found",
      p: site.p,
      arg: 1,
    } as never),
  ).toBeNull();
  const me = s.chars[a.c];
  a.founding!.settlers = Object.values(s.chars)
    .filter(
      (c) =>
        c?.alive &&
        c.nation === me.nation &&
        c.home !== undefined &&
        c.id !== a.c,
    )
    .slice(0, 3)
    .map((c) => c.id);
  a.founding!.charter = "granted";
  a.prov = site.p;
  a.travel = null;
  completeSettlement(g, a);
  a.events = [];
  return site.p;
}
