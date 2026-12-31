// DTD: what a quest puts out in the street (engine/Mission.ts "scenery"):
// road-work cones, barrels, an arrow board, a sign, a toll barrier's arm.
// Drive into one and it goes flying (and lands, and stays where it
// landed). Cones, barrels and barrier arms are drawn instanced, one draw
// call a kind, however many a work zone puts out. And the guards' eyes,
// for a step you have to do unseen: a red fan on the ground in front of
// each, as far as they see, and a ring round them where they'd hear you.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SIGHT_HALF, type SceneryKind } from "../../engine/Mission";
import type { World } from "../../engine/World";

export interface SceneryItem {
  prop: SceneryKind;
  x: number;
  y: number;
  heading: number;
  text?: string;
}

interface Placed {
  item: SceneryItem;
  /** Where it is: a transform only (instanced kinds) or the mesh itself. */
  obj: THREE.Object3D;
  /** The barrier's arm, once it's snapped off its post (it flies alone). */
  arm: THREE.Object3D | null;
  /** How far from its middle a car hits it. */
  r: number;
  ground: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  tumble: number;
  flying: boolean;
  /** Knocked about already (it lies where it fell). */
  knocked: boolean;
}

/** A car this frame, for knocking things over. */
export interface Bumper {
  x: number;
  y: number;
  heading: number;
  /** Velocity (m/s), in the game's x, y. */
  vx: number;
  vy: number;
  /** Half its length and width. */
  hl: number;
  hw: number;
}

const ORANGE = 0xff6a1a;
const WHITE = 0xf4f4f0;
const DARK = 0x2a2a2a;
const ARM_LEN = 5.1;

type Instanced = "cone" | "barrel" | "post" | "bar" | "gnome";

/** One part of a merged shape: a geometry, moved into place, in a colour. */
function part(
  g: THREE.BufferGeometry,
  color: number,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  rz = 0,
): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  ng.deleteAttribute("uv");
  ng.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  const c = new THREE.Color(color).convertSRGBToLinear();
  const n = ng.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return ng;
}

function shape(kind: Instanced): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  switch (kind) {
    case "cone":
      parts.push(
        part(new THREE.BoxGeometry(0.5, 0.05, 0.5), DARK, 0, 0.025, 0),
        part(new THREE.ConeGeometry(0.2, 0.72, 12), ORANGE, 0, 0.41, 0),
        part(new THREE.CylinderGeometry(0.12, 0.145, 0.12, 12), WHITE, 0, 0.4),
      );
      break;
    case "barrel":
      for (let k = 0; k < 4; k++)
        parts.push(
          part(
            new THREE.CylinderGeometry(0.3, 0.32, 0.24, 14),
            k % 2 ? WHITE : ORANGE,
            0,
            0.12 + k * 0.24,
          ),
        );
      parts.push(
        part(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 14), DARK, 0, 0.03),
      );
      break;
    case "post":
      parts.push(
        part(new THREE.BoxGeometry(0.5, 1.1, 0.5), 0xf2c14e, 0, 0.55),
        part(new THREE.BoxGeometry(0.56, 0.08, 0.56), DARK, 0, 1.12),
      );
      break;
    case "gnome":
      // a garden gnome: boots, a blue coat, a white beard, a red hat
      parts.push(
        part(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 8), DARK, 0, 0.04),
        part(new THREE.CylinderGeometry(0.08, 0.12, 0.24, 8), 0x3a6fd8, 0, 0.2),
        part(new THREE.SphereGeometry(0.075, 8, 6), 0xf1c7a5, 0, 0.38),
        part(
          new THREE.ConeGeometry(0.07, 0.14, 8),
          WHITE,
          0.035,
          0.32,
          0,
          0,
          Math.PI,
        ),
        part(new THREE.ConeGeometry(0.085, 0.22, 8), 0xd0352a, 0, 0.53),
      );
      break;
    case "bar":
      // from its hinge (the origin) out along +x, red and white
      for (let k = 0; k < 6; k++)
        parts.push(
          part(
            new THREE.BoxGeometry(ARM_LEN / 6, 0.12, 0.08),
            k % 2 ? WHITE : 0xd0352a,
            0.25 + (k + 0.5) * (ARM_LEN / 6),
          ),
        );
      break;
  }
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

