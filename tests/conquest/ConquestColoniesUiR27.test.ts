// @vitest-environment jsdom
// CQFAM (r27): the government pages with more than one colony: every colony
// listed with what it has, the one chosen marked, a click choosing another,
// and the pages (governing, the council) following the choice.

import { render } from "lit";
import { describe, expect, test } from "vitest";
import { governingSection } from "../../src/conquest/client/ui/Affairs";
import { councilPage } from "../../src/conquest/client/ui/Chamber";
import type { GameUi } from "../../src/conquest/client/ui/Context";
import { governSwitch } from "../../src/conquest/client/ui/Govern";
import { meOf } from "../../src/conquest/engine/LifeQueries";
import type { LifeCommand } from "../../src/conquest/engine/Types";
import { twoColonies } from "./ColonyUtil";
import { map } from "./LifeUtil";

describe("the government pages, with two colonies (CQFAM r27)", () => {
  test("both listed, the chosen one marked; choosing another moves the pages to it", async () => {
    const { g, s, a, first, second } = twoColonies();
    const cmds: LifeCommand[] = [];
    const ui = () =>
      ({
        s,
        w: g.w,
        life: a,
        me: meOf(s, a) ?? null,
        map,
        seat: a.seat,
        solo: true,
        cmd: (c: LifeCommand) => {
          cmds.push(c);
          return Promise.resolve(g.lifeCommand(a.seat, c) === null);
        },
        open: () => undefined,
        modal: () => undefined,
        redraw: () => undefined,
      }) as unknown as GameUi;
    const div = document.createElement("div");
    render(governSwitch(ui()), div);
    const picks = [
      ...div.querySelectorAll<HTMLButtonElement>(".cq-govern-pick"),
    ];
    expect(picks).toHaveLength(2);
    expect(picks[0].textContent).toMatch(/Pamlico|Roanoke|Free Colony/);
    expect(picks[0].getAttribute("aria-checked")).toBe("true");
    expect(div.textContent).toMatch(/You govern 2/);
    expect(div.textContent).toMatch(/treasury/);
    // The pages are for the second (your own nation) at first.
    render(governingSection(ui()), div);
    const name = (n: number) => s.nations[n].name.replace(/^the /, "");
    expect(div.textContent).toContain(name(second));
    // Choose the first.
    render(governSwitch(ui()), div);
    div.querySelectorAll<HTMLButtonElement>(".cq-govern-pick")[1].click();
    expect(cmds).toEqual([{ k: "govern", n: first }]);
    await Promise.resolve();
    render(governSwitch(ui()), div);
    expect(
      div
        .querySelectorAll<HTMLButtonElement>(".cq-govern-pick")[1]
        .getAttribute("aria-checked"),
    ).toBe("true");
    render(governingSection(ui()), div);
    expect(div.textContent).toContain(name(first));
    render(councilPage(ui()), div);
    expect(div.textContent).toContain(name(first));
    expect(div.querySelector(".cq-govern-switch")).not.toBeNull();
  });

  test("with one colony, no list", () => {
    const { g, s, a, first } = twoColonies();
    s.nations[first].ruler = -1;
    const ui = {
      s,
      w: g.w,
      life: a,
      me: meOf(s, a) ?? null,
      map,
      seat: a.seat,
    } as unknown as GameUi;
    const div = document.createElement("div");
    render(governSwitch(ui), div);
    expect(div.querySelector(".cq-govern-switch")).toBeNull();
  });
});
