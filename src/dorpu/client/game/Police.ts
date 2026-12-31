// DTD: the Orlando-ish PD, as they chase one player. Each client runs the
// police after its own player (and sends them to the room, so friends see
// them too). Cruisers drive the roads to you (the GPS), then straight at
// you when close; at a stop the officers get out and come on foot. At one
// star they want to cuff you (and carry tasers); from two they shoot.

import {
  lineOfSight,
  personCapsule,
  rayCapsule,
  type Vec,
} from "../../engine/Hitscan";
import {
  CARS,
  carSpeed,
  newCar,
  newWalker,
  stepCar,
  stepWalker,
  type CarState,
  type WalkerState,
} from "../../engine/Physics";
import { planRoute } from "../../engine/Route";
import { COP_CARS, SIGHT } from "../../engine/Wanted";
import type { World } from "../../engine/World";

const COP_MODEL = 6;

export interface Cop {
  id: number;
  w: WalkerState;
  hp: number;
  /** In a car, on foot, knocked out (gets up), down for good. */
  state: "car" | "foot" | "ko" | "down";
  car: number;
  cooldown: number;
  downAt: number;
  koUntil: number;
  fallDir: number;
  look: number;
  /** Arms out, firing or tasing. */
  aiming: boolean;
  punch: number;
}

export interface CopCar {
  id: number;
  s: CarState;
  route: number[];
  routeAge: number;
  routeI: number;
  stuck: number;
  reverse: number;
  siren: boolean;
  leaving: boolean;
  spin: number;
}

export interface Target {
  x: number;
  y: number;
  z: number;
  driving: boolean;
  speed: number;
  /** Knocked out or downed: nobody needs to chase. */
  helpless: boolean;
}

export interface PoliceShot {
  from: Vec;
  to: Vec;
  hit: boolean;
  weapon: number;
  damage: number;
}

export interface PoliceFrame {
  sees: boolean;
  shots: PoliceShot[];
  /** Someone has hold of you. */
  cuffing: boolean;
  nearestSiren: number;
}

let nextId = 1;

/**
 * A shot from someone on foot at the target: more likely to hit up close,
 * at someone standing still, or on foot. (The police and quest goons share it.)
 */
export function fireAt(
  w: WalkerState,
  me: Target,
  tgt: Vec,
  d: number,
  tase = false,
  skill = 1,
): PoliceShot {
  const moving = Math.min(1, me.speed / 12);
  const chance =
    (tase ? 0.75 : 0.42) *
    skill *
    (1 - moving * 0.6) *
    (me.driving ? 0.7 : 1) *
    (1 - Math.min(0.5, d / 80));
  const hit = Math.random() < chance;
  const spread = hit ? 0 : 1.2;
  return {
    from: {
      x: w.x + Math.cos(w.heading) * 0.5,
      y: w.y + Math.sin(w.heading) * 0.5,
      z: w.z + 1.4,
    },
    to: {
      x: tgt.x + (Math.random() - 0.5) * spread * 2,
      y: tgt.y + (Math.random() - 0.5) * spread * 2,
      z: tgt.z + (Math.random() - 0.5) * spread,
    },
    hit,
    weapon: tase ? 5 : 2,
    damage: tase ? 100 : 9,
  };
}

export class Police {
  readonly cops: Cop[] = [];
  readonly cars: CopCar[] = [];
  private spawnTimer = 0;
  private cuffT = 0;

  constructor(private readonly world: World) {}

  clear(): void {
    this.cops.length = 0;
    this.cars.length = 0;
    this.cuffT = 0;
  }

  /** Cars head off (and vanish once out of sight) when the stars are gone. */
  standDown(): void {
    for (const c of this.cars) c.leaving = true;
    for (const p of this.cops) if (p.state === "foot") p.state = "car";
  }

