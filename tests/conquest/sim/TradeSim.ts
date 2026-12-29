// Derpy Conquest (cq-trade): a harness for what the sea and the trade pay.
//
// It plays the voyages a sensible player picks, through the game's own
// commands and its own ticking world, and writes down each one's money:
//
// - shipVentures: a ship of your own on a real route of the period (Boston
//   and Barbados, New York and Jamaica, Virginia and Boston...), a captain
//   taken on from the quay, and each leg a cargo of your own: the good and
//   the loads that the venture panel shows paying best at today's prices
//   (or in ballast, when nothing shows a profit).
// - shipCharters: a ship working the quay's charters, taking the one that
//   pays best over her running costs, a year at a time.
// - companies: a trading company on the line the game suggests at a port.
//
// What a voyage cost is its cargo, her running costs pro rata (keep, crew,
// her company's pay) and her wear at the yard's price; what it brought back
// is the sale (or the charter's pay). A ship lost costs her worth too.
//
// Nothing here is a test by itself: ConquestTradeSim.test.ts prints the
// tables (CQ_TRADE_SIM=1), and ConquestShipping.test.ts checks a few.

import {
  BOATS,
  boatyard,
  CREW_WAGE,
  sellPrice,
} from "../../../src/conquest/engine/Boats";
import { defaultPlan } from "../../../src/conquest/engine/Company";
import type { ConquestGame } from "../../../src/conquest/engine/Game";
import {
  askingPay,
  fitFor,
  prospectOf,
  roleOf,
} from "../../../src/conquest/engine/Hiring";
import { soldHere } from "../../../src/conquest/engine/Markets";
import { partners } from "../../../src/conquest/engine/PartnersCore";
import {
  charterCheck,
  charterOdds,
  chartersAt,
  hiresAboard,
  hostOfBoat,
  seekerChar,
  seekersAt,
  townSeamen,
  ventureCharter,
  ventureCost,
  ventureSale,
} from "../../../src/conquest/engine/Ships";
import { SHIP_LADDER } from "../../../src/conquest/engine/ShipsData";
import type {
  Boat,
  BoatKind,
  Firm,
  Good,
  Life,
  LifeCommand,
  StartYear,
} from "../../../src/conquest/engine/Types";
import { GOODS } from "../../../src/conquest/engine/Types";
import { lifeOf, map, plan, prov, world } from "../LifeUtil";

const r1 = (v: number) => Math.round(v * 10) / 10;

/** One voyage (or charter, or cargo): what it laid out and what came back. */
export interface Trip {
  what: string;
  /** The route or port it's reckoned under. */
  route: string;
  ship?: BoatKind;
  /** Laid out: cargo, running costs, wear. */
  cost: number;
  /** Came back: the sale, the pay (0 if lost). */
  back: number;
  /** A ship lost: her worth, on top. */
  hull?: number;
  days: number;
  note?: string;
  /** What the panel showed it would make before she sailed (a venture). */
  shown?: number;
}

export const profit = (t: Trip) => t.back - t.cost - (t.hull ?? 0);
export const margin = (t: Trip) => profit(t) / Math.max(1, t.cost);

// ---------------------------------------------------------------- a world to trade in

export function merchantWorld(
  seed: number,
  start: StartYear,
  home: string,
  trade = 4,
): { g: ConquestGame; life: Life } {
  const g = world({
    start,
    seed,
    plans: [
      {
        seat: "s1",
        name: "A",
        plan: plan({
          home: prov("Massachusetts Bay"),
          background: "clerk",
          age: 30,
        }),
      },
    ],
  });
  const life = lifeOf(g);
  // An English merchant of Boston, gone to wherever the route begins.
  life.prov = prov(home);
  life.purse = 50_000;
  life.skills.trade = trade;
  return { g, life };
}

function cmd(g: ConquestGame, c: LifeCommand): string | null {
  return g.lifeCommand("s1", c);
}

