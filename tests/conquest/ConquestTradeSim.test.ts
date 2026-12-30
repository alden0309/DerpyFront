// Derpy Conquest (cq-trade): the trade's numbers, printed (not checked).
// Run with CQ_TRADE_SIM=1 (and CQ_TRADE_PART=ventures|charters|companies to
// run one part; CQ_TRADE_SEEDS=n for more seeds). Heavy: a few minutes.

import { writeFileSync } from "node:fs";
import { describe, test } from "vitest";
import type { BoatKind, StartYear } from "../../src/conquest/engine/Types";
import {
  companyRun,
  shipCharters,
  shipStanding,
  shipVentures,
  summary,
  table,
  type Trip,
} from "./sim/TradeSim";

const ON = !!process.env.CQ_TRADE_SIM;
const PART = process.env.CQ_TRADE_PART ?? "all";
const SEEDS = Number(process.env.CQ_TRADE_SEEDS ?? 4);
const START = Number(process.env.CQ_TRADE_START ?? 1700) as StartYear;
const OUT = process.env.CQ_TRADE_OUT;
const SINGLE = !!process.env.CQ_TRADE_SINGLE;

/** Real routes of the period, both ways round. */
export const ROUTES: [string, string][] = [
  ["Massachusetts Bay", "Barbados"],
  ["New Amsterdam", "Jamaica"],
  ["Jamestown", "Massachusetts Bay"],
  ["Charles Town", "Barbados"],
  ["Massachusetts Bay", "Avalon"],
  ["New Amsterdam", "Curaçao"],
  ["Quebec", "Martinique"],
  ["Havana", "Veracruz"],
  ["Charles Town", "Massachusetts Bay"],
  ["Jamaica", "Havana"],
];

const lines: string[] = [];
const say = (t: string) => {
  lines.push(t);
  console.log(t);
};

