// DTD: how people and cars move. Arcade, not simulation: cars grip until the
// handbrake lets them slide, nothing rolls over, and the viaduct's barriers
// always hold. Pure logic (the world is engine/World.ts), so the client and
// the tests run exactly the same code.

import { WATER_LEVEL, type World } from "./World";

// ------------------------------------------------------------------ cars

export type CarKind =
  | "car"
  | "cop"
  | "cart"
  | "van"
  | "sport"
  | "taxi"
  | "suv"
  | "truck"
  | "mower";

export interface CarSpec {
  id: number;
  name: string;
  kind: CarKind;
  /** m/s */
  maxSpeed: number;
  accel: number;
  brake: number;
  /** How quickly sideways sliding dies (per second). */
  grip: number;
  len: number;
  wid: number;
  height: number;
  wheelbase: number;
  /** Max steering angle (radians). */
  steer: number;
  seats: number;
}

/** The city's cars: every one an invented make. */
export const CARS: CarSpec[] = [
  {
    id: 0,
    name: "Bumbler Sedan",
    kind: "car",
    maxSpeed: 38,
    accel: 9,
    brake: 22,
    grip: 7,
    len: 4.4,
    wid: 1.9,
    height: 1.45,
    wheelbase: 2.7,
    steer: 0.6,
    seats: 4,
  },
  {
    id: 1,
    name: "Pipsqueak Hatch",
    kind: "car",
    maxSpeed: 34,
    accel: 10,
    brake: 22,
    grip: 8,
    len: 3.8,
    wid: 1.8,
    height: 1.5,
    wheelbase: 2.4,
    steer: 0.65,
    seats: 4,
  },
  {
    id: 2,
    name: "Swampmaster Pickup",
    kind: "van",
    maxSpeed: 36,
    accel: 8,
    brake: 20,
    grip: 6,
    len: 5.2,
    wid: 2.0,
    height: 1.8,
    wheelbase: 3.2,
    steer: 0.55,
    seats: 2,
  },
  {
    id: 3,
    name: "Snoozebus Van",
    kind: "van",
    maxSpeed: 30,
    accel: 6.5,
    brake: 18,
    grip: 5.5,
    len: 5.0,
    wid: 2.0,
    height: 2.2,
    wheelbase: 3.1,
    steer: 0.55,
    seats: 6,
  },
  {
    id: 4,
    name: "Zoominator GT",
    kind: "sport",
    maxSpeed: 52,
    accel: 15,
    brake: 28,
    grip: 9,
    len: 4.5,
    wid: 2.0,
    height: 1.2,
    wheelbase: 2.7,
    steer: 0.55,
    seats: 2,
  },
  {
    id: 5,
    name: "Sunny Cab",
    kind: "taxi",
    maxSpeed: 38,
    accel: 9,
    brake: 22,
    grip: 7,
    len: 4.6,
    wid: 1.9,
    height: 1.5,
    wheelbase: 2.8,
    steer: 0.6,
    seats: 4,
  },
  {
    id: 6,
    name: "Orlando-ish PD Cruiser",
    kind: "cop",
    maxSpeed: 46,
    accel: 12.5,
    brake: 26,
    grip: 8,
    len: 4.8,
    wid: 2.0,
    height: 1.5,
    wheelbase: 2.9,
    steer: 0.6,
    seats: 4,
  },
  {
    id: 7,
    name: "Two-Wheels Golf Cart",
    kind: "cart",
    maxSpeed: 17,
    accel: 7,
    brake: 16,
    grip: 7.5,
    len: 2.6,
    wid: 1.3,
    height: 1.8,
    wheelbase: 1.7,
    steer: 0.7,
    seats: 2,
  },
  {
    id: 8,
    name: "Grand Snowbird SUV",
    kind: "suv",
    maxSpeed: 37,
    accel: 8.5,
    brake: 21,
    grip: 6.5,
    len: 4.8,
    wid: 2.0,
    height: 1.8,
    wheelbase: 2.9,
    steer: 0.58,
    seats: 4,
  },
  {
    id: 9,
    name: "Sundae Driver Ice-Cream Truck",
    kind: "truck",
    maxSpeed: 27,
    accel: 6,
    brake: 17,
    grip: 5.5,
    len: 5.6,
    wid: 2.1,
    height: 2.7,
    wheelbase: 3.3,
    steer: 0.5,
    seats: 2,
  },
  {
    id: 10,
    name: "Turfbuster Riding Mower",
    kind: "mower",
    maxSpeed: 6.5,
    accel: 5,
    brake: 12,
    grip: 9,
    len: 1.9,
    wid: 1.1,
    height: 1.45,
    wheelbase: 1.15,
    steer: 0.8,
    seats: 1,
  },
];

/** The models traffic is made of (and how often each turns up). */
export const TRAFFIC_MODELS = [0, 0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 5, 8, 8, 8];

export interface CarState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  steer: number;
  /** 0..100: at 0 it smokes and won't go. */
  hp: number;
  /** Driven into a lake. */
  sunk: boolean;
  /** Seconds since its wheels last touched anything. */
  air: number;
}

