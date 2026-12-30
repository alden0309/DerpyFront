// DTD: the city's landmarks, each built from simple shapes where the map
// puts it. All invented: the Lake Eola fountain is the one real thing (a
// public fountain, drawn in our own blocky way); the rest are parodies with
// names of their own.

import * as THREE from "three";
import type { World } from "../../engine/World";
import type { PoiDef } from "../../engine/WorldData";
import { buildingMaterial, env } from "./Env";
import { canvasTexture } from "./Three";

export interface Landmarks {
  root: THREE.Group;
  update(clock: number, dt: number): void;
  dispose(): void;
}

type Mats = Record<string, THREE.Material>;

function sign(
  text: string,
  opts: {
    bg: string;
    fg: string;
    w?: number;
    h?: number;
    font?: string;
    stroke?: string;
  },
): THREE.MeshStandardMaterial {
  const w = opts.w ?? 512;
  const h = opts.h ?? 128;
  const tex = canvasTexture(
    w,
    h,
    (g) => {
      g.fillStyle = opts.bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = opts.fg;
      g.font =
        opts.font ??
        `900 italic ${Math.round(h * 0.52)}px "Archivo Variable", Arial, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (opts.stroke) {
        g.lineWidth = h * 0.06;
        g.strokeStyle = opts.stroke;
        g.strokeText(text, w / 2, h / 2 + 2, w * 0.92);
      }
      g.fillText(text, w / 2, h / 2 + 2, w * 0.92);
    },
    false,
  );
  const m = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.25,
    roughness: 0.6,
  });
  // brighter at night
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = env.uNight;
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.3 + uNight * 2.2;",
      );
  };
  m.customProgramCacheKey = () => "dp-sign";
  return m;
}

const STYLE_TOWER = 0;
const STYLE_OFFICE = 1;

export function buildLandmarks(world: World, shadows: boolean): Landmarks {
  const root = new THREE.Group();
  root.name = "landmarks";
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const M: Mats = {
    concrete: new THREE.MeshStandardMaterial({
      color: 0xd8d2c4,
      roughness: 0.85,
    }),
    white: new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x5f8fae,
      roughness: 0.1,
      metalness: 0.5,
    }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.7 }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xcfd4da,
      roughness: 0.35,
      metalness: 0.7,
    }),
    pink: new THREE.MeshStandardMaterial({ color: 0xf27aa8, roughness: 0.5 }),
    coral: new THREE.MeshStandardMaterial({ color: 0xff8d6a, roughness: 0.6 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x3fb8b0, roughness: 0.6 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.6 }),
    rock: new THREE.MeshStandardMaterial({
      color: 0x8a7a66,
      roughness: 1,
      flatShading: true,
    }),
    grass: new THREE.MeshStandardMaterial({ color: 0x5fa043, roughness: 1 }),
    turf: new THREE.MeshStandardMaterial({ color: 0x3fae4a, roughness: 0.9 }),
    water: new THREE.MeshStandardMaterial({
      color: 0x47a6c9,
      roughness: 0.05,
      metalness: 0.2,
      transparent: true,
      opacity: 0.85,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      color: 0x3a3c40,
      roughness: 0.95,
    }),
    brick: new THREE.MeshStandardMaterial({ color: 0xa0553c, roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 }),
    led: new THREE.MeshBasicMaterial({ color: 0xff5fa2 }),
    spray: new THREE.MeshBasicMaterial({
      color: 0xe8f6ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  };
  mats.push(...Object.values(M));
  const animated: ((clock: number, dt: number) => void)[] = [];

  const mesh = (
    g: THREE.BufferGeometry,
    m: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    geos.push(g);
    const o = new THREE.Mesh(g, m);
    o.castShadow = shadows;
    o.receiveShadow = shadows;
    parent.add(o);
    return o;
  };
  const box = (
    p: THREE.Object3D,
    m: THREE.Material,
    w: number,
    h: number,
    d: number,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const o = mesh(new THREE.BoxGeometry(w, h, d), m, p);
    o.position.set(x, y + h / 2, z);
    return o;
  };
  const cyl = (
    p: THREE.Object3D,
    m: THREE.Material,
    r0: number,
    r1: number,
    h: number,
    x = 0,
    y = 0,
    z = 0,
    seg = 16,
  ) => {
    const o = mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m, p);
    o.position.set(x, y + h / 2, z);
    return o;
  };
  // a block with windows (the city's window shader): a style index, a colour
  const windowed = (
    p: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    style: number,
    color: number,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
    geo.setAttribute(
      "aStyle",
      new THREE.Float32BufferAttribute(
        new Float32Array(geo.getAttribute("position").count).fill(style),
        1,
      ),
    );
    const m = buildingMaterial();
    m.color.set(color);
    mats.push(m);
    const o = mesh(geo, m, p);
    o.position.set(x, y, z);
    return o;
  };
  const signBoard = (
    p: THREE.Object3D,
    text: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    ry = 0,
    colors = { bg: "#1b1030", fg: "#ffd27a" },
  ) => {
    const m = sign(text, { ...colors, w: 1024, h: Math.round((1024 * h) / w) });
    mats.push(m);
    const o = mesh(new THREE.PlaneGeometry(w, h), m, p);
    o.position.set(x, y, z);
    o.rotation.y = ry;
    o.castShadow = false;
    return o;
  };

  for (const poi of world.data.pois) {
    const g = new THREE.Group();
    g.position.set(poi.x, 0, -poi.y);
    g.rotation.y = poi.rot;
    root.add(g);
    build(poi, g);
  }

  function build(p: PoiDef, g: THREE.Group): void {
    const W = p.w;
    const D = p.d;
    switch (p.kind) {
      case "fountain": {
        // tiers on a round base in the lake, lit in colours at night
        g.position.y = 0;
        cyl(g, M.white, 9, 10, 1.2, 0, -0.6);
        cyl(g, M.white, 6.5, 7, 2.2, 0, 0.6);
        cyl(g, M.concrete, 4.5, 5.2, 3.0, 0, 2.8);
        cyl(g, M.white, 2.8, 3.4, 2.4, 0, 5.8);
        const top = cyl(g, M.steel, 0.5, 1.5, 3.5, 0, 8.2, 0, 8);
        top.castShadow = false;
        const sprays = mesh(
          new THREE.ConeGeometry(3.6, 9, 16, 1, true),
          M.spray,
          g,
        );
        sprays.position.set(0, 7.5, 0);
        sprays.rotation.x = Math.PI;
        sprays.castShadow = false;
        const lights = new THREE.MeshBasicMaterial({ color: 0xff5fa2 });
        mats.push(lights);
        const ring = mesh(new THREE.TorusGeometry(6.9, 0.25, 6, 40), lights, g);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 2.9;
        animated.push((c) => {
          sprays.scale.set(
            1 + Math.sin(c * 3) * 0.06,
            1 + Math.sin(c * 2.1) * 0.08,
            1 + Math.sin(c * 3) * 0.06,
          );
          lights.color.setHSL(
            (c * 0.03) % 1,
            0.8,
            0.35 + env.uNight.value * 0.3,
          );
        });
        break;
      }
      case "wheel": {
        // The Big Spinny: a 50 m observation wheel on two A-frames
        const R = 22;
        const hub = R + 4;
        const frame = new THREE.Group();
        g.add(frame);
        for (const z of [-3.5, 3.5]) {
          for (const sx of [-1, 1]) {
            const leg = mesh(
              new THREE.CylinderGeometry(0.5, 0.7, Math.hypot(hub, 10), 8),
              M.steel,
              frame,
            );
            leg.position.set(sx * 5, hub / 2, z);
            leg.rotation.z = sx * Math.atan2(10, hub);
          }
        }
        cyl(frame, M.steel, 1.2, 1.2, 8.4, 0, hub - 4.2, 0).rotation.x =
          Math.PI / 2;
        const wheel = new THREE.Group();
        wheel.position.set(0, hub, 0);
        g.add(wheel);
        const rim = mesh(
          new THREE.TorusGeometry(R, 0.45, 8, 64),
          M.steel,
          wheel,
        );
        rim.castShadow = shadows;
        const rim2 = mesh(
          new THREE.TorusGeometry(R, 0.45, 8, 64),
          M.steel,
          wheel,
        );
        rim.position.z = -1.6;
        rim2.position.z = 1.6;
        const led = new THREE.MeshBasicMaterial({ color: 0xff5fa2 });
        mats.push(led);
        const glow = mesh(
          new THREE.TorusGeometry(R + 0.6, 0.4, 6, 96),
          led,
          wheel,
        );
        glow.castShadow = false;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const sp = mesh(
            new THREE.CylinderGeometry(0.12, 0.12, R, 4),
            M.steel,
            wheel,
          );
          sp.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
          sp.rotation.z = a - Math.PI / 2;
          sp.castShadow = false;
        }
        const pods: THREE.Mesh[] = [];
        for (let i = 0; i < 24; i++) {
          const pod = mesh(
            new THREE.CapsuleGeometry(1.2, 1.4, 4, 8),
            M.glass,
            wheel,
          );
          pod.rotation.z = Math.PI / 2;
          pods.push(pod);
        }
        animated.push((c) => {
          const turn = c * 0.035;
          pods.forEach((pod, i) => {
            const a = turn + (i / pods.length) * Math.PI * 2;
            pod.position.set(
              Math.cos(a) * (R + 1.4),
              Math.sin(a) * (R + 1.4) - 0.6,
              0,
            );
          });
          rim.rotation.z = rim2.rotation.z = turn;
          led.color.setHSL((c * 0.05) % 1, 0.9, 0.3 + env.uNight.value * 0.35);
        });
        // the boarding hall
        box(g, M.white, 18, 5, 12, 0, 0, 10);
        signBoard(g, "THE BIG SPINNY", 16, 2.4, 0, 6.4, 16.1, 0, {
          bg: "#1b1030",
          fg: "#ff8d6a",
        });
        break;
      }
      case "convention": {
        // a long hall with a wavy roof and a glass front
        box(g, M.white, W, 18, D * 0.92);
        const roof = mesh(
          new THREE.CylinderGeometry(
            W * 0.6,
            W * 0.6,
            D * 0.95,
            24,
            1,
            false,
            -0.7,
            1.4,
          ),
          M.steel,
          g,
        );
        roof.rotation.x = Math.PI / 2;
        roof.rotation.z = Math.PI / 2;
        roof.position.set(0, 18 - W * 0.6 * Math.cos(0.7) + 2, 0);
        roof.scale.set(1, 1, 0.4);
        box(g, M.glass, 4, 14, D * 0.8, W / 2 + 1, 0, 0);
        signBoard(
          g,
          "ORANGE-ISH COUNTY CONVENSHUN CENTER",
          70,
          5,
          W / 2 + 3.1,
          16,
          0,
          Math.PI / 2,
          { bg: "#f6f3ec", fg: "#e2547a" },
        );
        break;
      }
      case "arena": {
        const a = mesh(new THREE.CylinderGeometry(1, 1, 26, 40), M.steel, g);
        a.scale.set(W / 2, 1, D / 2);
        a.position.y = 13;
        const band = mesh(
          new THREE.CylinderGeometry(1.01, 1.01, 3, 40, 1, true),
          M.led,
          g,
        );
        band.scale.set(W / 2, 1, D / 2);
        band.position.y = 21;
        band.castShadow = false;
        const roofM = mesh(
          new THREE.SphereGeometry(1, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2),
          M.white,
          g,
        );
        roofM.scale.set(W / 2, 6, D / 2);
        roofM.position.y = 26;
        signBoard(g, "SWAMP WIZARDS ARENA", 36, 3.5, 0, 16, D / 2 + 0.3, 0, {
          bg: "#1b1030",
          fg: "#3fe0d0",
        });
        animated.push((c) =>
          (M.led as THREE.MeshBasicMaterial).color.setHSL(
            0.55 + Math.sin(c * 0.4) * 0.15,
            0.85,
            0.3 + env.uNight.value * 0.3,
          ),
        );
        break;
      }
      case "civic": {
        // City Hall: a stone podium with a colonnade and steps, a glass
        // tower on it, a clock up top and the flag; a fountain out front
        windowed(g, W, 8, D, 0, 0, 0, STYLE_OFFICE, 0xd9d2c2);
        windowed(
          g,
          W * 0.56,
          34,
          D * 0.56,
          0,
          8,
          -D * 0.12,
          STYLE_TOWER,
          0x9fb6c8,
        );
        box(g, M.concrete, W * 0.6, 3, D * 0.6, 0, 42, -D * 0.12);
        for (let k = 0; k < 8; k++) {
          const x = -W * 0.4 + (k * W * 0.8) / 7;
          cyl(g, M.white, 0.5, 0.55, 7, x, 0, D / 2 + 2, 10);
        }
        box(g, M.white, W * 0.88, 1.2, 4, 0, 7, D / 2 + 1.6);
        for (let k = 0; k < 3; k++)
          box(
            g,
            M.concrete,
            W * 0.7 - k * 1.5,
            0.3,
            2.4 - k * 0.6,
            0,
            k * 0.3,
            D / 2 + 4.6 - k * 0.6,
          );
        signBoard(g, "CITY HALL", 14, 1.0, 0, 7.6, D / 2 + 3.65, 0, {
          bg: "#f6f3ec",
          fg: "#3a3c40",
        });
        // the clock on the tower's crown (both faces), the flag over it
        for (const z of [1, -1]) {
          const face = mesh(new THREE.CircleGeometry(2.6, 24), M.white, g);
          face.position.set(0, 40, -D * 0.12 + z * (D * 0.28 + 0.06));
          face.rotation.y = z > 0 ? 0 : Math.PI;
          const hand = box(
            g,
            M.dark,
            0.25,
            2,
            0.1,
            0,
            39.8,
            -D * 0.12 + z * (D * 0.28 + 0.14),
          );
          hand.rotation.z = 0.7;
        }
        cyl(g, M.steel, 0.1, 0.12, 8, 0, 45, -D * 0.12, 6);
        signBoard(g, "ORLANDO-ISH", 3.2, 1.8, 1.65, 51.5, -D * 0.12, 0, {
          bg: "#ffd27a",
          fg: "#1b1030",
        });
        const basin = mesh(
          new THREE.CylinderGeometry(4, 4.3, 0.7, 24),
          M.concrete,
          g,
        );
        basin.position.set(0, 0.35, D / 2 + 11);
        const pool = mesh(new THREE.CircleGeometry(3.7, 24), M.water, g);
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(0, 0.72, D / 2 + 11);
        const jet = mesh(
          new THREE.ConeGeometry(0.6, 3.2, 10, 1, true),
          M.spray,
          g,
        );
        jet.position.set(0, 2.3, D / 2 + 11);
        break;
      }
      case "yard": {
        // Duane's place: a bungalow at the back, the yard in front, and in
        // the yard: flamingos, a couch, a kiddie pool, a pyramid of cones and
        // a flag of his own design
        const lawn = new THREE.MeshStandardMaterial({
          color: 0x6a9a3e,
          roughness: 1,
        });
        const stucco = new THREE.MeshStandardMaterial({
          color: 0xf0dca0,
          roughness: 0.95,
        });
        const cone = new THREE.MeshStandardMaterial({
          color: 0xff6a1a,
          roughness: 0.7,
        });
        mats.push(lawn, stucco, cone);
        box(g, lawn, W, 0.08, D);
        const hz = -D / 2 + 6;
        box(g, stucco, 15, 3.4, 9, 0, 0, hz);
        const roof = mesh(new THREE.ConeGeometry(10.2, 2.6, 4, 1), M.rock, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.65);
        roof.position.set(0, 3.4 + 1.3, hz);
        box(g, M.dark, 1.2, 2.2, 0.2, 0, 0, hz + 4.55);
        for (const x of [-4.5, 4.5])
          box(g, M.glass, 2.2, 1.3, 0.2, x, 1.1, hz + 4.55);
        // flamingos
        for (const [x, z, a] of [
          [-8, 5, 0.3],
          [-6.5, 7, -0.4],
          [-9.5, 8, 1.2],
        ]) {
          const f = new THREE.Group();
          const body = mesh(new THREE.SphereGeometry(0.32, 10, 8), M.pink, f);
          body.scale.set(1.5, 1, 0.9);
          body.position.y = 1.05;
          const neck = mesh(
            new THREE.TorusGeometry(0.28, 0.06, 6, 12, Math.PI * 1.2),
            M.pink,
            f,
          );
          neck.position.set(0.35, 1.4, 0);
          const head = mesh(new THREE.SphereGeometry(0.12, 8, 6), M.pink, f);
          head.position.set(0.62, 1.62, 0);
          for (const lz of [-0.06, 0.06])
            cyl(f, M.dark, 0.015, 0.015, 0.9, 0, 0, lz, 4);
          f.position.set(x, 0, z);
          f.rotation.y = a;
          g.add(f);
        }
        // the couch, the kiddie pool, the cones
        box(g, M.brick, 3.2, 0.5, 1.1, 6, 0.3, 4);
        box(g, M.brick, 3.2, 0.9, 0.3, 6, 0.3, 3.55);
        const kpool = mesh(
          new THREE.CylinderGeometry(1.4, 1.4, 0.4, 20),
          M.teal,
          g,
        );
        kpool.position.set(2, 0.2, 9);
        const water = mesh(new THREE.CircleGeometry(1.3, 20), M.water, g);
        water.rotation.x = -Math.PI / 2;
        water.position.set(2, 0.36, 9);
        const coneGeo = new THREE.ConeGeometry(0.28, 0.75, 10);
        let ci = 0;
        for (let row = 0; row < 4; row++)
          for (let k = 0; k <= 3 - row; k++) {
            const c = mesh(coneGeo.clone(), cone, g);
            c.position.set(
              9 + (k - (3 - row) / 2) * 0.62,
              0.38 + row * 0.6,
              8.5,
            );
            ci++;
          }
        // the flag: a pole, a banner
        cyl(g, M.steel, 0.06, 0.08, 7, -11.5, 0, 10, 6);
        signBoard(g, "SOVEREIGN NATION OF DUANE", 4.2, 1.4, -9.3, 6.2, 10, 0, {
          bg: "#2f6b3a",
          fg: "#ffd27a",
        });
        signBoard(g, "NO HOA", 1.6, 0.6, 0, 1.6, D / 2 - 0.2, 0, {
          bg: "#ffffff",
          fg: "#c0392b",
        });
        cyl(g, M.wood, 0.05, 0.05, 1.4, -0.6, 0, D / 2 - 0.25, 4);
        cyl(g, M.wood, 0.05, 0.05, 1.4, 0.6, 0, D / 2 - 0.25, 4);
        void ci;
        break;
      }
      case "opera": {
        box(g, M.glass, W, 22, D);
        const r = box(g, M.white, W * 1.3, 1.5, D * 1.2, 0, 22);
        r.rotation.z = 0.08;
        signBoard(
          g,
          "THE BIG GLASS OPERA THING",
          30,
          2.5,
          0,
          3.5,
          D / 2 + 0.3,
          0,
          { bg: "#1b1030", fg: "#f6f3ec" },
        );
        break;
      }
      case "tower": {
        box(g, M.concrete, W, 72, D);
        box(g, M.glass, W * 0.8, 6, D * 0.8, 0, 72);
        signBoard(g, "COURTHOUSE", 14, 2, 0, 4.5, D / 2 + 0.05, 0, {
          bg: "#f6f3ec",
          fg: "#3a3c40",
        });
        break;
      }
      case "station": {
        box(g, M.concrete, W, 0.3, D);
        for (let x = -W / 2 + 3; x <= W / 2 - 3; x += 7)
          cyl(g, M.steel, 0.25, 0.25, 6, x, 0, D / 2 - 2, 8);
        box(g, M.teal, W + 4, 0.8, D * 0.7, 0, 6, D * 0.15);
        box(g, M.white, W * 0.5, 4.5, D * 0.4, 0, 0, -D * 0.2);
        signBoard(g, "LUMP CENTRAL", 16, 2.2, 0, 7.6, D / 2 + 0.2, 0, {
          bg: "#3fb8b0",
          fg: "#ffffff",
        });
        break;
      }
      case "lot": {
        // Two-Wheels Golf Carts: a fenced lot, an office, a big sign
        box(g, M.white, 12, 4, 8, -W / 2 + 8, 0, -D / 2 + 6);
        for (const [x, z, w, d] of [
          [0, D / 2, W, 0.1],
          [0, -D / 2, W, 0.1],
          [W / 2, 0, 0.1, D],
          [-W / 2, 0, 0.1, D],
        ]) {
          const f = box(g, M.steel, w, 1.6, d, x, 0, z);
          f.castShadow = false;
        }
        cyl(g, M.steel, 0.2, 0.2, 9, W / 2 - 3, 0, D / 2 - 1, 6);
        signBoard(
          g,
          "TWO-WHEELS GOLF CARTS",
          14,
          3,
          W / 2 - 3,
          9.5,
          D / 2 - 0.7,
          0,
          { bg: "#ffd27a", fg: "#1b1030" },
        );
        break;
      }
      case "hospital": {
        // Mostly Regional Medical Center: white towers, a blue H
        box(g, M.white, W, 26, D);
        box(g, M.glass, W * 0.6, 8, D * 0.6, 0, 26);
        box(g, M.teal, W * 0.9, 4, 6, 0, 0, D / 2 + 3);
        signBoard(
          g,
          "MOSTLY REGIONAL MEDICAL CENTER",
          30,
          2.4,
          0,
          22,
          D / 2 + 0.05,
          0,
          { bg: "#f6f3ec", fg: "#1f5fbf" },
        );
        signBoard(g, "H", 5, 5, 0, 29, D * 0.3 + 0.05, 0, {
          bg: "#1f5fbf",
          fg: "#ffffff",
        });
        signBoard(
          g,
          "EMERGENCY (BRING SNACKS)",
          14,
          1.6,
          0,
          3.2,
          D / 2 + 6.05,
          0,
          { bg: "#d8323c", fg: "#ffffff" },
        );
        break;
      }
      case "police": {
        box(g, M.concrete, W, 16, D);
        box(g, M.dark, W + 1, 1.2, D + 1, 0, 16);
        signBoard(g, "ORLANDO-ISH POLICE", 22, 2.2, 0, 12, D / 2 + 0.05, 0, {
          bg: "#1f2f55",
          fg: "#ffffff",
        });
        for (const x of [-W / 2 + 4, W / 2 - 4])
          cyl(g, M.steel, 0.15, 0.15, 9, x, 0, D / 2 + 4, 6);
        break;
      }
      case "ramp": {
        // an unfinished I-4 ramp: a concrete wedge rising along +x, barrels, a sign
        const L = 12;
        const Wd = 5.5;
        const H = 4;
        const geo = new THREE.BufferGeometry();
        const v = [
          0,
          0,
          -Wd / 2,
          L,
          0,
          -Wd / 2,
          L,
          H,
          -Wd / 2, // left side
          0,
          0,
          Wd / 2,
          L,
          H,
          Wd / 2,
          L,
          0,
          Wd / 2, // right side
          0,
          0,
          -Wd / 2,
          L,
          H,
          -Wd / 2,
          L,
          H,
          Wd / 2,
          0,
          0,
          -Wd / 2,
          L,
          H,
          Wd / 2,
          0,
          0,
          Wd / 2, // top
          L,
          0,
          -Wd / 2,
          L,
          0,
          Wd / 2,
          L,
          H,
          Wd / 2,
          L,
          0,
          -Wd / 2,
          L,
          H,
          Wd / 2,
          L,
          H,
          -Wd / 2, // back
        ];
        geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
        geo.computeVertexNormals();
        const rampMat = new THREE.MeshStandardMaterial({
          color: 0xc9c3b6,
          roughness: 0.9,
          side: THREE.DoubleSide,
        });
        mats.push(rampMat);
        mesh(geo, rampMat, g);
        const stripe = mesh(
          new THREE.PlaneGeometry(Math.hypot(L, H), 0.5),
          M.coral,
          g,
        );
        stripe.position.set(L / 2, H / 2 + 0.03, 0);
        stripe.rotation.set(-Math.PI / 2, Math.atan2(H, L), 0, "ZYX");
        for (const z of [-Wd / 2 - 1, Wd / 2 + 1]) {
          for (let x = 0; x <= L; x += 4.5) {
            const barrel = cyl(g, M.coral, 0.32, 0.32, 1.0, x, 0, z, 10);
            barrel.castShadow = false;
          }
        }
        signBoard(
          g,
          "I-4 ULTIMATE ULTIMATE: OPENING 2031",
          9,
          1.6,
          -3,
          3.2,
          -Wd / 2 - 2.2,
          Math.PI / 2,
          { bg: "#ff7a1a", fg: "#1b1030" },
        );
        cyl(g, M.steel, 0.08, 0.08, 2.4, -3, 0, -Wd / 2 - 2.2, 6);
        break;
      }
      case "village": {
        // a low entrance sign on two posts, and a lawn
        for (const x of [-4.4, 4.4])
          cyl(g, M.white, 0.18, 0.18, 2.2, x, 0, D / 2 - 1, 8);
        signBoard(
          g,
          "SUNSET SHUFFLE RETIREMENT VILLAGE",
          9,
          1.1,
          0,
          1.6,
          D / 2 - 0.9,
          0,
          { bg: "#7ec8c0", fg: "#ffffff" },
        );
        box(g, M.turf, W, 0.1, D);
        break;
      }
      case "plaza": {
        box(g, M.brick, W, 0.15, D);
        break;
      }
      case "flip": {
        // the Flip-Flop House: a house upside down, roof in the ground
        const house = new THREE.Group();
        house.rotation.z = Math.PI;
        house.position.y = 16;
        g.add(house);
        box(house, M.coral, W * 0.8, 12, D * 0.8, 0, 0);
        const roof = mesh(
          new THREE.ConeGeometry(W * 0.62, 7, 4),
          M.brick,
          house,
        );
        roof.position.y = 15.5;
        roof.rotation.y = Math.PI / 4;
        signBoard(g, "THE FLIP-FLOP HOUSE", 20, 2.6, 0, 3, D / 2 + 0.4, 0, {
          bg: "#1b1030",
          fg: "#ffd27a",
        });
        break;
      }
      case "shop": {
        box(g, M.white, W, 12, D);
        box(g, M.teal, W + 1, 1.5, D + 1, 0, 12);
        // a giant orange on the roof
        const orange = mesh(
          new THREE.SphereGeometry(6, 16, 12),
          new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.7 }),
          g,
        );
        mats.push(orange.material as THREE.Material);
        orange.position.set(0, 19.5, 0);
        signBoard(g, "SOUVENIR GALAXY", 30, 4, 0, 8.5, D / 2 + 0.05, 0, {
          bg: "#e2547a",
          fg: "#ffffff",
        });
        break;
      }
      case "kiosk": {
        box(g, M.white, W * 0.6, 2.6, D * 0.6);
        const um = mesh(new THREE.ConeGeometry(W * 0.55, 1.6, 8), M.coral, g);
        um.position.y = 3.6;
        signBoard(g, "DREAM TIMESHARES", 8, 1.2, 0, 2.2, D * 0.3 + 0.02, 0, {
          bg: "#ffd27a",
          fg: "#1b1030",
        });
        break;
      }
      case "golf": {
        // Bongo River Golf: a fake mountain in the middle (the holes ring
        // it), a waterfall down its face into a stream, a cave mouth, the
        // baby gators' pond, and a big sign
        // lumpy, like painted concrete rock: a cone pushed in and out a bit
        const lumpy = (r: number, h: number, seed: number) => {
          const geo = new THREE.ConeGeometry(r, h, 14, 5);
          const pos = geo.getAttribute("position");
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const y = pos.getY(i);
            const z = pos.getZ(i);
            if (y >= h / 2 - 0.01) continue;
            const a = Math.atan2(z, x);
            const k =
              1 +
              0.16 * Math.sin(a * 3 + seed) * Math.cos(y * 0.7 + seed) +
              0.08 * Math.sin(a * 7 + y + seed * 2);
            pos.setXYZ(i, x * k, y + 0.5 * Math.sin(a * 5 + seed), z * k);
          }
          geo.computeVertexNormals();
          return geo;
        };
        const rockM = new THREE.MeshStandardMaterial({
          color: 0xa08a6c,
          roughness: 1,
          flatShading: true,
        });
        mats.push(rockM);
        const mtn = mesh(lumpy(12, 16, 1), rockM, g);
        mtn.position.set(-16, 8, 4);
        const peak = mesh(lumpy(5.5, 8, 4), rockM, g);
        peak.position.set(-11, 12.5, 1.5);
        const shoulder = mesh(lumpy(6, 7, 7), rockM, g);
        shoulder.position.set(-22, 3.5, 9);
        const fall = mesh(new THREE.PlaneGeometry(3, 12.5), M.water, g);
        fall.position.set(-16, 5.6, 4 + 6.6);
        fall.rotation.x = -0.62;
        const pool = mesh(
          new THREE.CylinderGeometry(3, 3, 0.25, 18),
          M.water,
          g,
        );
        pool.position.set(-16, 0.13, 4 + 11);
        box(g, M.dark, 3.2, 2.6, 1.2, -16 + 9.5, 0, 4 + 6.2);
        const pond = mesh(
          new THREE.CylinderGeometry(8, 8, 0.3, 24),
          M.water,
          g,
        );
        pond.position.set(W * 0.15, 0.15, D * 0.2);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const r = mesh(
            new THREE.DodecahedronGeometry(0.7 + (i % 3) * 0.25, 0),
            M.rock,
            g,
          );
          r.position.set(
            W * 0.15 + Math.cos(a) * 8.4,
            0.3,
            D * 0.2 + Math.sin(a) * 8.4,
          );
        }
        // warm concrete pavers between the greens, a hedge and palms round the edge
        const pav = new THREE.MeshStandardMaterial({
          color: 0xcdb892,
          roughness: 0.95,
        });
        const leaf = new THREE.MeshStandardMaterial({
          color: 0x3f8f3a,
          roughness: 0.9,
          flatShading: true,
        });
        const trunk = new THREE.MeshStandardMaterial({
          color: 0x9c7a55,
          roughness: 1,
        });
        mats.push(pav, leaf, trunk);
        box(g, pav, W * 0.98, 0.12, D * 0.98);
        for (let i = 0; i < 44; i++) {
          // round the edge, a bush every few metres (a gap at the gate)
          const t = i / 44;
          const [ex, ez] = [W * 0.49, D * 0.49];
          let d = t * 4 * (ex + ez);
          let x: number;
          let z: number;
          if (d < 2 * ex) [x, z] = [-ex + d, ez];
          else if ((d -= 2 * ex) < 2 * ez) [x, z] = [ex, ez - d];
          else if ((d -= 2 * ez) < 2 * ex) [x, z] = [ex - d, -ez];
          else [x, z] = [-ex, -ez + (d - 2 * ex)];
          if (Math.abs(x - W * 0.3) < 8 && z > 0) continue;
          const b = mesh(
            new THREE.IcosahedronGeometry(0.8 + (i % 3) * 0.25, 0),
            leaf,
            g,
          );
          b.position.set(x, 0.6, z);
          b.scale.y = 0.75;
        }
        const palm = (x: number, z: number, h: number) => {
          cyl(g, trunk, 0.22, 0.32, h, x, 0, z, 6);
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const f = mesh(new THREE.BoxGeometry(3.2, 0.08, 0.7), leaf, g);
            f.position.set(
              x + Math.cos(a) * 1.4,
              h - 0.3,
              z + Math.sin(a) * 1.4,
            );
            f.rotation.set(0, -a, -0.45);
          }
        };
        for (const [x, z, h] of [
          [-W * 0.45, -D * 0.44, 7],
          [W * 0.45, -D * 0.44, 8],
          [-W * 0.45, D * 0.44, 8],
          [W * 0.45, D * 0.44, 7],
          [0, 0, 6],
          [24, -4, 7],
          [-30, -10, 6.5],
          [30, -2, 5.5],
        ])
          palm(x, z, h);
        for (const z of [D / 2 + 1.5, -D / 2 - 1.5]) {
          const ry = z > 0 ? 0 : Math.PI;
          for (const x of [W * 0.3 - 6, W * 0.3 + 6])
            cyl(g, M.wood, 0.3, 0.35, 7, x, 0, z, 8);
          signBoard(
            g,
            "BONGO RIVER GOLF",
            13,
            2.8,
            W * 0.3,
            6.2,
            z + (z > 0 ? 0.36 : -0.36),
            ry,
            { bg: "#2f6b3a", fg: "#ffe9a8" },
          );
          signBoard(
            g,
            "18 HOLES · FEED THE BABY GATORS",
            11,
            1.1,
            W * 0.3,
            4.2,
            z + (z > 0 ? 0.36 : -0.36),
            ry,
            { bg: "#ffd27a", fg: "#2f3b1a" },
          );
        }
        break;
      }
      case "gate": {
        for (const x of [-W / 2 + 2, W / 2 - 2])
          box(g, M.pink, 3, 12, 3, x, 0, 0);
        box(g, M.pink, W, 3, 4, 0, 12, 0);
        signBoard(g, "WONDERWHELM", W - 6, 2.6, 0, 13.5, 2.05, 0, {
          bg: "#f27aa8",
          fg: "#ffffff",
        });
        break;
      }
      case "spire": {
        // the Flamingo Spire: a pink tower with a flamingo on top
        cyl(g, M.white, 9, 12, 6);
        cyl(g, M.pink, 3.5, 6, 42, 0, 6, 0, 10);
        const body = mesh(new THREE.SphereGeometry(4, 16, 12), M.pink, g);
        body.scale.set(1.4, 1, 1);
        body.position.set(0, 52, 0);
        const neck = mesh(
          new THREE.TorusGeometry(3, 0.7, 8, 16, Math.PI * 1.2),
          M.pink,
          g,
        );
        neck.position.set(3.5, 56, 0);
        neck.rotation.z = -0.3;
        const head = mesh(new THREE.SphereGeometry(1.4, 10, 8), M.pink, g);
        head.position.set(6.2, 59, 0);
        const beak = mesh(new THREE.ConeGeometry(0.5, 2.2, 6), M.dark, g);
        beak.position.set(7.6, 58.4, 0);
        beak.rotation.z = -2.2;
        for (const z of [-1.2, 1.2])
          cyl(g, M.pink, 0.25, 0.25, 6, -1, 46, z, 6);
        break;
      }
      case "coaster": {
        // the Sunburn Coaster: a looping track on stilts
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 48; i++) {
          const t = (i / 48) * Math.PI * 2;
          pts.push(
            new THREE.Vector3(
              Math.cos(t) * W * 0.45,
              4 + 14 * Math.max(0, Math.sin(t * 2 + 0.5)) + 6 * Math.sin(t * 3),
              Math.sin(t) * D * 0.42,
            ),
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts, true);
        const track = mesh(
          new THREE.TubeGeometry(curve, 240, 0.5, 6, true),
          M.coral,
          g,
        );
        track.castShadow = shadows;
        for (let i = 0; i < 48; i += 2) {
          const q = curve.getPoint(i / 48);
          cyl(g, M.steel, 0.25, 0.3, q.y, q.x, 0, q.z, 5);
        }
        const car = mesh(new THREE.BoxGeometry(5, 1.4, 2), M.yellow, g);
        animated.push((c) => {
          const t = (c * 0.04) % 1;
          car.position.copy(curve.getPoint(t)).add(new THREE.Vector3(0, 1, 0));
          car.lookAt(
            g.localToWorld(
              curve.getPoint((t + 0.003) % 1).add(new THREE.Vector3(0, 1, 0)),
            ),
          );
        });
        break;
      }
      case "river": {
        const r = mesh(
          new THREE.TorusGeometry(Math.min(W, D) * 0.4, 4, 4, 32),
          M.water,
          g,
        );
        r.rotation.x = Math.PI / 2;
        r.scale.set(W / Math.min(W, D), D / Math.min(W, D), 0.05);
        r.position.y = 0.1;
        break;
      }
      case "parking": {
        box(g, M.asphalt, W, 0.06, D);
        signBoard(g, "PARKING: ZONE DESPAIR", 16, 2.2, W / 2 - 8, 4, D / 2, 0, {
          bg: "#3fb8b0",
          fg: "#ffffff",
        });
        cyl(g, M.steel, 0.15, 0.15, 3, W / 2 - 8, 0, D / 2 - 0.2, 6);
        break;
      }
      default:
        box(g, M.white, W, 10, D);
    }
  }

  return {
    root,
    update(clock, dt) {
      for (const f of animated) f(clock, dt);
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) {
        const mm = m as THREE.MeshStandardMaterial;
        mm.map?.dispose();
        m.dispose();
      }
    },
  };
}
