// DTD: things to do between quests. Races (street races in whatever you
// drive up in, golf-cart races in a cart they lend you): checkpoints in
// order, rivals driving the same course, first past the last one wins.
// Stunt jumps: off a ramp, long enough in the air, and it counts (once).
// The Lizard Census: little lizards sunning themselves all over town, one
// tick each. Properties with a for-sale sign, that pay out once a day.
// Street events the whole room sees at once (they run off the clock): a
// gator crossing the road, a man mowing the I-4 median. Pure logic; the
// game draws it and keeps the score.

import type { Place } from "./Mission";

export interface RaceDef {
  id: string;
  name: string;
  /** A street race (in your own car), or a golf-cart race (in theirs). */
  kind: "street" | "cart";
  /** Where you start it (a flag), and which way the grid faces. */
  start: Place;
  heading?: number;
  /** In order; a lap ends at the last one (and the race, on the last lap). */
  checkpoints: Place[];
  laps: number;
  rivals: { model: number; color: number; speed: number }[];
  /** The car they lend you (golf-cart races), or none: bring your own. */
  car?: { model: number; color: number };
  prize: number;
  /** How close counts as through a checkpoint (m). */
  radius?: number;
}

export type RaceEvent =
  | { e: "go" }
  | { e: "checkpoint"; n: number; of: number }
  | { e: "finish"; place: number; time: number; won: boolean }
  | { e: "dnf"; why: string };

/** Seconds out of the car before the race is called off. */
export const OUT_OF_CAR = 8;

export class RaceRun {
  state: "countdown" | "racing" | "done" = "countdown";
  countdown = 3;
  time = 0;
  /** The next checkpoint for you, and for each rival (in the whole run of laps). */
  next = 0;
  rivalNext: number[];
  /** Rivals over the line before you. */
  ahead = 0;
  private out = 0;
  readonly seq: { x: number; y: number }[];

  constructor(
    readonly def: RaceDef,
    place: (p: Place) => { x: number; y: number },
  ) {
    const cps = def.checkpoints.map(place);
    this.seq = [];
    for (let l = 0; l < Math.max(1, def.laps); l++) this.seq.push(...cps);
    this.rivalNext = def.rivals.map(() => 0);
  }

  get radius(): number {
    return this.def.radius ?? (this.def.kind === "cart" ? 9 : 14);
  }

  /** Where you're headed now (the marker), and the one after. */
  target(): { x: number; y: number } | null {
    return this.seq[this.next] ?? null;
  }

  /** Your place now: 1 + those further round than you. */
  position(rivals: { x: number; y: number }[]): number {
    let p = 1;
    const mine = this.progress(this.next, null);
    rivals.forEach((r, i) => {
      if (this.progress(this.rivalNext[i], r) > mine + 1e-6) p++;
    });
    return p;
  }

  /** How far round someone is: checkpoints passed, plus how close to the next. */
  private progress(next: number, at: { x: number; y: number } | null): number {
    if (next >= this.seq.length) return this.seq.length + 1;
    if (!at) return next;
    const t = this.seq[next];
    const prev = this.seq[next - 1] ?? t;
    const leg = Math.hypot(t.x - prev.x, t.y - prev.y) || 1;
    const left = Math.hypot(t.x - at.x, t.y - at.y);
    return next + Math.max(0, Math.min(0.99, 1 - left / leg));
  }

