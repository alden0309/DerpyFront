// DTD: what shooting and crashing leave behind: tracers, muzzle flashes,
// bullet holes and dust, sparks off cars, and (with the Blood setting on)
// blood: a spray where a bullet hits someone, splatter on the ground and
// the wall behind, and a pool that spreads under someone who went down.
// Decals fade out after a minute. With Blood off there's dust instead,
// and nothing red at all.

import * as THREE from "three";
import { canvasTexture } from "./Three";

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  kind: number; // 0 blood, 1 dust, 2 spark, 3 flash
}

interface Decal {
  mesh: THREE.Mesh;
  born: number;
  life: number;
  /** Pools grow to their full size over a few seconds. */
  grow: number;
  full: number;
}

const MAX_PARTICLES = 900;
const MAX_DECALS = 140;

function splatTexture(
  seed: number,
  color: string,
  drops: number,
): THREE.Texture {
  return canvasTexture(
    128,
    128,
    (g) => {
      let s = seed;
      const r = () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
      g.clearRect(0, 0, 128, 128);
      g.fillStyle = color;
      g.beginPath();
      // an irregular blob...
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = 26 + r() * 18;
        const x = 64 + Math.cos(a) * rr;
        const y = 64 + Math.sin(a) * rr;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      // ...and drops round it
      for (let i = 0; i < drops; i++) {
        const a = r() * Math.PI * 2;
        const d = 34 + r() * 26;
        g.beginPath();
        g.arc(
          64 + Math.cos(a) * d,
          64 + Math.sin(a) * d,
          1.5 + r() * 4,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
    },
    false,
  );
}

export class Effects {
  private readonly parts: Particle[] = [];
  private readonly points: THREE.Points;
  private readonly pPos: Float32Array;
  private readonly pCol: Float32Array;
  private readonly pSize: Float32Array;
  private readonly tracers: { line: THREE.Line; life: number }[] = [];
  private readonly tracerMat = new THREE.LineBasicMaterial({
    color: 0xfff2b0,
    transparent: true,
    opacity: 0.8,
  });
  private readonly decals: Decal[] = [];
  private readonly bloodMats: THREE.MeshBasicMaterial[];
  private readonly holeMat: THREE.MeshBasicMaterial;
  private readonly flash: THREE.Sprite;
  private flashLife = 0;
  private readonly decalGeo = new THREE.PlaneGeometry(1, 1);
  private clock = 0;
  blood = true;

  constructor(private readonly scene: THREE.Scene) {
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pSize = new Float32Array(MAX_PARTICLES);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3));
    g.setAttribute("size", new THREE.BufferAttribute(this.pSize, 1));
    const mat = new THREE.ShaderMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float size;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * 300.0 / max(1.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          if (dot(c, c) > 0.25) discard;
          gl_FragColor = vec4(vColor, 0.9);
        }`,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.bloodMats = [1, 2, 3].map(
      (k) =>
        new THREE.MeshBasicMaterial({
          map: splatTexture(1000 + k * 77, "rgb(96,6,8)", 6 + k * 3),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
    );
    this.holeMat = new THREE.MeshBasicMaterial({
      map: splatTexture(4242, "rgb(25,22,20)", 0),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const flashTex = canvasTexture(
      64,
      64,
      (g2) => {
        const grd = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, "rgba(255,250,220,1)");
        grd.addColorStop(0.35, "rgba(255,190,80,0.8)");
        grd.addColorStop(1, "rgba(255,120,20,0)");
        g2.fillStyle = grd;
        g2.fillRect(0, 0, 64, 64);
      },
      false,
    );
    this.flash = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flashTex,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.flash.visible = false;
    scene.add(this.flash);
  }

  private add(p: Particle): void {
    if (this.parts.length >= MAX_PARTICLES) this.parts.shift();
    this.parts.push(p);
  }

  /** A gunshot from (three-space) `from` to `to`. */
  shot(from: THREE.Vector3, to: THREE.Vector3, flash: boolean): void {
    const g = new THREE.BufferGeometry().setFromPoints([from, to]);
    const line = new THREE.Line(g, this.tracerMat);
    line.frustumCulled = false;
    this.scene.add(line);
    this.tracers.push({ line, life: 0.06 });
    if (flash) {
      this.flash.position.copy(from);
      this.flash.scale.setScalar(0.7 + Math.random() * 0.3);
      this.flash.visible = true;
      this.flashLife = 0.05;
    }
  }

  /** A bullet into a wall or the ground: a hole and some dust. */
  impact(p: THREE.Vector3, normal: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      this.add({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: normal.x * 2 + (Math.random() - 0.5) * 2,
        vy: normal.y * 2 + Math.random() * 1.5,
        vz: normal.z * 2 + (Math.random() - 0.5) * 2,
        life: 0,
        max: 0.5 + Math.random() * 0.3,
        size: 0.12,
        kind: 1,
      });
    }
    this.decal(p, normal, 0.18, this.holeMat, 40);
  }

  /** Sparks off a car. */
  sparks(p: THREE.Vector3): void {
    for (let i = 0; i < 10; i++) {
      this.add({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 4,
        vz: (Math.random() - 0.5) * 6,
        life: 0,
        max: 0.3,
        size: 0.06,
        kind: 2,
      });
    }
  }

  /**
   * A bullet into someone at `p`, travelling `dir`. Blood on: a spray, a
   * splat on the ground below, and one on the wall behind if there is one
   * (`wall`, with its normal). Blood off: a puff of dust.
   */
  hitPerson(
    p: THREE.Vector3,
    dir: THREE.Vector3,
    groundY: number,
    wall: { p: THREE.Vector3; n: THREE.Vector3 } | null,
  ): void {
    if (!this.blood) {
      for (let i = 0; i < 5; i++) {
        this.add({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: (Math.random() - 0.5) * 1.5,
          vy: Math.random(),
          vz: (Math.random() - 0.5) * 1.5,
          life: 0,
          max: 0.4,
          size: 0.1,
          kind: 1,
        });
      }
      return;
    }
    for (let i = 0; i < 16; i++) {
      const sp = 2 + Math.random() * 4;
      this.add({
        x: p.x,
        y: p.y,
        z: p.z,
        vx: dir.x * sp + (Math.random() - 0.5) * 2,
        vy: dir.y * sp + Math.random() * 1.5,
        vz: dir.z * sp + (Math.random() - 0.5) * 2,
        life: 0,
        max: 0.5 + Math.random() * 0.4,
        size: 0.05 + Math.random() * 0.06,
        kind: 0,
      });
    }
    const gp = new THREE.Vector3(
      p.x + dir.x * 0.8,
      groundY + 0.03,
      p.z + dir.z * 0.8,
    );
    this.decal(
      gp,
      new THREE.Vector3(0, 1, 0),
      0.5 + Math.random() * 0.5,
      this.bloodMat(),
      60,
    );
    if (wall)
      this.decal(
        wall.p,
        wall.n,
        0.6 + Math.random() * 0.4,
        this.bloodMat(),
        60,
      );
  }

  /** A pool spreading under someone who went down (Blood on only). */
  pool(x: number, y: number, z: number): void {
    if (!this.blood) return;
    const d = this.decal(
      new THREE.Vector3(x, z + 0.035, -y),
      new THREE.Vector3(0, 1, 0),
      1.6,
      this.bloodMats[0],
      75,
    );
    if (d) {
      d.grow = 9;
      d.mesh.scale.setScalar(0.2);
    }
  }

  /** Blood on someone run over: a splat on the road. */
  roadSplat(x: number, y: number, z: number): void {
    if (!this.blood) return;
    this.decal(
      new THREE.Vector3(x, z + 0.035, -y),
      new THREE.Vector3(0, 1, 0),
      1.0,
      this.bloodMat(),
      60,
    );
  }

  private bloodMat(): THREE.MeshBasicMaterial {
    return this.bloodMats[Math.floor(Math.random() * this.bloodMats.length)];
  }

  private decal(
    p: THREE.Vector3,
    n: THREE.Vector3,
    size: number,
    mat: THREE.MeshBasicMaterial,
    life: number,
  ): Decal | null {
    if (this.decals.length >= MAX_DECALS) {
      const old = this.decals.shift()!;
      old.mesh.removeFromParent();
      (old.mesh.material as THREE.Material).dispose();
    }
    // each decal its own material copy, so each can fade by itself
    const m = mat.clone();
    const mesh = new THREE.Mesh(this.decalGeo, m);
    mesh.position.copy(p).addScaledVector(n, 0.02);
    mesh.lookAt(p.clone().add(n));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    mesh.scale.setScalar(size);
    mesh.renderOrder = 4;
    this.scene.add(mesh);
    const d: Decal = { mesh, born: this.clock, life, grow: 0, full: size };
    this.decals.push(d);
    return d;
  }

  update(dt: number): void {
    this.clock += dt;
    // particles
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.parts.splice(i, 1);
        continue;
      }
      p.vy -= (p.kind === 1 ? 1.5 : 9.8) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    for (const p of this.parts) {
      this.pPos[n * 3] = p.x;
      this.pPos[n * 3 + 1] = p.y;
      this.pPos[n * 3 + 2] = p.z;
      const f = 1 - p.life / p.max;
      if (p.kind === 0) this.pCol.set([0.42 * f + 0.15, 0.02, 0.03], n * 3);
      else if (p.kind === 1) this.pCol.set([0.62, 0.58, 0.52], n * 3);
      else this.pCol.set([1, 0.8 * f + 0.2, 0.3 * f], n * 3);
      this.pSize[n] = p.size * (p.kind === 1 ? 1 + p.life * 3 : 1);
      n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    // tracers and the flash
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        t.line.removeFromParent();
        t.line.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      if (this.flashLife <= 0) this.flash.visible = false;
    }
    // decals: pools spread, everything fades at the end
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      const age = this.clock - d.born;
      if (d.grow > 0)
        d.mesh.scale.setScalar(
          d.full * Math.min(1, 0.2 + (0.8 * age) / d.grow),
        );
      const m = d.mesh.material as THREE.MeshBasicMaterial;
      m.opacity = Math.max(0, Math.min(1, (d.life - age) / 8));
      if (age > d.life) {
        d.mesh.removeFromParent();
        m.dispose();
        this.decals.splice(i, 1);
      }
    }
  }

  /** Blood turned off: what's on the ground goes too. */
  clearBlood(): void {
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      const m = d.mesh.material as THREE.MeshBasicMaterial;
      if (m.map !== this.holeMat.map) {
        d.mesh.removeFromParent();
        m.dispose();
        this.decals.splice(i, 1);
      }
    }
    this.parts.splice(
      0,
      this.parts.length,
      ...this.parts.filter((p) => p.kind !== 0),
    );
  }

  dispose(): void {
    for (const d of this.decals) {
      d.mesh.removeFromParent();
      (d.mesh.material as THREE.Material).dispose();
    }
    for (const t of this.tracers) {
      t.line.removeFromParent();
      t.line.geometry.dispose();
    }
    this.points.removeFromParent();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    for (const m of this.bloodMats) {
      m.map?.dispose();
      m.dispose();
    }
    this.holeMat.map?.dispose();
    this.holeMat.dispose();
    this.flash.removeFromParent();
    this.decalGeo.dispose();
    this.tracerMat.dispose();
  }
}
