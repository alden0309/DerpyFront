// LIFE (r21): opinion that has to be earned, after Crusader Kings III. Three
// rules, the same for every kindness a player shows the computer's people:
//
// - each kind of kindness is worth less than it was (a chat, flattery, a
//   gift, courting, a round for the house, alms), and has a most it can come
//   to with one person (`WARMTH`);
// - doing it again while they still remember the last time adds less each
//   time: 3 in 5 of what the last one added (`REGARD.again`), so a gift a
//   month comes to 4, then 6.4, 7.8... and never past its most;
// - these kindnesses, and the other favours (a loan, a letter, a palm
//   greased, a dinner), all together, count in full only as far as your
//   history with them lets (PEOPLE r27: `HISTORY` below; it was 25, and half
//   beyond): "favours only go so far". What else they remember of you (a life
//   saved, a second stood, a wrong) counts as it always did.
//
// Friendship asks more too: they must know you (a few conversations), and it
// takes time. Unkindness isn't softened: an insult, a lie, a bribe refused
// count in full as they always did.

import { monthKey } from "./Calendar"; // PEOPLE (r27)
import type { Explain } from "./Explain";
import type { ConquestGame } from "./Game";
import { remembers } from "./LifeCore";
import { DAYS_PER_YEAR } from "./Rules"; // PEOPLE (r27)
import type { Acquaintance, Character, GameState, Life } from "./Types";

export const REGARD = {
  /** Each time again (while it's remembered) adds this share of what the time before added. */
  again: 0.6,
  /** Friendship: what it takes (for the acceptance). */
  friendTime: -20,
  /** Conversations before they feel they know you. */
  knowTalks: 3,
  /** Not knowing you yet. */
  stranger: -15,
  /** Conversations after which "you've passed many an hour" (and what it's worth). */
  manyTalks: 6,
  manyHours: 8,
};

/** Each kindness: what the first time is worth, the most it comes to, and how long it's remembered. */
export const WARMTH: Record<
  string,
  {
    act: string;
    base: number;
    cap: number;
    years: number;
    was: string;
    /** PEOPLE (r27): its own share for each time again (`REGARD.again` if absent). */
    again?: number;
  }
> = {
  "Good company": {
    act: "Talk",
    base: 1.5,
    cap: 5,
    years: 1,
    was: "+3 each time, at most 3",
  },
  "Flattered me": {
    act: "Flatter (when it lands)",
    base: 6,
    cap: 8,
    years: 2,
    was: "+10, at most 10",
  },
  "A generous gift": {
    act: "A gift (5 coins to a townsman)",
    base: 4,
    cap: 12,
    years: 2,
    was: "+7 (up to +30 for a big one), at most 30",
  },
  "Courted me": {
    act: "Court (when it goes well)",
    // PEOPLE (r27): it was 8, each time 3 in 5 of the last: now it starts
    // lower and keeps building to its most (a long courtship gets somewhere,
    // as far as the acquaintance behind it lets: it's capped with the favours).
    base: 6,
    again: 0.75,
    cap: 20,
    years: 2,
    was: "+12, at most 12",
  },
  "Stood us a round": {
    act: "Stand a round (each of ten there)",
    base: 3,
    cap: 6,
    years: 1,
    was: "+6, at most 6",
  },
  "Generous to the poor": {
    act: "Alms (the minister)",
    base: 5,
    cap: 10,
    years: 2,
    was: "+8, at most 8",
  },
  "Brought gifts to the council": {
    act: "Tobacco for the council fire (each elder)",
    base: 5,
    cap: 10,
    years: 2,
    was: "+8, at most 8",
  },
};

/** What a gift is worth to someone (the first time): by its size against their standing. */
export function giftWorth(
  amount: number,
  status: number,
  mult: number,
): number {
  return Math.min(12, Math.round(((amount * 1.5) / (status + 1)) * mult) + 1);
}

/** What doing a kindness again would add now (for a forecast), and its total after. */
export function warmthNext(
  c: Character,
  me: number,
  why: string,
  base: number,
  day: number,
): { add: number; total: number; n: number } {
  const w = WARMTH[why];
  const cap = w?.cap ?? base;
  const old = c.memories.find(
    (m) => m.of === me && m.why === why && (m.until === 0 || m.until > day),
  );
  const n = old ? (old.n ?? 1) : 0;
  const was = old?.value ?? 0;
  const total = Math.min(
    Math.max(cap, was),
    Math.round((was + base * (w?.again ?? REGARD.again) ** n) * 10) / 10,
  );
  return { add: Math.max(0, total - was), total, n };
}

/**
 * A kindness remembered: added to what they remember of the last (less each
 * time), up to its most. `base` overrides the table's (a gift's size).
 */
export function warm(
  g: ConquestGame,
  life: Life,
  c: Character,
  why: string,
  base?: number,
): void {
  if (life.c < 0) return;
  const w = WARMTH[why];
  const b = base ?? w?.base ?? 1;
  const next = warmthNext(c, life.c, why, b, g.s.day);
  remembers(g, life, c, why, next.total, w?.years ?? 1);
  const m = c.memories.find((x) => x.of === life.c && x.why === why);
  if (m) m.n = next.n + 1;
}