/** A day on: any scene answered with its first choice. */
export function step(g: ConquestGame, life: Life): void {
  g.tick();
  for (const e of [...life.events])
    g.lifeCommand(life.seat, { k: "event", id: e.id, choice: 0 });
  // Rich enough never to be short (this measures the trade, not the purse).
  if (life.purse < 20_000) life.purse += 20_000;
}

/** A ship of hers at the owner's port: bought at the yard, or (no yard for her kind) found. */
export function shipFor(g: ConquestGame, life: Life, kind: BoatKind): Boat {
  const s = g.s;
  const before = (life.boats ?? []).length;
  if (boatyard(s, g.w, life.prov).includes(kind))
    cmd(g, { k: "boat", act: "buy", kind, arg: -1 });
  if ((life.boats ?? []).length === before) {
    (life.boats ??= []).push({
      id: g.nextId(),
      kind,
      name: "Test",
      prov: life.prov,
      condition: 100,
      crew: 0,
      morale: 70,
      use: "idle",
      bought: s.day,
    });
  }
  const b = life.boats![life.boats!.length - 1];
  cmd(g, { k: "boat", act: "crew", id: b.id, arg: BOATS[kind].crew });
  return b;
}

/**
 * Her captain: the fittest man on the quay or in the town who'll sign at his
 * asking (at least the going rate). Returns his seamanship, or -1 (none).
 */
export function takeCaptain(g: ConquestGame, life: Life, b: Boat): number {
  const s = g.s;
  const role = roleOf(SHIP_LADDER, "captain")!;
  const host = hostOfBoat(s, life, b);
  type Pick = { fit: number; pay: number; slot?: number; c?: number };
  const picks: Pick[] = [];
  for (const k of seekersAt(s, g.w, b.prov)) {
    const p = prospectOf(s, life, seekerChar(s, b.prov, k), SHIP_LADDER);
    picks.push({
      fit: fitFor(p, role),
      pay: Math.max(role.pay, askingPay(p, role)),
      slot: k.slot,
    });
  }
  for (const c of townSeamen(s, b.prov)) {
    const p = prospectOf(s, life, c, SHIP_LADDER);
    picks.push({
      fit: fitFor(p, role),
      pay: Math.max(role.pay, askingPay(p, role)),
      c: c.id,
    });
  }
  picks.sort((a, z) => z.fit - a.fit);
  void host;
  for (const p of picks) {
    if (p.fit < role.need) break;
    const err = cmd(g, {
      k: "ship",
      act: "hire",
      id: b.id,
      role: "captain",
      pay: p.pay,
      ...(p.c !== undefined ? { c: p.c } : { arg: p.slot }),
    });
    if (!err) {
      const h = hiresAboard(b).find((x) => x.role === "captain")!;
      return h ? Math.round(p.fit) : -1;
    }
  }
  return -1;
}

/** Her running costs a day: keep, the hands by the head, her company's pay. */
export function runningDay(b: Boat): number {
  const def = BOATS[b.kind];
  return (
    (def.upkeep +
      b.crew * CREW_WAGE +
      hiresAboard(b).reduce((m, h) => m + h.pay, 0)) /
    30.4
  );
}

/** Her wear at the yard's price (Boats.ts's repairCost: a point of soundness at her price / 250). */
function wearCost(b: Boat, from: number, to: number): number {
  return (Math.max(0, from - to) * BOATS[b.kind].price) / 250;
}

/** The money of her charters (bought cargo and its sale, a charter's pay) in the books, so far. */
class Books {
  private from: number;
  private v: number;
  total = 0;
  constructor(
    private life: Life,
    private key: string,
  ) {
    this.from = life.books?.from ?? -1;
    this.v = this.sum(life.books?.lines);
  }
  private sum(lines?: { k: string; v: number }[]): number {
    return (lines ?? [])
      .filter((l) => l.k === this.key)
      .reduce((m, l) => m + l.v, 0);
  }
  /** After a tick: what moved under her key. */
  read(): number {
    const l = this.life;
    const now = l.books?.from ?? -1;
    let d: number;
    if (now !== this.from) {
      const closed = l.statements?.[l.statements.length - 1];
      d = this.sum(closed?.lines) - this.v + this.sum(l.books?.lines);
    } else d = this.sum(l.books?.lines) - this.v;
    this.from = now;
    this.v = this.sum(l.books?.lines);
    this.total += d;
    return d;
  }
}