export class QuestScenery {
  /** The real meshes (signs, arrow boards). */
  private group: THREE.Group | null = null;
  /** Transforms of the instanced ones (never drawn themselves). */
  private readonly virtual = new THREE.Group();
  private items: Placed[] = [];
  private readonly inst = new Map<Instanced, THREE.InstancedMesh>();
  private readonly vmat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
  });
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly texs: THREE.Texture[] = [];
  private animT = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly world: World,
    private readonly shadows: boolean,
  ) {}

  /** The quest's things out (or, with null, all taken away). */
  set(list: SceneryItem[] | null): void {
    this.clear();
    if (!list || !list.length) return;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    for (const it of list) {
      const ground = this.world.surface(it.x, it.y, 50).h;
      const real = it.prop === "sign" || it.prop === "arrowboard";
      const obj = real ? this.build(it) : new THREE.Group();
      if (it.prop === "arm") {
        const arm = new THREE.Group();
        arm.name = "arm";
        arm.position.set(0, 1.0, 0);
        obj.add(arm);
      }
      obj.position.set(it.x, ground, -it.y);
      obj.rotation.y = it.heading;
      if (real) {
        obj.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = this.shadows;
        });
        this.group.add(obj);
      } else this.virtual.add(obj);
      this.items.push({
        item: it,
        obj,
        arm: null,
        r:
          it.prop === "arrowboard"
            ? 1.3
            : it.prop === "sign"
              ? 0.5
              : it.prop === "barrel"
                ? 0.42
                : it.prop === "gnome"
                  ? 0.2
                  : 0.32,
        ground,
        z: ground,
        vx: 0,
        vy: 0,
        vz: 0,
        spin: 0,
        tumble: 0,
        flying: false,
        knocked: false,
      });
    }
    // one instanced mesh for each kind that's out
    const count = new Map<Instanced, number>();
    for (const p of this.items) {
      const k = p.item.prop;
      if (k === "cone" || k === "barrel" || k === "gnome")
        count.set(k, (count.get(k) ?? 0) + 1);
      if (k === "arm") {
        count.set("post", (count.get("post") ?? 0) + 1);
        count.set("bar", (count.get("bar") ?? 0) + 1);
      }
    }
    for (const [k, n] of count) {
      const m = new THREE.InstancedMesh(shape(k), this.vmat, n);
      m.castShadow = this.shadows;
      m.frustumCulled = false;
      this.inst.set(k, m);
      this.group.add(m);
    }
    this.draw();
  }

  /** How many are out (and how many knocked over), for debugging. */
  count(): { out: number; knocked: number } {
    return {
      out: this.items.length,
      knocked: this.items.filter((p) => p.knocked).length,
    };
  }

  private clear(): void {
    if (this.group) this.scene.remove(this.group);
    this.group = null;
    this.virtual.clear();
    for (const m of this.inst.values()) m.geometry.dispose();
    this.inst.clear();
    this.items = [];
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    for (const t of this.texs) t.dispose();
    this.mats.length = 0;
    this.geos.length = 0;
    this.texs.length = 0;
  }

  /**
   * Each frame: the cars that might hit something (yours first). Returns
   * how many things got hit this frame.
   */
  update(dt: number, cars: Bumper[]): number {
    if (!this.items.length) return 0;
    this.animT += dt;
    let hits = 0;
    let moved = false;
    for (const p of this.items) {
      if (!p.flying && !p.knocked)
        for (const c of cars) {
          const sp = Math.hypot(c.vx, c.vy);
          if (sp < 2.5 || !this.touches(p, c)) continue;
          // off it goes, the way the car was going, and up
          const k = 0.9 + Math.random() * 0.4;
          p.vx = c.vx * k + (Math.random() - 0.5) * 3;
          p.vy = c.vy * k + (Math.random() - 0.5) * 3;
          p.vz = 2.5 + sp * 0.18 + Math.random() * 2;
          p.spin = (Math.random() - 0.5) * 10;
          p.tumble = 4 + Math.random() * 6;
          p.flying = true;
          p.knocked = true;
          hits++;
          if (p.item.prop === "arm") {
            // the arm snaps off its post: only the arm flies
            const arm = p.obj.getObjectByName("arm")!;
            this.virtual.updateMatrixWorld(true);
            const wp = new THREE.Vector3();
            arm.getWorldPosition(wp);
            const flyer = new THREE.Group();
            flyer.position.copy(wp);
            this.virtual.add(flyer);
            flyer.updateMatrixWorld(true);
            flyer.attach(arm);
            p.arm = flyer;
            p.z = wp.y;
            p.ground = this.world.surface(wp.x, -wp.z, 50).h;
          }
          break;
        }
      if (p.flying) {
        moved = true;
        const o = p.arm ?? p.obj;
        p.vz -= 9.8 * dt;
        o.position.x += p.vx * dt;
        o.position.z -= p.vy * dt;
        p.z += p.vz * dt;
        o.rotation.y += p.spin * dt;
        o.rotation.x += p.tumble * dt;
        if (p.z <= p.ground + 0.15 && p.vz < 0) {
          // a bounce, then it lies there on its side
          p.z = p.ground + 0.15;
          p.vz = -p.vz * 0.3;
          p.vx *= 0.5;
          p.vy *= 0.5;
          p.tumble *= 0.4;
          p.spin *= 0.5;
          if (Math.abs(p.vz) < 1.2) {
            p.flying = false;
            o.rotation.x = Math.PI / 2;
            o.rotation.z = 0;
          }
        }
        o.position.y = p.z;
      }
    }
    if (moved) this.draw();
    // the arrow boards flash
    const on = this.animT % 1 < 0.6;
    for (const p of this.items) {
      if (p.item.prop !== "arrowboard") continue;
      for (const o of p.obj.children) if (o.userData.lamp) o.visible = on;
    }
    return hits;
  }

  /** The instanced ones' matrices, from their transforms. */
  private draw(): void {
    this.virtual.updateMatrixWorld(true);
    const n = new Map<Instanced, number>();
    const put = (k: Instanced, o: THREE.Object3D) => {
      const m = this.inst.get(k);
      if (!m) return;
      const i = n.get(k) ?? 0;
      m.setMatrixAt(i, o.matrixWorld);
      n.set(k, i + 1);
    };
    for (const p of this.items) {
      const k = p.item.prop;
      if (k === "cone" || k === "barrel" || k === "gnome") put(k, p.obj);
      if (k === "arm") {
        put("post", p.obj);
        put("bar", p.obj.getObjectByName("arm") ?? p.obj);
      }
    }
    for (const m of this.inst.values()) m.instanceMatrix.needsUpdate = true;
  }

  private touches(p: Placed, c: Bumper): boolean {
    if (p.item.prop === "arm") {
      // the arm sticks out across the lane from its post: test along it
      const ax = Math.cos(p.item.heading);
      const ay = Math.sin(p.item.heading);
      for (let s = 0.6; s <= ARM_LEN; s += 0.6)
        if (this.inCar(p.item.x + ax * s, p.item.y + ay * s, c, 0.2))
          return true;
      return false;
    }
    return this.inCar(p.item.x, p.item.y, c, p.r);
  }

  /** Whether a point (with a margin) is within a car's box. */
  private inCar(x: number, y: number, c: Bumper, m: number): boolean {
    const ox = x - c.x;
    const oy = y - c.y;
    const cs = Math.cos(c.heading);
    const sn = Math.sin(c.heading);
    const u = ox * cs + oy * sn;
    const v = -ox * sn + oy * cs;
    return Math.abs(u) <= c.hl + m && Math.abs(v) <= c.hw + m;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  /** A sign's face: words on a coloured board. */
  private face(text: string, bg: string, fg: string) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = bg;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(10, 10, 236, 236);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    // the words sit in the diamond's middle band (the board is turned 45 degrees)
    const lines = text.split("\n");
    const size = Math.min(
      110 / lines.length,
      240 / Math.max(...lines.map((l) => l.length)),
    );
    g.font = `bold ${Math.floor(size)}px sans-serif`;
    g.save();
    g.translate(128, 128);
    g.rotate(-Math.PI / 4);
    lines.forEach((l, i) =>
      g.fillText(l, 0, (i - (lines.length - 1) / 2) * size * 1.05),
    );
    g.restore();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    this.texs.push(t);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
    this.mats.push(m);
    return m;
  }

  private build(it: SceneryItem): THREE.Object3D {
    const g = new THREE.Group();
    if (it.prop === "arrowboard") {
      // a little trailer, a mast, a black board of amber lamps in an
      // arrow (the board faces the way it's turned: +x); one mesh for the
      // trailer and board, one for the lamps, which flash
      const body = mergeGeometries([
        part(new THREE.BoxGeometry(1.2, 0.35, 2.0), ORANGE, 0, 0.55),
        part(
          new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12),
          DARK,
          0,
          0.28,
          -0.65,
          Math.PI / 2,
        ),
        part(
          new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12),
          DARK,
          0,
          0.28,
          0.65,
          Math.PI / 2,
        ),
        part(new THREE.BoxGeometry(0.12, 1.6, 0.12), DARK, 0, 1.5),
        part(new THREE.BoxGeometry(0.12, 1.2, 2.4), DARK, 0, 2.7),
      ])!;
      g.add(new THREE.Mesh(this.geo(body), this.vmat));
      const lamps: THREE.BufferGeometry[] = [];
      const pts: [number, number][] = [];
      for (let k = 0; k < 7; k++) pts.push([0, 0.9 - k * 0.27]);
      for (let k = 1; k <= 3; k++) {
        pts.push([k * 0.15, -0.75 + k * 0.17]);
        pts.push([-k * 0.15, -0.75 + k * 0.17]);
      }
      for (const [y, z] of pts)
        lamps.push(
          new THREE.CircleGeometry(0.07, 8)
            .rotateY(Math.PI / 2)
            .translate(0.07, 2.7 + y, z),
        );
      const lampGeo = mergeGeometries(lamps)!;
      for (const l of lamps) l.dispose();
      const lampMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
      this.mats.push(lampMat);
      const lampMesh = new THREE.Mesh(this.geo(lampGeo), lampMat);
      lampMesh.userData.lamp = true;
      g.add(lampMesh);
    } else {
      // an orange diamond on a folding stand, facing the way it's turned:
      // the face, and one mesh for its back and legs
      const plate = new THREE.Mesh(
        this.geo(new THREE.PlaneGeometry(1.1, 1.1)),
        this.face(it.text ?? "ROAD\nWORK\nAHEAD", "#ff8a1a", "#1b1b1b"),
      );
      plate.position.set(0.03, 1.45, 0);
      plate.rotation.set(0, Math.PI / 2, Math.PI / 4, "YXZ");
      g.add(plate);
      const back = new THREE.PlaneGeometry(1.1, 1.1)
        .rotateZ(Math.PI / 4)
        .rotateY(-Math.PI / 2)
        .translate(0.02, 1.45, 0);
      const body = mergeGeometries([
        part(back, DARK),
        part(
          new THREE.BoxGeometry(0.05, 1.5, 0.05),
          DARK,
          -0.1,
          0.72,
          0.35,
          0.12,
        ),
        part(
          new THREE.BoxGeometry(0.05, 1.5, 0.05),
          DARK,
          -0.1,
          0.72,
          -0.35,
          -0.12,
        ),
      ])!;
      g.add(new THREE.Mesh(this.geo(body), this.vmat));
    }
    return g;
  }

  dispose(): void {
    this.clear();
    this.vmat.dispose();
  }
}