/** How many times you've talked with them, as they remember it. */
export function talksWith(c: Character, me: number, day: number): number {
  const m = c.memories.find(
    (x) =>
      x.of === me &&
      x.why === "Good company" &&
      (x.until === 0 || x.until > day),
  );
  return m ? (m.n ?? 1) : 0;
}

/** Whether a remembered reason is one of the kindnesses above (`WARMTH`). */
export function isKindness(why: string): boolean {
  return Object.prototype.hasOwnProperty.call(WARMTH, why);
}

// ---------------------------------------------------------------- PEOPLE (r27): history

/**
 * PEOPLE (r27): favours only go so far without real history. Talk, flattery,
 * gifts, a loan, letters, a palm greased, a dinner given: all together, what
 * they do for what someone thinks of you counts in full only up to a most set
 * by how well you know each other: the months in which you've met in person
 * (a year's worth at most), the days you've met (a dozen at most), what
 * you've been through together, and working side by side. Past it each point
 * counts 1 in 5; never having met in person, the most is lower. What you've
 * done for them (a life saved, a debt forgiven, a second stood) isn't a
 * favour and counts as it always did. Measured before this: the best month's
 * push on a stranger (talk, flattery, a gift, a loan without interest, then
 * friendship) came to 85 (91 for the charming).
 */
export const HISTORY = {
  /** What favours count in full to with someone you've met... */
  base: 15,
  /** ...or never met in person (letters, a loan by post). */
  never: 8,
  /** And more for each month you've met in, a year's worth at most... */
  perMonth: 1.25,
  months: 12,
  /** ...each day you've met, a dozen at most... */
  perMeeting: 0.5,
  meetings: 12,
  /** ...each thing you've been through together (a gathering, a deed), three at most... */
  perShared: 2,
  shared: 3,
  /** ...and working together (your master, or one of your people). */
  together: 6,
  /** Past the most, a favour counts this share. */
  over: 0.2,
  /** Friendship deepens with the months: what being friends is worth at first, and after a year's meeting. */
  friendFirst: 5,
  friendYear: 25,
  /**
   * What they must think of you for a courting that goes well to make you
   * sweethearts (it was 60): within a plain suitor's reach in a season, now
   * that courting is capped with the favours.
   */
  sweethearts: 40,
  /** ...and how long you must have known each other (weeks). */
  sweetWeeks: 8,
  /** And being sweethearts (or lovers): at first, and after a year's meeting. */
  loverFirst: 5,
  loverYear: 30,
  /** Before friendship: how long you must have known each other (weeks), and what it takes away until then. */
  friendWeeks: [
    [8, -30],
    [17, -18],
    [26, -8],
    [39, -3],
  ] as [number, number][],
};

/** The most acquaintances a character keeps (the least recently met go first). */
const ACQ_KEEP = 8;

/** Favours besides the kindnesses (`WARMTH`): loans, letters, a palm greased, presents. */
const FAVOURS = new Set([
  "Lent me money",
  "Lent me money, and asked no interest",
  "Lent me money by post",
  "Lent me money by post, and asked no interest",
  "Lent me money in need",
  "Forgave me a small debt",
  "Well paid",
  "A kind letter",
  "Introduced by letter",
  "Answered my letter",
  "A love letter",
  "Wrote back",
  "Writes faithfully",
  "A handsome present",
  "Treated us at the poll",
  "Stood me a drink after the dice",
]);

/** A gathering remembered: a favour, and a thing you've been through together. */
const GATHERED = [
  "A splendid ",
  "A pleasant ",
  "Came to my ",
  "A fine evening",
];

const gathered = (why: string): boolean =>
  GATHERED.some((p) => why.startsWith(p));

/**
 * Whether a remembered reason is a favour (its worth capped by your history).
 * Courting is one too (PEOPLE r27, at the owner's word): a suitor's walks and
 * attentions are worth only as much as the acquaintance behind them, so a
 * courtship wins someone over as slowly as a friendship does.
 */
export function isFavour(why: string): boolean {
  return isKindness(why) || FAVOURS.has(why) || gathered(why);
}

/** Whether a remembered reason is something you've been through together (a deed, a gathering). */
export function isShared(why: string, value: number): boolean {
  return value > 0 && (gathered(why) || !isFavour(why));
}

/**
 * Someone's acquaintance with a played character, or (in a save from before
 * they were kept) a long one, for anyone who remembered them then.
 */
export function acqOf(
  s: GameState,
  c: Character,
  me: number,
): Acquaintance | null {
  return c.acq?.find((x) => x.of === me) ?? legacyAcq(s, c, me);
}

