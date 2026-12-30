// CQFAM (r27): a player who founds more than one colony governs them all:
// each keeps its own state, each month's business comes from every one, the
// government pages are for the one chosen and decisions apply to it, the
// lists show them all, a founder's death passes each on, and an old save's
// colonies left waiting on a dead founder are governed again.

import { describe, expect, test } from "vitest";
import {
  birth,
  kill,
  makeCharacter,
  marry,
} from "../../src/conquest/engine/Characters";
import { ConquestGame } from "../../src/conquest/engine/Game";
import {
  deskView,
  governedBy,
  mendRulers,
} from "../../src/conquest/engine/GovDesk";
import {
  governing,
  meOf,
  officesOf,
  ruledBy,
} from "../../src/conquest/engine/LifeQueries";
import type { GameState } from "../../src/conquest/engine/Types";
import { twoColonies } from "./ColonyUtil";
import { lifeOf, map, ticks } from "./LifeUtil";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("more than one colony of your own", () => {
  test("you govern both: the second founded from the first bears it no grudge", () => {
    const { s, a, first, second } = twoColonies();
    expect(first).not.toBe(second);
    expect(s.nations[first].ruler).toBe(a.c);
    expect(s.nations[second].ruler).toBe(a.c);
    // Your own nation first, then the other.
    expect(ruledBy(s, a)).toEqual([second, first]);
    expect(
      (s.nations[first].relations[second] ?? []).some((m) =>
        /Broke away/.test(m.why),
      ),
    ).toBe(false);
    // Both in the list of offices you hold (and both pay).
    const govs = officesOf(s, a.c).filter((o) => o.kind === "governor");
    expect(govs.map((o) => o.nation).sort()).toEqual([first, second].sort());
  });

  test("the pages are for the colony chosen, and decisions apply to it alone", () => {
    const { g, s, a, first, second } = twoColonies();
    expect(governing(s, a)).toBe(second);
    expect(governedBy(s, a)).toBe(second);
    expect(g.lifeCommand("s1", { k: "govern", n: first })).toBeNull();
    expect(a.govern).toBe(first);
    expect(governedBy(s, a)).toBe(first);
    // Taxes for the first; the second's stay as they were.
    const was = s.nations[second].tax;
    const want = s.nations[first].tax === 2 ? 1 : 2;
    expect(
      g.lifeCommand("s1", { k: "gov", lever: { l: "tax", level: want } }),
    ).toBeNull();
    expect(s.nations[first].tax).toBe(want);
    expect(s.nations[second].tax).toBe(was);
    // The desk's duties, likewise.
    expect(
      g.lifeCommand("s1", { k: "desk", act: "duty", level: 3 } as never),
    ).toBeNull();
    expect(deskView(s, first).duty).toBe(3);
    expect(deskView(s, second).duty).toBeUndefined();
    // A law for the first; its assembly rests, the second's doesn't.
    expect(
      g.lifeCommand("s1", {
        k: "gov",
        lever: { l: "law", law: "toleration", on: true },
      }),
    ).toBeNull();
    expect(s.nations[first].laws).toContain("toleration");
    expect(
      g.lifeCommand("s1", {
        k: "gov",
        lever: { l: "law", law: "sabbath", on: true },
      }),
    ).toMatch(/won't sit/);
    // Back to the second: its own desk, untouched, and its own assembly.
    expect(g.lifeCommand("s1", { k: "govern", n: second })).toBeNull();
    expect(governedBy(s, a)).toBe(second);
    expect(
      g.lifeCommand("s1", {
        k: "gov",
        lever: { l: "law", law: "sabbath", on: true },
      }),
    ).toBeNull();
    expect(s.nations[second].laws).toContain("sabbath");
    expect(s.nations[first].laws).not.toContain("sabbath");
    expect(g.lifeCommand("s1", { k: "govern", n: 0 })).toMatch(/don't govern/);
  });

  test("each month's business comes from every colony, each saying which", () => {
    const { g, s, a, first, second } = twoColonies();
    const seen = new Set<number>();
    const titles: string[] = [];
    for (let i = 0; i < 400 && seen.size < 2; i++) {
      g.tick();
      for (const ev of a.events) {
        if (ev.key.startsWith("gov-") && ev.ctx.n !== undefined) {
          seen.add(ev.ctx.n);
          titles.push(ev.title);
        }
      }
      // Answer as they come (the first choice open).
      for (const ev of [...a.events])
        g.lifeCommand("s1", { k: "event", id: ev.id, choice: 0 }) &&
          g.lifeCommand("s1", { k: "event", id: ev.id, choice: 1 });
    }
    expect([...seen].sort()).toEqual([first, second].sort());
    expect(deskView(s, first).nextMatter).toBeGreaterThan(0);
    expect(deskView(s, second).nextMatter).toBeGreaterThan(0);
    expect(titles.every((t) => /^[A-Z][\w ]+: /.test(t))).toBe(true);
  }, 60_000);

  test("a founder's death passes on every colony, not only the last", () => {
    const { g, s, a, first, second } = twoColonies();
    const me = meOf(s, a)!;
    const wife = makeCharacter(s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 28,
    });
    wife.home = me.home;
    marry(s, me, wife);
    const kid = birth(s, g.rng, me, wife, 18);
    kid.home = me.home;
    kill(g, me, "a fever");
    expect(a.c).toBe(kid.id);
    expect(s.nations[first].ruler).toBe(kid.id);
    expect(s.nations[second].ruler).toBe(kid.id);
    expect(ruledBy(s, a).sort()).toEqual([first, second].sort());
  });
});

describe("old saves", () => {
  test("a colony left waiting on a dead founder is governed again by the line", () => {
    const { g, s, a, first, second } = twoColonies();
    const me = meOf(s, a)!;
    const wife = makeCharacter(s, g.rng, {
      nation: me.nation,
      culture: "english",
      religion: "anglican",
      female: true,
      age: 28,
    });
    wife.home = me.home;
    marry(s, me, wife);
    const kid = birth(s, g.rng, me, wife, 20);
    kid.home = me.home;
    kill(g, me, "a fever");
    // As an old save had it: the first colony still waiting on the dead founder.
    const old = clone(g.state) as GameState;
    old.nations[first].ruler = me.id;
    for (const l of old.lives) delete l.govern;
    const back = new ConquestGame(map, old);
    back.aiEnabled = false;
    const l = lifeOf(back);
    expect(back.s.nations[first].ruler).toBe(kid.id);
    expect(ruledBy(back.s, l).sort()).toEqual([first, second].sort());
    expect(
      l.journal.some((j) => /had waited on .*: it's yours now/.test(j.text)),
    ).toBe(true);
    // Once mended, there's nothing more to mend.
    expect(mendRulers(back.s)).toEqual([]);
    // And it's governed: chosen, and its levers answer.
    expect(back.lifeCommand("s1", { k: "govern", n: first })).toBeNull();
    expect(governedBy(back.s, l)).toBe(first);
  });

  test("a colony whose founder's line has ended has its succession at the month's turn", () => {
    const { g, s, a, first } = twoColonies();
    const me = meOf(s, a)!;
    kill(g, me, "a fever");
    expect(a.watching).toBe(true);
    const old = clone(g.state) as GameState;
    old.nations[first].ruler = me.id;
    const back = new ConquestGame(map, old);
    back.aiEnabled = false;
    expect(back.s.nations[first].ruler).toBe(me.id);
    ticks(back, 32);
    const r = back.s.chars[back.s.nations[first].ruler];
    expect(r?.alive).toBe(true);
    expect(r?.id).not.toBe(me.id);
  });

  test("a save from before the choice of colony loads, governing its own nation first", () => {
    const { g, first, second } = twoColonies();
    const old = clone(g.state) as GameState;
    for (const l of old.lives) delete l.govern;
    const back = new ConquestGame(map, old);
    const l = lifeOf(back);
    expect(governing(back.s, l)).toBe(second);
    expect(ruledBy(back.s, l)).toContain(first);
  });
});
