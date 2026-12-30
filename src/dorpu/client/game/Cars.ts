// DTD: every car, drawn instanced: per model its painted body, its fixed
// parts (glass, bumpers, trim) and its lamps, plus one set of wheels shared
// by all. Low-poly and blocky, like the people. The makes are invented.

import * as THREE from "three";
import { CARS, type CarSpec } from "../../engine/Physics";

export interface CarDraw {
  model: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  color: number;
  /** Wheel spin (radians) and front-wheel steer. */
  spin: number;
  steer: number;
  /** Police lights flashing. */
  siren?: boolean;
  /** Brake lights on. */
  brake?: boolean;
  /** Damage 0..1 (darker, and smoking past 0.7). */
  damage?: number;
}

class Parts {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: number,
  ) {
    const color = new THREE.Color(c);
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
    );
    const p = g.getAttribute("position");
    const ix = g.getIndex()!;
    const off = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.col.push(color.r, color.g, color.b);
    }
    for (let i = 0; i < ix.count; i++) this.idx.push(ix.getX(i) + off);
    g.dispose();
  }
  /** A box that narrows towards the top (a windscreen's slope). */
  taper(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    w: number,
    inset: number,
    insetBack: number,
    c: number,
  ) {
    const color = new THREE.Color(c);
    const hz = w / 2;
    const v = [
      [x0, y0, -hz],
      [x1, y0, -hz],
      [x1, y0, hz],
      [x0, y0, hz],
      [x0 + insetBack, y1, -hz * 0.92],
      [x1 - inset, y1, -hz * 0.92],
      [x1 - inset, y1, hz * 0.92],
      [x0 + insetBack, y1, hz * 0.92],
    ];
    const faces = [
      [0, 1, 2, 3],
      [7, 6, 5, 4],
      [0, 4, 5, 1],
      [1, 5, 6, 2],
      [2, 6, 7, 3],
      [3, 7, 4, 0],
    ];
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    for (const f of faces) {
      const off = this.pos.length / 3;
      for (const k of f) {
        this.pos.push(v[k][0], v[k][1], v[k][2]);
        this.col.push(color.r, color.g, color.b);
      }
      // wind each face so it looks outwards
      const a = new THREE.Vector3(...(v[f[0]] as [number, number, number]));
      const b = new THREE.Vector3(...(v[f[1]] as [number, number, number]));
      const c = new THREE.Vector3(...(v[f[2]] as [number, number, number]));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const mid = a
        .clone()
        .add(c)
        .multiplyScalar(0.5)
        .sub(new THREE.Vector3(cx, cy, 0));
      if (n.dot(mid) >= 0)
        this.idx.push(off, off + 1, off + 2, off, off + 2, off + 3);
      else this.idx.push(off, off + 2, off + 1, off, off + 3, off + 2);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    const ng = g.toNonIndexed();
    ng.computeVertexNormals();
    g.dispose();
    return ng;
  }
}

const GLASS = 0x22303c;
const TRIM = 0x2a2a2c;
const CHROME = 0x9aa0a6;

