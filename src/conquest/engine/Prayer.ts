// PEOPLE (r27): what prayer can ease. It used to take 7 stress off every
// week (12 for the zealous), so a habit of it cleared 30 or more a month on
// its own. Now a month's prayers ease a few points between them, the first
// most: each prayer eases half of what's left of the month's (rounded up), so
// at 4 a month they come to 2, then 1, then 1, then nothing until the month
// turns. A pious nature and deep faith raise the month's most a little. The
// prayers still teach faith, every one of them.

import { dateOf } from "./Calendar";
import { meOf, skillLevel } from "./LifeQueries";
import { hasTrait } from "./Queries";
import type { GameState, Life, Part } from "./Types";

export const PRAYER = {
  /** Stress a month's prayers can ease between them. */
  month: 4,
  /** A point more for the zealous... */
  zealous: 1,
  /** ...and one for deep faith (this level of Faith or more: Skilled). */
  faithAt: 12,
  faith: 1,
  /** Faith each prayer teaches (unchanged). */
  xp: 7,
};

/** The month a day falls in, as one number. */
export function monthKey(day: number): number {
  const d = dateOf(day);
  return d.year * 12 + d.month;
}

/** The most a month's prayers can ease for this character, and why. */
export function prayerCap(
  s: GameState,
  life: Life,
): { cap: number; parts: Part[] } {
  const parts: Part[] = [{ label: "A month's prayers", value: PRAYER.month }];
  const me = meOf(s, life);
  if (me && hasTrait(me, "zealous"))
    parts.push({ label: "Zealous", value: PRAYER.zealous });
  if (skillLevel(s, life, "faith") >= PRAYER.faithAt)
    parts.push({
      label: `Deep faith (Faith ${PRAYER.faithAt} or more)`,
      value: PRAYER.faith,
    });
  return { cap: parts.reduce((m, p) => m + p.value, 0), parts };
}

/** What has been eased by prayer this month so far. */
export function easedThisMonth(s: GameState, life: Life): number {
  const p = life.prayed;
  return p && p.m === monthKey(s.day) ? p.eased : 0;
}

/** What the next prayer would ease now, and what's left of the month's after it. */
export function prayerEase(
  s: GameState,
  life: Life,
): { ease: number; cap: number; eased: number } {
  const { cap } = prayerCap(s, life);
  const eased = easedThisMonth(s, life);
  const left = Math.max(0, cap - eased);
  return { ease: Math.ceil(left / 2), cap, eased };
}

/** Note a prayer said: what it eased, in this month's tally. */
export function notePrayer(s: GameState, life: Life, eased: number): void {
  const m = monthKey(s.day);
  const p =
    life.prayed && life.prayed.m === m ? life.prayed : { m, eased: 0, n: 0 };
  p.eased += eased;
  p.n += 1;
  life.prayed = p;
}
