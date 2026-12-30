// Derpy Conquest (cq-trade), SHIPPING: sea trade that pays when it's done
// sensibly. The islands want provisions and the north wants sugar; a port's
// market is deep and eases quickly; a shipload is dealt at half a
// stranger's cut and loaded at the landings; a venture can carry a mixed
// cargo, each lot in its own market; the coasting trade and the packet pay a
// captain's wages; a poor master loses ships; old saves still sail. The
// numbers behind these are the trade harness's (ConquestTradeSim.test.ts).

import { describe, expect, test } from "vitest";
import { BOAT_WORK, BOATS, CREW_WAGE } from "../../src/conquest/engine/Boats";
import { ConquestGame } from "../../src/conquest/engine/Game";
import {
  basePrice,
  cutFor,
  depthOf,
  easeDays,
  MARKET_EASE_DAYS,
  netNow,
  quoteCut,
  wantOf,
  WANTS,
} from "../../src/conquest/engine/Markets";
import {
  cargoLoads,
  charterOdds,
  ladingWords,
  masterHand,
  passageChances,
  shipFx,
  shiploadCut,
  ventureCharter,
  ventureCost,
  ventureLots,
  ventureSale,
} from "../../src/conquest/engine/Ships";
import {
  CHARTER,
  SHIP_ROLES,
  SHIPLOAD,
} from "../../src/conquest/engine/ShipsData";
import type { GameState } from "../../src/conquest/engine/Types";
import { map, prov } from "./LifeUtil";
import {
  merchantWorld,
  shipFor,
  shipVentures,
  step,
  takeCaptain,
} from "./sim/TradeSim";

const BOSTON = prov("Massachusetts Bay");
const BARBADOS = prov("Barbados");
const JAMESTOWN = prov("Jamestown");