// ---------------------------------------------------------------- a venture of your own

export interface VenturePick {
  good: Good;
  loads: number;
  cost: number;
  sale: number;
}

/** What the venture panel shows paying best from where she lies to `to` (loads by fives). */
export function bestVenture(
  g: ConquestGame,
  life: Life,
  b: Boat,
  to: number,
): VenturePick | null {
  const s = g.s;
  let best: VenturePick | null = null;
  for (const good of GOODS) {
    if (!soldHere(s, g.w, b.prov, good)) continue;
    for (let n = 5; n <= BOATS[b.kind].loads; n += 5) {
      const c = ventureCharter(s, g.w, b, good, to, n);
      if (!c) continue;
      const cost = ventureCost(s, g.w, life, c);
      const sale = ventureSale(s, g.w, life, c);
      if (!best || sale - cost > best.sale - best.cost)
        best = { good, loads: n, cost, sale };
    }
  }
  return best;
}

export interface RouteOpts {
  seed: number;
  start: StartYear;
  a: string;
  b: string;
  kind: BoatKind;
  legs: number;
  /** The owner sails in her (and can venture at both ends), or stays at home and sends her. */
  aboard: boolean;
  trade?: number;
  /** Days in port between legs (selling, lading, a crew ashore). */
  port?: number;
  /** Load the best the panel shows even when it shows a loss (else sail in ballast). */
  always?: boolean;
}

/** A ship on a route: a cargo of your own each way when one shows a profit, in ballast when none does. */
export function shipVentures(o: RouteOpts): Trip[] {
  const { g, life } = merchantWorld(o.seed, o.start, o.a, o.trade ?? 4);
  const b = shipFor(g, life, o.kind);
  const cap = takeCaptain(g, life, b);
  const ends = [prov(o.a), prov(o.b)];
  const trips: Trip[] = [];
  const route = `${o.a} – ${o.b}`;
  for (let leg = 0; leg < o.legs; leg++) {
    for (let i = 0; i < (o.port ?? 3); i++) step(g, life);
    if (!life.boats?.includes(b)) break;
    const to = ends[(leg + 1) % 2];
    const from = b.prov;
    const here = !life.travel && life.prov === b.prov;
    // Away from her (staying home), she can only come home in ballast.
    const pick = here || o.aboard ? bestVenture(g, life, b, to) : null;
    const books = new Books(life, `bc:${b.id}`);
    const cond = b.condition;
    const worth = sellPrice(b);
    const day0 = g.s.day;
    let err: string | null;
    let what: string;
    if (pick && (pick.sale > pick.cost || o.always)) {
      what = `${pick.loads} ${pick.good}`;
      err = cmd(g, {
        k: "ship",
        act: "venture",
        id: b.id,
        key: pick.good,
        to,
        pay: pick.loads,
        arg: o.aboard ? 1 : 0,
      });
    } else {
      what = "ballast";
      err = o.aboard
        ? cmd(g, { k: "sail", boat: b.id, to })
        : cmd(g, { k: "ship", act: "send", id: b.id, to });
    }
    if (err) {
      trips.push({
        what: `failed: ${err}`,
        route,
        ship: o.kind,
        cost: 0,
        back: 0,
        days: 0,
      });
      break;
    }
    const run = runningDay(b);
    books.read();
    const laid = -books.total;
    let n = 0;
    while (n++ < 150) {
      step(g, life);
      books.read();
      if (!life.boats?.includes(b)) break;
      if (!b.way && !b.charter && b.prov === to && !(o.aboard && life.travel))
        break;
    }
    const lost = !life.boats?.includes(b);
    const days = g.s.day - day0 + (o.port ?? 3);
    const sale = books.total + laid;
    const cost =
      laid + run * days + (lost ? 0 : wearCost(b, cond, b.condition));
    trips.push({
      what,
      route,
      ship: o.kind,
      cost: r1(cost),
      back: r1(Math.max(0, sale)),
      ...(lost ? { hull: worth } : {}),
      days,
      ...(pick ? { shown: r1(pick.sale - pick.cost) } : {}),
      note: `${map.provinces[from].name}→${map.provinces[to].name}${cap >= 0 ? `, captain ${cap}` : ", no captain"}${pick ? `, shown ${r1(pick.sale - pick.cost)} on ${r1(pick.cost)}` : ""}`,
    });
    if (lost) break;
    // She's repaired at the yard when she's worn (paid above, as wear).
    if (b.condition < 70) b.condition = 100;
  }
  return trips;
}