  update(
    dt: number,
    clock: number,
    stars: number,
    me: Target,
    cam: { x: number; y: number; dirX: number; dirY: number },
  ): PoliceFrame {
    const out: PoliceFrame = {
      sees: false,
      shots: [],
      cuffing: false,
      nearestSiren: 0,
    };
    // more cars as the stars go up
    this.spawnTimer -= dt;
    const active = this.cars.filter((c) => !c.leaving).length;
    if (stars > 0 && active < COP_CARS[stars] && this.spawnTimer <= 0) {
      this.spawnTimer = 3;
      this.spawn(me, cam);
    }
    // cars
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      const d = Math.hypot(c.s.x - me.x, c.s.y - me.y);
      if ((c.leaving && d > 160) || d > 650) {
        this.removeCar(c);
        continue;
      }
      const crew = this.cops.filter((p) => p.car === c.id && p.state === "car");
      const occupied = crew.length > 0;
      if (occupied && stars > 0 && !c.leaving) this.driveAt(c, me, stars, dt);
      else if (occupied && c.leaving) this.wander(c, dt);
      else
        stepCar(
          this.world,
          CARS[COP_MODEL],
          c.s,
          { throttle: 0, steer: 0, handbrake: true },
          dt,
        );
      c.siren = occupied && stars > 0 && !c.leaving;
      c.spin += (carSpeed(c.s) * dt) / 0.36;
      if (c.siren)
        out.nearestSiren = Math.max(out.nearestSiren, 1 / (1 + (d / 60) ** 2));
      // pull up near someone on foot: out they get
      if (
        occupied &&
        !me.driving &&
        stars > 0 &&
        d < 22 &&
        Math.abs(carSpeed(c.s)) < 3
      ) {
        const lx = -Math.sin(c.s.heading);
        const ly = Math.cos(c.s.heading);
        crew.forEach((p, k) => {
          const side = k % 2 === 0 ? 1 : -1;
          p.w = newWalker(
            c.s.x + lx * 1.6 * side,
            c.s.y + ly * 1.6 * side,
            c.s.z,
            c.s.heading,
          );
          p.state = "foot";
        });
      }
    }
    // officers
    for (const p of this.cops) {
      if (p.state === "car") {
        const c = this.cars.find((x) => x.id === p.car);
        if (c) {
          p.w.x = c.s.x;
          p.w.y = c.s.y;
          p.w.z = c.s.z;
          p.w.heading = c.s.heading;
        }
        continue;
      }
      if (p.state === "ko") {
        if (p.koUntil <= clock) {
          p.state = "foot";
          p.hp = 60;
        }
        continue;
      }
      if (p.state === "down") continue;
      p.cooldown -= dt;
      p.punch = Math.max(0, p.punch - dt * 3);
      const dx = me.x - p.w.x;
      const dy = me.y - p.w.y;
      const d = Math.hypot(dx, dy);
      // back in the car when you've driven off
      const car = this.cars.find((x) => x.id === p.car);
      if ((me.driving && d > 25) || stars === 0) {
        if (car && Math.hypot(car.s.x - p.w.x, car.s.y - p.w.y) < 40) {
          p.state = "car";
          continue;
        }
      }
      const eye = { x: p.w.x, y: p.w.y, z: p.w.z + 1.6 };
      const tgt = { x: me.x, y: me.y, z: me.z + 1.2 };
      const sees =
        d < SIGHT[Math.max(1, stars)] && lineOfSight(this.world, eye, tgt);
      if (sees) out.sees = true;
      p.aiming = false;
      let mx = 0;
      let my = 0;
      let run = true;
      if (stars > 0 && !me.helpless) {
        const shoot = stars >= 2 && sees && d < 38 && d > 2.5;
        const tase = stars === 1 && sees && d < 9 && d > 2.2 && !me.driving;
        if (shoot || tase) {
          p.aiming = true;
          p.w.heading = Math.atan2(dy, dx);
          if (p.cooldown <= 0) {
            p.cooldown = tase ? 2.5 : 0.8 + Math.random() * 0.7;
            out.shots.push(fireAt(p.w, me, tgt, d, tase));
          }
          if (d > 10) {
            mx = dx / d;
            my = dy / d;
            run = false;
          }
        } else if (d > 1.3) {
          mx = dx / d;
          my = dy / d;
        }
        // hands on: cuffing someone who's stopped (only at one or two stars)
        if (d < 1.6 && stars <= 2 && !me.driving && me.speed < 2.5) {
          out.cuffing = true;
          p.punch = 0;
        } else if (d < 1.6 && p.cooldown <= 0 && !me.driving) {
          p.cooldown = 0.9;
          p.punch = 1;
          out.shots.push({
            from: eye,
            to: tgt,
            hit: true,
            weapon: 0,
            damage: 12,
          });
        }
      }
      stepWalker(this.world, p.w, { mx, my, run, jump: false }, dt);
    }
    this.cuffT = out.cuffing ? this.cuffT + dt : 0;
    out.cuffing = this.cuffT > 1.3;
    // sight from the cars too
    if (!out.sees && stars > 0) {
      for (const c of this.cars) {
        if (c.leaving) continue;
        const d = Math.hypot(c.s.x - me.x, c.s.y - me.y);
        if (
          d < SIGHT[stars] &&
          lineOfSight(
            this.world,
            { x: c.s.x, y: c.s.y, z: c.s.z + 1.4 },
            { x: me.x, y: me.y, z: me.z + 1.2 },
          )
        ) {
          out.sees = true;
          break;
        }
      }
    }
    return out;
  }

  private removeCar(c: CopCar): void {
    this.cars.splice(this.cars.indexOf(c), 1);
    for (let i = this.cops.length - 1; i >= 0; i--) {
      const p = this.cops[i];
      if (
        p.car === c.id &&
        (p.state === "car" || p.state === "down" || p.state === "ko")
      )
        this.cops.splice(i, 1);
      else if (p.car === c.id) p.car = -1;
    }
  }

  private spawn(
    me: Target,
    cam: { x: number; y: number; dirX: number; dirY: number },
  ): void {
    // a road out of sight: behind the camera, 140 to 230 m away
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.atan2(-cam.dirY, -cam.dirX) + (Math.random() - 0.5) * 2.2;
      const r = 140 + Math.random() * 90;
      const x = me.x + Math.cos(a) * r;
      const y = me.y + Math.sin(a) * r;
      if (!this.world.inside(x, y)) continue;
      const n = this.world.nearestRoad(x, y, 80);
      if (!n) continue;
      const e = this.world.edges[n.e];
      const p = this.world.pointOn(e, n.along, 3);
      const toMe = Math.atan2(me.y - p.y, me.x - p.x);
      const heading =
        Math.cos(toMe - p.heading) > 0 ? p.heading : p.heading + Math.PI;
      const car: CopCar = {
        id: nextId++,
        s: newCar(p.x, p.y, p.h, heading),
        route: [],
        routeAge: 99,
        routeI: 0,
        stuck: 0,
        reverse: 0,
        siren: true,
        leaving: false,
        spin: 0,
      };
      this.cars.push(car);
      for (let k = 0; k < 2; k++) {
        this.cops.push({
          id: nextId++,
          w: newWalker(p.x, p.y, p.h, heading),
          hp: 100,
          state: "car",
          car: car.id,
          cooldown: 1,
          downAt: 0,
          koUntil: 0,
          fallDir: 1,
          look: Math.floor(Math.random() * 1e6),
          aiming: false,
          punch: 0,
        });
      }
      return;
    }
  }

  /** Drive at the player: by the roads when far, straight at them when near. */
  private driveAt(c: CopCar, me: Target, stars: number, dt: number): void {
    const spec = CARS[COP_MODEL];
    const s = c.s;
    const d = Math.hypot(me.x - s.x, me.y - s.y);
    let tx = me.x;
    let ty = me.y;
    if (d > 70) {
      c.routeAge += dt;
      if (c.routeAge > 2.5 || c.route.length === 0) {
        c.routeAge = 0;
        // (up on the I-4 viaduct or under it: from and to the right one)
        const plan = planRoute(this.world, s.x, s.y, me.x, me.y, {
          fromRaised: s.z > 3,
          toRaised: me.z > 3,
        });
        c.route = plan ? plan.pts : [];
        c.routeI = 0;
      }
      // the next route point at least 18 m ahead
      while (
        c.routeI < c.route.length - 2 &&
        Math.hypot(c.route[c.routeI] - s.x, c.route[c.routeI + 1] - s.y) < 18
      )
        c.routeI += 2;
      if (c.route.length) {
        tx = c.route[c.routeI];
        ty = c.route[c.routeI + 1];
      }
    }
    const want = Math.atan2(ty - s.y, tx - s.x);
    let diff = want - s.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const speed = carSpeed(s);
    let throttle = Math.abs(diff) > 1.2 ? 0.4 : 1;
    // stop short of someone on foot (unless it's come to ramming)
    if (!me.driving && d < 14 && stars < 3) throttle = speed > 1 ? -1 : 0;
    if (me.driving && d < 30 && stars < 3)
      throttle = Math.min(throttle, me.speed / 20 + 0.3);
    // stuck against something: back up a moment
    if (Math.abs(speed) < 1 && throttle > 0.3) c.stuck += dt;
    else c.stuck = Math.max(0, c.stuck - dt);
    if (c.stuck > 1.5) {
      c.reverse = 1.4;
      c.stuck = 0;
    }
    let steer = Math.max(-1, Math.min(1, -diff * 2));
    if (c.reverse > 0) {
      c.reverse -= dt;
      throttle = -1;
      steer = -steer;
    }
    stepCar(
      this.world,
      spec,
      s,
      { throttle, steer, handbrake: Math.abs(diff) > 1.4 && speed > 12 },
      dt,
    );
  }

  private wander(c: CopCar, dt: number): void {
    stepCar(
      this.world,
      CARS[COP_MODEL],
      c.s,
      { throttle: 0.6, steer: 0, handbrake: false },
      dt,
    );
  }

  /** The first officer a ray hits (for the player's shots), and how far. */
  raycast(o: Vec, d: Vec, max: number): { cop: Cop; dist: number } | null {
    let best: { cop: Cop; dist: number } | null = null;
    for (const p of this.cops) {
      if (p.state === "car") continue;
      const [a, b, r] = personCapsule(
        p.w.x,
        p.w.y,
        p.w.z,
        p.state === "down" || p.state === "ko",
        p.w.heading,
      );
      const t = rayCapsule(o, d, a, b, r);
      if (t !== null && t < max && (!best || t < best.dist))
        best = { cop: p, dist: t };
    }
    return best;
  }
}