describe("shipping that pays", { timeout: 120_000 }, () => {
  test("the islands want provisions, the north wants sugar, and a staple is cheapest at home", () => {
    const { g } = merchantWorld(5, 1700, "Massachusetts Bay");
    const s = g.s;
    const w = g.w;
    expect(wantOf(w, BARBADOS, "fish")).toBe(WANTS.tropics.food);
    expect(wantOf(w, BARBADOS, "grain")).toBe(WANTS.tropics.food);
    expect(wantOf(w, BARBADOS, "timber")).toBe(WANTS.tropics.timber);
    expect(wantOf(w, BOSTON, "sugar")).toBe(WANTS.north.sugar);
    expect(wantOf(w, BARBADOS, "sugar")).toBe(1);
    expect(wantOf(w, BOSTON, "fish")).toBe(1);
    // Fish is Boston's staple and the islands' want; sugar the other way.
    expect(basePrice(s, w, BARBADOS, "fish")).toBeGreaterThan(
      basePrice(s, w, BOSTON, "fish") * 1.3,
    );
    expect(basePrice(s, w, BOSTON, "sugar")).toBeGreaterThan(
      basePrice(s, w, BARBADOS, "sugar") * 1.25,
    );
    expect(wantOf(w, prov("Charles Town"), "fish")).toBe(WANTS.south.fish);
    // A province's own staple is never "wanted" there.
    expect(w.raw[BARBADOS]).toBe("sugar");
  });

  test("a port's market takes a cargo more easily, and its gluts ease quicker", () => {
    const { g } = merchantWorld(5, 1700, "Massachusetts Bay");
    const s: GameState = g.s;
    const pr = s.provinces[JAMESTOWN];
    const was = pr.b.port ?? 0;
    expect(was).toBeGreaterThan(0);
    const port = depthOf(s, g.w, JAMESTOWN, "tools");
    pr.b.port = 0;
    const inland = depthOf(s, g.w, JAMESTOWN, "tools");
    const slow = easeDays(s, JAMESTOWN);
    pr.b.port = was;
    expect(port / inland).toBeCloseTo(1 + 2 * Math.min(2, was), 5);
    expect(slow).toBe(MARKET_EASE_DAYS);
    expect(easeDays(s, JAMESTOWN)).toBeLessThan(MARKET_EASE_DAYS);
    expect(easeDays(s, BOSTON)).toBeLessThan(easeDays(s, JAMESTOWN));
    // The same glut is gone sooner at a port.
    const m = { net: { tools: 30 }, d: s.day };
    expect(netNow(m, "tools", s.day + 60, easeDays(s, BOSTON))).toBeLessThan(
      netNow(m, "tools", s.day + 60),
    );
  });

  test("a shipload is dealt at a share of a stranger's cut, and bought at the landings where it's made", () => {
    const { g, life } = merchantWorld(5, 1700, "Massachusetts Bay");
    const s = g.s;
    expect(shiploadCut(s, life)).toBeCloseTo(
      Math.max(SHIPLOAD.least, cutFor(s, life) * SHIPLOAD.cutShare),
      6,
    );
    const b = shipFor(g, life, "sloop");
    const c = ventureCharter(s, g.w, b, "fish", BARBADOS, 20)!;
    expect(c).toBeTruthy();
    const counter = quoteCut(s, g.w, BOSTON, "fish", 20, cutFor(s, life)).total;
    const landing = quoteCut(
      s,
      g.w,
      BOSTON,
      "fish",
      20,
      shiploadCut(s, life),
    ).total;
    expect(ventureCost(s, g.w, life, c)).toBeCloseTo(
      landing * SHIPLOAD.landing,
      1,
    );
    expect(ventureCost(s, g.w, life, c)).toBeLessThan(counter * 0.85);
    // Fish for the islands shows a profit before her passage.
    expect(ventureSale(s, g.w, life, c)).toBeGreaterThan(
      ventureCost(s, g.w, life, c) * 1.2,
    );
  });

  test("a mixed cargo: each good bought in its own market, and all sold on arrival", () => {
    const { g, life } = merchantWorld(9, 1700, "Massachusetts Bay");
    const s = g.s;
    const b = shipFor(g, life, "sloop");
    takeCaptain(g, life, b);
    const more = [
      { good: "timber", loads: 10 },
      { good: "grain", loads: 10 },
    ];
    const c = ventureCharter(s, g.w, b, "fish", BARBADOS, 20, more)!;
    expect(ventureLots(c).map((x) => x.good)).toEqual([
      "fish",
      "timber",
      "grain",
    ]);
    expect(cargoLoads(c)).toBe(40);
    expect(ladingWords(map, c)).toMatch(
      /20 loads of fish, 10 of timber and 10 of grain of your own, to sell at Barbados/,
    );
    // No more than her hold, no good twice, no more than three goods.
    const over = ventureCharter(s, g.w, b, "fish", BARBADOS, 30, [
      { good: "timber", loads: 30 },
    ])!;
    expect(cargoLoads(over)).toBe(BOATS.sloop.loads);
    expect(
      ventureCharter(s, g.w, b, "fish", BARBADOS, 10, [
        { good: "fish", loads: 5 },
      ]),
    ).toBeUndefined();
    const odds = charterOdds(s, g.w, life, b, c);
    expect(odds.costNow).toBeCloseTo(ventureCost(s, g.w, life, c), 1);
    const purse = life.purse;
    const err = g.lifeCommand("s1", {
      k: "ship",
      act: "venture",
      id: b.id,
      key: "fish",
      to: BARBADOS,
      pay: 20,
      more,
      arg: 0,
    });
    expect(err).toBeNull();
    // Each good's market at Boston moved by its own loads.
    const m = s.markets![BOSTON]!;
    expect(m.net.fish).toBeLessThan(-19);
    expect(m.net.timber).toBeLessThan(-9);
    expect(m.net.grain).toBeLessThan(-9);
    expect(life.purse).toBeLessThan(purse);
    for (let i = 0; i < 90 && (b.way || b.charter); i++) step(g, life);
    expect(life.boats).toContain(b); // (on this seed she comes in)
    const sold = life.journal.find((j) =>
      /sold her 20 loads of fish/.test(j.text),
    );
    expect(sold?.text).toMatch(/10 of timber and 10 of grain at Barbados/);
    const there = s.markets![BARBADOS]!;
    expect(there.net.fish).toBeGreaterThan(15);
    expect(there.net.timber).toBeGreaterThan(7);
  });

  test("the coasting trade and the packet pay her keep, her crew and a captain", () => {
    const captain = SHIP_ROLES.find((r) => r.key === "captain")!;
    const fair = 0.7 + Math.min(20, captain.need) * 0.04; // a captain just fit for it
    for (const kind of ["sloop", "schooner", "brig"] as const) {
      const def = BOATS[kind];
      const keep = def.upkeep + def.crew * CREW_WAGE + captain.pay;
      const wear = (2 * def.price) / 250;
      expect(BOAT_WORK.trading.base[kind] * fair, kind).toBeGreaterThan(
        keep + wear,
      );
      expect(BOAT_WORK.smuggling.base[kind]).toBeGreaterThan(
        BOAT_WORK.trading.base[kind],
      );
      expect(CHARTER.packet.pay[kind], kind).toBeGreaterThan(keep);
    }
  });

  test("a poor master loses ships and days; a good one saves them", () => {
    expect(masterHand(3)).toBeGreaterThan(1);
    expect(masterHand(8)).toBe(1);
    expect(masterHand(16)).toBeLessThan(1);
    expect(masterHand(0)).toBeLessThanOrEqual(1.3);
    expect(masterHand(20)).toBeGreaterThanOrEqual(0.6);
    const { g, life } = merchantWorld(11, 1700, "Massachusetts Bay");
    const s = g.s;
    const b = shipFor(g, life, "schooner");
    // Her owner gone home inland: nobody of hers commands her but her senior hand.
    life.prov = prov("New Amsterdam");
    const poor = passageChances(s, life, b, 3000);
    expect(shipFx(s, life, b).master.kind).toBe("hand");
    life.prov = BOSTON;
    const fit = takeCaptain(g, life, b);
    if (fit >= 10) {
      const good = passageChances(s, life, b, 3000);
      expect(good.lost).toBeLessThan(poor.lost);
      expect(good.late).toBeLessThan(poor.late);
    }
  });

  test("a sensible voyage pays: a sloop to Barbados with salt fish, home with sugar", () => {
    const trips = shipVentures({
      seed: 5,
      start: 1700,
      a: "Massachusetts Bay",
      b: "Barbados",
      kind: "sloop",
      legs: 2,
      aboard: true,
    });
    expect(trips.length).toBe(2);
    for (const t of trips) {
      expect(t.what).not.toBe("ballast");
      expect(t.back, `${t.what} ${t.note}`).toBeGreaterThan(t.cost);
    }
  });

  test("an older save's venture at sea comes in and sells", () => {
    const { g, life } = merchantWorld(13, 1700, "Massachusetts Bay");
    const b = shipFor(g, life, "sloop");
    takeCaptain(g, life, b);
    expect(
      g.lifeCommand("s1", {
        k: "ship",
        act: "venture",
        id: b.id,
        key: "fish",
        to: BARBADOS,
        pay: 30,
        arg: 0,
      }),
    ).toBeNull();
    const old = JSON.parse(JSON.stringify(g.s)) as GameState;
    const ship = old.lives[0].boats!.find((x) => x.id === b.id)!;
    expect(ship.charter?.c.more).toBeUndefined();
    const g2 = new ConquestGame(map, old);
    const l2 = g2.s.lives[0];
    const b2 = l2.boats!.find((x) => x.id === b.id)!;
    for (let i = 0; i < 90 && (b2.way || b2.charter); i++) step(g2, l2);
    expect(l2.boats).toContain(b2); // (on this seed she comes in)
    expect(
      l2.journal.some((j) =>
        /sold her 30 loads of fish at Barbados/.test(j.text),
      ),
    ).toBe(true);
  });
});
