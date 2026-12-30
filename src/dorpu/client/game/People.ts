// DTD: everyone on foot, drawn as instanced body parts (hips and legs,
// torso, arms, head, hair), so a few hundred people cost five draw calls.
// Each frame the game lists who's in view with their pose; this fills the
// instance matrices. Walking swings the limbs; someone who goes down falls
// the way they were hit and lies there, limp.

import * as THREE from "three";
import { hash, rng } from "../../engine/Rng";

export type Pose = "stand" | "drive" | "down" | "swim" | "aim" | "sit";

export interface PersonDraw {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Walk cycle phase (radians) and how big the swing is (0..1). */
  phase: number;
  swing: number;
  pose: Pose;
  /** 0..1 through falling down; which way (+1 backwards, -1 forwards). */
  fall?: number;
  fallDir?: number;
  /** Aim pitch (radians, up is +). */
  pitch?: number;
  /** A seed for their clothes and colours. */
  look: number;
  uniform?: "cop" | "goon" | "worker";
  /** Swinging a fist or bat: 0..1 through the swing. */
  punch?: number;
  /** Their own colours (quest givers), instead of the seed's. */
  colors?: Partial<Look>;
}

const SKIN = [0xf1c7a5, 0xe0ac87, 0xc68c63, 0xa86f4c, 0x8a5636, 0x5e3a24];
const SHIRTS = [
  0xf26d6d, 0x55c1e8, 0xf7d154, 0x7bd389, 0xffffff, 0xff9f68, 0xb38cf2,
  0x2b2b2b, 0xf4a6c8, 0x3a6fd8, 0x1f8a70, 0xe85d75,
];
const PANTS = [
  0x3c4a6b, 0x2b2b2b, 0xc9b38f, 0x6b6b6b, 0x1f3a5f, 0x8b5a2b, 0xe9e2d0,
];
const HAIR = [
  0x2a1d14, 0x4a3020, 0x7b5531, 0xc9a35d, 0x9a9a9a, 0xe8e2d6, 0x1a1a1a,
  0xa14a2a,
];

export interface Look {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  /** 0 bald, 1 short, 2 long, 3 cap */
  style: number;
  height: number;
  build: number;
}

export function lookOf(seed: number, uniform?: PersonDraw["uniform"]): Look {
  const r = rng(hash(seed, 0x100c));
  const l: Look = {
    skin: SKIN[Math.floor(r() * SKIN.length)],
    shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
    pants: PANTS[Math.floor(r() * PANTS.length)],
    hair: HAIR[Math.floor(r() * HAIR.length)],
    style: [0, 1, 1, 1, 2, 2, 3][Math.floor(r() * 7)],
    height: 0.92 + r() * 0.16,
    build: 0.9 + r() * 0.25,
  };
  if (uniform === "cop") {
    l.shirt = 0x1f2f55;
    l.pants = 0x1a2340;
    l.style = 3;
    l.hair = 0x111a33;
  } else if (uniform === "goon") {
    l.shirt = 0xe86bb0;
    l.pants = 0x222222;
  } else if (uniform === "worker") {
    l.shirt = 0xff7a1a;
    l.pants = 0x3c4a6b;
    l.style = 3;
    l.hair = 0xf2c14e;
  }
  return l;
}

