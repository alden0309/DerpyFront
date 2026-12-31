// DTD: everyone on foot, as skinned, animated characters, all drawn as one
// instanced mesh. A character model (a skinned body, its bones and its
// animations) is baked once: every animation frame of every bone goes into
// a float texture, and the vertex shader skins each person from it at their
// own animation and moment, blending two animations (idle into walk into
// run; walking legs under aiming arms). Body type, clothes, hair and colours
// are per person too. The model comes from a registry: the procedural one
// built here, or (later) a CC0 pack's, baked the same way.

import * as THREE from "three";
import { hash, rng } from "../../engine/Rng";
import { lookOf, type Look, type PersonDraw } from "./People";

// ------------------------------------------------------------------ the rig

/** Bones: name, parent, bind position (model space: feet at 0, forward +x, right +z). */
const BONES: [string, number, [number, number, number]][] = [
  ["hips", -1, [0, 0.95, 0]],
  ["spine", 0, [0, 1.08, 0]],
  ["chest", 1, [0, 1.27, 0]],
  ["neck", 2, [0, 1.49, 0]],
  ["head", 3, [0, 1.57, 0]],
  ["armL", 2, [0, 1.43, -0.205]],
  ["foreL", 5, [0, 1.15, -0.215]],
  ["handL", 6, [0, 0.9, -0.22]],
  ["armR", 2, [0, 1.43, 0.205]],
  ["foreR", 8, [0, 1.15, 0.215]],
  ["handR", 9, [0, 0.9, 0.22]],
  ["thighL", 0, [0, 0.92, -0.095]],
  ["shinL", 11, [0, 0.5, -0.1]],
  ["footL", 12, [0, 0.085, -0.1]],
  ["thighR", 0, [0, 0.92, 0.095]],
  ["shinR", 14, [0, 0.5, 0.1]],
  ["footR", 15, [0, 0.085, 0.1]],
];
const B = Object.fromEntries(BONES.map(([n], i) => [n, i])) as Record<
  string,
  number
>;
const NB = BONES.length;

/** A pose: each bone's rotation (x, y, z radians, applied z, then x, then y) and the hips' offset. */
interface Pose {
  rot: Record<string, [number, number, number]>;
  hips?: [number, number, number];
}

/** The animations: name, frames, looping, and the pose at t (0..1). */
interface AnimDef {
  name: string;
  frames: number;
  loop: boolean;
  pose: (t: number) => Pose;
}

const TAU = Math.PI * 2;
const ease = (t: number) => t * t * (3 - 2 * t);

function walkLegs(
  t: number,
  amp: number,
  knee: number,
  rot: Pose["rot"],
): void {
  for (const [side, off] of [
    ["L", 0],
    ["R", 0.5],
  ] as const) {
    const a = TAU * (t + off);
    const hip = Math.sin(a) * amp;
    // the knee folds as the leg swings through
    const k = Math.max(0, Math.sin(a + 1.2)) * knee + 0.05;
    rot[`thigh${side}`] = [0, 0, hip];
    rot[`shin${side}`] = [0, 0, -k];
    rot[`foot${side}`] = [0, 0, -hip * 0.3 + k * 0.4];
  }
}

function swingArms(
  t: number,
  amp: number,
  elbow: number,
  rot: Pose["rot"],
): void {
  for (const [side, off, out] of [
    ["L", 0.5, 0.08],
    ["R", 0, -0.08],
  ] as const) {
    const a = TAU * (t + off);
    rot[`arm${side}`] = [out, 0, Math.sin(a) * amp];
    rot[`fore${side}`] = [0, 0, elbow + Math.max(0, Math.sin(a)) * elbow * 0.6];
  }
}

function aimArms(rot: Pose["rot"], pitch = 0): void {
  // both hands out front on the grip, the chest turned a little
  rot.chest = [0, 0.22, 0];
  rot.armR = [-0.12, 0, Math.PI / 2 + pitch];
  rot.foreR = [0, 0, 0.05];
  rot.armL = [-0.5, 0, Math.PI / 2 + pitch - 0.05];
  rot.foreL = [0, 0, 0.35];
  rot.head = [0, -0.18, 0];
}

