// DTD: every car, drawn instanced: per model its painted body, its glass,
// its fixed parts (bumpers, grille, mirrors, trim) and its lamps (their
// shapes are in CarParts), plus one set of wheels shared by all. The makes
// are invented.

import * as THREE from "three";
import { CARS } from "../../engine/Physics";
import {
  modelParts,
  Parts,
  WHEEL_R,
  wheelGeometry,
  wheelRadius,
} from "./CarParts";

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

interface ModelMeshes {
  paint: THREE.InstancedMesh;
  glass: THREE.InstancedMesh;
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
  /** The paint and the glass: they reflect the sky. */
  private shiny: THREE.MeshStandardMaterial[] = [];

  constructor(
    scene: THREE.Scene,
    readonly perModel: number,
    shadows: boolean,
  ) {
    const paintMat = new THREE.MeshStandardMaterial({
      roughness: 0.28,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.06,
      metalness: 0.55,
    });
    const fixedMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.4,
      metalness: 0.2,
    });
    const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const wheelMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.75,
      metalness: 0.2,
    });
    const barMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.mats.push(paintMat, glassMat, fixedMat, lampMat, wheelMat, barMat);
    this.shiny = [paintMat, glassMat];
    const dyn = (im: THREE.InstancedMesh, cast = shadows) => {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = cast;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    };
    for (const spec of CARS) {
      const { paint: p, glass: gl, fixed: f, lamps: l } = modelParts(spec);
      this.geos.push(p, gl, f, l);
      const paint = dyn(new THREE.InstancedMesh(p, paintMat, perModel));
      paint.setColorAt(0, new THREE.Color());
      paint.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      this.models.push({
        paint,
        glass: dyn(new THREE.InstancedMesh(gl, glassMat, perModel), false),
        fixed: dyn(new THREE.InstancedMesh(f, fixedMat, perModel)),
        lamps: dyn(new THREE.InstancedMesh(l, lampMat, perModel), false),
        n: 0,
      });
    }
    const wheel = wheelGeometry();
    this.geos.push(wheel);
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

  /** The sky to reflect (remade as the light changes). */
  setEnv(tex: THREE.Texture | null): void {
    for (const m of this.shiny) {
      const first = !m.envMap !== !tex;
      m.envMap = tex;
      m.envMapIntensity = m.metalness > 0.4 ? 1.1 : 0.7;
      if (first) m.needsUpdate = true;
    }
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
    M.glass.setMatrixAt(i, this.b);
    M.fixed.setMatrixAt(i, this.b);
    M.lamps.setMatrixAt(i, this.b);
    const dmg = c.damage ?? 0;
    this.col.set(c.color).multiplyScalar(1 - dmg * 0.45);
    M.paint.setColorAt(i, this.col);
    // wheels
    const wb = spec.wheelbase / 2;
    const tz = spec.wid / 2 - 0.14;
    const r = wheelRadius(spec);
    for (const fx of [wb, -wb]) {
      for (const side of [-1, 1]) {
        if (this.nWheels >= this.wheels.instanceMatrix.count) break;
        this.m.copy(this.b).multiply(this.t.makeTranslation(fx, r, side * tz));
        if (fx > 0) this.m.multiply(this.t.makeRotationY(-c.steer));
        this.m.multiply(this.t.makeRotationZ(-c.spin));
        if (r !== WHEEL_R)
          this.m.multiply(this.t.makeScale(r / WHEEL_R, r / WHEEL_R, 1));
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
      M.paint.count = M.glass.count = M.fixed.count = M.lamps.count = M.n;
      M.paint.instanceMatrix.needsUpdate = true;
      M.glass.instanceMatrix.needsUpdate = true;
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
      for (const im of [M.paint, M.glass, M.fixed, M.lamps])
        im.removeFromParent();
    this.wheels.removeFromParent();
    this.bars.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
