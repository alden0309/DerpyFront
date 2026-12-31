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

const GOLD_SUN = new THREE.Color(1.0, 0.58, 0.32);
const GOLD_SKY = new THREE.Color(0.78, 0.6, 0.66);

const UP = new THREE.Vector3(0, 1, 0);
const SNAP_R = new THREE.Vector3();
const SNAP_U = new THREE.Vector3();
const SNAP_F = new THREE.Vector3();

export class SkyRig {
  readonly sky = new Sky();
  readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  readonly hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5a6b3a, 0.9);
  readonly stars: THREE.Points;
  readonly fog = new THREE.Fog(0xc9d8e6, 300, 1500);
  private readonly sunDir = new THREE.Vector3();
  night = 0;
  storm = 0;
  /** A quest's weather (0..1), or null for the city's own. */
  stormOverride: number | null = null;
  /** The golden hour, sunrise and sunset (0..1). */
  golden = 0;
  /** The shadow box: its half-width (m) and map size (texels). */
  private readonly reach: number;
  private readonly mapSize: number;
  hour = START_HOUR;
  /** The storm's clouds (a grey dome) and its rain (streaks round the camera). */
  private readonly clouds: THREE.Mesh;
  private readonly rain: THREE.LineSegments;
  private readonly rainPos: Float32Array;
  /** Lightning flash, 0..1, decaying. */
  flash = 0;
  private nextFlash = 0;
  /**
   * What shiny things reflect: a blurred sky (zenith, horizon, ground)
   * remade as the light changes. Cars' paint and glass use it.
   */
  envMap: THREE.Texture | null = null;
  private readonly envScene = new THREE.Scene();
  private readonly envDome: THREE.Mesh;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envKey = "";
  private readonly zenith = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    shadows: { size: number; reach: number } | null,
  ) {
    this.reach = shadows?.reach ?? 90;
    this.mapSize = shadows?.size ?? 2048;
    this.sky.scale.setScalar(3800);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6;
    u.rayleigh.value = 1.6;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;
    // at night the scattering model goes a muddy brown: a Florida night
    // instead, deep navy overhead and a hazy glow of city light low down
    u.uNight = env.uNight;
    const mat = this.sky.material;
    mat.fragmentShader = mat.fragmentShader
      .replace("void main() {", "uniform float uNight;\nvoid main() {")
      .replace(
        "gl_FragColor = vec4( texColor, 1.0 );",
        `gl_FragColor = vec4( texColor, 1.0 );
        {
          vec3 zen = vec3(0.0024, 0.0050, 0.0175);
          vec3 low = vec3(0.034, 0.030, 0.050);
          vec3 night = mix(low, zen, smoothstep(-0.02, 0.4, direction.y));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, night, smoothstep(0.35, 0.95, uNight));
        }`,
      );
    mat.needsUpdate = true;
    scene.add(this.sky);
    scene.fog = this.fog;
    this.sun.castShadow = !!shadows;
    if (shadows) {
      this.sun.shadow.mapSize.set(this.mapSize, this.mapSize);
      const c = this.sun.shadow.camera;
      c.left = -this.reach;
      c.right = this.reach;
      c.top = this.reach;
      c.bottom = -this.reach;
      c.near = 1;
      c.far = 600;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.6;
      // soft edges (the PCF filter's spread, in shadow-map texels)
      this.sun.shadow.radius = 2.5;
      this.sun.shadow.intensity = 0.9;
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
      pos.set(
        [Math.cos(a) * r * 1800, z * 1800, Math.sin(a) * r * 1800],
        i * 3,
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 2,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    scene.add(this.stars);
    this.clouds = new THREE.Mesh(
      new THREE.SphereGeometry(1700, 24, 12),
      new THREE.MeshBasicMaterial({
        color: 0x59616b,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
      }),
    );
    this.clouds.renderOrder = -1;
    scene.add(this.clouds);
    const drops = 2600;
    this.rainPos = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const x = (Math.random() - 0.5) * 80;
      const y = Math.random() * 40;
      const z = (Math.random() - 0.5) * 80;
      this.rainPos.set([x, y, z, x + 0.05, y - 0.9, z], i * 6);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(
      rg,
      new THREE.LineBasicMaterial({
        color: 0xaab8c8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    const dome = new THREE.SphereGeometry(10, 32, 16);
    dome.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(
        new Float32Array(dome.getAttribute("position").count * 3),
        3,
      ),
    );
    this.envDome = new THREE.Mesh(
      dome,
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        vertexColors: true,
        fog: false,
      }),
    );
    this.envScene.add(this.envDome);
  }

  /** Remakes the reflections when the light has changed enough (a few times a game hour). */
  updateEnv(renderer: THREE.WebGLRenderer): boolean {
    const key = `${Math.round(this.hour * 4)}:${Math.round(this.storm * 4)}`;
    if (key === this.envKey && this.envMap) return false;
    this.envKey = key;
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    const day = 1 - this.night;
    const horizon = this.fog.color;
    const ground = new THREE.Color(0.16, 0.17, 0.13).multiplyScalar(
      0.3 + 0.7 * day,
    );
    const g = this.envDome.geometry;
    const pos = g.getAttribute("position");
    const col = g.getAttribute("color");
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / 10;
      if (t >= 0) c.copy(horizon).lerp(this.zenith, Math.pow(t, 0.6));
      else c.copy(horizon).lerp(ground, Math.min(1, -t * 5));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    const rt = this.pmrem.fromScene(this.envScene, 0.04, 0.1, 100);
    this.envTarget?.dispose();
    this.envTarget = rt;
    this.envMap = rt.texture;
    return true;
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
    this.sunDir
      .set(
        Math.cos(az) * Math.cos(el),
        Math.sin(el),
        Math.sin(az) * Math.cos(el) * 0.6,
      )
      .normalize();
    this.sky.material.uniforms.sunPosition.value.copy(this.sunDir);
    // a quest can bring a storm in (or hold one off); it eases in and out
    const want = this.stormOverride ?? stormAt(hour);
    this.storm =
      this.stormOverride === null && Math.abs(this.storm - want) < 0.02
        ? want
        : this.storm + (want - this.storm) * Math.min(1, dt * 0.6);
    const elevDeg = (Math.asin(this.sunDir.y) * 180) / Math.PI;
    this.night = 1 - smooth(-7, 5, elevDeg);
    const golden = smooth(-4, 3, elevDeg) * (1 - smooth(8, 22, elevDeg));
    this.golden = golden;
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
    this.sun.intensity =
      (0.15 + 2.4 * day) * stormDim * (this.sunDir.y > 0 ? 1 : 2.2) +
      this.flash * 3;
    this.sun.color.setHSL(
      0.09 + day * 0.04,
      0.4 + golden * 0.4,
      0.62 + day * 0.3 * (1 - golden),
    );
    // warm evenings (and mornings): the low sun goes orange
    this.sun.color.lerp(GOLD_SUN, golden * 0.65 * (1 - this.storm));
    // moonlight at night
    if (this.sunDir.y <= 0) this.sun.color.setRGB(0.55, 0.62, 0.85);
    this.hemi.intensity =
      (0.42 + 0.6 * day) * (1 - this.storm * 0.4) + this.flash;
    this.hemi.color.setRGB(
      0.45 + 0.37 * day,
      0.55 + 0.33 * day,
      0.95 + 0.05 * day,
    );
    this.hemi.groundColor.setRGB(0.25 + 0.1 * day, 0.28 + 0.12 * day, 0.18);
    // the sky's fill goes pink-gold too, and a little dimmer, so the sun leads
    this.hemi.color.lerp(GOLD_SKY, golden * 0.55 * (1 - this.storm));
    this.hemi.intensity *= 1 - golden * 0.22;

    const fogDay = new THREE.Color(0xc7d6e3);
    const fogGold = new THREE.Color(0xe9a37c);
    const fogNight = new THREE.Color(0x0d1426);
    const fogStorm = new THREE.Color(0x5d6670);
    const fc = fogDay
      .clone()
      .lerp(fogGold, golden)
      .lerp(fogNight, this.night)
      .lerp(fogStorm, this.storm * (0.8 - this.night * 0.5));
    this.fog.color.copy(fc);
    this.zenith
      .setRGB(0.3, 0.52, 0.86)
      .lerp(new THREE.Color(0.55, 0.42, 0.55), golden * 0.7)
      .lerp(new THREE.Color(0.02, 0.03, 0.07), this.night)
      .lerp(
        new THREE.Color(0.3, 0.33, 0.37),
        this.storm * (0.8 - this.night * 0.5),
      );
    // a haze in the evening light, a wall of grey in the storm
    this.fog.near = 260 - this.storm * 180 - golden * 90;
    this.fog.far = 1500 - this.storm * 900 - this.night * 300;

    (this.stars.material as THREE.PointsMaterial).opacity =
      this.night * (1 - this.storm);
    this.stars.position.copy(focus);
    this.sky.position.copy(focus);

    // the shadow box follows the player
    const sd =
      this.sunDir.y > 0.05
        ? this.sunDir
        : new THREE.Vector3(0.3, 0.8, 0.2).normalize();
    // moved a whole shadow texel at a time, so the edges don't crawl as you walk
    const texel = (2 * this.reach) / this.mapSize;
    const right = SNAP_R.crossVectors(UP, sd).normalize();
    const up = SNAP_U.crossVectors(sd, right);
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const snapped = SNAP_F.copy(sd)
      .multiplyScalar(focus.dot(sd))
      .addScaledVector(right, a)
      .addScaledVector(up, b);
    this.sun.position.copy(snapped).addScaledVector(sd, 300);
    this.sun.target.position.copy(snapped);

    // the storm: a grey lid on the sky, rain falling round the camera
    const cm = this.clouds.material as THREE.MeshBasicMaterial;
    cm.opacity = Math.min(0.94, this.storm * 1.1);
    cm.color
      .setRGB(
        0.33 + this.flash * 0.5,
        0.36 + this.flash * 0.5,
        0.4 + this.flash * 0.5,
      )
      .multiplyScalar(1 - this.night * 0.75);
    this.clouds.visible = cm.opacity > 0.01;
    this.clouds.position.copy(focus);
    const rm = this.rain.material as THREE.LineBasicMaterial;
    rm.opacity = this.storm * 0.55;
    this.rain.visible = this.storm > 0.02;
    if (this.rain.visible) {
      const p = this.rainPos;
      const fall = 32 * dt;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= fall;
        p[i + 4] -= fall;
        if (p[i + 1] < -6) {
          p[i + 1] += 46;
          p[i + 4] += 46;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.position.set(focus.x, focus.y - 4, focus.z);
    }

    env.uNight.value = this.night;
    env.uWet.value = Math.max(env.uWet.value - dt * 0.004, this.storm);
  }
}