/**
 * A lawn that wants mowing: tufts of long grass over every cell of it that
 * isn't cut yet (a mow step), stubble where it is.
 */
export class TallGrass {
  private mesh: THREE.InstancedMesh | null = null;
  private key = "";
  private cut = -1;
  private readonly mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  /** Each tuft's place (x, z in three's frame) and its spin and size. */
  private tufts: {
    x: number;
    y: number;
    z: number;
    a: number;
    s: number;
    cell: number;
  }[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly world: World,
    private readonly shadows: boolean,
  ) {}

  update(
    lawn: {
      x: number;
      y: number;
      rot: number;
      w: number;
      d: number;
      cols: number;
      rows: number;
      cell: number;
      mown: Uint8Array;
    } | null,
  ): void {
    if (!lawn) {
      this.clear();
      return;
    }
    const key = `${lawn.x},${lawn.y},${lawn.rot},${lawn.cols},${lawn.rows}`;
    if (key !== this.key) {
      this.clear();
      this.key = key;
      this.build(lawn);
    }
    let cut = 0;
    for (const v of lawn.mown) cut += v;
    if (cut === this.cut || !this.mesh) return;
    this.cut = cut;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    this.tufts.forEach((t, i) => {
      const short = lawn.mown[t.cell] === 1;
      q.setFromAxisAngle(up, t.a);
      m4.compose(
        new THREE.Vector3(t.x, t.y, t.z),
        q,
        new THREE.Vector3(t.s, short ? 0.12 : t.s, t.s),
      );
      this.mesh!.setMatrixAt(i, m4);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private build(lawn: {
    x: number;
    y: number;
    rot: number;
    w: number;
    d: number;
    cols: number;
    rows: number;
    cell: number;
  }): void {
    // a tuft: six blades leaning out, dark at the root, light at the tip
    const pos: number[] = [];
    const col: number[] = [];
    const root = new THREE.Color(0x4d7f2a).convertSRGBToLinear();
    const tip = new THREE.Color(0xb3d860).convertSRGBToLinear();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const lean = 0.12 + (k % 2) * 0.1;
      const h = 0.45 + (k % 3) * 0.12;
      pos.push(
        -s * 0.05,
        0,
        c * 0.05,
        s * 0.05,
        0,
        -c * 0.05,
        c * lean,
        h,
        s * lean,
      );
      col.push(
        root.r,
        root.g,
        root.b,
        root.r,
        root.g,
        root.b,
        tip.r,
        tip.g,
        tip.b,
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    // lit as the lawn is (straight up), whichever side you see a blade from
    g.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(
        new Array(pos.length / 3).fill([0, 1, 0]).flat(),
        3,
      ),
    );
    const c = Math.cos(lawn.rot);
    const sn = Math.sin(lawn.rot);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    this.tufts = [];
    for (let j = 0; j < lawn.rows; j++)
      for (let i = 0; i < lawn.cols; i++)
        for (let k = 0; k < 4; k++) {
          // into the world from the lawn's frame (dx across, dy out of its front)
          const dx = (i + rnd()) * lawn.cell - lawn.w / 2;
          const dy = (j + rnd()) * lawn.cell - lawn.d / 2;
          const x = lawn.x + dx * c + dy * sn;
          const y = lawn.y + dx * sn - dy * c;
          this.tufts.push({
            x,
            y: this.world.surface(x, y, 50).h + 0.05,
            z: -y,
            a: rnd() * Math.PI * 2,
            s: 0.8 + rnd() * 0.6,
            cell: j * lawn.cols + i,
          });
        }
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.tufts.length);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = this.shadows;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.cut = -1;
  }

  private clear(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.key = "";
    this.cut = -1;
    this.tufts = [];
  }

  dispose(): void {
    this.clear();
    this.mat.dispose();
  }
}

/**
 * Fireworks: a rocket goes up, and bursts into a ball of sparks that fall
 * and fade. A show keeps them coming over a place for a while; a single
 * burst can go off anywhere (a crate of them falling off a truck).
 */
export class Fireworks {
  private mesh: THREE.InstancedMesh | null = null;
  private sparks: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    t: number;
    life: number;
    color: THREE.Color;
    rocket: boolean;
  }[] = [];
  private show: { x: number; y: number; until: number; next: number } | null =
    null;
  private clock = 0;
  private static readonly MAX = 1400;
  private static readonly COLORS = [
    0xff4f8b, 0xffd23f, 0x3fe0d0, 0x8f7cff, 0xff7f2a, 0xffffff, 0x7bd389,
  ];

  constructor(private readonly scene: THREE.Scene) {}

  /** A show over (x, y) at about `height` metres, for `seconds`. */
  start(x: number, y: number, seconds: number): void {
    this.show = { x, y, until: this.clock + seconds, next: 0 };
  }

  /** One burst, right here (z: how high). */
  burst(x: number, y: number, z: number, big = 1): void {
    const color = new THREE.Color(
      Fireworks.COLORS[Math.floor(Math.random() * Fireworks.COLORS.length)],
    );
    const n = Math.round(70 * big);
    for (let i = 0; i < n && this.sparks.length < Fireworks.MAX; i++) {
      // even round a sphere
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = (10 + Math.random() * 4) * big;
      this.sparks.push({
        x,
        y,
        z,
        vx: Math.cos(a) * r * sp,
        vy: Math.sin(a) * r * sp,
        vz: u * sp,
        t: 0,
        life: 1.6 + Math.random() * 0.8,
        color,
        rocket: false,
      });
    }
  }

  update(dt: number): void {
    this.clock += dt;
    const s = this.show;
    if (s) {
      if (this.clock > s.until) this.show = null;
      else if (this.clock >= s.next) {
        s.next = this.clock + 0.35 + Math.random() * 0.5;
        // a rocket from the ground, a little off the middle
        this.sparks.push({
          x: s.x + (Math.random() - 0.5) * 80,
          y: s.y + (Math.random() - 0.5) * 80,
          z: 2,
          vx: 0,
          vy: 0,
          vz: 38 + Math.random() * 10,
          t: 0,
          life: 1.2 + Math.random() * 0.3,
          color: new THREE.Color(0xffe0a0),
          rocket: true,
        });
      }
    }
    if (!this.sparks.length) {
      if (this.mesh) this.mesh.count = 0;
      return;
    }
    if (!this.mesh) {
      const m = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      this.mesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.28, 6, 4),
        m,
        Fireworks.MAX,
      );
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color();
    let n = 0;
    const born: { x: number; y: number; z: number }[] = [];
    this.sparks = this.sparks.filter((p) => {
      p.t += dt;
      if (p.t >= p.life) {
        if (p.rocket) born.push({ x: p.x, y: p.y, z: p.z });
        return false;
      }
      p.vz -= (p.rocket ? 4 : 6) * dt;
      // the air slows the sparks
      const drag = p.rocket ? 1 : 1 - Math.min(0.9, dt * 1.6);
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = 1 - p.t / p.life;
      const size = p.rocket ? 0.8 : 0.6 + fade * 0.8;
      m4.makeScale(size, size, size).setPosition(p.x, p.z, -p.y);
      this.mesh!.setMatrixAt(n, m4);
      // bright (past white, for the glow), fading out
      c.copy(p.color).multiplyScalar(3 * fade);
      this.mesh!.setColorAt(n, c);
      n++;
      return true;
    });
    for (const b of born) this.burst(b.x, b.y, b.z, 1 + Math.random() * 0.5);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as THREE.Material).dispose();
    }
    this.mesh = null;
    this.sparks = [];
  }
}