/** Paint (white: tinted by the car's colour), fixed parts, lamps. */
function modelParts(
  spec: CarSpec,
): [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] {
  const paint = new Parts();
  const fixed = new Parts();
  const lamps = new Parts();
  const L = spec.len / 2;
  const W = spec.wid;
  const H = spec.height;
  const hw = W / 2;
  const sill = 0.32;
  const belt = Math.min(0.95, H * 0.58);
  const white = 0xffffff;
  if (spec.kind === "cart") {
    paint.box(-L, sill, -hw, L, 0.75, hw, white);
    paint.box(-L * 0.9, H - 0.08, -hw - 0.05, L * 0.6, H, hw + 0.05, white);
    for (const x of [-L * 0.8, L * 0.45])
      for (const z of [-hw + 0.06, hw - 0.06])
        fixed.box(
          x - 0.03,
          0.75,
          z - 0.03,
          x + 0.03,
          H - 0.08,
          z + 0.03,
          CHROME,
        );
    fixed.box(-L * 0.55, 0.75, -hw + 0.1, -L * 0.1, 1.05, hw - 0.1, 0xf1ead8); // seat
    fixed.box(L * 0.25, 0.75, -0.05, L * 0.32, 1.25, 0.05, TRIM); // wheel column
    lamps.box(L - 0.02, 0.5, -hw + 0.15, L + 0.02, 0.62, -hw + 0.35, 0xfff3c4);
    lamps.box(L - 0.02, 0.5, hw - 0.35, L + 0.02, 0.62, hw - 0.15, 0xfff3c4);
    return [paint.build(), fixed.build(), lamps.build()];
  }
  // the lower body
  paint.box(-L, sill, -hw, L, belt, hw, white);
  // the cabin
  let c0 = -L * 0.55;
  let c1 = L * 0.35;
  if (spec.kind === "van" && spec.seats > 4) {
    c0 = -L * 0.95;
    c1 = L * 0.55;
  } else if (spec.seats === 2 && spec.kind === "van") {
    // pickup: cab at the front, a bed behind
    c0 = -L * 0.05;
    c1 = L * 0.45;
    paint.box(-L, belt, -hw, -L * 0.05 - 0.05, belt + 0.28, -hw + 0.08, white);
    paint.box(-L, belt, hw - 0.08, -L * 0.05 - 0.05, belt + 0.28, hw, white);
    paint.box(-L, belt, -hw, -L + 0.08, belt + 0.28, hw, white);
    fixed.box(
      -L + 0.08,
      belt - 0.02,
      -hw + 0.08,
      -L * 0.05 - 0.05,
      belt,
      hw - 0.08,
      TRIM,
    );
  } else if (spec.kind === "sport") {
    c0 = -L * 0.45;
    c1 = L * 0.2;
  }
  const roof = H;
  fixed.taper(
    c0,
    c1,
    belt,
    roof - 0.06,
    W * 0.94,
    (c1 - c0) * 0.22,
    (c1 - c0) * 0.12,
    GLASS,
  );
  paint.box(
    c0 + (c1 - c0) * 0.11,
    roof - 0.07,
    -hw * 0.86,
    c1 - (c1 - c0) * 0.22,
    roof,
    hw * 0.86,
    white,
  );
  // bumpers, grille, wheel arches' trim
  fixed.box(
    L - 0.02,
    sill - 0.04,
    -hw + 0.05,
    L + 0.08,
    sill + 0.18,
    hw - 0.05,
    TRIM,
  );
  fixed.box(
    -L - 0.08,
    sill - 0.04,
    -hw + 0.05,
    -L + 0.02,
    sill + 0.18,
    hw - 0.05,
    TRIM,
  );
  fixed.box(
    L - 0.01,
    sill + 0.22,
    -hw * 0.45,
    L + 0.03,
    belt - 0.12,
    hw * 0.45,
    0x1a1a1a,
  );
  // lamps
  lamps.box(
    L - 0.01,
    belt - 0.22,
    -hw + 0.12,
    L + 0.04,
    belt - 0.08,
    -hw + 0.45,
    0xfff6d5,
  );
  lamps.box(
    L - 0.01,
    belt - 0.22,
    hw - 0.45,
    L + 0.04,
    belt - 0.08,
    hw - 0.12,
    0xfff6d5,
  );
  lamps.box(
    -L - 0.04,
    belt - 0.22,
    -hw + 0.1,
    -L + 0.01,
    belt - 0.08,
    -hw + 0.4,
    0xd61f1f,
  );
  lamps.box(
    -L - 0.04,
    belt - 0.22,
    hw - 0.4,
    -L + 0.01,
    belt - 0.08,
    hw - 0.1,
    0xd61f1f,
  );
  if (spec.kind === "taxi") {
    fixed.box(-0.25, roof, -0.32, 0.25, roof + 0.22, 0.32, 0xf2c14e);
  }
  if (spec.kind === "cop") {
    fixed.box(-0.15, roof, -0.65, 0.15, roof + 0.06, 0.65, TRIM);
    // the light bar is drawn by itself (it flashes)
  }
  return [paint.build(), fixed.build(), lamps.build()];
}

interface ModelMeshes {
  paint: THREE.InstancedMesh;
  fixed: THREE.InstancedMesh;
  lamps: THREE.InstancedMesh;
  n: number;
}

export class CarRenderer {
  private readonly models: ModelMeshes[] = [];
  private readonly wheels: THREE.InstancedMesh;
  private readonly bars: THREE.InstancedMesh;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private nWheels = 0;
  private nBars = 0;
  private readonly m = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();
  private readonly col = new THREE.Color();
  private clock = 0;