  update(
    dt: number,
    me: { x: number; y: number; inCar: boolean },
    rivals: { x: number; y: number }[],
  ): RaceEvent[] {
    const out: RaceEvent[] = [];
    if (this.state === "done") return out;
    if (this.state === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.state = "racing";
        out.push({ e: "go" });
      }
      return out;
    }
    this.time += dt;
    // the rivals: round their checkpoints too (one of them over the line
    // before you is one place lost)
    rivals.forEach((r, i) => {
      const t = this.seq[this.rivalNext[i]];
      if (t && Math.hypot(r.x - t.x, r.y - t.y) <= this.radius) {
        this.rivalNext[i]++;
        if (this.rivalNext[i] >= this.seq.length) this.ahead++;
      }
    });
    if (!me.inCar) {
      this.out += dt;
      if (this.out > OUT_OF_CAR) {
        this.state = "done";
        out.push({ e: "dnf", why: "You left your car. That's a forfeit." });
        return out;
      }
    } else this.out = 0;
    const t = this.seq[this.next];
    if (me.inCar && t && Math.hypot(me.x - t.x, me.y - t.y) <= this.radius) {
      this.next++;
      if (this.next >= this.seq.length) {
        this.state = "done";
        const place = this.ahead + 1;
        out.push({ e: "finish", place, time: this.time, won: place === 1 });
      } else out.push({ e: "checkpoint", n: this.next, of: this.seq.length });
    }
    return out;
  }
}

/**
 * Stunt jumps: watch a car's air time; when it lands after enough of it,
 * and it took off near one of the ramps, that ramp's jump is done.
 */
export interface JumpDef {
  id: string;
  /** The ramp (its low end) and how long you must stay up (s). */
  at: { x: number; y: number };
  air: number;
}

export class JumpWatch {
  private takeoff: { x: number; y: number } | null = null;
  private best = 0;

  /** Each frame, for the car you're driving (null: not driving). Returns a landed jump. */
  update(
    car: { x: number; y: number; air: number } | null,
    jumps: JumpDef[],
  ): { id: string; air: number; clean: boolean } | null {
    if (!car) {
      this.takeoff = null;
      this.best = 0;
      return null;
    }
    if (car.air > 0.05) {
      // just left the ground: where from
      if (!this.takeoff) this.takeoff = { x: car.x, y: car.y };
      this.best = Math.max(this.best, car.air);
      return null;
    }
    const from = this.takeoff;
    const air = this.best;
    this.takeoff = null;
    this.best = 0;
    if (!from || air < 0.4) return null;
    let hit: JumpDef | null = null;
    let bd = Infinity;
    for (const j of jumps) {
      const d = Math.hypot(j.at.x - from.x, j.at.y - from.y);
      if (d < 30 && d < bd) {
        bd = d;
        hit = j;
      }
    }
    if (!hit) return null;
    return { id: hit.id, air, clean: air >= hit.air };
  }
}

/** A lizard of the census near enough to tick off (on foot). */
export function lizardNear(
  me: { x: number; y: number },
  lizards: { id: string; x: number; y: number }[],
  counted: Set<string>,
  reach = 2.2,
): string | null {
  for (const l of lizards)
    if (!counted.has(l.id) && Math.hypot(l.x - me.x, l.y - me.y) <= reach)
      return l.id;
  return null;
}

export interface PropertyDef {
  id: string;
  name: string;
  at: Place;
  price: number;
  /** Paid once a day (in the game's days), while you own it. */
  income: number;
}

/**
 * What the properties pay since the last payday: one payment each per
 * game day that has begun since (days are counted from the clock's hours).
 */
export function payday(
  lastDay: number,
  hourNow: number,
  owned: PropertyDef[],
): { day: number; pay: number } {
  const day = Math.floor(hourNow / 24);
  if (day <= lastDay) return { day: lastDay, pay: 0 };
  const days = Math.min(3, day - lastDay);
  return { day, pay: days * owned.reduce((a, p) => a + p.income, 0) };
}

/** Street events: what's going on in town now (the same for everyone in the room). */
export interface StreetEventDef {
  id: string;
  kind: "gator" | "mower" | "manatee" | "parade";
  at: Place;
  /** When it starts (game hour, 0..24) and how long it lasts (game hours). */
  hour: number;
  hours: number;
  text: string;
}

export function activeEvents(
  hourNow: number,
  events: StreetEventDef[],
): StreetEventDef[] {
  const h = ((hourNow % 24) + 24) % 24;
  return events.filter((e) => {
    const end = e.hour + e.hours;
    return end <= 24 ? h >= e.hour && h < end : h >= e.hour || h < end - 24;
  });
}
