/**
 * SCEN3 (r27): Thirteen Colonies 1776's Loyalist news in the events feed,
 * in en.json's words: the turn names the side in your language and the
 * minute the British garrison lands from; the landing names the colony as
 * you see it (focusPlayerID) and the garrison's troops.
 */

vi.mock("lit", () => ({
  html: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    strings,
    values,
  }),
  LitElement: class extends EventTarget {
    requestUpdate() {}
  },
}));

vi.mock("lit/decorators.js", () => ({
  customElement: () => (clazz: unknown) => clazz,
  state: () => () => {},
  property: () => () => {},
  query: () => () => {},
}));

vi.mock("lit/directive.js", () => ({}));
vi.mock("lit/directives/unsafe-html.js", () => ({
  unsafeHTML: (s: string) => s,
}));

vi.mock("../../../../src/client/Utils", async () => {
  const en = (await import("../../../../resources/lang/en.json")).default;
  /** en.json's text for `key`, its {params} filled in (else the key). */
  const translateText = (
    key: string,
    params: Record<string, string | number> = {},
  ): string => {
    let node: unknown = en;
    for (const part of key.split(".")) {
      node = (node as Record<string, unknown> | undefined)?.[part];
    }
    if (typeof node !== "string") return key;
    return node.replace(/\{(\w+)\}/g, (all, name: string) =>
      params[name] === undefined ? all : String(params[name]),
    );
  };
  return { translateText, getMessageTypeClasses: () => "" };
});

import { MessageType } from "@openfront/engine-api/game/GameTypes";
import { GameUpdateType } from "@openfront/engine-api/game/GameUpdates";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventsDisplay } from "../../../../src/client/hud/layers/EventsDisplay";

describe("EventsDisplay: a Loyalist colony's news (SCEN3 r27)", () => {
  let ed: EventsDisplay;
  const myPlayer = { smallID: () => 1, displayName: () => "Me" };
  // New York as this viewer sees it (an Anonymous Names codename, say).
  const newYork = {
    smallID: () => 2,
    displayName: () => "Silent Falcon",
    isPlayer: () => true,
  };
  const events = () =>
    (ed as unknown as { events: { description: string; type: MessageType }[] })
      .events;

  beforeEach(() => {
    ed = new EventsDisplay();
    (ed as unknown as { game: unknown }).game = {
      myPlayer: () => myPlayer,
      playerBySmallID: (id: number) =>
        id === 2 ? newYork : { isPlayer: () => false },
      unit: () => undefined,
      ticks: () => 0,
    };
  });

  it("tells of the turn, the side in your language and the garrison's minute", () => {
    ed.onDisplayMessageEvent({
      type: GameUpdateType.DisplayEvent,
      message: "events_display.scenario_loyalists",
      messageType: MessageType.ALLIANCE_ACCEPTED,
      playerID: null,
      params: { name: "New York", side: "British", minute: 10 },
      focusPlayerID: 2,
    } as never);
    expect(events()).toHaveLength(1);
    expect(events()[0].description).toBe(
      "Silent Falcon declares for the King: its capital has fallen, and its Loyalists bring it over to the British. A British garrison lands there from minute 10.",
    );
  });

  it("tells of the garrison's landing, with its troops", () => {
    ed.onDisplayMessageEvent({
      type: GameUpdateType.DisplayEvent,
      message: "events_display.scenario_loyalist_garrison",
      messageType: MessageType.NAVAL_INVASION_INBOUND,
      playerID: null,
      params: { name: "New York", troops: "600K" },
      focusPlayerID: 2,
    } as never);
    expect(events()).toHaveLength(1);
    expect(events()[0].description).toBe(
      "A garrison of 600K British troops lands in Loyalist Silent Falcon.",
    );
    expect(events()[0].type).toBe(MessageType.NAVAL_INVASION_INBOUND);
  });
});
