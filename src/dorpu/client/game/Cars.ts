// DTD: every car, drawn instanced: per model its painted body, its glass,
// its fixed parts (bumpers, grille, mirrors, trim) and its lamps (their
// shapes are in CarParts, or a registered model), plus one set of wheels
// shared by all (a detailed one near, a plain one far). The makes are
// invented.

import * as THREE from "three";
import { CARS, type CarSpec } from "../../engine/Physics";
import {
  farWheelGeometry,
  modelParts,
  Parts,
  WHEEL_R,
  wheelGeometry,
  wheelRadius,
} from "./CarParts";

/**
 * A car's look, in four parts, each with vertex colours: paint (white where
 * the car's own colour goes), glass, fixed parts and lamps. The frame: +x
 * forward, y up, +z to the right, the ground at y 0, the wheels' centres
 * at x = ±wheelbase/2 (the wheels are drawn separately). A model from an
 * asset pack is converted to this (its texture's colours baked into the
 * vertices) and registered before the game starts; any model that isn't
 * registered is built in code.
 */
export interface CarModel {
  source: string;
  paint: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  fixed: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
}

const registered = new Map<number, CarModel>();

/** Use this model for a car (by CarSpec id) instead of the built one. */
export function registerCarModel(id: number, m: CarModel): void {
  registered.set(id, m);
}

function carModel(spec: CarSpec): CarModel {
  return (
    registered.get(spec.id) ?? { source: "procedural", ...modelParts(spec) }
  );
}

/** Wheels this far from the eye (m) are drawn plain. */
const NEAR_WHEELS = 70;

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
  /** Per car: brake lights on (1) or not (0). */
  brake: THREE.InstancedBufferAttribute;
  n: number;
}

