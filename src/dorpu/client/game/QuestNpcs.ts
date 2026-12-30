// DTD: the people a quest puts in the city: a rival's goons who fight (on
// the police's own rules for moving and shooting), and tourists who follow
// whoever promised them a free breakfast. The one running the quest owns
// them and sends them to the room, so friends see them and can hit them.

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

export type NpcKind = "goon" | "worker" | "snowbird" | "tourist";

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
}

/** How far a goon can see, and shoot. */
const GOON_SIGHT = 55;
const GOON_RANGE = 34;
/** Unarmed ones a quest sets on you come from this far, seen or not. */
const HUNT = 130;
/** Tourists start following anyone this close. */
const RECRUIT = 4.5;

let nextId = 7000;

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
        hp: def.kind === "goon" ? 70 : 40,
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
      });
    }
  }

  /** Who's still on their feet, by group (KO'd and down don't count). */
  standing(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const n of this.list) {
      out[n.group] ??= 0;
      if (n.state !== "down" && n.state !== "ko") out[n.group]++;
    }
    return out;
  }

  positions(): Record<string, { x: number; y: number }[]> {
    const out: Record<string, { x: number; y: number }[]> = {};
    for (const n of this.list) {
      if (n.state === "down" || n.state === "ko") continue;
      (out[n.group] ??= []).push({ x: n.w.x, y: n.w.y });
    }
    return out;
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
    friends: { pid: number; x: number; y: number }[],
  ): PoliceShot[] {
    const shots: PoliceShot[] = [];
    for (const n of this.list) {
      if (n.state === "ko") {
        if (n.koUntil <= clock) {
          n.state = n.hostile ? "fight" : "idle";
          n.hp = 30;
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
      if (n.hostile) {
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
      } else if (n.kind === "tourist") {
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
          const L =
            n.leader === 0 ? me : friends.find((p) => p.pid === n.leader);
          if (!L) n.state = "idle";
          else {
            // a little behind, each at their own spot
            const k = this.list
              .filter((o) => o.state === "follow" && o.leader === n.leader)
              .indexOf(n);
            const ox = Math.cos(k * 2.3) * (1.6 + (k % 3) * 0.7);
            const oy = Math.sin(k * 2.3) * (1.6 + (k % 3) * 0.7);
            const tx = L.x + ox;
            const ty = L.y + oy;
            const d = Math.hypot(tx - n.w.x, ty - n.w.y);
            if (d > 45) {
              // they caught a trolley: there they are again, a little behind
              const at = this.clear2(tx, ty);
              n.w = newWalker(
                at.x,
                at.y,
                this.world.surface(at.x, at.y, 50).h,
                n.w.heading,
              );
            } else if (d > 0.8) {
              mx = (tx - n.w.x) / d;
              my = (ty - n.w.y) / d;
              run = d > 4;
            }
          }
        } else {
          this.idle(n, dt);
        }
      } else {
        this.idle(n, dt);
      }
      if (n.state === "idle" && n.kind !== "goon") {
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
    n.hp -= damage;
    if (n.hostile) n.state = "fight";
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
