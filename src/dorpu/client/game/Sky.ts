// DTD: Orlando's sky. A day lasts 24 minutes (one real minute is a game
// hour), from the room's clock, so everyone in a room sees the same sunset.
// And at 3:00 PM sharp, every single day, the thunderstorm rolls in; it's
// gone by a quarter to four.

import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { env } from "./Env";

/** Game hours at clock 0. */
export const START_HOUR = 9;
/** Real seconds per game hour. */
export const SECONDS_PER_HOUR = 60;

export function hourAt(clockSeconds: number): number {
  return (((START_HOUR + clockSeconds / SECONDS_PER_HOUR) % 24) + 24) % 24;
}

export function clockText(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** How stormy it is at this hour (0..1): the 3 PM storm. */
export function stormAt(hour: number): number {
  const rampIn = smooth(14.85, 15.0, hour);
  const rampOut = 1 - smooth(15.6, 15.8, hour);
  return Math.max(0, Math.min(rampIn, rampOut));
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class SkyRig {
  readonly sky = new Sky();
  readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  readonly hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a6b3a, 0.9);
  readonly stars: THREE.Points;
  readonly fog = new THREE.Fog(0xc9d8e6, 300, 1500);
  private readonly sunDir = new THREE.Vector3();
  night = 0;
  storm = 0;
  hour = START_HOUR;
  /** Lightning flash, 0..1, decaying. */
  flash = 0;
  private nextFlash = 0;

  constructor(scene: THREE.Scene, shadows: boolean) {
    this.sky.scale.setScalar(20000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;
    scene.add(this.sky);
    scene.fog = this.fog;
    this.sun.castShadow = shadows;
    if (shadows) {
      this.sun.shadow.mapSize.set(2048, 2048);
      const c = this.sun.shadow.camera;
      c.left = -90;
      c.right = 90;
      c.top = 90;
      c.bottom = -90;
      c.near = 1;
      c.far = 600;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.6;
    }
    scene.add(this.sun, this.sun.target, this.hemi);
    // stars
    const n = 1500;
    const pos = new Float32Array(n * 3);
    let s = 99;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const z = rnd() * 0.95 + 0.05;
      const r = Math.sqrt(1 - z * z);
      pos.set([Math.cos(a) * r * 9000, z * 9000, Math.sin(a) * r * 9000], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }),
    );
    scene.add(this.stars);
  }

  update(clockSeconds: number, focus: THREE.Vector3, dt: number): void {
    const hour = hourAt(clockSeconds);
    this.hour = hour;
    // the sun: up at 6:40, down at 7:50 PM; south of overhead at noon
    const dayT = (hour - 6.67) / (19.83 - 6.67);
    const az = Math.PI * Math.min(1, Math.max(0, dayT)); // east (0) to west (pi)
    const el =
      dayT >= 0 && dayT <= 1
        ? Math.sin(dayT * Math.PI) * (Math.PI / 2.4)
        : -Math.min(0.3, (dayT < 0 ? -dayT : dayT - 1) * 3);
    this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.6).normalize();
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    this.storm = stormAt(hour);
    const elevDeg = (Math.asin(this.sunDir.y) * 180) / Math.PI;
    this.night = 1 - smooth(-7, 5, elevDeg);
    const golden = smooth(-4, 3, elevDeg) * (1 - smooth(8, 22, elevDeg));
    const u = this.sky.material.uniforms;
    u.turbidity.value = 5 + this.storm * 15;
    u.rayleigh.value = 1.4 + golden * 1.5 - this.storm * 1.0;

    // lightning, in the storm
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.storm > 0.6) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = 1;
        this.nextFlash = 3 + Math.random() * 7;
      }
    }

    const day = 1 - this.night;
    const stormDim = 1 - this.storm * 0.65;
    this.sun.intensity = (0.15 + 2.4 * day) * stormDim * (this.sunDir.y > 0 ? 1 : 0.15) + this.flash * 3;
    this.sun.color.setHSL(0.09 + day * 0.04, 0.4 + golden * 0.4, 0.62 + day * 0.3 * (1 - golden));
    // moonlight at night
    if (this.sunDir.y <= 0) this.sun.color.setRGB(0.55, 0.62, 0.85);
    this.hemi.intensity = (0.18 + 0.85 * day) * (1 - this.storm * 0.4) + this.flash;
    this.hemi.color.setRGB(0.72 + 0.1 * day, 0.8 + 0.08 * day, 1.0);
    this.hemi.groundColor.setRGB(0.25 + 0.1 * day, 0.28 + 0.12 * day, 0.18);

    const fogDay = new THREE.Color(0xc7d6e3);
    const fogGold = new THREE.Color(0xe9a37c);
    const fogNight = new THREE.Color(0x0d1426);
    const fogStorm = new THREE.Color(0x5d6670);
    const fc = fogDay.clone().lerp(fogGold, golden).lerp(fogNight, this.night).lerp(fogStorm, this.storm * (0.8 - this.night * 0.5));
    this.fog.color.copy(fc);
    this.fog.near = 260 - this.storm * 180;
    this.fog.far = 1500 - this.storm * 900 - this.night * 300;

    (this.stars.material as THREE.PointsMaterial).opacity = this.night * (1 - this.storm);
    this.stars.position.copy(focus);
    this.sky.position.copy(focus);

    // the shadow box follows the player
    const sd = this.sunDir.y > 0.05 ? this.sunDir : new THREE.Vector3(0.3, 0.8, 0.2).normalize();
    this.sun.position.copy(focus).addScaledVector(sd, 300);
    this.sun.target.position.copy(focus);

    env.uNight.value = this.night;
    env.uWet.value = Math.max(env.uWet.value - dt * 0.004, this.storm);
  }
}