// ---------------------------------------------------------------- the quay's charters

export interface CharterOpts {
  seed: number;
  start: StartYear;
  port: string;
  kind: BoatKind;
  days: number;
}

/** A ship working the charters: each time she's free, the one that pays best over her costs. */
export function shipCharters(o: CharterOpts): {
  trips: Trip[];
  net: number;
  days: number;
} {
  const { g, life } = merchantWorld(o.seed, o.start, o.port);
  const b = shipFor(g, life, o.kind);
  takeCaptain(g, life, b);
  const trips: Trip[] = [];
  const books = new Books(life, `bc:${b.id}`);
  const start = g.s.day;
  let idle = 0;
  let cur: { day: number; cond: number; what: string; from: number } | null =
    null;
  let netRun = 0;
  while (g.s.day - start < o.days) {
    if (!life.boats?.includes(b)) break;
    netRun += runningDay(b);
    if (!b.charter && !b.way && !cur) {
      const s = g.s;
      const run = runningDay(b);
      let best: { key: string; gain: number; what: string } | null = null;
      for (const c of chartersAt(s, g.w, b.prov)) {
        if (c.kind === "venture" || c.kind === "smuggling") continue;
        if (!charterCheck(s, g.w, life, b, c, false).ok) continue;
        const v = charterOdds(s, g.w, life, b, c);
        const days =
          c.kind === "packet" || c.kind === "fishing" || c.kind === "whaling"
            ? (c.months ?? 3) * 30
            : (v.days?.[0] ?? 10) + 2;
        const gain =
          v.per === "month" ? (v.net * days) / 30 : v.expected - run * days;
        if (gain > 0 && (!best || gain > best.gain))
          best = {
            key: c.key,
            gain,
            what: `${c.kind} to ${map.provinces[c.to].name}`,
          };
      }
      if (
        best &&
        !cmd(g, { k: "ship", act: "charter", id: b.id, key: best.key, arg: 0 })
      ) {
        books.read();
        books.total = 0;
        cur = {
          day: g.s.day,
          cond: b.condition,
          what: best.what,
          from: b.prov,
        };
        idle = 0;
      } else if (++idle > 20) {
        // Nothing here worth her while: to the great port.
        const home = prov(o.port);
        if (b.prov !== home)
          cmd(g, { k: "ship", act: "send", id: b.id, to: home });
        idle = 0;
      }
    }
    step(g, life);
    books.read();
    if (cur && !b.charter && !b.way) {
      const days = g.s.day - cur.day;
      trips.push({
        what: cur.what,
        route: o.port,
        ship: o.kind,
        cost: r1(runningDay(b) * days + wearCost(b, cur.cond, b.condition)),
        back: r1(books.total),
        days,
        note: map.provinces[cur.from].name,
      });
      cur = null;
      if (b.condition < 70) b.condition = 100;
    }
  }
  const net = trips.reduce((m, t) => m + t.back, 0) - netRun;
  return { trips, net: r1(net), days: g.s.day - start };
}

// ---------------------------------------------------------------- a trading company