const ANIMS: AnimDef[] = [
  {
    name: "idle",
    frames: 24,
    loop: true,
    pose: (t) => {
      const b = Math.sin(TAU * t);
      return {
        rot: {
          spine: [0, 0, b * 0.015],
          chest: [0, 0, b * 0.02],
          head: [0, Math.sin(TAU * t + 1) * 0.08, 0],
          armL: [0.1, 0, 0.03 + b * 0.02],
          armR: [-0.1, 0, 0.03 + b * 0.02],
          foreL: [0, 0, 0.12],
          foreR: [0, 0, 0.12],
          thighL: [0.04, 0, 0],
          thighR: [-0.04, 0, 0],
        },
        hips: [0, b * 0.004, 0],
      };
    },
  },
  {
    name: "walk",
    frames: 24,
    loop: true,
    pose: (t) => {
      const rot: Pose["rot"] = {};
      walkLegs(t, 0.48, 0.75, rot);
      swingArms(t, 0.36, 0.22, rot);
      rot.spine = [0, Math.sin(TAU * t) * 0.07, -0.03];
      rot.head = [0, -Math.sin(TAU * t) * 0.05, 0.03];
      return { rot, hips: [0, -Math.abs(Math.cos(TAU * t)) * 0.025, 0] };
    },
  },
  {
    name: "run",
    frames: 20,
    loop: true,
    pose: (t) => {
      const rot: Pose["rot"] = {};
      walkLegs(t, 0.85, 1.5, rot);
      swingArms(t, 0.75, 1.25, rot);
      rot.spine = [0, Math.sin(TAU * t) * 0.12, -0.16];
      rot.head = [0, -Math.sin(TAU * t) * 0.08, 0.12];
      return {
        rot,
        hips: [0.04, -Math.abs(Math.cos(TAU * t)) * 0.06 + 0.02, 0],
      };
    },
  },
  {
    name: "aim",
    frames: 2,
    loop: true,
    pose: () => {
      const rot: Pose["rot"] = {
        thighL: [0.06, 0, 0.12],
        thighR: [-0.06, 0, -0.1],
        shinL: [0, 0, -0.1],
        shinR: [0, 0, -0.08],
      };
      aimArms(rot);
      return { rot };
    },
  },
  {
    name: "aimWalk",
    frames: 24,
    loop: true,
    pose: (t) => {
      const rot: Pose["rot"] = {};
      walkLegs(t, 0.4, 0.6, rot);
      aimArms(rot);
      return { rot, hips: [0, -Math.abs(Math.cos(TAU * t)) * 0.02, 0] };
    },
  },
  {
    name: "sit",
    frames: 2,
    loop: true,
    pose: () => ({
      rot: {
        thighL: [0.05, 0, 1.5],
        thighR: [-0.05, 0, 1.5],
        shinL: [0, 0, -1.45],
        shinR: [0, 0, -1.45],
        footL: [0, 0, 0.1],
        footR: [0, 0, 0.1],
        // hands on the wheel
        armL: [-0.2, 0, 1.0],
        armR: [0.2, 0, 1.0],
        foreL: [0, 0, 0.55],
        foreR: [0, 0, 0.55],
        spine: [0, 0, 0.06],
      },
      hips: [0, -0.43, 0],
    }),
  },
  ...[1, -1].map(
    (dir): AnimDef => ({
      // falling, backwards (1) or forwards (-1), and lying there, limp
      name: dir > 0 ? "fallBack" : "fallFront",
      frames: 16,
      loop: false,
      pose: (t) => {
        const e = ease(Math.min(1, t * 1.1));
        const limp = ease(Math.max(0, t * 1.4 - 0.4));
        return {
          rot: {
            hips: [0, 0, ((dir * Math.PI) / 2) * e],
            spine: [0, 0, -dir * 0.15 * limp],
            head: [0.3 * limp, 0.4 * limp, -dir * 0.2 * limp],
            armL: [0.9 * limp + 0.2 * e, 0, dir * 0.3 * limp],
            armR: [-1.1 * limp - 0.2 * e, 0, dir * 0.5 * limp],
            foreL: [0, 0, 0.3 * limp],
            foreR: [0, 0, 0.6 * limp],
            thighL: [0.2 * limp, 0, dir > 0 ? 0.3 * limp : 0.1 * limp],
            thighR: [-0.25 * limp, 0, dir > 0 ? 0.1 * limp : 0.05 * limp],
            shinL: [0, 0, -0.4 * limp],
            shinR: [0, 0, -0.15 * limp],
            footL: [0, 0, 0.5 * limp],
            footR: [0, 0, 0.5 * limp],
          },
          hips: [-dir * 0.5 * e, -0.8 * e, 0],
        };
      },
    }),
  ),
  {
    // dragging yourself along on your front
    name: "crawl",
    frames: 24,
    loop: true,
    pose: (t) => {
      const a = TAU * t;
      return {
        rot: {
          hips: [0, 0, -Math.PI / 2 + 0.08],
          spine: [0, Math.sin(a) * 0.12, 0.05],
          head: [0, 0, 0.6],
          armL: [0.25, 0, Math.PI - 0.5 + Math.sin(a) * 0.6],
          armR: [-0.25, 0, Math.PI - 0.5 - Math.sin(a) * 0.6],
          foreL: [0, 0, 0.6 - Math.sin(a) * 0.4],
          foreR: [0, 0, 0.6 + Math.sin(a) * 0.4],
          thighL: [0.15, 0, 0.1 + Math.max(0, Math.sin(a)) * 0.5],
          thighR: [-0.15, 0, 0.1 + Math.max(0, -Math.sin(a)) * 0.5],
          shinL: [0, 0, -0.3 - Math.max(0, Math.sin(a)) * 0.6],
          shinR: [0, 0, -0.3 - Math.max(0, -Math.sin(a)) * 0.6],
        },
        hips: [0.45, -0.72, 0],
      };
    },
  },
  {
    name: "swim",
    frames: 24,
    loop: true,
    pose: (t) => {
      const a = TAU * t;
      return {
        rot: {
          hips: [0, 0, -Math.PI / 2 + 0.25],
          head: [0, 0, 0.7],
          armL: [0.3, 0, Math.PI * (0.5 + 0.5 * Math.sin(a))],
          armR: [-0.3, 0, Math.PI * (0.5 - 0.5 * Math.sin(a))],
          thighL: [0, 0, Math.sin(a * 2) * 0.25],
          thighR: [0, 0, -Math.sin(a * 2) * 0.25],
        },
        hips: [0.4, -0.85, 0],
      };
    },
  },
  {
    // one swing of the right arm (t runs through once)
    name: "punch",
    frames: 12,
    loop: false,
    pose: (t) => {
      const k = Math.sin(t * Math.PI);
      return {
        rot: {
          chest: [0, -0.35 * k + 0.1, 0],
          armR: [-0.15, 0, 0.4 + 1.25 * k],
          foreR: [0, 0, 1.2 - 1.0 * k],
          armL: [0.25, 0, 0.6],
          foreL: [0, 0, 1.6],
          thighL: [0, 0, 0.25],
          thighR: [0, 0, -0.15],
        },
      };
    },
  },
];

// ------------------------------------------------------------------ baking

export interface Baked {
  texture: THREE.DataTexture;
  /** Each animation's first row and frame count. */
  rows: Record<string, { start: number; frames: number; loop: boolean }>;
}