export class CarRenderer {
  private readonly models: ModelMeshes[] = [];
  private readonly wheels: THREE.InstancedMesh;
  private readonly farWheels: THREE.InstancedMesh;
  /** The light bar's lenses: the driver's side (red) and the other (blue). */
  private readonly barL: THREE.InstancedMesh;
  private readonly barR: THREE.InstancedMesh;
  private readonly lampMat: THREE.MeshBasicMaterial;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private nWheels = 0;
  private nFar = 0;
  private nBars = 0;
  private eyeX = 0;
  private eyeY = 0;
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
    // the tail lamps (the red ones) flare up when the car's braking or stopped
    lampMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float iBrake;\nvarying float vBrake;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvBrake = iBrake;",
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying float vBrake;",
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          if (vColor.r > 0.4 && vColor.g < 0.2) diffuseColor.rgb *= 1.0 + vBrake * 2.6;`,
        );
    };
    lampMat.customProgramCacheKey = () => "dp-car-lamps";
    this.lampMat = lampMat;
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
      const { paint: p, glass: gl, fixed: f, lamps: l } = carModel(spec);
      this.geos.push(p, gl, f, l);
      const paint = dyn(new THREE.InstancedMesh(p, paintMat, perModel));
      paint.setColorAt(0, new THREE.Color());
      paint.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      const brake = new THREE.InstancedBufferAttribute(
        new Float32Array(perModel),
        1,
      );
      brake.setUsage(THREE.DynamicDrawUsage);
      l.setAttribute("iBrake", brake);
      this.models.push({
        paint,
        glass: dyn(new THREE.InstancedMesh(gl, glassMat, perModel), false),
        fixed: dyn(new THREE.InstancedMesh(f, fixedMat, perModel)),
        lamps: dyn(new THREE.InstancedMesh(l, lampMat, perModel), false),
        brake,
        n: 0,
      });
    }
    const wheel = wheelGeometry();
    const far = farWheelGeometry();
    this.geos.push(wheel, far);
    this.wheels = dyn(
      new THREE.InstancedMesh(wheel, wheelMat, perModel * CARS.length * 4),
    );
    this.farWheels = dyn(
      new THREE.InstancedMesh(far, wheelMat, perModel * CARS.length * 4),
      false,
    );
    // the light bar's lenses: three modules a side, red on the driver's
    // side, blue on the other, a white one each next to the middle
    const lens = (side: number) => {
      const p = new Parts();
      for (let k = 0; k < 3; k++) {
        const z0 = side * (0.04 + k * 0.205);
        const z1 = z0 + side * 0.185;
        p.box(
          -0.11,
          0,
          Math.min(z0, z1),
          0.11,
          0.11,
          Math.max(z0, z1),
          k === 0 ? 0xf2f4ff : side < 0 ? 0xff2020 : 0x2050ff,
        );
      }
      const g = p.build();
      this.geos.push(g);
      const im = dyn(new THREE.InstancedMesh(g, barMat, perModel), false);
      im.setColorAt(0, new THREE.Color());
      return im;
    };
    this.barL = lens(-1);
    this.barR = lens(1);
  }

  /** Lamps glow at night (bright enough to bloom). */
  setNight(night: number): void {
    this.lampMat.color.setScalar(1 + night * 2.2);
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

  /** Starts a frame; wheels far from (eyeX, eyeY) are drawn plain. */
  begin(dt: number, eyeX = 0, eyeY = 0): void {
    this.clock += dt;
    this.eyeX = eyeX;
    this.eyeY = eyeY;
    for (const m of this.models) m.n = 0;
    this.nWheels = 0;
    this.nFar = 0;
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
    M.brake.setX(i, c.brake && dmg < 0.7 ? 1 : 0);
    // wheels
    const wb = spec.wheelbase / 2;
    const tz = spec.wid / 2 - 0.14;
    const r = wheelRadius(spec);
    const near =
      (c.x - this.eyeX) ** 2 + (c.y - this.eyeY) ** 2 <
      NEAR_WHEELS * NEAR_WHEELS;
    const W = near ? this.wheels : this.farWheels;
    for (const fx of [wb, -wb]) {
      for (const side of [-1, 1]) {
        const n = near ? this.nWheels : this.nFar;
        if (n >= W.instanceMatrix.count) break;
        this.m.copy(this.b).multiply(this.t.makeTranslation(fx, r, side * tz));
        if (fx > 0) this.m.multiply(this.t.makeRotationY(-c.steer));
        this.m.multiply(this.t.makeRotationZ(-c.spin));
        if (r !== WHEEL_R)
          this.m.multiply(this.t.makeScale(r / WHEEL_R, r / WHEEL_R, 1));
        W.setMatrixAt(n, this.m);
        if (near) this.nWheels++;
        else this.nFar++;
      }
    }
    if (spec.kind === "cop") {
      this.m
        .copy(this.b)
        .multiply(this.t.makeTranslation(0, spec.height + 0.06, 0));
      // flashing: left, left, right, right, a quick double strobe each
      const t = this.clock * 2.2;
      const ph = t - Math.floor(t);
      const strobe = (a: number) =>
        (ph > a && ph < a + 0.1) || (ph > a + 0.17 && ph < a + 0.27) ? 1 : 0;
      const left = c.siren ? 0.25 + strobe(0) * 4 : 0.18;
      const right = c.siren ? 0.25 + strobe(0.5) * 4 : 0.18;
      this.barL.setMatrixAt(this.nBars, this.m);
      this.barR.setMatrixAt(this.nBars, this.m);
      this.barL.setColorAt(this.nBars, this.col.setScalar(left));
      this.barR.setColorAt(this.nBars++, this.col.setScalar(right));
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
      M.brake.needsUpdate = true;
    }
    this.wheels.count = this.nWheels;
    this.wheels.instanceMatrix.needsUpdate = true;
    this.farWheels.count = this.nFar;
    this.farWheels.instanceMatrix.needsUpdate = true;
    for (const bar of [this.barL, this.barR]) {
      bar.count = this.nBars;
      bar.instanceMatrix.needsUpdate = true;
      if (bar.instanceColor) bar.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const M of this.models)
      for (const im of [M.paint, M.glass, M.fixed, M.lamps])
        im.removeFromParent();
    this.wheels.removeFromParent();
    this.farWheels.removeFromParent();
    this.barL.removeFromParent();
    this.barR.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