export interface CompanyOpts {
  seed: number;
  start: StartYear;
  port: string;
  months: number;
}

/** A company on the line the game suggests at a port: each cargo's money, and its months. */
export function companyRun(o: CompanyOpts): {
  trips: Trip[];
  months: number[];
  plan: string;
} {
  const { g, life } = merchantWorld(o.seed, o.start, o.port, 4);
  const p = prov(o.port);
  const plan = defaultPlan(g.s, g.w, p);
  if (!plan) return { trips: [], months: [], plan: "none" };
  const err = cmd(g, { k: "business", act: "company", plan, cap: 400 });
  const f = partners(g).firms.find((x: Firm) => x.co);
  if (err || !f) return { trips: [], months: [], plan: `failed: ${err}` };
  const trips: Trip[] = [];
  const legs = () => f.co!.legs ?? { out: { sale: 0 }, back: { sale: 0 } };
  let sold = legs().out.sale + legs().back.sale;
  let at = new Map(f.co!.voyages.map((v) => [v.id, v]));
  const books0 = f.books.length;
  for (let d = 0; d < o.months * 30.4; d++) {
    step(g, life);
    if (f.status !== "trading") break;
    const now = legs().out.sale + legs().back.sale;
    const there = new Set(f.co!.voyages.map((v) => v.id));
    const gone = [...at.values()].filter((v) => !there.has(v.id));
    for (const v of gone)
      trips.push({
        what: `${v.loads} ${v.item}${v.leg === "back" ? " (home)" : ""}`,
        route: `${o.port}→${v.to >= 0 ? map.provinces[v.to].name : "Europe"}`,
        cost: v.cost,
        back: r1((now - sold) / gone.length),
        days: v.due - v.sailed,
      });
    sold = now;
    at = new Map(f.co!.voyages.map((v) => [v.id, v]));
  }
  const months = f.books.slice(books0).map((x) => x.profit);
  const to = plan.to >= 0 ? map.provinces[plan.to].name : "Europe";
  return {
    trips,
    months,
    plan: `${plan.loads} ${plan.item} to ${to} every ${plan.every}${plan.back ? `, home with ${plan.back}` : ""}`,
  };
}

// ---------------------------------------------------------------- the tables

/** A distribution in a line: how many, the share that paid, the median and quartile margins. */
export function summary(trips: Trip[]): {
  n: number;
  paid: number;
  median: number;
  q1: number;
  q3: number;
  mean: number;
  lost: number;
} {
  const ms = trips.map(margin).sort((a, z) => a - z);
  const q = (f: number) =>
    ms.length ? ms[Math.min(ms.length - 1, Math.floor(f * ms.length))] : 0;
  const out = trips.reduce((m, t) => m + t.cost, 0);
  const got = trips.reduce((m, t) => m + profit(t), 0);
  return {
    n: trips.length,
    paid: trips.length
      ? trips.filter((t) => profit(t) > 0).length / trips.length
      : 0,
    median: q(0.5),
    q1: q(0.25),
    q3: q(0.75),
    mean: out ? got / out : 0,
    lost: trips.filter((t) => t.hull).length,
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function table(title: string, groups: Map<string, Trip[]>): string {
  const rows = [
    `${title}`,
    `| route | n | profitable | median margin | middle half | pooled margin | ships lost |`,
    `|---|---|---|---|---|---|---|`,
  ];
  const all: Trip[] = [];
  for (const [k, ts] of groups) {
    all.push(...ts);
    const v = summary(ts);
    rows.push(
      `| ${k} | ${v.n} | ${pct(v.paid)} | ${pct(v.median)} | ${pct(v.q1)} to ${pct(v.q3)} | ${pct(v.mean)} | ${v.lost} |`,
    );
  }
  const v = summary(all);
  rows.push(
    `| **all** | ${v.n} | ${pct(v.paid)} | ${pct(v.median)} | ${pct(v.q1)} to ${pct(v.q3)} | ${pct(v.mean)} | ${v.lost} |`,
  );
  return rows.join("\n");
}