/** Every frame of every bone's skinning matrix (3 texels a bone: a 3x4 matrix). */
function bake(): Baked {
  const total = ANIMS.reduce((n, a) => n + a.frames, 0);
  const data = new Float32Array(NB * 3 * 4 * total);
  const rows: Baked["rows"] = {};
  const world = Array.from({ length: NB }, () => new THREE.Matrix4());
  const local = new THREE.Matrix4();
  const rotM = new THREE.Matrix4();
  const e = new THREE.Euler(0, 0, 0, "ZXY");
  const skin = new THREE.Matrix4();
  let row = 0;
  for (const a of ANIMS) {
    rows[a.name] = { start: row, frames: a.frames, loop: a.loop };
    for (let f = 0; f < a.frames; f++, row++) {
      const t = a.loop ? f / a.frames : f / (a.frames - 1);
      const p = a.pose(t);
      BONES.forEach(([name, parent, at], i) => {
        const r = p.rot[name] ?? [0, 0, 0];
        rotM.makeRotationFromEuler(e.set(r[0], r[1], r[2], "ZXY"));
        if (parent < 0) {
          const h = p.hips ?? [0, 0, 0];
          local.makeTranslation(at[0] + h[0], at[1] + h[1], at[2] + h[2]);
          world[i].copy(local).multiply(rotM);
        } else {
          const pa = BONES[parent][2];
          local.makeTranslation(at[0] - pa[0], at[1] - pa[1], at[2] - pa[2]);
          world[i].copy(world[parent]).multiply(local).multiply(rotM);
        }
        skin
          .copy(world[i])
          .multiply(local.makeTranslation(-at[0], -at[1], -at[2]));
        const m = skin.elements; // column-major
        const o = (row * NB * 3 + i * 3) * 4;
        for (let rr = 0; rr < 3; rr++) {
          data[o + rr * 4] = m[rr];
          data[o + rr * 4 + 1] = m[4 + rr];
          data[o + rr * 4 + 2] = m[8 + rr];
          data[o + rr * 4 + 3] = m[12 + rr];
        }
      });
    }
  }
  const texture = new THREE.DataTexture(
    data,
    NB * 3,
    total,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return { texture, rows };
}

// ------------------------------------------------------------------ the body

/** What each vertex is: skin, shirt, trousers... (the colour comes from the person). */
const PART = {
  skin: 0,
  shirt: 1,
  pants: 2,
  shoes: 3,
  hair: 4,
  dark: 5,
  /** Forearms (skin in short sleeves) and shins (skin in shorts). */
  sleeve: 6,
  shin: 7,
  /** A cap, a visor: the person's accent colour. */
  accent: 8,
  white: 9,
  hardhat: 10,
};

/** The lips: skin, tinted in the shading pass. */
const LIPS = 11;

/** Hair styles and extras: only the person's own are drawn. */
const VAR = {
  always: 0,
  short: 1,
  long: 2,
  bun: 3,
  curly: 4,
  cap: 11,
  shades: 12,
  visor: 13,
  hardhat: 14,
  bag: 15,
};

class BodyBuilder {
  /** The far version: fewer segments, no small bits. */
  constructor(readonly low = false) {}

  pos: number[] = [];
  nor: number[] = [];
  idx: number[] = [];
  bones: number[] = [];
  weights: number[] = [];
  meta: number[] = [];
  fem: number[] = [];

  private push(
    g: THREE.BufferGeometry,
    weigh: (p: THREE.Vector3) => [number, number, number],
    part: (p: THREE.Vector3) => number,
    variant: number,
    grow: (p: THREE.Vector3) => number,
    femDir: (p: THREE.Vector3, n: THREE.Vector3) => [number, number, number],
  ): void {
    const base = this.pos.length / 3;
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const v = new THREE.Vector3();
    const nn = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      nn.fromBufferAttribute(n, i);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(nn.x, nn.y, nn.z);
      const [b0, b1, w] = weigh(v);
      this.bones.push(b0, b1, 0, 0);
      this.weights.push(w, 1 - w, 0, 0);
      this.meta.push(part(v), variant, grow(v));
      this.fem.push(...femDir(v, nn));
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }

  /** A rigid piece on one bone. */
  rigid(
    g: THREE.BufferGeometry,
    bone: number,
    part: number,
    variant = 0,
    grow = 0,
  ): void {
    if (this.low) {
      g.computeBoundingSphere();
      if (g.boundingSphere!.radius < 0.035) {
        g.dispose();
        return;
      }
    }
    this.push(
      g,
      () => [bone, bone, 1],
      () => part,
      variant,
      () => grow,
      () => [0, 0, 0],
    );
  }

  /**
   * A limb: a tube from `a` down to `b` (radii along it), bending smoothly
   * at `joint` between the upper bone and the lower one.
   */
  limb(
    a: THREE.Vector3,
    b: THREE.Vector3,
    radii: number[],
    upper: number,
    lower: number,
    jointY: number,
    part: (y: number) => number,
    grow = 0,
    cuts: number[] = [],
  ): void {
    const len = a.distanceTo(b);
    const rings = radii.length;
    // a lathe profile from b (h = 0) up to a (h = len), capped round at both
    // ends: radii[] run from a down to b; extra rings at each cut (a hem,
    // where the colour changes) keep its edge sharp
    const radiusAt = (h: number) => {
      const f = (1 - h / len) * (rings - 1);
      const i = Math.min(rings - 2, Math.floor(f));
      return radii[i] + (radii[i + 1] - radii[i]) * (f - i);
    };
    const hs = new Set<number>();
    for (let j = 0; j < rings; j++) hs.add((j / (rings - 1)) * len);
    for (const c of cuts) {
      const h = ((c - b.y) / (a.y - b.y)) * len;
      if (h > 0.01 && h < len - 0.01) {
        hs.add(h - 0.004);
        hs.add(h + 0.004);
      }
    }
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.0001, -radii[rings - 1] * 0.6),
    ];
    for (const h of [...hs].sort((x, y) => x - y))
      pts.push(new THREE.Vector2(radiusAt(h), h));
    pts.push(new THREE.Vector2(0.0001, len + radii[0] * 0.6));
    const g = new THREE.LatheGeometry(pts, this.low ? 6 : 10);
    // stand it from b up to a
    const dir = new THREE.Vector3().subVectors(a, b).normalize();
    g.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir,
      ),
    );
    g.translate(b.x, b.y, b.z);
    g.computeVertexNormals();
    const blend = 0.07;
    this.push(
      g,
      (p) => {
        const w = Math.max(
          0,
          Math.min(1, (p.y - (jointY - blend)) / (2 * blend)),
        );
        return [upper, lower, w];
      },
      (p) => part(p.y),
      0,
      () => grow,
      () => [0, 0, 0],
    );
  }

  /** The torso: an oval lathe from the hips to the shoulders, on the hips, spine and chest. */
  torso(): void {
    const prof: [number, number][] = [
      [0.88, 0.16],
      [0.95, 0.175],
      [0.996, 0.168],
      [1.004, 0.167],
      [1.05, 0.162],
      [1.15, 0.165],
      [1.27, 0.19],
      [1.38, 0.205],
      [1.45, 0.19],
      [1.5, 0.11],
      [1.52, 0.06],
    ];
    const pts = prof.map(([y, r]) => new THREE.Vector2(r, y));
    pts.unshift(new THREE.Vector2(0.0001, 0.86));
    const g = new THREE.LatheGeometry(pts, this.low ? 8 : 14);
    // oval: thinner front to back (x)
    g.scale(0.62, 1, 1);
    g.computeVertexNormals();
    this.push(
      g,
      (p) => {
        if (p.y < 1.02)
          return [
            B.hips,
            B.spine,
            Math.max(0, Math.min(1, (1.02 - p.y) / 0.08)),
          ];
        if (p.y < 1.22)
          return [
            B.spine,
            B.chest,
            Math.max(0, Math.min(1, (1.22 - p.y) / 0.08)),
          ];
        return [B.chest, B.chest, 1];
      },
      (p) => (p.y < 1.0 ? PART.pants : PART.shirt),
      0,
      // the belly grows most with build
      (p) => (p.x > 0 && p.y > 0.98 && p.y < 1.26 ? 1 : 0.4),
      // a woman's figure: chest forward and hips out
      (p, n) => {
        const chest =
          p.x > 0 && p.y > 1.24 && p.y < 1.42
            ? Math.sin(((p.y - 1.24) / 0.18) * Math.PI) * 0.045
            : 0;
        const hip =
          p.y > 0.86 && p.y < 1.02
            ? Math.sin(((p.y - 0.86) / 0.16) * Math.PI) * 0.025
            : 0;
        const waist =
          p.y > 1.04 && p.y < 1.2
            ? -Math.sin(((p.y - 1.04) / 0.16) * Math.PI) * 0.015
            : 0;
        return [n.x * (chest + hip + waist), 0, n.z * (hip + waist)];
      },
    );
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute(
      "skinIndex",
      new THREE.Float32BufferAttribute(this.bones, 4),
    );
    g.setAttribute(
      "skinWeight",
      new THREE.Float32BufferAttribute(this.weights, 4),
    );
    g.setAttribute("aMeta", new THREE.Float32BufferAttribute(this.meta, 3));
    g.setAttribute("aFem", new THREE.Float32BufferAttribute(this.fem, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * The procedural person. `low` is the far version: about half the segments
 * everywhere and none of the small bits (eyes, brows, nose, ears, lips,
 * thumbs, sunglasses), for people more than a few dozen metres off.
 */
function proceduralBody(low = false): THREE.BufferGeometry {
  const b = new BodyBuilder(low);
  // segments: halved for the far version
  const S = (n: number) => (low ? Math.max(4, Math.round(n * 0.5)) : n);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  b.torso();
  // neck (flaring into the shoulders), the slope of the shoulders, a collar
  b.rigid(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.075, 1.455),
        new THREE.Vector2(0.06, 1.5),
        new THREE.Vector2(0.053, 1.55),
        new THREE.Vector2(0.055, 1.6),
        new THREE.Vector2(0.05, 1.62),
      ],
      S(12),
    ).scale(1, 1, 1.05),
    B.neck,
    PART.skin,
  );
  for (const side of [-1, 1])
    b.rigid(
      new THREE.SphereGeometry(0.1, S(10), S(6))
        .scale(0.55, 0.32, 1.0)
        .rotateX(side * 0.35)
        .translate(-0.01, 1.455, side * 0.1),
      B.chest,
      PART.shirt,
      0,
      0.4,
    );
  b.rigid(
    new THREE.TorusGeometry(0.068, 0.014, S(5), S(16))
      .rotateX(Math.PI / 2)
      .scale(1, 1, 1.08)
      .translate(0.004, 1.47, 0),
    B.chest,
    PART.shirt,
  );
  // the head, one smooth shape: the lower half narrows into a jaw and the
  // chin comes forward (no separate jaw piece to seam against it)
  const head = new THREE.SphereGeometry(0.118, S(20), S(16)).scale(
    1,
    1.13,
    0.93,
  );
  {
    const hp = head.getAttribute("position");
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const y = hp.getY(i);
      const z = hp.getZ(i);
      const t = Math.min(1, Math.max(0, -y / 0.133));
      const front = Math.max(0, x / 0.118);
      hp.setXYZ(
        i,
        x + t * front * 0.028 + t * 0.01,
        y - t * t * 0.012,
        z * (1 - 0.22 * t * t),
      );
    }
    head.computeVertexNormals();
  }
  head.translate(0.005, 1.66, 0);
  b.rigid(head, B.head, PART.skin);
  // nose, ears, eyes, brows
  b.rigid(
    new THREE.ConeGeometry(0.02, 0.05, S(6))
      .rotateZ(-Math.PI / 2)
      .translate(0.125, 1.645, 0),
    B.head,
    PART.skin,
  );
  for (const z of [-1, 1]) {
    b.rigid(
      new THREE.SphereGeometry(0.026, S(8), S(6))
        .scale(0.5, 1, 0.8)
        .translate(0, 1.655, z * 0.112),
      B.head,
      PART.skin,
    );
    b.rigid(
      new THREE.SphereGeometry(0.017, S(8), S(6))
        .scale(0.6, 1, 1)
        .translate(0.106, 1.68, z * 0.042),
      B.head,
      PART.white,
    );
    b.rigid(
      new THREE.SphereGeometry(0.009, S(6), S(4)).translate(
        0.116,
        1.68,
        z * 0.042,
      ),
      B.head,
      PART.dark,
    );
    b.rigid(
      new THREE.BoxGeometry(0.012, 0.01, 0.04).translate(
        0.115,
        1.705,
        z * 0.044,
      ),
      B.head,
      PART.hair,
    );
  }
  // the lips
  b.rigid(
    new THREE.CapsuleGeometry(0.0085, 0.034, S(3), S(6))
      .rotateX(Math.PI / 2)
      .scale(0.7, 1, 1)
      .translate(0.127, 1.603, 0),
    B.head,
    LIPS,
  );
  // arms: shoulder to elbow (sleeve on top), elbow to wrist, hands
  for (const [s, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const arm = B[`arm${s}`];
    const fore = B[`fore${s}`];
    const hand = B[`hand${s}`];
    b.limb(
      V(0, 1.43, side * 0.205),
      V(0, 1.15, side * 0.215),
      [0.072, 0.066, 0.058, 0.054],
      arm,
      fore,
      1.15,
      (y) => (y > 1.27 ? PART.shirt : PART.sleeve),
      0.6,
      [1.27],
    );
    b.limb(
      V(0, 1.15, side * 0.215),
      V(0, 0.92, side * 0.22),
      [0.055, 0.05, 0.044, 0.038],
      fore,
      fore,
      -9,
      () => PART.sleeve,
      0.3,
    );
    // the shoulder: a round cap over the joint
    b.rigid(
      new THREE.SphereGeometry(0.075, S(10), S(8))
        .scale(0.9, 0.85, 0.85)
        .translate(0, 1.42, side * 0.19),
      arm,
      PART.shirt,
      0,
      0.8,
    );
    const h = new THREE.SphereGeometry(0.045, S(10), S(8))
      .scale(0.75, 1.25, 0.55)
      .translate(0.005, 0.86, side * 0.222);
    b.rigid(h, hand, PART.skin);
    b.rigid(
      new THREE.CapsuleGeometry(0.014, 0.035, S(2), S(5))
        .rotateX(side * -0.6)
        .translate(0.035, 0.88, side * 0.205),
      hand,
      PART.skin,
    );
    // legs: hip to knee (shorts on top), knee to ankle, feet
    const th = B[`thigh${s}`];
    const sh = B[`shin${s}`];
    const ft = B[`foot${s}`];
    b.limb(
      V(0, 0.95, side * 0.095),
      V(0, 0.5, side * 0.1),
      [0.108, 0.1, 0.088, 0.075, 0.066],
      th,
      sh,
      0.5,
      (y) => (y > 0.66 ? PART.pants : PART.shin),
      0.8,
      [0.66],
    );
    b.limb(
      V(0, 0.5, side * 0.1),
      V(0, 0.1, side * 0.1),
      [0.064, 0.062, 0.052, 0.042, 0.038],
      sh,
      sh,
      -9,
      () => PART.shin,
      0.3,
    );
    const shoe = new THREE.CapsuleGeometry(0.048, 0.15, S(3), S(8))
      .rotateZ(Math.PI / 2)
      .scale(1, 0.75, 1.05)
      .translate(0.06, 0.045, side * 0.1);
    b.rigid(shoe, ft, PART.shoes);
  }
  // hair styles (only one is drawn)
  const cap = (r: number, theta: number) =>
    new THREE.SphereGeometry(r, S(16), S(10), 0, Math.PI * 2, 0, theta)
      .scale(1, 1.13, 0.95)
      .rotateZ(0.38)
      .translate(-0.004, 1.672, 0);
  b.rigid(cap(0.127, Math.PI * 0.5), B.head, PART.hair, VAR.short);
  // short: some volume on top and at the back
  b.rigid(
    new THREE.SphereGeometry(0.1, S(12), S(8))
      .scale(1.15, 0.55, 1.12)
      .translate(0.0, 1.755, 0),
    B.head,
    PART.hair,
    VAR.short,
  );
  b.rigid(
    new THREE.SphereGeometry(0.1, S(10), S(8))
      .scale(0.7, 0.95, 1.1)
      .translate(-0.05, 1.67, 0),
    B.head,
    PART.hair,
    VAR.short,
  );
  b.rigid(cap(0.132, Math.PI * 0.56), B.head, PART.hair, VAR.long);
  b.rigid(
    new THREE.CapsuleGeometry(0.1, 0.2, S(4), S(10))
      .scale(0.6, 1, 1.2)
      .translate(-0.075, 1.55, 0),
    B.head,
    PART.hair,
    VAR.long,
  );
  // long: locks falling either side of the face, a fringe
  for (const z of [-1, 1])
    b.rigid(
      new THREE.CapsuleGeometry(0.035, 0.16, S(3), S(6))
        .rotateX(z * 0.12)
        .translate(0.0, 1.58, z * 0.115),
      B.head,
      PART.hair,
      VAR.long,
    );
  b.rigid(
    new THREE.SphereGeometry(
      0.1,
      S(12),
      S(6),
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.45,
    )
      .scale(0.55, 0.5, 1.1)
      .rotateZ(-0.9)
      .translate(0.06, 1.73, 0),
    B.head,
    PART.hair,
    VAR.long,
  );
  b.rigid(cap(0.125, Math.PI * 0.52), B.head, PART.hair, VAR.bun);
  b.rigid(
    new THREE.SphereGeometry(0.058, S(10), S(8)).translate(-0.1, 1.76, 0),
    B.head,
    PART.hair,
    VAR.bun,
  );
  b.rigid(
    new THREE.SphereGeometry(0.15, S(12), S(10))
      .scale(1, 0.95, 1.05)
      .translate(-0.02, 1.71, 0),
    B.head,
    PART.hair,
    VAR.curly,
  );
  // curly: lumpy, not a ball
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    b.rigid(
      new THREE.IcosahedronGeometry(0.07, 0).translate(
        -0.02 + Math.cos(a) * 0.12,
        1.74 + (k % 2) * 0.04,
        Math.sin(a) * 0.13,
      ),
      B.head,
      PART.hair,
      VAR.curly,
    );
  }
  // extras: a cap, sunglasses, a visor, a hard hat, a tote bag
  b.rigid(
    new THREE.SphereGeometry(
      0.13,
      S(14),
      S(8),
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    )
      .scale(1, 0.8, 0.98)
      .translate(0, 1.72, 0),
    B.head,
    PART.accent,
    VAR.cap,
  );
  b.rigid(
    new THREE.CylinderGeometry(
      0.11,
      0.11,
      0.012,
      S(14),
      1,
      false,
      -Math.PI / 2,
      Math.PI,
    )
      .scale(0.9, 1, 1)
      .translate(0.09, 1.725, 0),
    B.head,
    PART.accent,
    VAR.cap,
  );
  for (const z of [-1, 1])
    b.rigid(
      new THREE.CylinderGeometry(0.024, 0.024, 0.008, S(12))
        .rotateZ(Math.PI / 2)
        .scale(1, 0.8, 1)
        .translate(0.124, 1.68, z * 0.042),
      B.head,
      PART.dark,
      VAR.shades,
    );
  b.rigid(
    new THREE.BoxGeometry(0.008, 0.008, 0.04).translate(0.126, 1.685, 0),
    B.head,
    PART.dark,
    VAR.shades,
  );
  b.rigid(
    new THREE.TorusGeometry(0.118, 0.012, S(6), S(20))
      .rotateX(Math.PI / 2)
      .scale(1, 1, 0.95)
      .translate(0, 1.73, 0),
    B.head,
    PART.accent,
    VAR.visor,
  );
  b.rigid(
    new THREE.CylinderGeometry(
      0.11,
      0.11,
      0.012,
      S(14),
      1,
      false,
      -Math.PI / 2,
      Math.PI,
    )
      .scale(0.9, 1, 1)
      .translate(0.08, 1.73, 0),
    B.head,
    PART.accent,
    VAR.visor,
  );
  b.rigid(
    new THREE.SphereGeometry(
      0.135,
      S(14),
      S(8),
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.5,
    )
      .scale(1, 0.85, 1)
      .translate(0, 1.71, 0),
    B.head,
    PART.hardhat,
    VAR.hardhat,
  );
  b.rigid(
    new THREE.CylinderGeometry(0.16, 0.16, 0.012, S(16)).translate(0, 1.715, 0),
    B.head,
    PART.hardhat,
    VAR.hardhat,
  );
  b.rigid(
    new THREE.BoxGeometry(0.1, 0.26, 0.05).translate(0, 1.02, 0.3),
    B.handR,
    PART.accent,
    VAR.bag,
  );
  return b.build();
}