export interface CarInput {
  /** -1 (brake / reverse) .. 1 */
  throttle: number;
  /** -1 (left) .. 1 (right) */
  steer: number;
  handbrake: boolean;
}

export const GRAVITY = 20;

export function newCar(
  x: number,
  y: number,
  z: number,
  heading: number,
): CarState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    steer: 0,
    hp: 100,
    sunk: false,
    air: 0,
  };
}

export function carSpeed(s: CarState): number {
  return s.vx * Math.cos(s.heading) + s.vy * Math.sin(s.heading);
}

export interface StepResult {
  /** The hardest bump this step (m/s into whatever it hit). */
  impact: number;
}

/**
 * The circles a car is made of, for bumping into things: front, middle and
 * back, centred on its length.
 */
export function carCircles(
  spec: CarSpec,
  s: { x: number; y: number; heading: number },
) {
  const c = Math.cos(s.heading);
  const sn = Math.sin(s.heading);
  const r = spec.wid / 2;
  const off = Math.max(0, spec.len / 2 - r);
  return [-off, 0, off].map((o) => ({ x: s.x + c * o, y: s.y + sn * o, r }));
}

export function stepCar(
  world: World,
  spec: CarSpec,
  s: CarState,
  inp: CarInput,
  dt: number,
): StepResult {
  let impact = 0;
  const fx = Math.cos(s.heading);
  const fy = Math.sin(s.heading);
  // right of travel
  const rx = fy;
  const ry = -fx;
  let vF = s.vx * fx + s.vy * fy;
  let vR = s.vx * rx + s.vy * ry;
  const grounded = s.air < 0.15;
  const dead = s.hp <= 0 || s.sunk;

  // steering eases in, and tightens at speed
  const speedK = 1 / (1 + Math.abs(vF) / 18);
  const want = inp.steer * spec.steer * speedK;
  s.steer += Math.max(-4 * dt, Math.min(4 * dt, want - s.steer));

  if (grounded) {
    const thr = dead ? 0 : inp.throttle;
    if (thr > 0) {
      if (vF < -0.5) vF = Math.min(0, vF + spec.brake * thr * dt);
      else
        vF += spec.accel * thr * Math.max(0, 1 - vF / spec.maxSpeed) * dt * 1.6;
    } else if (thr < 0) {
      if (vF > 0.5) vF = Math.max(0, vF + spec.brake * thr * dt);
      else
        vF = Math.max(-spec.maxSpeed * 0.3, vF + spec.accel * 0.7 * thr * dt);
    } else {
      // rolling to a stop
      vF -=
        Math.sign(vF) * Math.min(Math.abs(vF), (1.2 + 0.006 * vF * vF) * dt);
    }
    if (inp.handbrake) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 9 * dt);
    const grip = inp.handbrake ? spec.grip * 0.18 : spec.grip;
    vR *= Math.exp(-grip * dt);
    // turning: yaw from the front wheels, a touch more when sliding
    const yaw = (vF * Math.tan(s.steer)) / spec.wheelbase;
    s.heading -= yaw * dt * (inp.handbrake ? 1.35 : 1);
  }
  if (s.sunk) {
    vF *= Math.exp(-3 * dt);
    vR *= Math.exp(-3 * dt);
  }
  s.vx = fx * vF + rx * vR;
  s.vy = fy * vF + ry * vR;

  const ox = s.x;
  const oy = s.y;
  const before = world.surface(ox, oy, s.z);
  s.x += s.vx * dt;
  s.y += s.vy * dt;

  // the viaduct's barriers, and the edge of the city
  const after = world.surface(s.x, s.y, s.z);
  const onViaduct = before.e >= 0 && world.edges[before.e].raised;
  if (
    (onViaduct &&
      before.h > 1 &&
      after.h < before.h - 1 &&
      s.z < before.h + 0.6) ||
    !world.inside(s.x, s.y)
  ) {
    // back, and bounce off along the barrier
    const e = before.e >= 0 ? world.edges[before.e] : null;
    s.x = ox;
    s.y = oy;
    let nx = -s.vx;
    let ny = -s.vy;
    if (e) {
      const p = world.pointOn(e, before.along, 0);
      const tx = Math.cos(p.heading);
      const ty = Math.sin(p.heading);
      const side = Math.sign(before.lat) || 1;
      // normal points back to the centre line
      nx = -ty * side;
      ny = tx * side;
    }
    const L = Math.hypot(nx, ny) || 1;
    nx /= L;
    ny /= L;
    const vn = s.vx * nx + s.vy * ny;
    if (vn < 0) {
      s.vx -= 1.4 * vn * nx;
      s.vy -= 1.4 * vn * ny;
      impact = Math.max(impact, -vn);
    }
    s.vx *= 0.85;
    s.vy *= 0.85;
  }

  // buildings, trees, landmarks
  for (let pass = 0; pass < 2; pass++) {
    let hitAny = false;
    for (const c of carCircles(spec, s)) {
      const p = world.pushOut(c.x, c.y, s.z, c.r);
      if (!p) continue;
      hitAny = true;
      s.x += p.x;
      s.y += p.y;
      const vn = s.vx * p.nx + s.vy * p.ny;
      if (vn < 0) {
        s.vx -= 1.3 * vn * p.nx;
        s.vy -= 1.3 * vn * p.ny;
        impact = Math.max(impact, -vn);
      }
    }
    if (!hitAny) break;
  }

  // up and down
  const under = world.surface(s.x, s.y, s.z);
  let floor = under.h;
  if (world.inWater(s.x, s.y) && under.e < 0) {
    floor = Math.max(floor, -9);
    if (s.z < WATER_LEVEL - 0.3) s.sunk = true;
  }
  if (s.z > floor + 0.05) {
    s.vz -= GRAVITY * dt;
    s.z += s.vz * dt;
    s.air += dt;
    if (s.z <= floor) {
      if (s.vz < -6) impact = Math.max(impact, -s.vz * 0.6);
      s.z = floor;
      s.vz = 0;
      s.air = 0;
    }
  } else {
    // follow the road (up a ramp, onto the viaduct); climbing, keep the
    // climb's speed, so the top of a stunt ramp throws you in the air
    s.vz = floor > s.z ? Math.min(14, (floor - s.z) / dt) : 0;
    s.z = floor;
    s.air = 0;
  }
  if (impact > 4) s.hp = Math.max(0, s.hp - (impact - 4) * 2.2);
  return { impact };
}

