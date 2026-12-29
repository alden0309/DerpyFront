// The pace of a life: a day every three seconds at 1×, and a skip ahead
// through the quiet stretches that stops the moment something needs you
// (a letter, an arrival, a matter at work, news of your people or your
// boats). The engine only keeps count of what woke each life; the server
// runs the clock and decides when to stop.

import { endWords } from "./Campaign1776Core"; // DLC (r21)
import type { ConquestGame } from "./Game";
import { touchLife } from "./LifeCore";
import type { GameState, Life } from "./Types";

/** Game days a real second while skipping ahead. */
export const SKIP_DAYS_PER_SECOND = 20;
/** A skip never runs longer than this many game days without stopping. */
export const SKIP_MAX_DAYS = 365;
/**
 * CQFAM (r27): while everyone living a life is a child in a guardian's care,
 * the skip runs this fast, and until the first of them comes of age (never
 * longer than this many days).
 */
export const WARD_DAYS_PER_SECOND = 60;
export const WARD_MAX_DAYS = 17 * 365;

/** Something needs this life: a skip ahead stops for it. */
export function wake(g: ConquestGame, life: Life, why: string): void {
  if (life.watching || life.c < 0) return;
  touchLife(g, life);
  life.wake = (life.wake ?? 0) + 1;
  life.wakeWhy = why;
}

function living(s: GameState): Life[] {
  return s.lives.filter((l) => !l.watching && l.c >= 0);
}

/** CQFAM (r27): a child heir in a guardian's care: nothing of theirs stops a skip. */
export function inWard(life: Life): boolean {
  return !!life.ward && !life.watching && life.c >= 0;
}

/**
 * A fingerprint of everything that would stop a skip: each living life's
 * wake count and its waiting letters. When it changes, someone is needed.
 * CQFAM (r27): a ward is only marked as one (its guardian answers for it),
 * so it changes when the ward ends: the heir has come of age, or taken charge.
 */
export function attentionMark(s: GameState): string {
  return living(s)
    .map((l) =>
      inWard(l)
        ? `${l.seat}:w:`
        : `${l.seat}:${l.wake ?? 0}:${l.events.map((e) => e.id).join(",")}`,
    )
    .join("|");
}

/** Why a skip can't start: letters already waiting, or nobody alive to play. */
export function skipBlocker(s: GameState): string | null {
  if (s.over) return endWords(s).reached; // DLC (r21)
  const lives = living(s);
  if (!lives.length) return "Nobody is living a life to skip ahead with.";
  // CQFAM (r27): a ward's letters are its guardian's to answer.
  const waiting = lives.find((l) => !inWard(l) && l.events.length > 0);
  if (waiting)
    return lives.length > 1
      ? `${waiting.name} has letters waiting for an answer.`
      : "Answer the letters waiting for you first.";
  return null;
}

/** CQFAM (r27): every life being lived is a ward: the skip runs on to the first one's coming of age. */
export function allInWard(s: GameState): boolean {
  const lives = living(s);
  return lives.length > 0 && lives.every(inWard);
}

/** CQFAM (r27): game days a real second while skipping ahead now. */
export function skipRate(s: GameState): number {
  return allInWard(s) ? WARD_DAYS_PER_SECOND : SKIP_DAYS_PER_SECOND;
}

/** CQFAM (r27): the longest a skip may run now without stopping. */
export function skipCap(s: GameState): number {
  return allInWard(s) ? WARD_MAX_DAYS : SKIP_MAX_DAYS;
}

/** What stopped a skip, in words, comparing against the mark it began with. */
export function whyWoken(s: GameState, before: string): string {
  const was = new Map(
    before
      .split("|")
      .filter(Boolean)
      .map((part) => {
        const [seat, n, ids] = part.split(":");
        return [seat, { n: Number(n), ids: ids ? ids.split(",") : [] }];
      }),
  );
  const many = s.lives.filter((l) => !l.watching && l.c >= 0).length > 1;
  for (const l of living(s)) {
    if (inWard(l)) continue; // CQFAM (r27): its guardian answers for it
    const w = was.get(l.seat);
    const fresh = l.events.find((e) => !w?.ids.includes(String(e.id)));
    const who = many ? `${l.name}: ` : "";
    if (fresh) return `${who}${fresh.title}.`;
    if (!w || Number.isNaN(w.n) || (l.wake ?? 0) !== w.n)
      return `${who}${l.wakeWhy ?? "Something needs you."}`;
  }
  // CQFAM (r27): a ward whose line ended while the years went by.
  for (const [seat] of was) {
    const l = s.lives.find((x) => x.seat === seat);
    if (l && (l.watching || l.c < 0) && l.ended)
      return `${many ? `${l.name}: ` : ""}${l.ended.why}.`;
  }
  return "Something needs you.";
}
