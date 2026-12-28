// Derpy Conquest (cq-trade), COFFERS: a clerk trading again sets out each time
// topped back up to the stake you set, from your purse; what comes back over
// it is yours; a short purse sends them out with what there is (and a note);
// the stake shows on the trader and can be changed while they're away; and a
// trip from an older save (no stake set) carries on with the stake it had.

import { describe, expect, test } from "vitest";
import {
  FOLLOWER_KINDS,
  followerDoing,
  followerSkill,
  peopleDaily,
  TRADE_LUCK,
  tradeAtWar,
  tradeShift,
} from "../../src/conquest/engine/Followers";
import { ConquestGame } from "../../src/conquest/engine/Game";
import { affairsOf } from "../../src/conquest/engine/Ledger";
import type {
  Follower,
  GameState,
  Life,
} from "../../src/conquest/engine/Types";
import { lifeOf, map, plan, prov, world } from "./LifeUtil";

const NORTH = prov("Massachusetts Bay");

function merchant(seed = 5, purse = 900): { g: ConquestGame; life: Life } {
  const g = world({
    start: 1700,
    seed,
    plans: [
      {
        seat: "s1",
        name: "A",
        plan: plan({ home: NORTH, background: "clerk" }),
      },
    ],
  });
  g.aiEnabled = false;
  const life = lifeOf(g);
  life.purse = purse;
  return { g, life };
}

function clerk(g: ConquestGame, life: Life): Follower {
  const c = (g.s.locals[life.prov] ?? [])
    .map((id) => g.s.chars[id])
    .filter((x) => x?.alive && !x.abroad && g.s.day - x.born > 25 * 365)[0];
  expect(c).toBeTruthy();
  const f: Follower = {
    id: g.nextId(),
    c: c.id,
    kind: "clerk",
    rank: 0,
    wage: FOLLOWER_KINDS.clerk.wage[0],
    share: 0,
    loyalty: 100,
    joined: g.s.day,
    task: null,
  };
  (life.people ??= []).push(f);
  return f;
}

/** Make the clerk's next trip come home as this row of the luck table. */
function rig(g: ConquestGame, f: Follower, row: number): () => void {
  const shift = tradeShift(followerSkill(g.s, f), tradeAtWar(g.s, f));
  let at = 0;
  for (let i = 0; i < row; i++) at += TRADE_LUCK[i].p;
  const want = at + TRADE_LUCK[row].p / 2 - shift;
  const real = g.rng.next.bind(g.rng);
  let first = true;
  g.rng.next = () => {
    if (first) {
      first = false;
      return want;
    }
    return real();
  };
  return () => {
    g.rng.next = real;
  };
}

/** Bring the trip home today, its luck rigged to one row. */
function homeAs(g: ConquestGame, life: Life, f: Follower, row: number): void {
  f.task!.back = g.s.day;
  const undo = rig(g, f, row);
  peopleDaily(g, life);
  undo();
}

const POOR = TRADE_LUCK.findIndex((l) => l.x > 0 && l.x < 1);
const LOST = TRADE_LUCK.findIndex((l) => l.x === 0);
const RICH = TRADE_LUCK.length - 1;