function legacyAcq(
  s: GameState,
  c: Character,
  me: number,
): Acquaintance | null {
  const from = s.acqFrom ?? 0;
  if (from <= 0) return null;
  const knew =
    c.memories.some((m) => m.of === me) ||
    s.lives.some((l) => l.c === me && !!l.ties[c.id]);
  if (!knew) return null;
  return {
    of: me,
    since: from - DAYS_PER_YEAR,
    n: HISTORY.meetings,
    months: HISTORY.months,
    lastM: -1,
    last: -1,
  };
}

/** How well you know someone: what favours can come to with them, and why. */
export interface History {
  cap: number;
  /** Weeks since you first met in person (−1: never). */
  weeks: number;
  /** Months you've met in, and days. */
  months: number;
  n: number;
  /** Things you've been through together (at most `HISTORY.shared`). */
  shared: number;
  /** You work together. */
  together: boolean;
}

export function historyOf(s: GameState, c: Character, life: Life): History {
  const me = life.c;
  const a = me >= 0 ? acqOf(s, c, me) : null;
  const met = !!a && a.n > 0;
  const shared = Math.min(
    HISTORY.shared,
    c.memories.filter(
      (m) =>
        m.of === me &&
        (m.until === 0 || m.until > s.day) &&
        isShared(m.why, m.value),
    ).length,
  );
  const together =
    (life.people ?? []).some((f) => f.c === c.id) ||
    (!!life.job && !life.job.own && life.job.employer === c.id);
  const months = Math.min(HISTORY.months, a?.months ?? 0);
  const n = Math.min(HISTORY.meetings, a?.n ?? 0);
  const cap =
    (met ? HISTORY.base : HISTORY.never) +
    months * HISTORY.perMonth +
    n * HISTORY.perMeeting +
    shared * HISTORY.perShared +
    (together ? HISTORY.together : 0);
  return {
    cap: Math.round(cap * 10) / 10,
    weeks: met ? Math.max(0, Math.floor((s.day - a!.since) / 7)) : -1,
    months: a?.months ?? 0,
    n: a?.n ?? 0,
    shared,
    together,
  };
}

/** "three weeks", "five months", "a year and more". */
export function weeksWords(weeks: number): string {
  if (weeks < 1) return "less than a week";
  if (weeks === 1) return "a week";
  if (weeks < 9) return `${weeks} weeks`;
  const months = Math.floor(weeks / 4.35);
  if (months < 12) return `${months} months`;
  return "a year and more";
}

/** How you know them, in a few words, for the line that caps favours. */
export function historyWords(h: History): string {
  if (h.weeks < 0) return "you've never met in person";
  return `known ${weeksWords(h.weeks)}, met on ${h.n} day${h.n === 1 ? "" : "s"}`;
}

/**
 * Favours only go so far: past what your history with them lets count in
 * full, each point counts 1 in 5. Adds the line that takes the rest away.
 */
export function capFavours(e: Explain, favours: number, h: History): void {
  if (favours <= h.cap) return;
  const over = favours - h.cap;
  e.add(
    `Favours only go so far (${historyWords(h)}: ${Math.round(h.cap)} count in full)`,
    -Math.round(over * (1 - HISTORY.over) * 10) / 10,
  );
}

/** What being friends (or sweethearts) is worth: more as the months go by. */
export function friendWorth(h: History, lovers = false): number {
  const f = Math.min(1, h.months / HISTORY.months);
  const [a, b] = lovers
    ? [HISTORY.loverFirst, HISTORY.loverYear]
    : [HISTORY.friendFirst, HISTORY.friendYear];
  return Math.round(a + (b - a) * f);
}

/** What not having known each other long takes from an offer of friendship. */
export function friendTimePart(h: History): { label: string; value: number } {
  const [, first] = HISTORY.friendWeeks[0];
  if (h.weeks < 0) return { label: "You've never met in person", value: first };
  const row = HISTORY.friendWeeks.find(([w]) => h.weeks < w);
  return row
    ? {
        label: `You've known each other ${weeksWords(h.weeks)}`,
        value: row[1],
      }
    : { label: "", value: 0 };
}

/** You met them in person today: a day more of your acquaintance. */
export function metInPerson(g: ConquestGame, life: Life, cId: number): void {
  const me = life.c;
  const c = g.s.chars[cId];
  if (me < 0 || !c || c.id === me) return;
  const day = g.s.day;
  let a = c.acq?.find((x) => x.of === me);
  if (a?.last === day) return;
  g.touchChar(c);
  if (!a) {
    a = legacyAcq(g.s, c, me) ?? {
      of: me,
      since: day,
      n: 0,
      months: 0,
      lastM: -1,
      last: -1,
    };
    (c.acq ??= []).push(a);
  }
  a.n += 1;
  const m = monthKey(day);
  if (a.lastM !== m) {
    a.months += 1;
    a.lastM = m;
  }
  a.last = day;
  if (c.acq!.length > ACQ_KEEP) {
    c.acq!.sort((x, y) => y.last - x.last);
    c.acq!.length = ACQ_KEEP;
  }
}