describe.skipIf(!ON)("the trade's numbers", { timeout: 3_600_000 }, () => {
  test("ventures of your own", () => {
    if (PART !== "all" && PART !== "ventures") return;
    const ALWAYS = !!process.env.CQ_TRADE_ALWAYS;
    for (const aboard of [true, false]) {
      const byRoute = new Map<string, Trip[]>();
      const byShip = new Map<string, Trip[]>();
      const ballast: Trip[] = [];
      for (const [a, b] of ROUTES)
        for (const kind of ["sloop", "schooner", "brig"] as BoatKind[])
          for (let seed = 1; seed <= SEEDS; seed++) {
            const trips = shipVentures({
              seed: seed * 11 + kind.length,
              start: START,
              a,
              b,
              kind,
              legs: 6,
              aboard,
              always: ALWAYS,
              single: SINGLE,
            });
            const cargo = trips.filter((t) => t.what !== "ballast");
            ballast.push(...trips.filter((t) => t.what === "ballast"));
            const k = `${a} – ${b}`;
            byRoute.set(k, [...(byRoute.get(k) ?? []), ...cargo]);
            byShip.set(kind, [...(byShip.get(kind) ?? []), ...cargo]);
            if (seed === 1 && kind === "sloop")
              for (const t of trips.slice(0, 4))
                say(
                  `    ${t.what} ${t.note}: cost ${t.cost} back ${t.back}${t.hull ? ` LOST ${t.hull}` : ""} (${t.days}d)`,
                );
          }
      say(
        table(
          `\n### Ventures of your own (${aboard ? "you aboard" : "sent from home, home in ballast"}), by route`,
          byRoute,
        ),
      );
      say(table(`\nBy ship`, byShip));
      const all = [...byRoute.values()].flat();
      const shown = [...all, ...ballast].filter((t) => t.shown !== undefined);
      say(
        `The panel showed a profit on ${Math.round((100 * shown.filter((t) => (t.shown ?? 0) > 0).length) / Math.max(1, shown.length))}% of legs (${shown.length}).`,
      );
      say(
        `Legs with a cargo: ${all.length}; in ballast (nothing showed a profit): ${ballast.length}; ballast legs' cost ${Math.round(ballast.reduce((m, t) => m + t.cost, 0))}.`,
      );
    }
  });

  test("a roving trader", () => {
    if (PART !== "all" && PART !== "ventures" && PART !== "rove") return;
    const ROVE = [
      "Massachusetts Bay",
      "New Amsterdam",
      "Jamestown",
      "Charles Town",
      "Barbados",
      "Jamaica",
      "Antigua",
      "Avalon",
      "Piscataqua",
      "Bermuda",
    ];
    const byShip = new Map<string, Trip[]>();
    const ballast: Trip[] = [];
    for (const kind of ["sloop", "schooner", "brig"] as BoatKind[])
      for (const a of ["Massachusetts Bay", "New Amsterdam", "Barbados"])
        for (let seed = 1; seed <= SEEDS; seed++) {
          const trips = shipVentures({
            seed: seed * 19 + kind.length,
            start: START,
            a,
            b: a === "Barbados" ? "Massachusetts Bay" : "Barbados",
            kind,
            legs: 8,
            aboard: true,
            rove: ROVE,
            single: SINGLE,
          });
          ballast.push(...trips.filter((t) => t.what === "ballast"));
          byShip.set(kind, [
            ...(byShip.get(kind) ?? []),
            ...trips.filter((t) => t.what !== "ballast"),
          ]);
          if (seed === 1 && a === "Massachusetts Bay")
            for (const t of trips)
              say(
                `    ${kind}: ${t.what} ${t.note}: cost ${t.cost} back ${t.back}${t.hull ? ` LOST ${t.hull}` : ""} (${t.days}d)`,
              );
        }
    say(
      table(
        `\n### A roving trader (you aboard, the best port each leg)`,
        byShip,
      ),
    );
    say(`In ballast: ${ballast.length} legs.`);
  });

  test("charters", () => {
    if (PART !== "all" && PART !== "charters") return;
    const byPort = new Map<string, Trip[]>();
    const nets: string[] = [];
    for (const port of [
      "Massachusetts Bay",
      "New Amsterdam",
      "Barbados",
      "Charles Town",
      "Jamaica",
      "Havana",
    ])
      for (const kind of ["sloop", "schooner", "brig"] as BoatKind[])
        for (let seed = 1; seed <= SEEDS; seed++) {
          const r = shipCharters({
            seed: seed * 13 + kind.length,
            start: START,
            port,
            kind,
            days: 365,
          });
          byPort.set(`${port} (${kind})`, [
            ...(byPort.get(`${port} (${kind})`) ?? []),
            ...r.trips,
          ]);
          nets.push(
            `${port} ${kind} seed ${seed}: ${r.trips.length} charters, a year's net ${r.net}`,
          );
        }
    say(
      table(
        `\n### Charters (freight, passengers, the packet, the grounds)`,
        byPort,
      ),
    );
    for (const n of nets) say(`    ${n}`);
  });

  test("standing work", () => {
    if (PART !== "all" && PART !== "standing") return;
    const by = new Map<string, Trip[]>();
    for (const use of ["trading", "fishing", "smuggling"] as const)
      for (const kind of ["sloop", "schooner", "brig"] as BoatKind[])
        for (const captain of [true, false]) {
          if (use === "fishing" && kind === "brig") continue;
          for (let seed = 1; seed <= SEEDS; seed++) {
            const k = `${use}, ${kind}, ${captain ? "a captain" : "her senior hand"}`;
            by.set(k, [
              ...(by.get(k) ?? []),
              ...shipStanding({
                seed: seed * 23 + kind.length,
                start: START,
                port: "Massachusetts Bay",
                kind,
                use,
                months: 12,
                captain,
              }),
            ]);
          }
        }
    say(
      table(
        `\n### Standing work at Boston, a month at a time (margin on the month's costs)`,
        by,
      ),
    );
  });

  test("trading companies", () => {
    if (PART !== "all" && PART !== "companies") return;
    const byPort = new Map<string, Trip[]>();
    for (const port of [
      "Jamestown",
      "Barbados",
      "Massachusetts Bay",
      "Quebec",
      "Charles Town",
      "New Amsterdam",
      "Jamaica",
      "Havana",
    ])
      for (let seed = 1; seed <= SEEDS; seed++) {
        const r = companyRun({
          seed: seed * 17,
          start: START,
          port,
          months: 24,
        });
        const k = `${port}: ${r.plan}`;
        byPort.set(k, [...(byPort.get(k) ?? []), ...r.trips]);
        const v = summary(r.trips);
        say(
          `    ${k} seed ${seed}: ${v.n} cargoes, months ${r.months.length}, sum of months ${Math.round(r.months.reduce((m, x) => m + x, 0))}`,
        );
      }
    say(table(`\n### Trading companies (the line the game suggests)`, byPort));
  });

  test("written out", () => {
    if (OUT) writeFileSync(OUT, lines.join("\n") + "\n", { flag: "a" });
  });
});
