// DTD: what a quest puts out in the street (engine/Mission.ts "scenery"):
// road-work cones, barrels, an arrow board, a sign, a toll barrier's arm.
// Drive into one and it goes flying (and lands, and stays where it
// landed). And the guards' eyes, for a step you have to do unseen: a red
// fan on the ground in front of each, as far as they see, and a ring round
// them where they'd hear you.

import * as THREE from "three";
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
  obj: THREE.Object3D;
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
  t: number;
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

export class QuestScenery {
  private group: THREE.Group | null = null;
  private items: Placed[] = [];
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
  set(list: SceneryItem[] | null, add = false): void {
    if (!add || !list) this.clear();
    if (!list || !list.length) return;
    if (!this.group) {
      this.group = new THREE.Group();
      this.scene.add(this.group);
    }
    for (const it of list) {
      const obj = this.build(it);
      const ground = this.world.surface(it.x, it.y, 50).h;
      obj.position.set(it.x, ground, -it.y);
      obj.rotation.y = it.heading;
      obj.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = this.shadows;
          o.receiveShadow = false;
        }
      });
      this.group.add(obj);
      this.items.push({
        item: it,
        obj,
        r:
          it.prop === "arm"
            ? 0
            : it.prop === "arrowboard"
              ? 1.3
              : it.prop === "sign"
                ? 0.5
                : 0.35,
        ground,
        z: ground,
        vx: 0,
        vy: 0,
        vz: 0,
        spin: 0,
        tumble: 0,
        flying: false,
        knocked: false,
        t: 0,
      });
    }
  }

  /** How many are out (and how many knocked over), for the tests and debug. */
  count(): { out: number; knocked: number } {
    return {
      out: this.items.length,
      knocked: this.items.filter((p) => p.knocked).length,
    };
  }

  private clear(): void {
    if (this.group) {
      this.scene.remove(this.group);
      this.group = null;
    }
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
    for (const p of this.items) {
      if (!p.flying && !p.knocked)
        for (const c of cars) {
          const sp = Math.hypot(c.vx, c.vy);
          if (sp < 2.5) continue;
          if (!this.touches(p, c)) continue;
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
            const arm = p.obj.getObjectByName("arm");
            if (arm) {
              const wp = new THREE.Vector3();
              arm.getWorldPosition(wp);
              const flyer = new THREE.Group();
              flyer.position.copy(wp);
              this.group!.add(flyer);
              flyer.attach(arm);
              p.obj = flyer;
              p.z = wp.y;
              p.ground = this.world.surface(wp.x, -wp.z, 50).h;
            }
          }
          break;
        }
      if (p.flying) {
        p.t += dt;
        p.vz -= 9.8 * dt;
        p.obj.position.x += p.vx * dt;
        p.obj.position.z -= p.vy * dt;
        p.z += p.vz * dt;
        p.obj.rotation.y += p.spin * dt;
        p.obj.rotation.x += p.tumble * dt;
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
            p.obj.rotation.x = Math.PI / 2;
            p.obj.rotation.z = 0;
          }
        }
        p.obj.position.y = p.z;
      }
    }
    // the arrow board's lamps chase along the arrow
    const step = Math.floor(this.animT * 4) % 4;
    for (const p of this.items) {
      if (p.item.prop !== "arrowboard") continue;
      p.obj.traverse((o) => {
        if (o instanceof THREE.Mesh && o.userData.lamp !== undefined)
          o.visible = o.userData.lamp <= step;
      });
    }
    return hits;
  }

  private touches(p: Placed, c: Bumper): boolean {
    if (p.item.prop === "arm") {
      // the arm sticks out across the lane from its post: test along it
      const len = 5.2;
      const ax = Math.cos(p.item.heading);
      const ay = Math.sin(p.item.heading);
      for (let s = 0.6; s <= len; s += 0.6)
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

  private mat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.7,
      ...extra,
    });
    this.mats.push(m);
    return m;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  /** A sign's face: words on a coloured board. */
  private face(text: string, bg: string, fg: string, w: number, h: number) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = Math.max(32, Math.round((256 * h) / w));
    const g = c.getContext("2d")!;
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = fg;
    g.lineWidth = 6;
    g.strokeRect(5, 5, c.width - 10, c.height - 10);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const lines = text.split("\n");
    const size = Math.min(
      (c.height * 0.7) / lines.length,
      (c.width * 1.6) / Math.max(...lines.map((l) => l.length)),
    );
    g.font = `bold ${Math.floor(size)}px sans-serif`;
    lines.forEach((l, i) =>
      g.fillText(l, c.width / 2, ((i + 0.5) * c.height) / lines.length),
    );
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
    const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.Mesh(this.geo(geo), m);
      g.add(mesh);
      return mesh;
    };
    const orange = this.mat(ORANGE);
    const white = this.mat(0xf4f4f0);
    const dark = this.mat(0x2a2a2a);
    switch (it.prop) {
      case "cone": {
        add(new THREE.BoxGeometry(0.5, 0.05, 0.5), dark).position.y = 0.025;
        add(new THREE.ConeGeometry(0.2, 0.72, 12), orange).position.y = 0.41;
        add(
          new THREE.CylinderGeometry(0.125, 0.15, 0.12, 12),
          white,
        ).position.y = 0.42;
        break;
      }
      case "barrel": {
        for (let k = 0; k < 4; k++)
          add(
            new THREE.CylinderGeometry(0.3, 0.32, 0.24, 14),
            k % 2 ? white : orange,
          ).position.y = 0.12 + k * 0.24;
        add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 14), dark).position.y =
          0.03;
        break;
      }
      case "arrowboard": {
        // a little trailer, a mast, a black board of amber lamps in an arrow
        add(new THREE.BoxGeometry(2.0, 0.35, 1.2), orange).position.y = 0.55;
        for (const z of [-0.65, 0.65]) {
          const w = add(new THREE.CylinderGeometry(0.28, 0.28, 0.2, 12), dark);
          w.rotation.x = Math.PI / 2;
          w.position.set(0, 0.28, z);
        }
        add(new THREE.BoxGeometry(0.12, 1.6, 0.12), dark).position.set(
          0,
          1.5,
          0,
        );
        const board = add(new THREE.BoxGeometry(0.12, 1.2, 2.4), dark);
        board.position.set(0, 2.7, 0);
        const lamp = new THREE.MeshBasicMaterial({ color: 0xffb020 });
        this.mats.push(lamp);
        const lg = this.geo(new THREE.CircleGeometry(0.07, 8));
        // the arrow points along the board's length (towards -z here):
        // a shaft, then a head; lit in a chase from tail to tip
        const pts: [number, number, number][] = [];
        for (let k = 0; k < 7; k++)
          pts.push([0, 0.9 - k * 0.27, Math.min(3, Math.floor(k / 2))]);
        for (let k = 1; k <= 3; k++) {
          pts.push([k * 0.15, -0.75 + k * 0.17, 3]);
          pts.push([-k * 0.15, -0.75 + k * 0.17, 3]);
        }
        for (const [y, z, stage] of pts) {
          const m = new THREE.Mesh(lg, lamp);
          m.position.set(0.07, 2.7 + y, z);
          m.rotation.y = Math.PI / 2;
          m.userData.lamp = stage;
          g.add(m);
        }
        break;
      }
      case "sign": {
        // an orange diamond on a folding stand, facing the way it's turned
        const text = it.text ?? "ROAD\nWORK\nAHEAD";
        const plate = add(
          new THREE.PlaneGeometry(1.2, 1.2),
          this.face(text, "#ff8a1a", "#1b1b1b", 1.2, 1.2),
        );
        plate.position.set(0.03, 1.45, 0);
        plate.rotation.set(0, Math.PI / 2, Math.PI / 4);
        plate.scale.setScalar(0.92);
        const back = add(new THREE.PlaneGeometry(1.2, 1.2), dark);
        back.position.set(0.02, 1.45, 0);
        back.rotation.set(0, -Math.PI / 2, Math.PI / 4);
        back.scale.setScalar(0.92);
        for (const s of [-1, 1]) {
          const leg = add(new THREE.BoxGeometry(0.05, 1.5, 0.05), dark);
          leg.position.set(-0.1, 0.72, s * 0.35);
          leg.rotation.x = s * 0.12;
        }
        break;
      }
      case "arm": {
        // a toll barrier: a post, a striped arm across the lane
        add(
          new THREE.BoxGeometry(0.5, 1.1, 0.5),
          this.mat(0xf2c14e),
        ).position.y = 0.55;
        const arm = new THREE.Group();
        arm.name = "arm";
        arm.position.set(0, 1.0, 0);
        const red = this.mat(0xd0352a);
        for (let k = 0; k < 6; k++) {
          const seg = new THREE.Mesh(
            this.geo(new THREE.BoxGeometry(0.85, 0.12, 0.08)),
            k % 2 ? white : red,
          );
          seg.position.set(0.45 + k * 0.85, 0, 0);
          arm.add(seg);
        }
        g.add(arm);
        break;
      }
    }
    return g;
  }

  dispose(): void {
    this.clear();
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
      const merged = new THREE.BufferGeometry();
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
      m.position.set(n.x, n.z + 0.07, -n.y);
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