export class PeopleRenderer {
  private readonly legs: THREE.InstancedMesh;
  private readonly arms: THREE.InstancedMesh;
  private readonly torsos: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly hair: THREE.InstancedMesh;
  private readonly geos: THREE.BufferGeometry[];
  private readonly mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  private n = 0;
  private readonly cache = new Map<number, Look>();
  private readonly m = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly tmp = new THREE.Matrix4();
  private readonly col = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    readonly max: number,
    shadows: boolean,
  ) {
    const leg = new THREE.BoxGeometry(0.17, 0.88, 0.18).translate(0, -0.44, 0);
    const arm = new THREE.BoxGeometry(0.12, 0.64, 0.13).translate(0, -0.3, 0);
    const torso = new THREE.BoxGeometry(0.26, 0.6, 0.46).translate(0, 0.3, 0);
    const head = new THREE.SphereGeometry(0.135, 10, 8);
    const hair = new THREE.SphereGeometry(
      0.145,
      10,
      6,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.55,
    );
    this.geos = [leg, arm, torso, head, hair];
    const mk = (g: THREE.BufferGeometry, n: number) => {
      const im = new THREE.InstancedMesh(g, this.mat, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color());
      im.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = shadows;
      im.receiveShadow = false;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    };
    this.legs = mk(leg, max * 2);
    this.arms = mk(arm, max * 2);
    this.torsos = mk(torso, max);
    this.heads = mk(head, max);
    this.hair = mk(hair, max);
  }

  private look(p: PersonDraw): Look {
    if (p.colors) return { ...lookOf(p.look, p.uniform), ...p.colors };
    const key =
      p.look * 4 +
      (p.uniform === "cop"
        ? 1
        : p.uniform === "goon"
          ? 2
          : p.uniform === "worker"
            ? 3
            : 0);
    let l = this.cache.get(key);
    if (!l) {
      l = lookOf(p.look, p.uniform);
      if (this.cache.size > 4000) this.cache.clear();
      this.cache.set(key, l);
    }
    return l;
  }

  begin(): void {
    this.n = 0;
  }

  add(p: PersonDraw): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    const L = this.look(p);
    const B = this.base;
    // the body's frame: forward is +x, right is +z, feet at the origin
    B.makeRotationY(p.heading);
    B.setPosition(p.x, p.z, -p.y);
    const s = L.height;
    const sc = new THREE.Matrix4().makeScale(L.build * s, s, L.build * s);
    if (p.pose === "down") {
      const t = Math.min(1, p.fall ?? 1);
      const e = t * t;
      const dir = p.fallDir ?? 1;
      // pivot at the feet, over onto the back (or front)
      this.tmp.makeRotationZ(dir * (Math.PI / 2) * e);
      B.multiply(this.tmp);
      B.multiply(new THREE.Matrix4().makeTranslation(0, 0.12 * e, 0));
    } else if (p.pose === "drive" || p.pose === "sit") {
      B.multiply(new THREE.Matrix4().makeTranslation(0, -0.45, 0));
    }
    B.multiply(sc);
    const down = p.pose === "down";
    const limp = down ? Math.min(1, p.fall ?? 1) : 0;
    const sw = Math.sin(p.phase) * 0.7 * p.swing;
    // legs
    for (const side of [-1, 1]) {
      this.m.copy(B);
      this.m.multiply(this.tmp.makeTranslation(0, 0.9, side * 0.11));
      let a = side * sw;
      if (p.pose === "drive" || p.pose === "sit") a = Math.PI / 2.2;
      if (p.pose === "swim") a = side * Math.sin(p.phase * 2) * 0.4;
      if (down) a = side * 0.25 * limp;
      this.m.multiply(this.tmp.makeRotationZ(a));
      if (down) this.m.multiply(this.tmp.makeRotationX(side * 0.18 * limp));
      this.legs.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), this.m);
      this.legs.setColorAt(i * 2 + (side > 0 ? 1 : 0), this.col.set(L.pants));
    }
    // torso
    this.m.copy(B).multiply(this.tmp.makeTranslation(0, 0.88, 0));
    if (p.pose === "aim") this.m.multiply(this.tmp.makeRotationY(0.25));
    this.torsos.setMatrixAt(i, this.m);
    this.torsos.setColorAt(i, this.col.set(L.shirt));
    // arms
    for (const side of [-1, 1]) {
      this.m.copy(B).multiply(this.tmp.makeTranslation(0, 1.44, side * 0.29));
      let a = -side * sw * 0.9;
      let out = 0.08;
      if (p.pose === "aim") {
        // both hands forward on the grip
        a = Math.PI / 2 + (p.pitch ?? 0);
        out = -0.3;
      } else if (p.pose === "drive") {
        a = 1.15;
        out = -0.1;
      } else if (p.pose === "swim") {
        a =
          Math.PI / 2 + Math.sin(p.phase * 2 + (side > 0 ? 0 : Math.PI)) * 0.9;
      } else if (down) {
        a = 0.4 * limp * side;
        out = 1.1 * limp;
      }
      if (p.punch !== undefined && side > 0 && !down) {
        const k = Math.sin(Math.min(1, p.punch) * Math.PI);
        a = 0.4 + k * 1.4;
      }
      this.m.multiply(this.tmp.makeRotationZ(a));
      this.m.multiply(this.tmp.makeRotationX(-side * out));
      this.arms.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), this.m);
      this.arms.setColorAt(i * 2 + (side > 0 ? 1 : 0), this.col.set(L.shirt));
    }
    // head and hair
    this.m.copy(B).multiply(this.tmp.makeTranslation(0.01, 1.63, 0));
    if (down) this.m.multiply(this.tmp.makeRotationX(0.5 * limp));
    this.heads.setMatrixAt(i, this.m);
    this.heads.setColorAt(i, this.col.set(L.skin));
    if (L.style === 0) {
      this.m.multiply(this.tmp.makeScale(0, 0, 0));
    } else if (L.style === 2) {
      this.m
        .multiply(this.tmp.makeTranslation(-0.02, -0.03, 0))
        .multiply(this.tmp.makeScale(1.05, 1.35, 1.05));
    } else if (L.style === 3) {
      this.m
        .multiply(this.tmp.makeTranslation(0.02, 0.03, 0))
        .multiply(this.tmp.makeScale(1.12, 0.8, 1.12));
    }
    this.hair.setMatrixAt(i, this.m);
    this.hair.setColorAt(i, this.col.set(L.hair));
  }

  end(): void {
    const n = this.n;
    this.legs.count = n * 2;
    this.arms.count = n * 2;
    this.torsos.count = n;
    this.heads.count = n;
    this.hair.count = n;
    for (const im of [
      this.legs,
      this.arms,
      this.torsos,
      this.heads,
      this.hair,
    ]) {
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const im of [this.legs, this.arms, this.torsos, this.heads, this.hair])
      im.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.mat.dispose();
  }
}
