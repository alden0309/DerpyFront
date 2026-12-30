// @vitest-environment jsdom
// Derpy Conquest (cq-trade), HIRING: the notice board on a ship's page and
// on Your people: put a notice up (the place, the pay, the least skill), see
// the letters that come in, send for one, decline one, take the notice down.

import { render } from "lit";
import { describe, expect, test } from "vitest";
import type { GameUi } from "../../src/conquest/client/ui/Context";
import { noticeBoard } from "../../src/conquest/client/ui/Notices";
import type { ConquestGame } from "../../src/conquest/engine/Game";
import { noticesOf } from "../../src/conquest/engine/Notices";
import type { Life, LifeCommand } from "../../src/conquest/engine/Types";
import { map } from "./LifeUtil";
import { merchantWorld, shipFor, step } from "./sim/TradeSim";

function uiFor(g: ConquestGame, life: Life, sent: LifeCommand[]): GameUi {
  return {
    s: g.s,
    w: g.w,
    life,
    map,
    seat: life.seat,
    cmd: (c: LifeCommand) => {
      sent.push(c);
      return Promise.resolve(g.lifeCommand(life.seat, c));
    },
    redraw: () => undefined,
  } as unknown as GameUi;
}

const button = (div: HTMLElement, text: RegExp) =>
  [...div.querySelectorAll("button")].find((b) =>
    text.test(b.textContent ?? ""),
  );

describe("the notice board", { timeout: 120_000 }, () => {
  test("a ship's: put a notice up for a captain, then send for a letter-writer", async () => {
    const { g, life } = merchantWorld(4, 1700, "Massachusetts Bay");
    const b = shipFor(g, life, "sloop");
    const sent: LifeCommand[] = [];
    const ui = uiFor(g, life, sent);
    const div = document.createElement("div");
    render(noticeBoard(ui, { kind: "ship", id: b.id }), div);
    const select = div.querySelector("select")!;
    expect([...select.options].map((o) => o.value)).toContain("captain");
    select.value = "captain";
    select.dispatchEvent(new Event("change"));
    render(noticeBoard(ui, { kind: "ship", id: b.id }), div);
    button(div, /Put up a notice/)!.click();
    await Promise.resolve();
    expect(sent[0]).toMatchObject({
      k: "notice",
      act: "post",
      role: "captain",
    });
    const n = noticesOf(life)[0];
    expect(n.role).toBe("captain");
    for (let i = 0; i < 150 && !n.apps.length; i++) step(g, life);
    render(noticeBoard(ui, { kind: "ship", id: b.id }), div);
    expect(div.textContent).toMatch(/Captain wanted/);
    expect(div.textContent).toMatch(/writes from/);
    button(div, /Send for them/)!.click();
    await Promise.resolve();
    expect(n.apps[0].comes).toBeGreaterThan(g.s.day);
    render(noticeBoard(ui, { kind: "ship", id: b.id }), div);
    expect(div.textContent).toMatch(/on the way from/);
  });

  test("Your people's: decline a letter, and take the notice down", async () => {
    const { g, life } = merchantWorld(7, 1700, "Massachusetts Bay");
    life.renown = 20;
    const sent: LifeCommand[] = [];
    const ui = uiFor(g, life, sent);
    const div = document.createElement("div");
    render(noticeBoard(ui, { kind: "people" }), div);
    // Clerk first in the list.
    button(div, /Put up a notice/)!.click();
    await Promise.resolve();
    const n = noticesOf(life)[0];
    expect(n.role).toBe("clerk");
    for (let i = 0; i < 150 && !n.apps.length; i++) step(g, life);
    render(noticeBoard(ui, { kind: "people" }), div);
    button(div, /Decline/)!.click();
    await Promise.resolve();
    expect(sent.some((c) => c.k === "notice" && c.act === "decline")).toBe(
      true,
    );
    render(noticeBoard(ui, { kind: "people" }), div);
    button(div, /Take it down/)!.click();
    await Promise.resolve();
    expect(noticesOf(life).length).toBe(0);
  });
});
