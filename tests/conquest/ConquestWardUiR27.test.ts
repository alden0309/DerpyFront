// @vitest-environment jsdom
// CQFAM (r27): Yourself, for a child heir: the guardian, the ages the years
// can be skipped to, the years going by (and, at a shared table, why the
// clock keeps its pace), and the account at the end.

import { render } from "lit";
import { describe, expect, test } from "vitest";
import type { GameUi } from "../../src/conquest/client/ui/Context";
import {
  wardReportCard,
  wardReportKept,
  wardSection,
} from "../../src/conquest/client/ui/Ward";
import {
  birth,
  kill,
  makeCharacter,
  marry,
} from "../../src/conquest/engine/Characters";
import { meOf } from "../../src/conquest/engine/LifeQueries";
import type { LifeCommand } from "../../src/conquest/engine/Types";
import { lifeOf, map, world } from "./LifeUtil";

function heir(solo: boolean, age = 9) {
  const g = world({ seed: 5 });
  g.aiEnabled = false;
  const life = lifeOf(g);
  const me = meOf(g.s, life)!;
  const wife = makeCharacter(g.s, g.rng, {
    nation: me.nation,
    culture: "english",
    religion: "anglican",
    female: true,
    age: 30,
  });
  wife.home = me.home;
  marry(g.s, me, wife);
  birth(g.s, g.rng, me, wife, age).home = me.home;
  kill(g, me, "a fever");
  const cmds: LifeCommand[] = [];
  let skipped = 0;
  const ui = () =>
    ({
      s: g.s,
      w: g.w,
      life,
      me: meOf(g.s, life) ?? null,
      map,
      seat: life.seat,
      solo,
      cmd: (c: LifeCommand) => {
        cmds.push(c);
        return Promise.resolve(g.lifeCommand("s1", c) === null);
      },
      open: () => undefined,
      modal: () => undefined,
      redraw: () => undefined,
      skipOn: false,
      skipAsked: false,
      skip: () => skipped++,
    }) as unknown as GameUi;
  return { g, life, ui, cmds, skips: () => skipped };
}

describe("Yourself, for a child heir (CQFAM r27)", () => {
  test("the guardian, and the ages the years can be skipped to", () => {
    const f = heir(true);
    const div = document.createElement("div");
    render(wardSection(f.ui()), div);
    expect(div.textContent).toMatch(/your mother, .* has the care of you/);
    const buttons = [...div.querySelectorAll<HTMLButtonElement>(".cq-btn")];
    expect(buttons.map((b) => b.textContent!.trim())).toEqual([
      "Skip to 12",
      "Skip to 14",
      "Skip to coming of age (16)",
    ]);
    // Alone, no word of a shared clock.
    expect(div.textContent).not.toMatch(/shared table/);
    buttons[2].click();
    expect(f.cmds).toEqual([{ k: "ward", act: "start", to: 16 }]);
    // The years going by: the guardian's charge, and taking it back.
    render(wardSection(f.ui()), div);
    expect(div.querySelector(".cq-ward.on")).not.toBeNull();
    expect(div.textContent).toMatch(/until you are 16/);
    const again = [...div.querySelectorAll<HTMLButtonElement>(".cq-btn")];
    expect(again.map((b) => b.textContent!.trim())).toEqual([
      "Carry on skipping",
      "Take charge yourself",
    ]);
    again[0].click();
    expect(f.skips()).toBe(1);
    again[1].click();
    expect(f.cmds[f.cmds.length - 1]).toEqual({ k: "ward", act: "stop" });
    // The account, until it's put away; then it's kept on the Family page.
    render(wardReportCard(f.ui()), div);
    expect(div.querySelector(".cq-ward-report")).not.toBeNull();
    expect(div.textContent).toMatch(/Money and property/);
    div.querySelector<HTMLButtonElement>(".cq-ward-report > .cq-btn")!.click();
    expect(f.life.wardReport?.seen).toBe(true);
    render(wardReportCard(f.ui()), div);
    expect(div.querySelector(".cq-ward-report")).toBeNull();
    render(wardReportKept(f.ui()), div);
    expect(div.textContent).toMatch(/Growing up/);
  });

  test("at a shared table: the clock keeps its pace, and the others needn't wait", () => {
    const f = heir(false, 13);
    const div = document.createElement("div");
    render(wardSection(f.ui()), div);
    expect(div.textContent).toMatch(/others can skip ahead without you/);
    expect(
      [...div.querySelectorAll(".cq-btn")].map((b) => b.textContent!.trim()),
    ).toEqual(["Skip to 14", "Skip to coming of age (16)"]);
    expect(
      f.g.lifeCommand("s1", { k: "ward", act: "start", to: 16 }),
    ).toBeNull();
    render(wardSection(f.ui()), div);
    expect(div.querySelector(".cq-ward-table")?.textContent).toMatch(
      /The table keeps its own pace/,
    );
    expect(div.textContent).toMatch(/Ask to skip ahead/);
  });
});