  constructor(
    scene: THREE.Scene,
    readonly perModel: number,
    shadows: boolean,
  ) {
    const paintMat = new THREE.MeshStandardMaterial({
      roughness: 0.35,
      metalness: 0.3,
    });
    const fixedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.4,
      metalness: 0.2,
    });
    const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0x1c1c1e,
      roughness: 0.9,
    });
    const barMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.mats.push(paintMat, fixedMat, lampMat, wheelMat, barMat);
    const dyn = (im: THREE.InstancedMesh, cast = shadows) => {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = cast;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    };
    for (const spec of CARS) {
      const [p, f, l] = modelParts(spec);
      this.geos.push(p, f, l);
      const paint = dyn(new THREE.InstancedMesh(p, paintMat, perModel));
      paint.setColorAt(0, new THREE.Color());
      paint.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      this.models.push({
        paint,
        fixed: dyn(new THREE.InstancedMesh(f, fixedMat, perModel)),
        lamps: dyn(new THREE.InstancedMesh(l, lampMat, perModel), false),
        n: 0,
      });
    }
    const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12).rotateX(
      Math.PI / 2,
    );
    // a hubcap stripe so the spin shows
    const hub = new THREE.BoxGeometry(0.5, 0.08, 0.27);
    this.geos.push(wheel, hub);
    this.wheels = dyn(
      new THREE.InstancedMesh(wheel, wheelMat, perModel * CARS.length * 4),
    );
    const bar = new Parts();
    bar.box(-0.12, 0, -0.6, 0.12, 0.14, -0.05, 0xff2a2a);
    bar.box(-0.12, 0, 0.05, 0.12, 0.14, 0.6, 0x2a5bff);
    const barGeo = bar.build();
    this.geos.push(barGeo);
    this.bars = dyn(new THREE.InstancedMesh(barGeo, barMat, perModel), false);
    this.bars.setColorAt(0, new THREE.Color());
  }

  begin(dt: number): void {
    this.clock += dt;
    for (const m of this.models) m.n = 0;
    this.nWheels = 0;
    this.nBars = 0;
  }

  add(c: CarDraw): void {
    const spec = CARS[c.model];
    const M = this.models[c.model];
    if (!spec || !M || M.n >= this.perModel) return;
    const i = M.n++;
    this.b.makeRotationY(c.heading);
    this.b.setPosition(c.x, c.z, -c.y);
    M.paint.setMatrixAt(i, this.b);
    M.fixed.setMatrixAt(i, this.b);
    M.lamps.setMatrixAt(i, this.b);
    const dmg = c.damage ?? 0;
    this.col.set(c.color).multiplyScalar(1 - dmg * 0.45);
    M.paint.setColorAt(i, this.col);
    // wheels
    const wb = spec.wheelbase / 2;
    const tz = spec.wid / 2 - 0.14;
    const r = spec.kind === "cart" ? 0.26 : 0.36;
    for (const fx of [wb, -wb]) {
      for (const side of [-1, 1]) {
        if (this.nWheels >= this.wheels.instanceMatrix.count) break;
        this.m.copy(this.b).multiply(this.t.makeTranslation(fx, r, side * tz));
        if (fx > 0) this.m.multiply(this.t.makeRotationY(-c.steer));
        this.m.multiply(this.t.makeRotationZ(-c.spin));
        if (r !== 0.36)
          this.m.multiply(this.t.makeScale(r / 0.36, r / 0.36, 1));
        this.wheels.setMatrixAt(this.nWheels++, this.m);
      }
    }
    if (spec.kind === "cop") {
      this.m
        .copy(this.b)
        .multiply(this.t.makeTranslation(0, spec.height + 0.06, 0));
      const on = c.siren
        ? Math.floor(this.clock * 6) % 2 === 0
          ? 1
          : 0.25
        : 0.15;
      this.bars.setMatrixAt(this.nBars, this.m);
      this.bars.setColorAt(this.nBars++, this.col.setScalar(on));
    }
  }

  end(): void {
    for (const M of this.models) {
      M.paint.count = M.fixed.count = M.lamps.count = M.n;
      M.paint.instanceMatrix.needsUpdate = true;
      M.fixed.instanceMatrix.needsUpdate = true;
      M.lamps.instanceMatrix.needsUpdate = true;
      if (M.paint.instanceColor) M.paint.instanceColor.needsUpdate = true;
    }
    this.wheels.count = this.nWheels;
    this.wheels.instanceMatrix.needsUpdate = true;
    this.bars.count = this.nBars;
    this.bars.instanceMatrix.needsUpdate = true;
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const M of this.models)
      for (const im of [M.paint, M.fixed, M.lamps]) im.removeFromParent();
    this.wheels.removeFromParent();
    this.bars.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