// ------------------------------------------------------------------ the registry

/**
 * A character model, ready to draw: a body (positions, normals, skin
 * indices and weights for up to four bones, and per vertex its part,
 * variant and how it grows with build and figure) and its animations baked
 * by bone. The procedural one is built here; a CC0 pack's skinned model and
 * its clips (idle, walk, run, aim, aimWalk, sit, fallBack, fallFront,
 * crawl, swim, punch) bake into the same form and drop in here.
 */
export interface CharacterModel {
  source: string;
  geometry: THREE.BufferGeometry;
  /** A lighter version for people further off (the same bones and attributes); optional. */
  far?: THREE.BufferGeometry;
  baked: Baked;
}

let registered: CharacterModel | null = null;

/** A model to use instead of the procedural one (from an asset pack). */
export function registerCharacterModel(m: CharacterModel): void {
  registered = m;
}

function characterModel(): CharacterModel {
  return (
    registered ?? {
      source: "procedural",
      geometry: proceduralBody(),
      far: proceduralBody(true),
      baked: bake(),
    }
  );
}

// ------------------------------------------------------------------ the renderer

const VERTEX_HEAD = `
uniform sampler2D uAnim;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec4 iAnimA;
attribute vec4 iAnimB;
attribute vec4 iLook0;
attribute vec4 iLook1;
attribute vec4 iLook2;
attribute vec3 aMeta;
attribute vec3 aFem;
flat varying vec3 vDpColor;
mat4 dpBone(float row, float bone) {
  ivec2 c = ivec2(int(bone) * 3, int(row));
  vec4 a = texelFetch(uAnim, c, 0);
  vec4 b = texelFetch(uAnim, c + ivec2(1, 0), 0);
  vec4 d = texelFetch(uAnim, c + ivec2(2, 0), 0);
  return mat4(a.x, b.x, d.x, 0.0, a.y, b.y, d.y, 0.0, a.z, b.z, d.z, 0.0, a.w, b.w, d.w, 1.0);
}
mat4 dpAt(vec4 an, float bone) {
  float f = an.z * an.y;
  float f0 = floor(f);
  float f1 = an.w > 0.5 ? mod(f0 + 1.0, an.y) : min(f0 + 1.0, an.y - 1.0);
  f0 = min(f0, an.y - 1.0);
  return dpBone(an.x + f0, bone) * (1.0 - fract(f)) + dpBone(an.x + f1, bone) * fract(f);
}
mat4 dpSkinBone(float bone) {
  mat4 m = dpAt(vec4(iAnimA.xyz, iLook2.z), bone);
  if (iAnimA.w > 0.001) m = m * (1.0 - iAnimA.w) + dpAt(vec4(iAnimB.xyz, iLook2.w), bone) * iAnimA.w;
  return m;
}
// the looks are sRGB (hex colours, as picked); lighting works in linear
vec3 dpLin(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 dpRgb(float v) {
  return dpLin(vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0);
}
float dpBit(float flags, float bit) { return mod(floor(flags / exp2(bit)), 2.0); }
`;

