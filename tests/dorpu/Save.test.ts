// DTD: money and finished quests, kept by the server with the browser's
// copy as a cache.

import { describe, expect, it } from "vitest";
import {
  acceptSave,
  freshSave,
  mergeSaves,
  SaveSchema,
  START_MONEY,
} from "../../src/dorpu/engine/Save";

describe("Saves", () => {
  it("a new player starts with the starting money and nothing done", () => {
    const { save, push } = mergeSaves(null, null);
    expect(save).toEqual({ money: START_MONEY, done: [], rev: 0 });
    expect(push).toBe(true);
  });

  it("progress kept only in the browser is sent up the first time", () => {
    const { save, push } = mergeSaves(
      { money: 850, done: ["gramma_jo_1"], rev: 0 },
      null,
    );
    expect(push).toBe(true);
    expect(save.money).toBe(850);
    expect(save.done).toEqual(["gramma_jo_1"]);
  });

  it("the server's copy wins over an older cache, and nothing finished is lost", () => {
    const local = { money: 300, done: ["gramma_jo_1"], rev: 3 };
    const server = { money: 1200, done: ["gramma_jo_2"], rev: 7 };
    const { save, push } = mergeSaves(local, server);
    expect(save.money).toBe(1200);
    expect(save.done).toEqual(["gramma_jo_1", "gramma_jo_2"]);
    // the server didn't know about gramma_jo_1
    expect(push).toBe(true);
    expect(save.rev).toBeGreaterThan(7);
  });

  it("a cache newer than the server (a save that never got there) is sent up", () => {
    const { save, push } = mergeSaves(
      { money: 2000, done: ["gramma_jo_1"], rev: 9 },
      { money: 1000, done: ["gramma_jo_1"], rev: 8 },
    );
    expect(push).toBe(true);
    expect(save.money).toBe(2000);
  });

  it("the same save in both places needs no sending", () => {
    const s = { money: 640, done: ["gramma_jo_1"], rev: 4 };
    expect(mergeSaves({ ...s }, { ...s })).toEqual({ save: s, push: false });
  });

  it("the server takes newer saves only, and keeps every finished quest", () => {
    expect(acceptSave(null, { money: 10, done: ["b", "a"], rev: 1 })).toEqual({
      save: { money: 10, done: ["a", "b"], rev: 1 },
      ok: true,
    });
    const stored = { money: 900, done: ["gramma_jo_1", "gramma_jo_2"], rev: 5 };
    expect(acceptSave(stored, { money: 50, done: [], rev: 5 })).toEqual({
      save: stored,
      ok: false,
    });
    expect(
      acceptSave(stored, { money: 50, done: ["gramma_jo_3"], rev: 6 }),
    ).toEqual({
      save: {
        money: 50,
        done: ["gramma_jo_1", "gramma_jo_2", "gramma_jo_3"],
        rev: 6,
      },
      ok: true,
    });
  });

  it("nonsense is refused at the door", () => {
    expect(SaveSchema.safeParse(freshSave()).success).toBe(true);
    expect(SaveSchema.safeParse({ money: -1, done: [], rev: 1 }).success).toBe(
      false,
    );
    expect(SaveSchema.safeParse({ money: 1.5, done: [], rev: 1 }).success).toBe(
      false,
    );
    expect(
      SaveSchema.safeParse({ money: 1e12, done: [], rev: 1 }).success,
    ).toBe(false);
    expect(
      SaveSchema.safeParse({ money: 1, done: ["<script>"], rev: 1 }).success,
    ).toBe(false);
    expect(
      SaveSchema.safeParse({ money: 1, done: Array(301).fill("a"), rev: 1 })
        .success,
    ).toBe(false);
  });
});
