// DTD: the weapons. Shared by the client (firing) and the server (checking
// that a hit it's told about was possible).

export interface WeaponSpec {
  id: number;
  name: string;
  /** Damage per hit (per pellet for spread guns), out of 100. */
  damage: number;
  /** Seconds between shots (or swings). */
  cooldown: number;
  /** Metres. */
  range: number;
  pellets: number;
  /** Radians of spread. */
  spread: number;
  melee: boolean;
  /** Shots per magazine (0: no ammo, e.g. fists). */
  mag: number;
  reload: number;
  /** How loud it is (how far the police hear it, metres). */
  noise: number;
  /** Melee hits knock people about but draw no blood. */
  bleeds: boolean;
}

export const WEAPONS: WeaponSpec[] = [
  {
    id: 0,
    name: "Fists",
    damage: 12,
    cooldown: 0.45,
    range: 1.9,
    pellets: 1,
    spread: 0,
    melee: true,
    mag: 0,
    reload: 0,
    noise: 0,
    bleeds: false,
  },
  {
    id: 1,
    name: "Bat",
    damage: 30,
    cooldown: 0.75,
    range: 2.4,
    pellets: 1,
    spread: 0,
    melee: true,
    mag: 0,
    reload: 0,
    noise: 0,
    bleeds: false,
  },
  {
    id: 2,
    name: "Pistol",
    damage: 22,
    cooldown: 0.26,
    range: 70,
    pellets: 1,
    spread: 0.012,
    melee: false,
    mag: 12,
    reload: 1.3,
    noise: 80,
    bleeds: true,
  },
  {
    id: 3,
    name: "SMG",
    damage: 11,
    cooldown: 0.08,
    range: 50,
    pellets: 1,
    spread: 0.04,
    melee: false,
    mag: 32,
    reload: 1.8,
    noise: 100,
    bleeds: true,
  },
  {
    id: 4,
    name: "Shotgun",
    damage: 12,
    cooldown: 0.95,
    range: 24,
    pellets: 8,
    spread: 0.1,
    melee: false,
    mag: 6,
    reload: 2.2,
    noise: 120,
    bleeds: true,
  },
];

/** A player's health; at 0 they're knocked out. */
export const MAX_HP = 100;
/** How long someone who went down stays there before they're gone (s). */
export const BODY_SECONDS = 45;

/**
 * Whether a reported hit could have happened: the server's light check
 * (friends-only, so it only stops the obviously impossible).
 */
export function plausibleHit(
  w: WeaponSpec | undefined,
  dmg: number,
  dist: number,
  /** How far behind the positions it's comparing may be (metres). */
  slack: number,
): boolean {
  if (!w) return false;
  if (!(dmg > 0) || dmg > w.damage * w.pellets + 0.001) return false;
  return dist <= w.range + slack;
}