// ------------------------------------------------------------------ people

export interface WalkerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  onGround: boolean;
  swimming: boolean;
}

export interface WalkInput {
  /** Where to go, world frame, length 0..1. */
  mx: number;
  my: number;
  run: boolean;
  jump: boolean;
}

export const WALK_SPEED = 4.2;
export const RUN_SPEED = 7.2;
export const SWIM_SPEED = 2.2;
export const JUMP_SPEED = 6.2;
export const PERSON_RADIUS = 0.35;

export function newWalker(
  x: number,
  y: number,
  z: number,
  heading = 0,
): WalkerState {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    onGround: true,
    swimming: false,
  };
}

export function stepWalker(
  world: World,
  s: WalkerState,
  inp: WalkInput,
  dt: number,
): void {
  const m = Math.min(1, Math.hypot(inp.mx, inp.my));
  const top = s.swimming ? SWIM_SPEED : inp.run ? RUN_SPEED : WALK_SPEED;
  const tx =
    m > 0.01 ? (inp.mx / Math.max(1, Math.hypot(inp.mx, inp.my))) * top : 0;
  const ty =
    m > 0.01 ? (inp.my / Math.max(1, Math.hypot(inp.mx, inp.my))) * top : 0;
  const k = s.onGround || s.swimming ? 12 : 2.5;
  s.vx += (tx - s.vx) * Math.min(1, k * dt);
  s.vy += (ty - s.vy) * Math.min(1, k * dt);
  if (m > 0.05) {
    const want = Math.atan2(inp.my, inp.mx);
    let d = want - s.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    s.heading += d * Math.min(1, 14 * dt);
  }
  if (inp.jump && s.onGround && !s.swimming) {
    s.vz = JUMP_SPEED;
    s.onGround = false;
  }

  const ox = s.x;
  const oy = s.y;
  const before = world.surface(ox, oy, s.z);
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  const after = world.surface(s.x, s.y, s.z);
  const onViaduct = before.e >= 0 && world.edges[before.e].raised;
  if (
    (onViaduct &&
      before.h > 1 &&
      after.h < before.h - 1 &&
      s.z < before.h + 1.2) ||
    !world.inside(s.x, s.y)
  ) {
    s.x = ox;
    s.y = oy;
    s.vx = 0;
    s.vy = 0;
  }
  for (let pass = 0; pass < 2; pass++) {
    const p = world.pushOut(s.x, s.y, s.z, PERSON_RADIUS);
    if (!p) break;
    s.x += p.x;
    s.y += p.y;
    const vn = s.vx * p.nx + s.vy * p.ny;
    if (vn < 0) {
      s.vx -= vn * p.nx;
      s.vy -= vn * p.ny;
    }
  }

  const under = world.surface(s.x, s.y, s.z);
  const wet = under.e < 0 && world.inWater(s.x, s.y);
  const floor = wet ? WATER_LEVEL - 1.0 : under.h;
  s.vz -= GRAVITY * dt;
  s.z += s.vz * dt;
  if (s.z <= floor) {
    s.z = floor;
    s.vz = 0;
    s.onGround = true;
  } else if (s.z - floor < 0.35 && s.vz <= 0) {
    // down a kerb or a ramp without leaving the ground
    s.z = floor;
    s.vz = 0;
    s.onGround = true;
  } else {
    s.onGround = false;
  }
  s.swimming = wet && s.z <= floor + 0.05;
}