describe("a trader's coffers", { timeout: 60_000 }, () => {
  test("after a loss they set out again with the full stake, from your purse", () => {
    const { g, life } = merchant(5, 500);
    const f = clerk(g, life);
    expect(
      g.lifeCommand("s1", {
        k: "people",
        act: "trade-again",
        id: f.id,
        arg: 100,
      }),
    ).toBeNull();
    expect(life.purse).toBe(400);
    expect(f.task!.target).toBe(100);
    homeAs(g, life, f, POOR);
    // 85 came back; 15 more from your purse makes the 100 again.
    const back = 100 * TRADE_LUCK[POOR].x;
    expect(f.task?.kind).toBe("trade");
    expect(f.task!.stake).toBe(100);
    expect(f.task!.target).toBe(100);
    expect(life.purse).toBeCloseTo(400 + back - 100, 6);
    // Five poor trips running: still 100 each time.
    for (let i = 0; i < 5; i++) {
      homeAs(g, life, f, POOR);
      expect(f.task!.stake).toBe(100);
    }
    // Even after everything's lost, the next trip has its 100.
    homeAs(g, life, f, LOST);
    expect(f.task!.stake).toBe(100);
  });

  test("gains over the stake are yours", () => {
    const { g, life } = merchant(6, 300);
    const f = clerk(g, life);
    g.lifeCommand("s1", { k: "people", act: "trade-again", id: f.id, arg: 50 });
    const before = life.purse;
    homeAs(g, life, f, RICH);
    const back = Math.round(50 * TRADE_LUCK[RICH].x * 10) / 10;
    expect(f.task!.stake).toBe(50);
    expect(life.purse).toBeCloseTo(before + back - 50, 6);
    expect(back).toBeGreaterThan(50);
  });

  test("a short purse: they take what there is, and you hear of it", () => {
    const { g, life } = merchant(7, 100);
    const f = clerk(g, life);
    g.lifeCommand("s1", {
      k: "people",
      act: "trade-again",
      id: f.id,
      arg: 100,
    });
    expect(life.purse).toBe(0);
    homeAs(g, life, f, POOR);
    const back = Math.floor(100 * TRADE_LUCK[POOR].x);
    expect(f.task!.stake).toBe(back);
    expect(f.task!.target).toBe(100);
    expect(life.purse).toBeLessThan(1);
    expect(life.purse).toBeGreaterThanOrEqual(0);
    expect(
      life.journal.some((j) => /short of the 100 you set/.test(j.text)),
    ).toBe(true);
    // With money in the purse again, the next trip is back to 100.
    life.purse = 500;
    homeAs(g, life, f, POOR);
    expect(f.task!.stake).toBe(100);
    // Everything lost and nothing in the purse: they wait for you.
    life.purse = 0;
    homeAs(g, life, f, LOST);
    expect(f.task).toBeNull();
    expect(
      life.journal.some((j) =>
        /waits for a new stake before going out again/.test(j.text),
      ),
    ).toBe(true);
  });

  test("the stake shows on the trader and can be changed while they're out", () => {
    const { g, life } = merchant(8, 900);
    const f = clerk(g, life);
    g.lifeCommand("s1", { k: "people", act: "trade-again", id: f.id, arg: 25 });
    expect(followerDoing(g, f, g.s.day)).toMatch(/with 25 each trip/);
    const trader = affairsOf(g.s, g.w, life).find((x) => x.id === `f:${f.id}`)!;
    expect(trader.what).toMatch(/going again with 25/);
    expect(
      g.lifeCommand("s1", { k: "people", act: "stake", id: f.id, arg: 100 }),
    ).toBeNull();
    expect(f.task!.target).toBe(100);
    expect(f.task!.stake).toBe(25); // this trip's money is already out
    expect(followerDoing(g, f, g.s.day)).toMatch(/with 100 each trip/);
    homeAs(g, life, f, POOR);
    expect(f.task!.stake).toBe(100);
    // No stake under 10, and none for a clerk not trading again.
    expect(
      g.lifeCommand("s1", { k: "people", act: "stake", id: f.id, arg: 5 }),
    ).toMatch(/10 coins/);
    g.lifeCommand("s1", { k: "people", act: "recall", id: f.id });
    expect(
      g.lifeCommand("s1", { k: "people", act: "stake", id: f.id, arg: 50 }),
    ).toMatch(/not trading again/);
    // A one-off trip doesn't go again.
    homeAs(g, life, f, POOR);
    expect(f.task).toBeNull();
  });

  test("an older save's trip (no stake set) carries on with the stake it had", () => {
    const { g, life } = merchant(9, 400);
    const f = clerk(g, life);
    g.lifeCommand("s1", { k: "people", act: "trade-again", id: f.id, arg: 85 });
    const old = JSON.parse(JSON.stringify(g.s)) as GameState;
    for (const l of old.lives)
      for (const p of l.people ?? []) if (p.task) delete p.task.target;
    const g2 = new ConquestGame(map, old);
    g2.aiEnabled = false;
    const l2 = lifeOf(g2);
    const f2 = l2.people!.find((x) => x.id === f.id)!;
    expect(f2.task!.target).toBeUndefined();
    expect(followerDoing(g2, f2, g2.s.day)).toMatch(/with 85 each trip/);
    homeAs(g2, l2, f2, POOR);
    expect(f2.task!.stake).toBe(85);
    expect(f2.task!.target).toBe(85);
    // And the game ticks on from it.
    for (let i = 0; i < 70; i++) g2.tick();
    expect(f2.task?.kind).toBe("trade");
    expect(f2.task!.stake).toBe(85);
  });
});
