// DTD: the police's interest in you, in stars (0 to 5). Crimes raise it;
// how far depends on what and whether an officer saw. Out of every
// officer's sight long enough, they give up and the stars are gone (the
// more stars, the longer they look). Each client keeps its own player's
// stars and runs the police chasing that player.

export type Crime =
  /** taking a car with someone in it */
  | "carjack"
  /** hitting someone with fists or a bat */
  | "assault"
  /** firing a gun where people are */
  | "gunfire"
  /** knocking someone out */
  | "knockout"
  /** someone down for good */
  | "downed"
  /** hitting a police officer (or their car) */
  | "hitCop"
  /** a police officer down */
  | "downedCop"
  /** running someone over */
  | "runOver";

interface CrimeRule {
  /** Raise to at least this many stars. */
  atLeast: number;
  /** ...and add this many on top, if it already was. */
  add: number;
  /** Only if an officer saw it. */
  needsCop: boolean;
}

export const CRIMES: Record<Crime, CrimeRule> = {
  carjack: { atLeast: 1, add: 0, needsCop: true },
  assault: { atLeast: 1, add: 0, needsCop: false },
  gunfire: { atLeast: 1, add: 0, needsCop: false },
  knockout: { atLeast: 1, add: 0, needsCop: false },
  downed: { atLeast: 2, add: 1, needsCop: false },
  hitCop: { atLeast: 2, add: 0, needsCop: false },
  downedCop: { atLeast: 3, add: 1, needsCop: false },
  runOver: { atLeast: 1, add: 0, needsCop: false },
};

export const MAX_STARS = 5;

/** Police cars on you at each level. */
export const COP_CARS = [0, 1, 2, 3, 4, 6];
/** How far an officer sees you from, at each level (m). */
export const SIGHT = [0, 60, 80, 100, 120, 140];

/** Seconds out of sight before they give up, at each level. */
export function searchSeconds(stars: number): number {
  return stars <= 0 ? 0 : 10 + stars * 6;
}

export class Wanted {
  stars = 0;
  /** Seconds left before they give up (only counts down out of sight). */
  searchLeft = 0;
  /** An officer can see you right now. */
  seen = false;
  /** Crimes since the stars last went to zero. */
  crimes = 0;

  /** A crime: returns the stars after it. */
  crime(kind: Crime, copSaw: boolean): number {
    const r = CRIMES[kind];
    if (r.needsCop && !copSaw) return this.stars;
    const before = this.stars;
    let s = Math.max(this.stars, r.atLeast);
    if (before >= r.atLeast) s = before + r.add;
    // being caught in the act on camera, so to speak, adds a little
    if (copSaw && before > 0 && r.add === 0 && kind !== "carjack")
      this.crimes++;
    if (this.crimes >= 6 && s < MAX_STARS) {
      s += 1;
      this.crimes = 0;
    }
    this.stars = Math.min(MAX_STARS, s);
    if (this.stars > before) this.searchLeft = searchSeconds(this.stars);
    return this.stars;
  }

  /** Each frame: whether any officer sees the player. Returns true when they give up. */
  update(dt: number, copSees: boolean): boolean {
    if (this.stars === 0) {
      this.seen = false;
      return false;
    }
    this.seen = copSees;
    if (copSees) {
      this.searchLeft = searchSeconds(this.stars);
      return false;
    }
    this.searchLeft -= dt;
    if (this.searchLeft <= 0) {
      this.clear();
      return true;
    }
    return false;
  }

  /** Busted, in hospital, or lost them. */
  clear(): void {
    this.stars = 0;
    this.searchLeft = 0;
    this.seen = false;
    this.crimes = 0;
  }

  /** Whether the stars flash (they're looking, but can't see you). */
  get searching(): boolean {
    return this.stars > 0 && !this.seen;
  }
}