const VERTEX_SKIN = `
  mat4 dpSkin = dpSkinBone(skinIndex.x) * skinWeight.x;
  if (skinWeight.y > 0.001) dpSkin += dpSkinBone(skinIndex.y) * skinWeight.y;
  if (skinWeight.z > 0.001) dpSkin += dpSkinBone(skinIndex.z) * skinWeight.z;
  if (skinWeight.w > 0.001) dpSkin += dpSkinBone(skinIndex.w) * skinWeight.w;
  vec3 objectNormal = normalize(mat3(dpSkin) * normal);
  #ifdef USE_TANGENT
    vec3 objectTangent = vec3(tangent.xyz);
  #endif
`;

const VERTEX_POS = `
  vec3 transformed = position;
  float dpFlags = iLook1.y;
  // only this person's hair style and extras
  float dpVar = aMeta.y;
  bool dpShow = dpVar < 0.5 || abs(dpVar - iLook2.x) < 0.5 || (dpVar > 10.5 && dpBit(dpFlags, dpVar - 9.0) > 0.5);
  // body shape: build (girth, mostly the belly) and figure
  transformed += normal * aMeta.z * (iLook1.w - 1.0) * 0.35;
  transformed += aFem * iLook2.y;
  transformed = (dpSkin * vec4(transformed, 1.0)).xyz;
  transformed *= vec3(1.0, iLook1.z, 1.0) * mix(1.0, iLook1.z, 0.5);
  if (!dpShow) transformed = vec3(0.0);
  // the colour of this bit of them
  float dpPart = aMeta.x;
  vec3 dpSkinC = dpRgb(iLook0.x);
  vec3 c = dpSkinC;
  if (dpPart > 0.5 && dpPart < 1.5) c = dpRgb(iLook0.y);
  else if (dpPart > 1.5 && dpPart < 2.5) c = dpRgb(iLook0.z);
  else if (dpPart > 2.5 && dpPart < 3.5) c = dpRgb(iLook0.w);
  else if (dpPart > 3.5 && dpPart < 4.5) c = dpRgb(iLook1.x);
  else if (dpPart > 4.5 && dpPart < 5.5) c = vec3(0.012);
  else if (dpPart > 5.5 && dpPart < 6.5) c = dpBit(dpFlags, 1.0) > 0.5 ? dpSkinC : dpRgb(iLook0.y);
  else if (dpPart > 6.5 && dpPart < 7.5) c = dpBit(dpFlags, 0.0) > 0.5 ? dpSkinC : dpRgb(iLook0.z);
  else if (dpPart > 7.5 && dpPart < 8.5) c = dpRgb(iLook0.z) * 0.9;
  else if (dpPart > 8.5 && dpPart < 9.5) c = vec3(0.86);
  else if (dpPart > 9.5 && dpPart < 10.5) c = dpLin(vec3(0.95, 0.76, 0.19));
  // simple facial shading on the built body (by where each vertex sits in
  // its rest pose): deep-set eyes, colour in the cheeks and lips, a shadow
  // down the front of the neck, under the jaw
  if (DP_FACE == 1) {
    float bone = skinIndex.x;
    vec3 q = vec3(position.x, position.y, abs(position.z));
    if (dpPart > 10.5) c *= vec3(0.86, 0.58, 0.58);
    else if (dpPart < 0.5 && abs(bone - ${B.head}.0) < 0.5) {
      float socket = max(0.0, 1.0 - pow(distance(q, vec3(0.1, 1.684, 0.044)) / 0.034, 2.0));
      float cheek = max(0.0, 1.0 - pow(distance(q, vec3(0.088, 1.625, 0.068)) / 0.04, 2.0));
      float brow = max(0.0, 1.0 - pow(distance(q, vec3(0.112, 1.708, 0.044)) / 0.03, 2.0));
      float k = 1.0 - socket * 0.3 + brow * 0.06;
      c *= k * vec3(1.0 + cheek * 0.07, 1.0 - cheek * 0.05, 1.0 - cheek * 0.05);
    } else if (dpPart < 0.5 && abs(bone - ${B.neck}.0) < 0.5) {
      c *= 1.0 - clamp((q.y - 1.53) / 0.06, 0.0, 1.0) * (q.x > 0.0 ? 0.22 : 0.11);
    }
  }
  vDpColor = c;
`;

