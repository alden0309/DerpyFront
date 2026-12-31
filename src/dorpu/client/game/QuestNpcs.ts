// DTD: the people (and animals) a quest puts in the city: a rival's goons
// who fight (on the police's own rules for moving and shooting), tourists
// who follow whoever promised them a free breakfast, and alligators: they
// sun themselves by their pond and snap at anyone who comes too close,
// until someone gets a noose on one and it trails along behind them; Big
// Tony runs for it, until he tires or a car knocks the wind out of him.
// A quest giver can come along in person (and gets in the car with you,
// like the tourists do); guards pace their beat, looking about; a thief
// runs for it. The one running the quest owns them and sends them to the
// room, so friends see them and can hit them.

import {
  lineOfSight,
  personCapsule,
  rayCapsule,
  type Vec,
} from "../../engine/Hitscan";
import { newWalker, stepWalker, type WalkerState } from "../../engine/Physics";
import { hash, rng } from "../../engine/Rng";
import type { World } from "../../engine/World";
import { fireAt, type PoliceShot, type Target } from "./Police";

export type NpcKind =
  | "goon"
  | "worker"
  | "snowbird"
  | "tourist"
  | "gator"
  | "giver"
  | "guard";

export interface Npc {
  id: number;
  group: string;
  kind: NpcKind;
  armed: boolean;
  /** Comes for the players (goons always; a quest can set others on you). */
  hostile: boolean;
  w: WalkerState;
  hp: number;
  state: "idle" | "follow" | "fight" | "ko" | "down";
  /** Who they follow (a player's pid; 0 is this player). */
  leader: number;
  home: { x: number; y: number };
  cooldown: number;
  downAt: number;
  koUntil: number;
  fallDir: number;
  look: number;
  aiming: boolean;
  punch: number;
  wander: number;
  /** Gators: Big Tony's size, running from you, and his wind. */
  big: boolean;
  flee: boolean;
  stamina: number;
  restUntil: number;
  /** A quest giver in person: whose looks. */
  as: string;
  /** Guards: the other end of their beat (null: they stand), where they're headed, a pause at each end. */
  patrol: { x: number; y: number } | null;
  out: boolean;
  pause: number;
  /** In the car with whoever they follow: which seat (1 beside the driver, 2 and 3 behind). */
  riding: boolean;
  seat: number;
}

/** Tag-alongs who'll get in a car with you (not a gator on a rope). */
const RIDES = new Set<NpcKind>(["tourist", "giver", "snowbird"]);

/** How far a goon can see, and shoot. */
const GOON_SIGHT = 55;
const GOON_RANGE = 34;
/** Unarmed ones a quest sets on you come from this far, seen or not. */
const HUNT = 130;
/** Tourists start following anyone this close. */
const RECRUIT = 4.5;

let nextId = 7000;

/** A friend in the room, as the quest's people see them. */
export interface Friend {
  pid: number;
  x: number;
  y: number;
  driving?: boolean;
}

export class QuestNpcs {
  readonly list: Npc[] = [];

  constructor(private readonly world: World) {}

  clear(): void {
    this.list.length = 0;
  }

  spawn(
    def: {
      group: string;
      kind: NpcKind;
      count: number;
      armed?: boolean;
      hostile?: boolean;
      spread?: number;
      big?: boolean;
      flee?: boolean;
      as?: string;
      patrol?: { x: number; y: number };
    },
    x: number,
    y: number,
  ): void {
    const r = rng(
      hash(Math.round(x * 7), Math.round(y * 13) + this.list.length),
    );
    const spread = def.spread ?? 3;
    for (let i = 0; i < def.count; i++) {
      // round the place, on open ground
      let px = x;
      let py = y;
      for (let tries = 0; tries < 8; tries++) {
        const a = r() * Math.PI * 2;
        const d = spread * (0.3 + r() * 0.7);
        px = x + Math.cos(a) * d;
        py = y + Math.sin(a) * d;
        if (!this.world.solidAt(px, py, 1) && !this.world.inWater(px, py))
          break;
      }
      const h = this.world.surface(px, py, 50).h;
      this.list.push({
        id: nextId++,
        group: def.group,
        kind: def.kind,
        armed: !!def.armed,
        hostile: def.hostile ?? def.kind === "goon",
        w: newWalker(px, py, h, r() * Math.PI * 2),
        hp:
          def.kind === "gator"
            ? 300
            : def.kind === "goon" && !def.flee
              ? 70
              : def.flee
                ? 24
                : 40,
        state: "idle",
        leader: -1,
        home: { x: px, y: py },
        cooldown: 1 + r(),
        downAt: 0,
        koUntil: 0,
        fallDir: 1,
        look: Math.floor(r() * 1e6),
        aiming: false,
        punch: 0,
        wander: r() * 6,
        big: !!def.big,
        flee: !!def.flee,
        stamina: def.kind === "gator" ? 20 : 12,
        restUntil: 0,
        as: def.as ?? "",
        // each paces a line as long as the one given, from where they stand
        patrol: def.patrol
          ? { x: def.patrol.x + (px - x), y: def.patrol.y + (py - y) }
          : null,
        out: true,
        pause: r() * 2,
        riding: false,
        seat: 0,
      });
    }
  }

