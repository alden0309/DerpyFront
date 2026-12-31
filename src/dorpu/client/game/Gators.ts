// DTD: alligators, drawn instanced: a body (the head, the legs, the ridged
// back) and a tail that sways from its root as they go, swinging harder the
// faster they move. One stunned flat by a car lies belly-up. Big Tony is
// the same animal at about one and a half times the size.

import * as THREE from "three";
import { Parts } from "./CarParts";

export interface GatorDraw {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** 1 a regular gator; Big Tony is about 1.45. */
  scale: number;
  /** m/s, for the tail's swing. */
  speed: number;
  /** Stunned: lying belly-up. */
  ko?: boolean;
  /** Its own offset in the sway (any number). */
  seed: number;
}

const HIDE = 0x3d4a2a;
const DARK = 0x2a331d;
const BELLY = 0xa9a77a;
/** Where the tail joins the body (m behind its middle). */
const ROOT = -0.72;

function bodyGeometry(): THREE.BufferGeometry {
  const p = new Parts();
  // the trunk: long, low and wide
  p.add(
    new THREE.SphereGeometry(0.5, 16, 9)
      .scale(1.55, 0.32, 0.56)
      .translate(0, 0.27, 0),
    HIDE,
  );
  p.add(
    new THREE.SphereGeometry(
      0.48,
      14,
      6,
      0,
      Math.PI * 2,
      Math.PI * 0.55,
      Math.PI * 0.45,
    )
      .scale(1.5, 0.28, 0.52)
      .translate(0, 0.25, 0),
    BELLY,
  );
  // the head: a long flat snout, the eyes and nostrils up top
  p.add(
    new THREE.CapsuleGeometry(0.16, 0.62, 4, 10)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.58, 1.05)
      .translate(1.08, 0.25, 0),
    HIDE,
  );
  p.add(
    new THREE.CapsuleGeometry(0.13, 0.55, 3, 8)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.42, 1)
      .translate(1.08, 0.17, 0),
    BELLY,
  );
  for (const z of [-0.1, 0.1]) {
    p.add(
      new THREE.SphereGeometry(0.055, 8, 6).translate(0.86, 0.36, z),
      0xc8b54a,
    );
    p.add(
      new THREE.SphereGeometry(0.03, 6, 4).translate(0.9, 0.39, z),
      0x111111,
    );
    p.add(
      new THREE.SphereGeometry(0.025, 6, 4).translate(1.44, 0.3, z * 0.35),
      DARK,
    );
  }
  // teeth along the jaw line, a few
  for (let k = 0; k < 6; k++)
    for (const z of [-1, 1])
      p.add(
        new THREE.ConeGeometry(0.012, 0.04, 4)
          .rotateX(Math.PI)
          .translate(0.85 + k * 0.1, 0.19, z * (0.135 - k * 0.006)),
        0xf0ead6,
      );
  // four legs, splayed out to the sides
  for (const x of [-0.42, 0.45])
    for (const z of [-1, 1]) {
      p.add(
        new THREE.CapsuleGeometry(0.07, 0.28, 2, 6)
          .rotateX((z * Math.PI) / 2.6)
          .translate(x, 0.12, z * 0.38),
        HIDE,
      );
      p.add(
        new THREE.SphereGeometry(0.09, 6, 4)
          .scale(1.3, 0.4, 1)
          .translate(x + 0.05, 0.03, z * 0.5),
        DARK,
      );
    }
  // the ridged back: two rows of scutes
  for (let k = 0; k < 9; k++)
    for (const z of [-0.12, 0.12])
      p.add(
        new THREE.ConeGeometry(0.045, 0.09, 4).translate(
          -0.6 + k * 0.15,
          0.45 - Math.abs(k - 4) * 0.006,
          z,
        ),
        DARK,
      );
  return p.build();
}

function tailGeometry(): THREE.BufferGeometry {
  const p = new Parts();
  // from its root (at the origin) back along -x, tapering, flattened side to side
  p.add(
    new THREE.ConeGeometry(0.27, 1.9, 10, 4)
      .rotateZ(Math.PI / 2)
      .scale(1, 0.62, 0.82)
      .translate(-0.95, 0.24, 0),
    HIDE,
  );
  for (let k = 0; k < 9; k++)
    p.add(
      new THREE.ConeGeometry(0.04 - k * 0.003, 0.1 - k * 0.006, 4).translate(
        -0.12 - k * 0.19,
        0.38 - k * 0.022,
        0,
      ),
      DARK,
    );
  return p.build();
}

export class GatorRenderer {
  private readonly body: THREE.InstancedMesh;
  private readonly tail: THREE.InstancedMesh;
  private readonly mat: THREE.MeshStandardMaterial;
  private n = 0;
  private clock = 0;
  private readonly m = new THREE.Matrix4();
  private readonly t = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    readonly max: number,
    shadows: boolean,
  ) {
    this.mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.75,
      metalness: 0.05,
    });
    const mk = (g: THREE.BufferGeometry) => {
      const im = new THREE.InstancedMesh(g, this.mat, max);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = shadows;
      im.frustumCulled = false;
      im.count = 0;
      scene.add(im);
      return im;
    };
    this.body = mk(bodyGeometry());
    this.tail = mk(tailGeometry());
  }

  begin(dt: number): void {
    this.clock += dt;
    this.n = 0;
  }

  add(g: GatorDraw): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    // a waddle as it goes, the tail swinging the other way
    const pace = Math.min(1, g.speed / 6);
    const ph = this.clock * (2 + g.speed * 1.6) + g.seed;
    const wobble = Math.sin(ph) * 0.12 * pace;
    this.e.set(g.ko ? Math.PI : 0, g.heading + wobble, 0, "YXZ");
    this.q.setFromEuler(this.e);
    this.p.set(g.x, g.z + (g.ko ? 0.55 * g.scale : 0), -g.y);
    this.s.setScalar(g.scale);
    this.m.compose(this.p, this.q, this.s);
    this.body.setMatrixAt(i, this.m);
    const sway = g.ko
      ? 0.15
      : Math.sin(ph + Math.PI) * (0.12 + 0.35 * pace) +
        Math.sin(this.clock * 0.7 + g.seed) * 0.08;
    this.t
      .makeTranslation(ROOT, 0, 0)
      .multiply(new THREE.Matrix4().makeRotationY(sway));
    this.tail.setMatrixAt(i, this.m.clone().multiply(this.t));
  }

  end(): void {
    for (const im of [this.body, this.tail]) {
      im.count = this.n;
      im.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const im of [this.body, this.tail]) {
      im.removeFromParent();
      im.geometry.dispose();
    }
    this.mat.dispose();
  }
}