function patchVertex(
  shader: {
    vertexShader: string;
    fragmentShader: string;
    uniforms: Record<string, THREE.IUniform>;
  },
  tex: THREE.Texture,
  colour: boolean,
  face: boolean,
): void {
  shader.uniforms.uAnim = { value: tex };
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>\n#define DP_FACE ${face ? 1 : 0}\n${VERTEX_HEAD}`,
    )
    .replace("#include <beginnormal_vertex>", VERTEX_SKIN)
    .replace("#include <begin_vertex>", VERTEX_POS);
  if (colour)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nflat varying vec3 vDpColor;",
      )
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\ndiffuseColor.rgb *= vDpColor;",
      );
}

/** Who wears what: hair style and extras, from their look and seed. */
function dress(
  l: Look,
  seed: number,
  uniform: PersonDraw["uniform"],
): { style: number; flags: number; fem: number } {
  const r = rng(hash(seed, 0xd2e55));
  const fem = l.style === 2 ? 1 : r() < 0.35 ? 0.85 : 0;
  let style =
    l.style === 0
      ? 0
      : l.style === 2
        ? r() < 0.6
          ? VAR.long
          : VAR.bun
        : r() < 0.18
          ? VAR.curly
          : VAR.short;
  let flags = (l.shorts ? 1 : 0) | (l.shortSleeves ? 2 : 0);
  const bit = (v: number) => 1 << (v - 9);
  if (l.style === 3) flags |= bit(VAR.cap);
  if (r() < 0.22) flags |= bit(VAR.shades);
  if (uniform === "cop" || uniform === "guard")
    flags = bit(VAR.cap) | (l.shortSleeves ? 2 : 0);
  if (uniform === "worker") flags = bit(VAR.hardhat) | 2;
  if (uniform === "tourist")
    flags |= bit(VAR.shades) | (r() < 0.5 ? bit(VAR.bag) : 0);
  if ((flags & bit(VAR.cap)) !== 0 || (flags & bit(VAR.hardhat)) !== 0)
    style =
      style === VAR.curly ? VAR.short : style === VAR.bun ? VAR.long : style;
  return { style, flags, fem };
}