  /** Who's still on their feet, by group (KO'd and down don't count). */
  standing(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const n of this.list) {
      out[n.group] ??= 0;
      // a stunned gator's still very much alive
      if (n.state !== "down" && (n.state !== "ko" || n.kind === "gator"))
        out[n.group]++;
    }
    return out;
  }

  positions(): Record<string, { x: number; y: number; h: number }[]> {
    const out: Record<string, { x: number; y: number; h: number }[]> = {};
    for (const n of this.list) {
      if (n.state === "down" || (n.state === "ko" && n.kind !== "gator"))
        continue;
      (out[n.group] ??= []).push({ x: n.w.x, y: n.w.y, h: n.w.heading });
    }
    return out;
  }

  /** How many of each group are down for good. */
  downed(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const n of this.list)
      if (n.state === "down") out[n.group] = (out[n.group] ?? 0) + 1;
    return out;
  }

  /**
   * A noose on them: those of the group nearest a player (or the nearest
   * one, if none's close) follow that player now, in group `into`.
   */
  catch(
    group: string,
    into: string,
    players: { pid: number; x: number; y: number }[],
  ): void {
    const free = this.list.filter(
      (n) => n.group === group && n.state !== "down",
    );
    let best: { n: Npc; pid: number; d: number } | null = null;
    for (const n of free)
      for (const p of players) {
        const d = Math.hypot(p.x - n.w.x, p.y - n.w.y);
        if (!best || d < best.d) best = { n, pid: p.pid, d };
      }
    if (!best) return;
    const n = best.n;
    n.group = into;
    n.state = "follow";
    n.leader = best.pid;
    n.flee = false;
    n.hostile = false;
  }

  /** Into the back of the truck: gone from the street. */
  stow(group: string): void {
    for (let i = this.list.length - 1; i >= 0; i--)
      if (this.list[i].group === group) this.list.splice(i, 1);
  }

  /** The gators on a rope behind someone: who's pulling them (pid) and where they are. */
  roped(): { leader: number; n: Npc }[] {
    return this.list
      .filter((n) => n.kind === "gator" && n.state === "follow")
      .map((n) => ({ leader: n.leader, n }));
  }

  /**
   * Each frame. `players`: this player (pid 0) and friends; goons pick the
   * nearest they can see, but only shoot at this player (each client takes
   * its own hits). Returns the goons' shots at this player.
   */
  update(
    dt: number,
    clock: number,
    me: Target,
    friends: Friend[],
  ): PoliceShot[] {
    const shots: PoliceShot[] = [];
    for (const n of this.list) {
      if (n.riding) {
        this.ride(n, me, friends);
        continue;
      }
      if (n.state === "ko") {
        if (n.koUntil <= clock) {
          if (n.kind === "gator") n.state = n.leader >= 0 ? "follow" : "idle";
          else {
            n.state = n.hostile ? "fight" : "idle";
            n.hp = 30;
          }
        }
        continue;
      }
      if (n.state === "down") continue;
      n.cooldown -= dt;
      n.punch = Math.max(0, n.punch - dt * 3);
      n.aiming = false;
      let mx = 0;
      let my = 0;
      let run = false;
      if (n.kind === "gator") {
        const g = this.gator(n, dt, clock, me, friends, shots);
        mx = g.mx;
        my = g.my;
        run = g.run;
      } else if (n.flee) {
        const g = this.runAway(n, dt, clock, me, friends, 60);
        mx = g.mx;
        my = g.my;
        run = g.run;
      } else if (n.hostile) {
        const dx = me.x - n.w.x;
        const dy = me.y - n.w.y;
        const d = Math.hypot(dx, dy);
        const eye = { x: n.w.x, y: n.w.y, z: n.w.z + 1.6 };
        const tgt = { x: me.x, y: me.y, z: me.z + 1.2 };
        const sees =
          d < GOON_SIGHT && !me.helpless && lineOfSight(this.world, eye, tgt);
        // seen, or (for those who come with fists) near enough to know
        // where you are: they come for you
        if (sees || (!n.armed && d < HUNT && !me.helpless)) n.state = "fight";
        if (n.state === "fight" && !me.helpless) {
          if (n.armed && sees && d < GOON_RANGE && d > 2.5) {
            n.aiming = true;
            n.w.heading = Math.atan2(dy, dx);
            if (n.cooldown <= 0) {
              n.cooldown = 1.0 + Math.random() * 0.9;
              shots.push(fireAt(n.w, me, tgt, d, false, 0.8));
            }
            // close in to about twelve metres, then hold and fire
            if (d > 12) {
              mx = dx / d;
              my = dy / d;
            }
          } else if (d > 1.4) {
            mx = dx / d;
            my = dy / d;
            run = true;
          } else if (n.cooldown <= 0 && !me.driving) {
            // a swing, up close
            n.cooldown = 1.0;
            n.punch = 1;
            shots.push({
              from: eye,
              to: tgt,
              hit: true,
              weapon: 0,
              damage: 10,
            });
          }
        }
      } else if (n.patrol || n.kind === "guard") {
        // anyone with a beat walks it (guards, the neighbourhood watch)
        const g = this.beat(n, dt);
        mx = g.mx;
        my = g.my;
      } else if (n.kind === "tourist" || n.kind === "giver") {
        // anyone close enough gets them: "free breakfast?"
        if (n.state === "idle") {
          if (Math.hypot(me.x - n.w.x, me.y - n.w.y) < RECRUIT) {
            n.state = "follow";
            n.leader = 0;
          } else {
            const f = friends.find(
              (p) => Math.hypot(p.x - n.w.x, p.y - n.w.y) < RECRUIT,
            );
            if (f) {
              n.state = "follow";
              n.leader = f.pid;
            }
          }
        }
        if (n.state === "follow") {
          const f = this.follow(n, me, friends, 1.6);
          mx = f.mx;
          my = f.my;
          run = f.run;
        } else {
          this.idle(n, dt);
        }
      } else {
        this.idle(n, dt);
      }
      if (
        n.state === "idle" &&
        n.kind !== "goon" &&
        n.kind !== "guard" &&
        !n.patrol &&
        !n.flee
      ) {
        const dx = n.home.x - n.w.x;
        const dy = n.home.y - n.w.y;
        const d = Math.hypot(dx, dy);
        if (d > 3) {
          mx = dx / d;
          my = dy / d;
        }
      }
      stepWalker(this.world, n.w, { mx, my, run, jump: false }, dt);
    }
    return shots;
  }

  /** Who they follow, if anyone (this player is pid 0). */
  private leaderOf(n: Npc, me: Target, friends: Friend[]) {
    if (n.leader === 0)
      return { x: me.x, y: me.y, z: me.z, driving: me.driving };
    const f = friends.find((p) => p.pid === n.leader);
    return f
      ? {
          x: f.x,
          y: f.y,
          z: this.world.surface(f.x, f.y, 50).h,
          driving: !!f.driving,
        }
      : null;
  }

  /** In the car: along for the ride, out beside it when the driver gets out. */
  private ride(n: Npc, me: Target, friends: Friend[]): void {
    const L = this.leaderOf(n, me, friends);
    if (L && L.driving) {
      n.w.x = L.x;
      n.w.y = L.y;
      n.w.z = L.z;
      n.w.vx = 0;
      n.w.vy = 0;
      return;
    }
    n.riding = false;
    const at = this.clear2(
      (L?.x ?? n.w.x) + Math.cos(n.seat * 2.1) * 2.4,
      (L?.y ?? n.w.y) + Math.sin(n.seat * 2.1) * 2.4,
    );
    n.w = newWalker(
      at.x,
      at.y,
      this.world.surface(at.x, at.y, 50).h,
      n.w.heading,
    );
  }

  /** Into the car of whoever they follow, if there's a seat. */
  private board(n: Npc): boolean {
    const taken = new Set(
      this.list
        .filter((o) => o.riding && o.leader === n.leader)
        .map((o) => o.seat),
    );
    for (let seat = 1; seat <= 3; seat++)
      if (!taken.has(seat)) {
        n.riding = true;
        n.seat = seat;
        return true;
      }
    return false;
  }

  /** Those riding with someone: who's driving (pid), the seat, and who. */
  riders(): { leader: number; seat: number; n: Npc }[] {
    return this.list
      .filter((n) => n.riding)
      .map((n) => ({ leader: n.leader, seat: n.seat, n }));
  }

  /** A guard on their beat: walk to one end, stop and look about, walk back. */
  private beat(n: Npc, dt: number): { mx: number; my: number } {
    if (!n.patrol) {
      this.idle(n, dt);
      return { mx: 0, my: 0 };
    }
    if (n.pause > 0) {
      n.pause -= dt;
      // a slow look one way, then the other
      n.w.heading += Math.sin(n.pause * 1.6) * dt * 0.9;
      return { mx: 0, my: 0 };
    }
    const t = n.out ? n.patrol : n.home;
    const dx = t.x - n.w.x;
    const dy = t.y - n.w.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.8) {
      n.out = !n.out;
      n.pause = 2.5;
      return { mx: 0, my: 0 };
    }
    return { mx: dx / d, my: dy / d };
  }

  /** After whoever they follow: a little behind, each at their own spot. */
  private follow(
    n: Npc,
    me: Target,
    friends: Friend[],
    gap: number,
  ): { mx: number; my: number; run: boolean } {
    const L = this.leaderOf(n, me, friends);
    if (!L) {
      n.state = "idle";
      return { mx: 0, my: 0, run: false };
    }
    // they drive off: get in, if they're close and there's room
    if (
      L.driving &&
      RIDES.has(n.kind) &&
      Math.hypot(L.x - n.w.x, L.y - n.w.y) < 8 &&
      this.board(n)
    )
      return { mx: 0, my: 0, run: false };
    const k = this.list
      .filter((o) => o.state === "follow" && o.leader === n.leader)
      .indexOf(n);
    const ox = Math.cos(k * 2.3) * (gap + (k % 3) * 0.7);
    const oy = Math.sin(k * 2.3) * (gap + (k % 3) * 0.7);
    const tx = L.x + ox;
    const ty = L.y + oy;
    const d = Math.hypot(tx - n.w.x, ty - n.w.y);
    if (d > 45) {
      // they caught a trolley (or got dragged): there they are again, a little behind
      const at = this.clear2(tx, ty);
      n.w = newWalker(
        at.x,
        at.y,
        this.world.surface(at.x, at.y, 50).h,
        n.w.heading,
      );
      return { mx: 0, my: 0, run: false };
    }
    // on a rope: never further than its length behind (dragged through
    // whatever's in the way)
    if (n.kind === "gator" && d > 7) {
      const k2 = 1 - 6 / d;
      n.w.x += (tx - n.w.x) * k2;
      n.w.y += (ty - n.w.y) * k2;
      n.w.z = this.world.surface(n.w.x, n.w.y, 50).h;
    }
    if (d > 0.8)
      return { mx: (tx - n.w.x) / d, my: (ty - n.w.y) / d, run: d > 4 };
    return { mx: 0, my: 0, run: false };
  }

  /**
   * A gator: on a rope, it trails along; Big Tony runs from anyone near
   * until his wind goes (a few seconds' rest, then off again); the rest
   * sun themselves by their pond, and snap at whoever comes too close.
   */
  private gator(
    n: Npc,
    dt: number,
    clock: number,
    me: Target,
    friends: Friend[],
    shots: PoliceShot[],
  ): { mx: number; my: number; run: boolean } {
    if (n.state === "follow") return this.follow(n, me, friends, 2.6);
    const reach = n.big ? 3.2 : 2.4;
    // a snap at this player, if they're in reach
    const dme = Math.hypot(me.x - n.w.x, me.y - n.w.y);
    if (dme < reach && !me.helpless && !me.driving && n.cooldown <= 0) {
      n.cooldown = 1.3;
      n.punch = 1;
      n.w.heading = Math.atan2(me.y - n.w.y, me.x - n.w.x);
      shots.push({
        from: { x: n.w.x, y: n.w.y, z: n.w.z + 0.4 },
        to: { x: me.x, y: me.y, z: me.z + 0.6 },
        hit: true,
        weapon: 0,
        damage: n.big ? 18 : 12,
      });
    }
    if (n.flee) return this.runAway(n, dt, clock, me, friends, 75);
    this.idle(n, dt);
    return { mx: 0, my: 0, run: false };
  }

  /**
   * Running from whoever's nearest (within `range`), turning off whatever's
   * in the way, until their wind goes: then a rest, and off again.
   */
  private runAway(
    n: Npc,
    dt: number,
    clock: number,
    me: Target,
    friends: Friend[],
    range: number,
  ): { mx: number; my: number; run: boolean } {
    let near = { x: me.x, y: me.y, d: Math.hypot(me.x - n.w.x, me.y - n.w.y) };
    for (const f of friends) {
      const d = Math.hypot(f.x - n.w.x, f.y - n.w.y);
      if (d < near.d) near = { x: f.x, y: f.y, d };
    }
    const gator = n.kind === "gator";
    if (clock < n.restUntil || near.d > range) {
      if (near.d < range)
        n.w.heading = Math.atan2(near.y - n.w.y, near.x - n.w.x);
      return { mx: 0, my: 0, run: false };
    }
    n.stamina -= dt;
    if (n.stamina <= 0) {
      // winded: a stop to pant a while
      n.stamina = gator ? 16 : 10;
      n.restUntil = clock + (gator ? 6 : 4);
      return { mx: 0, my: 0, run: false };
    }
    const away = Math.atan2(n.w.y - near.y, n.w.x - near.x);
    for (const turn of [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.4, -2.4]) {
      const a = away + turn;
      const px = n.w.x + Math.cos(a) * 2.5;
      const py = n.w.y + Math.sin(a) * 2.5;
      if (
        !this.world.solidAt(px, py, n.w.z + 0.5) &&
        (gator || !this.world.inWater(px, py))
      )
        return { mx: Math.cos(a), my: Math.sin(a), run: true };
    }
    return { mx: 0, my: 0, run: false };
  }

  /** Standing about: now and then a turn. */
  private idle(n: Npc, dt: number): void {
    n.wander -= dt;
    if (n.wander <= 0) {
      n.wander = 3 + Math.random() * 5;
      n.w.heading += (Math.random() - 0.5) * 2;
    }
  }

  /** The nearest open ground to a point. */
  private clear2(x: number, y: number): { x: number; y: number } {
    for (let r = 0; r < 12; r += 1.5) {
      for (let a = 0; a < 6; a++) {
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (!this.world.solidAt(px, py, 1)) return { x: px, y: py };
      }
    }
    return { x, y };
  }

  /** Hit by a shot or a swing (or a car): down for good from guns, knocked out otherwise. */
  hurt(
    n: Npc,
    damage: number,
    gun: boolean,
    dx: number,
    dy: number,
    clock: number,
  ): "ko" | "down" | null {
    if (n.state === "down" || n.state === "ko") return null;
    if (n.kind === "gator") {
      // tough old things: a car knocks the wind out of one for a while;
      // only enough lead puts one down for good
      if (gun) n.hp -= damage;
      else if (damage >= 60) {
        n.state = "ko";
        n.koUntil = clock + 7;
        n.stamina = 16;
        return "ko";
      }
      if (n.hp > 0) return null;
      n.state = "down";
      n.downAt = clock;
      return "down";
    }
    n.hp -= damage;
    if (n.hostile) n.state = "fight";
    // a runner who takes a swing stumbles a moment
    if (n.flee && n.hp > 0) n.restUntil = Math.max(n.restUntil, clock + 1.2);
    if (n.hp > 0) return null;
    n.fallDir =
      Math.cos(n.w.heading) * dx + Math.sin(n.w.heading) * dy > 0 ? -1 : 1;
    n.downAt = clock;
    if (gun) {
      n.state = "down";
      return "down";
    }
    n.state = "ko";
    n.koUntil = clock + 20;
    return "ko";
  }

  /** The first one a ray hits (for the player's shots), and how far. */
  raycast(o: Vec, d: Vec, max: number): { npc: Npc; dist: number } | null {
    let best: { npc: Npc; dist: number } | null = null;
    for (const n of this.list) {
      if (n.riding) continue;
      const [a, b, r] = personCapsule(
        n.w.x,
        n.w.y,
        n.w.z,
        n.state === "down" || n.state === "ko",
        n.w.heading,
      );
      const t = rayCapsule(o, d, a, b, r);
      if (t !== null && t < max && (!best || t < best.dist))
        best = { npc: n, dist: t };
    }
    return best;
  }
}