/** The red fans of a guard's view on the ground. */
export class SightCones {
  private group: THREE.Group | null = null;
  private meshes: THREE.Mesh[] = [];
  private key = "";
  private readonly mat = new THREE.MeshBasicMaterial({
    color: 0xff3030,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private fan: THREE.BufferGeometry | null = null;

  constructor(private readonly scene: THREE.Scene) {}

  /** Each frame: where the watchers are (none: hidden). */
  update(
    list: { x: number; y: number; z: number; h: number }[],
    radius: number,
    sight: number,
  ): void {
    if (!list.length) {
      if (this.group) this.group.visible = false;
      return;
    }
    const key = `${radius}/${sight}`;
    if (key !== this.key || !this.group) {
      this.dispose();
      this.key = key;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      // the fan in front, and the ring round them, as one shape
      const fan = new THREE.CircleGeometry(
        sight,
        28,
        -SIGHT_HALF,
        SIGHT_HALF * 2,
      );
      const ring = new THREE.CircleGeometry(radius, 28);
      const pos: number[] = [];
      for (const g of [fan, ring]) {
        const p = g.getAttribute("position");
        const idx = g.getIndex()!;
        for (let i = 0; i < idx.count; i++) {
          const k = idx.getX(i);
          pos.push(p.getX(k), p.getY(k), 0);
        }
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      merged.rotateX(-Math.PI / 2);
      this.fan = merged;
    }
    while (this.meshes.length < list.length) {
      const m = new THREE.Mesh(this.fan!, this.mat);
      m.renderOrder = 2;
      this.meshes.push(m);
      this.group!.add(m);
    }
    this.group!.visible = true;
    this.meshes.forEach((m, i) => {
      const n = list[i];
      m.visible = !!n;
      if (!n) return;
      // (up clear of lawns and kerbs, which sit a little above the ground)
      m.position.set(n.x, n.z + 0.22, -n.y);
      m.rotation.y = n.h;
    });
  }

  dispose(): void {
    if (this.group) this.scene.remove(this.group);
    this.group = null;
    this.meshes = [];
    this.fan?.dispose();
    this.fan = null;
    this.key = "";
  }
}