const pack = (c: number) =>
  ((c >> 16) & 255) * 65536 + ((c >> 8) & 255) * 256 + (c & 255);

/** One instanced mesh of people and its per-person attributes. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  readonly geo: THREE.BufferGeometry;
  readonly animA: Float32Array;
  readonly animB: Float32Array;
  readonly look0: Float32Array;
  readonly look1: Float32Array;
  readonly look2: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[] = [];
  n = 0;

  constructor(
    scene: THREE.Scene,
    body: THREE.BufferGeometry,
    readonly max: number,
    mat: THREE.Material,
    depth: THREE.Material,
    shadows: boolean,
  ) {
    this.geo = body.clone();
    const inst = (k: number) => {
      const a = new THREE.InstancedBufferAttribute(
        new Float32Array(max * k),
        k,
      );
      a.setUsage(THREE.DynamicDrawUsage);
      this.attrs.push(a);
      return a;
    };
    const aA = inst(4);
    const aB = inst(4);
    const l0 = inst(4);
    const l1 = inst(4);
    const l2 = inst(4);
    this.geo.setAttribute("iAnimA", aA);
    this.geo.setAttribute("iAnimB", aB);
    this.geo.setAttribute("iLook0", l0);
    this.geo.setAttribute("iLook1", l1);
    this.geo.setAttribute("iLook2", l2);
    this.animA = aA.array as Float32Array;
    this.animB = aB.array as Float32Array;
    this.look0 = l0.array as Float32Array;
    this.look1 = l1.array as Float32Array;
    this.look2 = l2.array as Float32Array;
    this.mesh = new THREE.InstancedMesh(this.geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.customDepthMaterial = depth;
    this.mesh.castShadow = shadows;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
  }
}

export class Crowd {
  private readonly near: Batch;
  /** The far people (the near batch again if the model has no light version). */
  private readonly far: Batch;
  private readonly baked: Baked;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly depth: THREE.MeshDepthMaterial;
  private eyeX = 0;
  private eyeY = 0;
  /** People nearer than this (m) get the detailed body; further off, the light one. */
  private readonly nearReach: number;
  private readonly cache = new Map<
    number,
    { l: Look; d: ReturnType<typeof dress> }
  >();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3(1, 1, 1);

  constructor(
    scene: THREE.Scene,
    readonly max: number,
    shadows: boolean,
    nearReach = 32,
  ) {
    const model = characterModel();
    this.nearReach = nearReach;
    this.baked = model.baked;
    const tex = this.baked.texture;
    this.mat = new THREE.MeshStandardMaterial({
      roughness: 0.72,
      metalness: 0,
    });
    // the face shading is placed for the built body; a pack's model has its own
    const face = model.source === "procedural";
    this.mat.onBeforeCompile = (sh) => patchVertex(sh, tex, true, face);
    this.mat.customProgramCacheKey = () => `dp-crowd-${face ? 1 : 0}`;
    this.depth = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
    });
    this.depth.onBeforeCompile = (sh) => {
      sh.uniforms.uAnim = { value: tex };
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          `#include <common>\n#define DP_FACE 0\n${VERTEX_HEAD}`,
        )
        .replace("#include <begin_vertex>", `${VERTEX_SKIN}\n${VERTEX_POS}`);
    };
    this.depth.customProgramCacheKey = () => "dp-crowd-depth";
    // the near batch holds the few close by; everyone else is far
    const nearMax = model.far ? Math.min(max, 64) : max;
    this.near = new Batch(
      scene,
      model.geometry,
      nearMax,
      this.mat,
      this.depth,
      shadows,
    );
    this.far = model.far
      ? new Batch(scene, model.far, max, this.mat, this.depth, shadows)
      : this.near;
  }

  /** Triangles in one person, near and far (for the stats). */
  get triangles(): { near: number; far: number } {
    return {
      near: (this.near.geo.getIndex()?.count ?? 0) / 3,
      far: (this.far.geo.getIndex()?.count ?? 0) / 3,
    };
  }

  private lookFor(p: PersonDraw): { l: Look; d: ReturnType<typeof dress> } {
    const key =
      p.look * 8 +
      (p.uniform === "cop"
        ? 1
        : p.uniform === "goon"
          ? 2
          : p.uniform === "worker"
            ? 3
            : p.uniform === "tourist"
              ? 5
              : p.uniform === "guard"
                ? 6
                : 0);
    if (p.colors) {
      const l = { ...lookOf(p.look, p.uniform), ...p.colors };
      return { l, d: dress(l, p.look, p.uniform) };
    }
    let v = this.cache.get(key);
    if (!v) {
      const l = lookOf(p.look, p.uniform);
      v = { l, d: dress(l, p.look, p.uniform) };
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(key, v);
    }
    return v;
  }

  /** Starts a frame; people near (eyeX, eyeY) get the detailed body. */
  begin(eyeX = 0, eyeY = 0): void {
    this.near.n = 0;
    this.far.n = 0;
    this.eyeX = eyeX;
    this.eyeY = eyeY;
  }

  add(p: PersonDraw): void {
    const dx = p.x - this.eyeX;
    const dy = p.y - this.eyeY;
    let B =
      dx * dx + dy * dy < this.nearReach * this.nearReach
        ? this.near
        : this.far;
    if (B.n >= B.max) B = B === this.near ? this.far : this.near;
    if (B.n >= B.max) return;
    const i = B.n++;
    const { l, d } = this.lookFor(p);
    this.q.setFromAxisAngle(this.up, p.heading);
    this.p.set(p.x, p.z, -p.y);
    this.m.compose(this.p, this.q, this.s);
    B.mesh.setMatrixAt(i, this.m);
    // which animation(s), where in them
    const R = this.baked.rows;
    // a walking stride is about 1.4 m, a running one about 3.5 m
    const cyc = ((((p.phase / TAU) * 1.9) % 1) + 1) % 1;
    const cycRun = ((((p.phase / TAU) * 0.8) % 1) + 1) % 1;
    let a = R.idle;
    let b = R.walk;
    let ta = (performance.now() / 2600 + (p.look % 97) / 97) % 1;
    let tb = cyc;
    let w = 0;
    if (p.pose === "down") {
      if (p.crawl !== undefined) {
        a = R.crawl;
        ta = (((p.crawl / TAU) % 1) + 1) % 1;
      } else {
        a = (p.fallDir ?? 1) > 0 ? R.fallBack : R.fallFront;
        ta = Math.min(0.999, p.fall ?? 1);
      }
    } else if (p.pose === "drive" || p.pose === "sit") {
      a = R.sit;
      ta = 0;
    } else if (p.pose === "swim") {
      a = R.swim;
      ta = cyc;
    } else if (p.pose === "aim") {
      a = R.aim;
      ta = 0;
      b = R.aimWalk;
      w = Math.min(1, p.swing * 2);
    } else if (p.punch !== undefined) {
      a = R.punch;
      ta = Math.min(0.999, p.punch);
    } else if (p.swing > 0.02) {
      // idle into walk into run, by how fast they're going
      if (p.swing < 0.6) {
        a = R.idle;
        b = R.walk;
        w = Math.min(1, p.swing / 0.25);
      } else {
        a = R.walk;
        b = R.run;
        ta = cyc;
        tb = cycRun;
        w = Math.min(1, (p.swing - 0.6) / 0.3);
      }
    }
    const o = i * 4;
    B.animA[o] = a.start;
    B.animA[o + 1] = a.frames;
    B.animA[o + 2] = ta;
    B.animA[o + 3] = w;
    B.animB[o] = b.start;
    B.animB[o + 1] = b.frames;
    B.animB[o + 2] = tb;
    B.look0[o] = pack(l.skin);
    B.look0[o + 1] = pack(l.shirt);
    B.look0[o + 2] = pack(l.pants);
    B.look0[o + 3] = pack(l.shoes ?? 0x2b2b2b);
    B.look1[o] = pack(l.hair);
    B.look1[o + 1] = d.flags;
    B.look1[o + 2] = l.height;
    B.look1[o + 3] = l.build;
    B.look2[o] = d.style;
    B.look2[o + 1] = d.fem;
    B.look2[o + 2] = a.loop ? 1 : 0;
    B.look2[o + 3] = b.loop ? 1 : 0;
  }

  end(): void {
    this.near.end();
    if (this.far !== this.near) this.far.end();
  }

  dispose(): void {
    this.near.dispose();
    if (this.far !== this.near) this.far.dispose();
    this.mat.dispose();
    this.depth.dispose();
    this.baked.texture.dispose();
  }
}
