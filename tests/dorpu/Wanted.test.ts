// DTD: the wanted level.

import { describe, expect, it } from "vitest";
import {
  MAX_STARS,
  searchSeconds,
  Wanted,
} from "../../src/dorpu/engine/Wanted";

describe("Wanted", () => {
  it("taking a car only counts if an officer saw", () => {
    const w = new Wanted();
    expect(w.crime("carjack", false)).toBe(0);
    expect(w.crime("carjack", true)).toBe(1);
  });

  it("crimes raise the stars, worse ones further, up to five", () => {
    const w = new Wanted();
    expect(w.crime("gunfire", false)).toBe(1);
    expect(w.crime("downed", false)).toBe(2);
    expect(w.crime("downed", false)).toBe(3);
    expect(w.crime("downedCop", false)).toBe(4);
    expect(w.crime("downedCop", false)).toBe(5);
    expect(w.crime("downedCop", false)).toBe(MAX_STARS);
  });

  it("a minor crime doesn't lower anything", () => {
    const w = new Wanted();
    w.crime("downedCop", false);
    expect(w.crime("assault", false)).toBe(3);
  });

  it("out of sight long enough, they give up", () => {
    const w = new Wanted();
    w.crime("downed", false);
    expect(w.stars).toBe(2);
    // seen: the clock keeps resetting
    for (let i = 0; i < 100; i++) expect(w.update(0.5, true)).toBe(false);
    expect(w.stars).toBe(2);
    expect(w.searching).toBe(false);
    // hidden
    let lost = false;
    let t = 0;
    while (!lost && t < 100) {
      lost = w.update(0.5, false);
      t += 0.5;
      if (!lost) expect(w.searching).toBe(true);
    }
    expect(lost).toBe(true);
    expect(t).toBeCloseTo(searchSeconds(2), 0);
    expect(w.stars).toBe(0);
  });

  it("more stars, a longer search", () => {
    expect(searchSeconds(5)).toBeGreaterThan(searchSeconds(1));
    expect(searchSeconds(0)).toBe(0);
  });

  it("caught in the act again and again, it gets worse", () => {
    const w = new Wanted();
    w.crime("assault", true);
    for (let i = 0; i < 6; i++) w.crime("assault", true);
    expect(w.stars).toBe(2);
  });
});
