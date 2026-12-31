// DTD: the city's landmarks, each built from simple shapes where the map
// puts it. All invented: the Lake Eola fountain is the one real thing (a
// public fountain, drawn in our own blocky way); the rest are parodies with
// names of their own.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
    const nv = geo.getAttribute("position").count;
    geo.setAttribute(
      "aStyle",
      new THREE.Float32BufferAttribute(new Float32Array(nv).fill(style), 1),
    );
    // its size, for the window layout (the city's boxes take it from their instance)
    const size = new Float32Array(nv * 3);
    for (let k = 0; k < nv; k++) size.set([w, h, d], k * 3);
    geo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 3));
    const m = buildingMaterial();
    m.color.set(color);
    mats.push(m);
    const o = mesh(geo, m, p);
    o.position.set(x, y, z);
    return o;
  };
  // a shuffleboard court: a long pale strip, the scoring triangle at each end
  const shuffleboard = (p: THREE.Object3D, x: number, z: number, a: number) => {
    const court = new THREE.Group();
    court.position.set(x, 0, z);
    court.rotation.y = a;
    p.add(court);
    box(court, M.concrete, 12, 0.08, 1.9);
    for (const sx of [-1, 1]) {
      const tri = mesh(new THREE.CircleGeometry(0.8, 3), M.coral, court);
      tri.rotation.x = -Math.PI / 2;
      tri.rotation.z = sx > 0 ? 0 : Math.PI;
      tri.position.set(sx * 4.6, 0.1, 0);
    }
    for (let k = 0; k < 4; k++)
      cyl(
        court,
        k % 2 ? M.coral : M.teal,
        0.15,
        0.15,
        0.04,
        -3 + k * 1.2,
        0.08,
        (k % 2) * 0.4 - 0.2,
        10,
      );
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
        // Out in the lake: a round island, a crown of flared white fins, a
        // stepped column with a sunburst dish and a spire; a tall plume and
        // a ring of arcing jets; coloured lights at night.
        g.position.y = 0;
        cyl(g, M.concrete, 9.5, 10.2, 1.4, 0, -0.9, 0, 32);
        cyl(g, M.white, 7.4, 7.6, 1.3, 0, 0.5, 0, 32);
        const pool = mesh(new THREE.CircleGeometry(7.1, 40), M.water, g);
        pool.rotation.x = -Math.PI / 2;
        pool.position.y = 1.62;
        // the fins: twelve curved blades leaning out like petals
        const fin = new THREE.Shape();
        fin.moveTo(0, 0);
        fin.quadraticCurveTo(1.4, 3.2, 0.9, 7.2);
        fin.lineTo(0.5, 7.0);
        fin.quadraticCurveTo(0.7, 3.2, -0.5, 0);
        fin.lineTo(0, 0);
        const finGeo = new THREE.ExtrudeGeometry(fin, {
          depth: 0.35,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.08,
          bevelSegments: 2,
          curveSegments: 10,
        }).translate(0, 0, -0.175);
        geos.push(finGeo);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const f = new THREE.Mesh(finGeo, M.white);
          f.castShadow = shadows;
          f.position.set(Math.cos(a) * 3.2, 1.6, Math.sin(a) * 3.2);
          f.rotation.y = -a;
          g.add(f);
        }
        // the column, in steps, and the sunburst dish on top
        cyl(g, M.white, 2.6, 3.0, 2.2, 0, 1.6, 0, 24);
        cyl(g, M.concrete, 2.0, 2.4, 2.6, 0, 3.8, 0, 24);
        cyl(g, M.white, 1.5, 1.8, 2.6, 0, 6.4, 0, 24);
        const dishProfile = [
          new THREE.Vector2(0.2, 0),
          new THREE.Vector2(1.4, 0.2),
          new THREE.Vector2(3.4, 1.2),
          new THREE.Vector2(4.6, 2.2),
          new THREE.Vector2(4.7, 2.45),
          new THREE.Vector2(4.3, 2.3),
          new THREE.Vector2(3.0, 1.6),
          new THREE.Vector2(1.0, 1.0),
          new THREE.Vector2(0.2, 1.0),
        ];
        const dish = mesh(new THREE.LatheGeometry(dishProfile, 32), M.white, g);
        dish.position.y = 9.0;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const rib = box(
            g,
            M.concrete,
            3.4,
            0.25,
            0.25,
            Math.cos(a) * 2.6,
            9.9,
            Math.sin(a) * 2.6,
          );
          rib.rotation.y = -a;
          rib.rotation.z = 0.5;
        }
        const spire = cyl(g, M.white, 0.05, 0.6, 5.5, 0, 10.0, 0, 12);
        spire.castShadow = shadows;
        // water: the plume, the arcing jets, a skirt of falling spray
        const plume = mesh(
          new THREE.CylinderGeometry(0.5, 1.4, 16, 14, 1, true),
          M.spray,
          g,
        );
        plume.position.y = 15.5;
        plume.castShadow = false;
        const skirt = mesh(
          new THREE.ConeGeometry(4.8, 6, 24, 1, true),
          M.spray,
          g,
        );
        skirt.position.set(0, 7.6, 0);
        skirt.rotation.x = Math.PI;
        skirt.castShadow = false;
        const jets: THREE.Mesh[] = [];
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + Math.PI / 12;
          const c = Math.cos(a);
          const sn = Math.sin(a);
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(c * 4.2, 7.5, sn * 4.2),
            new THREE.Vector3(c * 8.5, 12.5, sn * 8.5),
            new THREE.Vector3(c * 12.5, 0.2, sn * 12.5),
          );
          const j = mesh(
            new THREE.TubeGeometry(curve, 16, 0.22, 5),
            M.spray,
            g,
          );
          j.castShadow = false;
          jets.push(j);
        }
        // the lights: a band round the dish's rim and the pool's edge
        const lights = new THREE.MeshBasicMaterial({ color: 0xff5fa2 });
        mats.push(lights);
        const ring = mesh(
          new THREE.TorusGeometry(4.65, 0.12, 6, 48),
          lights,
          g,
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 11.45;
        ring.castShadow = false;
        const ring2 = mesh(
          new THREE.TorusGeometry(7.5, 0.14, 6, 56),
          lights,
          g,
        );
        ring2.rotation.x = Math.PI / 2;
        ring2.position.y = 1.82;
        ring2.castShadow = false;
        animated.push((c) => {
          plume.scale.set(
            1 + Math.sin(c * 3.1) * 0.06,
            1 + Math.sin(c * 1.7) * 0.07,
            1 + Math.sin(c * 2.6) * 0.06,
          );
          plume.position.y = 15.5 + Math.sin(c * 1.7) * 0.6;
          skirt.scale.set(
            1 + Math.sin(c * 2.2) * 0.04,
            1,
            1 + Math.sin(c * 2.2) * 0.04,
          );
          jets.forEach((j, k) => {
            const s = 1 + Math.sin(c * 2.4 + k) * 0.05;
            j.scale.set(s, 1 + Math.sin(c * 2.0 + k * 0.7) * 0.06, s);
          });
          // slow colour wash, bright enough to bloom after dark
          lights.color.setHSL(
            (c * 0.03) % 1,
            0.85,
            0.35 + env.uNight.value * 0.3,
          );
          lights.color.multiplyScalar(1 + env.uNight.value * 2.5);
        });
        break;
      }
      case "wheel": {
        // The Big Spinny: a 50 m observation wheel on two A-frames, its rims
        // a trussed pair, cable spokes to a big hub, 24 glass pods; lights
        // along the rims and spokes chase colours after dark.
        const R = 22;
        const hub = R + 4;
        const frame = new THREE.Group();
        g.add(frame);
        for (const z of [-3.6, 3.6]) {
          for (const sx of [-1, 1]) {
            const leg = mesh(
              new THREE.CylinderGeometry(0.45, 0.75, Math.hypot(hub, 10), 10),
              M.steel,
              frame,
            );
            leg.position.set(sx * 5, hub / 2, z);
            leg.rotation.z = sx * Math.atan2(10, hub);
          }
          // cross-bracing between each frame's legs
          for (const h of [hub * 0.3, hub * 0.6]) {
            const half = 10 * (1 - h / hub);
            const br = box(frame, M.steel, half * 2, 0.35, 0.35, 0, h, z);
            br.castShadow = shadows;
          }
          // the base plinths
          for (const sx of [-1, 1])
            box(frame, M.concrete, 3, 1, 3, sx * 10, 0, z);
        }
        cyl(frame, M.steel, 1.0, 1.0, 8.6, 0, hub - 4.3, 0, 14).rotation.x =
          Math.PI / 2;
        const wheel = new THREE.Group();
        wheel.position.set(0, hub, 0);
        g.add(wheel);
        const spin = new THREE.Group();
        wheel.add(spin);
        const rimA = mesh(
          new THREE.TorusGeometry(R, 0.42, 8, 96),
          M.steel,
          spin,
        );
        const rimB = mesh(
          new THREE.TorusGeometry(R, 0.42, 8, 96),
          M.steel,
          spin,
        );
        rimA.position.z = -1.7;
        rimB.position.z = 1.7;
        const inner = mesh(
          new THREE.TorusGeometry(R - 2.2, 0.28, 6, 80),
          M.steel,
          spin,
        );
        inner.castShadow = false;
        // the truss between the rims: a zigzag of struts all the way round
        const strut = new THREE.CylinderGeometry(0.12, 0.12, 1, 5);
        geos.push(strut);
        const nTruss = 96;
        const truss = new THREE.InstancedMesh(strut, M.steel, nTruss * 2);
        const m4 = new THREE.Matrix4();
        const qq = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        const va = new THREE.Vector3();
        const vb = new THREE.Vector3();
        let ti = 0;
        const strutBetween = (p: THREE.Vector3, q: THREE.Vector3) => {
          const d = vb.subVectors(q, p);
          const len = d.length();
          qq.setFromUnitVectors(up, d.normalize());
          m4.compose(
            va.addVectors(p, q).multiplyScalar(0.5),
            qq,
            new THREE.Vector3(1, len, 1),
          );
          truss.setMatrixAt(ti++, m4);
        };
        for (let k = 0; k < nTruss; k++) {
          const a0 = (k / nTruss) * Math.PI * 2;
          const a1 = ((k + 1) / nTruss) * Math.PI * 2;
          const P = new THREE.Vector3(
            Math.cos(a0) * R,
            Math.sin(a0) * R,
            k % 2 ? 1.7 : -1.7,
          );
          const Q = new THREE.Vector3(
            Math.cos(a1) * R,
            Math.sin(a1) * R,
            k % 2 ? -1.7 : 1.7,
          );
          strutBetween(P, Q);
          const I = new THREE.Vector3(
            Math.cos(a0) * (R - 2.2),
            Math.sin(a0) * (R - 2.2),
            0,
          );
          strutBetween(P, I);
        }
        truss.castShadow = shadows;
        spin.add(truss);
        // spokes: cables from the hub to both rims
        const nSpokes = 24;
        for (let i = 0; i < nSpokes; i++) {
          const a = (i / nSpokes) * Math.PI * 2;
          for (const z of [-1.7, 1.7]) {
            const end = new THREE.Vector3(
              Math.cos(a) * (R - 0.3),
              Math.sin(a) * (R - 0.3),
              z,
            );
            const start = new THREE.Vector3(0, 0, z * 0.6);
            const d = new THREE.Vector3().subVectors(end, start);
            const sp = mesh(
              new THREE.CylinderGeometry(0.06, 0.06, d.length(), 4),
              M.steel,
              spin,
            );
            sp.position.copy(start).addScaledVector(d, 0.5);
            sp.quaternion.setFromUnitVectors(up, d.normalize());
            sp.castShadow = false;
          }
        }
        // the hub: a drum with a lit face
        const drum = cyl(spin, M.white, 2.4, 2.4, 2.4, 0, -1.2, 0, 24);
        drum.rotation.x = Math.PI / 2;
        drum.position.set(0, 0, 0);
        const led = new THREE.MeshBasicMaterial({ color: 0xff5fa2 });
        mats.push(led);
        for (const z of [-1.75, 1.75]) {
          const glow = mesh(
            new THREE.TorusGeometry(R + 0.5, 0.22, 6, 128),
            led,
            spin,
          );
          glow.position.z = z;
          glow.castShadow = false;
        }
        for (const z of [-1.25, 1.25]) {
          const face = mesh(new THREE.RingGeometry(0.6, 2.3, 24), led, spin);
          face.position.z = z * 1.0;
          face.rotation.y = z > 0 ? 0 : Math.PI;
        }
        const pods: THREE.Group[] = [];
        for (let i = 0; i < 24; i++) {
          const pod = new THREE.Group();
          const shell = mesh(
            new THREE.CapsuleGeometry(1.25, 1.6, 4, 10),
            M.glass,
            pod,
          );
          shell.rotation.z = Math.PI / 2;
          box(pod, M.white, 3.6, 0.3, 2.3, 0, -1.4, 0);
          const cap = mesh(new THREE.SphereGeometry(0.5, 8, 6), M.white, pod);
          cap.position.y = 1.35;
          wheel.add(pod);
          pods.push(pod);
        }
        animated.push((c) => {
          const turn = c * 0.035;
          spin.rotation.z = turn;
          pods.forEach((pod, i) => {
            const a = turn + (i / pods.length) * Math.PI * 2;
            pod.position.set(
              Math.cos(a) * (R + 1.5),
              Math.sin(a) * (R + 1.5) - 1.2,
              0,
            );
          });
          led.color.setHSL((c * 0.05) % 1, 0.9, 0.3 + env.uNight.value * 0.35);
          led.color.multiplyScalar(1 + env.uNight.value * 2.2);
        });
        // the boarding deck: a raised platform with a wavy canopy, stairs
        box(g, M.concrete, 16, 1.6, 8, 0, 0, 0);
        box(g, M.white, 18, 5, 10, 0, 0, 12);
        const canopy = mesh(
          new THREE.CylinderGeometry(10, 10, 16, 24, 1, true, -0.5, 1.0),
          M.white,
          g,
        );
        canopy.rotation.z = Math.PI / 2;
        canopy.scale.set(1, 1, 0.35);
        canopy.position.set(0, 4.2 - 10 * Math.cos(0.5) * 0.35 + 2.6, 0);
        for (let k = 0; k < 4; k++)
          box(g, M.concrete, 4, 0.4, 1.2 - k * 0.0, 0, k * 0.4, 4.6 + k * 0.6);
        signBoard(g, "THE BIG SPINNY", 16, 2.4, 0, 6.4, 17.1, 0, {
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
        // the Swamp Wizards' arena: a flared bowl wrapped in metal fins over
        // a glass ground floor, a roof ring overhanging it, a video band
        // that cycles colours, an entrance canopy out front
        const rx = W / 2;
        const rz = D / 2;
        const bowl = [
          new THREE.Vector2(0.86, 0),
          new THREE.Vector2(0.86, 6),
          new THREE.Vector2(0.92, 7),
          new THREE.Vector2(0.98, 18),
          new THREE.Vector2(1.03, 24),
          new THREE.Vector2(0.0, 24),
        ];
        const shell = mesh(new THREE.LatheGeometry(bowl, 48), M.steel, g);
        shell.scale.set(rx, 1, rz);
        const glassBase = mesh(
          new THREE.CylinderGeometry(0.88, 0.88, 6, 48, 1, true),
          M.glass,
          g,
        );
        glassBase.scale.set(rx, 1, rz);
        glassBase.position.y = 3;
        // vertical fins all round the bowl
        const finGeo = new THREE.BoxGeometry(0.5, 17, 1.4);
        geos.push(finGeo);
        const nf = 64;
        const fins = new THREE.InstancedMesh(finGeo, M.white, nf);
        const fm = new THREE.Matrix4();
        const fq = new THREE.Quaternion();
        for (let k = 0; k < nf; k++) {
          const a = (k / nf) * Math.PI * 2;
          const x = Math.cos(a) * rx * 1.0;
          const z = Math.sin(a) * rz * 1.0;
          // the fin's face follows the ellipse's normal
          const nx = Math.cos(a) / rx;
          const nz = Math.sin(a) / rz;
          fq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(nz, nx));
          fm.compose(
            new THREE.Vector3(x, 15.5, z),
            fq,
            new THREE.Vector3(1, 1, 1),
          );
          fins.setMatrixAt(k, fm);
        }
        fins.castShadow = shadows;
        g.add(fins);
        // the video band and the roof ring with its lip
        const band = mesh(
          new THREE.CylinderGeometry(1.045, 1.045, 3.2, 48, 1, true),
          M.led,
          g,
        );
        band.scale.set(rx, 1, rz);
        band.position.y = 20.5;
        band.castShadow = false;
        const lip = mesh(
          new THREE.CylinderGeometry(1.12, 1.05, 1.4, 48),
          M.white,
          g,
        );
        lip.scale.set(rx, 1, rz);
        lip.position.y = 24.4;
        const roofM = mesh(
          new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2),
          M.concrete,
          g,
        );
        roofM.scale.set(rx * 1.04, 5, rz * 1.04);
        roofM.position.y = 25;
        // the entrance: a cantilevered canopy on columns, doors under it
        box(g, M.white, 22, 0.6, 9, 0, 7.4, rz + 3.5);
        for (const x of [-9, -3, 3, 9])
          cyl(g, M.steel, 0.3, 0.3, 7.4, x, 0, rz + 7.5, 10);
        signBoard(g, "SWAMP WIZARDS ARENA", 36, 3.5, 0, 16, rz + 1.6, 0, {
          bg: "#1b1030",
          fg: "#3fe0d0",
        });
        animated.push((c) => {
          const led = M.led as THREE.MeshBasicMaterial;
          led.color.setHSL(
            0.55 + Math.sin(c * 0.4) * 0.15,
            0.85,
            0.3 + env.uNight.value * 0.3,
          );
          led.color.multiplyScalar(1 + env.uNight.value * 1.8);
        });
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
        // a fountain either side of the steps (the street is close in front)
        for (const sx of [-1, 1]) {
          const fx = sx * (W / 2 - 1);
          const fz = D / 2 + 3.5;
          cyl(g, M.concrete, 2.1, 2.3, 0.6, fx, 0, fz, 24);
          const pool = mesh(new THREE.CircleGeometry(1.85, 24), M.water, g);
          pool.rotation.x = -Math.PI / 2;
          pool.position.set(fx, 0.62, fz);
          cyl(g, M.white, 0.35, 0.5, 1.2, fx, 0.6, fz, 10);
          cyl(g, M.white, 0.9, 0.3, 0.25, fx, 1.8, fz, 16);
          const jet = mesh(
            new THREE.ConeGeometry(0.9, 1.8, 12, 1, true),
            M.spray,
            g,
          );
          jet.position.set(fx, 1.9, fz);
          jet.rotation.x = Math.PI;
          jet.castShadow = false;
        }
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
      case "shack": {
        // Big Earl's: a plank shack with a tin roof at the back on one side,
        // a gravel yard, an airboat on its trailer, a pen of lazy gators,
        // coolers, and the signs
        const gravel = new THREE.MeshStandardMaterial({
          color: 0xb9ab8c,
          roughness: 1,
        });
        const plank = new THREE.MeshStandardMaterial({
          color: 0x7a5a3c,
          roughness: 0.95,
        });
        const tin = new THREE.MeshStandardMaterial({
          color: 0x9aa3a8,
          roughness: 0.5,
          metalness: 0.6,
        });
        const gator = new THREE.MeshStandardMaterial({
          color: 0x3d4a2a,
          roughness: 0.8,
        });
        mats.push(gravel, plank, tin, gator);
        box(g, gravel, W, 0.06, D);
        const sx = -W / 4;
        const sz = -D / 2 + 5;
        box(g, plank, 12, 3.4, 8, sx, 0, sz);
        // the tin roof, sloping to the back, with an overhang for the porch
        const roof = box(g, tin, 13.4, 0.12, 11, sx, 3.7, sz + 1.2);
        roof.rotation.x = -0.12;
        for (const x of [sx - 6, sx + 6])
          cyl(g, M.wood, 0.1, 0.1, 3.4, x, 0, sz + 6.3, 6);
        box(g, M.dark, 1.1, 2.2, 0.12, sx + 2, 0, sz + 4.03);
        box(g, M.glass, 2, 1.1, 0.12, sx - 3, 1.2, sz + 4.03);
        box(g, plank, 3, 0.45, 0.8, sx - 3, 0, sz + 5.2); // the porch bench
        signBoard(
          g,
          "BIG EARL'S NUISANCE GATOR REMOVAL",
          12,
          1.3,
          sx,
          4.6,
          sz + 4.4,
          0,
          {
            bg: "#2f4a2a",
            fg: "#f2c14e",
          },
        );
        signBoard(
          g,
          "LIVE BAIT · COLD DRINKS · NO REFUNDS",
          6,
          0.6,
          sx,
          2.75,
          sz + 4.1,
          0,
          {
            bg: "#f6f3ec",
            fg: "#7a3b1a",
          },
        );
        // the airboat on its trailer: a flat hull, a seat up high, the big fan in a cage
        const bx = W / 4;
        const bz = -D / 2 + 6;
        box(g, M.steel, 2.6, 0.5, 6.2, bx, 0.5, bz);
        box(g, M.white, 2.4, 0.45, 5.8, bx, 1.0, bz);
        box(g, M.dark, 0.8, 0.9, 0.8, bx, 1.45, bz - 0.6);
        const fan = mesh(
          new THREE.TorusGeometry(1.25, 0.06, 6, 24),
          M.steel,
          g,
        );
        fan.position.set(bx, 2.6, bz - 2.6);
        const blade = box(g, M.dark, 2.2, 0.18, 0.08, bx, 2.5, bz - 2.65);
        animated.push((c) => (blade.rotation.z = c * 0.6));
        for (const x of [bx - 1.1, bx + 1.1])
          for (const z of [bz - 2, bz + 2])
            cyl(g, M.dark, 0.35, 0.35, 0.25, x, 0.35, z, 10).rotation.z =
              Math.PI / 2;
        // the pen: chain-link (posts and rails), two gators sunning in it
        const px = W / 4;
        const pz = D / 2 - 6;
        for (const [x, z, w2, d2] of [
          [px, pz - 3, 9, 0.08],
          [px, pz + 3, 9, 0.08],
          [px - 4.5, pz, 0.08, 6],
          [px + 4.5, pz, 0.08, 6],
        ]) {
          box(g, M.steel, w2, 0.06, d2, x, 1.25, z);
          box(g, M.steel, w2, 0.06, d2, x, 0.1, z);
          const fence = box(g, M.spray, w2, 1.2, d2 + 0.01, x, 0.1, z);
          fence.castShadow = false;
        }
        for (const [x, z, a] of [
          [px - 1.5, pz - 0.5, 0.4],
          [px + 1.8, pz + 1, -2.6],
        ]) {
          const gg = new THREE.Group();
          box(gg, gator, 1.6, 0.3, 0.5, 0, 0, 0);
          box(gg, gator, 0.7, 0.2, 0.32, 1.1, 0.02, 0);
          const tail = box(gg, gator, 1.4, 0.18, 0.28, -1.4, 0.02, 0);
          tail.rotation.y = 0.25;
          for (const lx of [-0.5, 0.5])
            for (const lz of [-0.32, 0.32])
              box(gg, gator, 0.22, 0.12, 0.18, lx, 0, lz);
          gg.position.set(x, 0, z);
          gg.rotation.y = a;
          g.add(gg);
        }
        signBoard(g, "DO NOT FEED THE STAFF", 3, 0.5, px, 1.6, pz + 3.06, 0, {
          bg: "#ffd27a",
          fg: "#1b1030",
        });
        // coolers by the porch
        for (const [x, c] of [
          [sx + 4.2, M.white],
          [sx + 5.2, M.teal],
        ] as const)
          box(g, c, 0.8, 0.5, 0.5, x, 0, sz + 5.4);
        break;
      }
      case "prepper": {
        // Darlene's: a stucco house at the back with its windows boarded,
        // sandbags along the front, a generator, a pyramid of water jugs,
        // a hurricane flag
        const lawn = new THREE.MeshStandardMaterial({
          color: 0x7c9a48,
          roughness: 1,
        });
        const stucco = new THREE.MeshStandardMaterial({
          color: 0xe8d9b5,
          roughness: 0.95,
        });
        const ply = new THREE.MeshStandardMaterial({
          color: 0xc9a66b,
          roughness: 0.9,
        });
        const sand = new THREE.MeshStandardMaterial({
          color: 0xa8956a,
          roughness: 1,
        });
        const jug = new THREE.MeshStandardMaterial({
          color: 0x9fd3f0,
          roughness: 0.2,
          transparent: true,
          opacity: 0.85,
        });
        mats.push(lawn, stucco, ply, sand, jug);
        box(g, lawn, W, 0.08, D);
        const hz = -D / 2 + 6;
        box(g, stucco, 15, 3.4, 9, 0, 0, hz);
        const roof = mesh(new THREE.ConeGeometry(10.2, 2.6, 4, 1), M.brick, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.65);
        roof.position.set(0, 3.4 + 1.3, hz);
        box(g, M.dark, 1.2, 2.2, 0.2, 0, 0, hz + 4.55);
        for (const x of [-4.5, 4.5]) {
          box(g, ply, 2.5, 1.6, 0.12, x, 0.95, hz + 4.6);
          // "GO AWAY IRMA", spray-painted
        }
        signBoard(g, "GO AWAY", 2.2, 0.5, -4.5, 1.6, hz + 4.68, 0, {
          bg: "#c9a66b",
          fg: "#1b1030",
        });
        signBoard(g, "WE'RE OPEN", 2.2, 0.5, 4.5, 1.6, hz + 4.68, 0, {
          bg: "#c9a66b",
          fg: "#b0352a",
        });
        // sandbags: a low wall across the front, a gap for the path
        for (let row = 0; row < 3; row++)
          for (let k = 0; k < 14; k++) {
            const x = -W / 2 + 1 + k * 2.1 + (row % 2) * 1.05;
            if (Math.abs(x) < 1.6 || x > W / 2 - 1) continue;
            const bag = mesh(
              new THREE.CapsuleGeometry(0.22, 1.2, 3, 6),
              sand,
              g,
            );
            bag.rotation.z = Math.PI / 2;
            bag.scale.set(1, 1, 0.75);
            bag.position.set(x, 0.2 + row * 0.33, D / 2 - 2);
          }
        // the generator, the water jugs, the flag
        box(g, M.yellow, 1.4, 0.9, 0.8, 7, 0, hz + 6);
        box(g, M.dark, 0.3, 0.3, 0.3, 7.5, 0.9, hz + 6);
        for (let row = 0; row < 4; row++)
          for (let k = 0; k <= 3 - row; k++)
            cyl(
              g,
              jug,
              0.2,
              0.2,
              0.42,
              -8 + (k - (3 - row) / 2) * 0.44,
              row * 0.42,
              hz + 6.5,
              10,
            );
        cyl(g, M.steel, 0.05, 0.07, 6.5, -11, 0, 8, 6);
        signBoard(g, "STORM READY 365", 3.4, 1.2, -9.2, 5.6, 8, 0, {
          bg: "#c0392b",
          fg: "#ffffff",
        });
        break;
      }
      case "fanhouse": {
        // Pass-Holder Pam's: a house painted the park's pink, a giant
        // inflatable flamingo nodding in the yard, the park's flag, a
        // countdown sign that always says zero, a picket fence
        const lawn = new THREE.MeshStandardMaterial({
          color: 0x6f9e44,
          roughness: 1,
        });
        const stucco = new THREE.MeshStandardMaterial({
          color: 0xf7b8d2,
          roughness: 0.9,
        });
        const blow = new THREE.MeshStandardMaterial({
          color: 0xff7fb0,
          roughness: 0.35,
        });
        mats.push(lawn, stucco, blow);
        box(g, lawn, W, 0.08, D);
        const hz = -D / 2 + 6;
        box(g, stucco, 15, 3.4, 9, 0, 0, hz);
        const roof = mesh(new THREE.ConeGeometry(10.2, 2.6, 4, 1), M.teal, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.65);
        roof.position.set(0, 3.4 + 1.3, hz);
        box(g, M.white, 1.2, 2.2, 0.2, 0, 0, hz + 4.55);
        for (const x of [-4.5, 4.5])
          box(g, M.glass, 2.2, 1.3, 0.2, x, 1.1, hz + 4.55);
        signBoard(
          g,
          "PIN TRADING · NO LOWBALLS",
          2.6,
          0.45,
          -4.5,
          2.05,
          hz + 4.68,
          0,
          {
            bg: "#ffffff",
            fg: "#d0357a",
          },
        );
        // the inflatable: a fat pink flamingo three times your height,
        // nodding in the breeze
        const fl = new THREE.Group();
        fl.position.set(6.5, 0, 4.5);
        g.add(fl);
        const nod = new THREE.Group();
        fl.add(nod);
        const fb = mesh(new THREE.SphereGeometry(1.1, 16, 12), blow, nod);
        fb.scale.set(1.4, 1, 1);
        fb.position.y = 2.4;
        const fneck = mesh(
          new THREE.TorusGeometry(0.8, 0.28, 8, 16, Math.PI * 1.15),
          blow,
          nod,
        );
        fneck.position.set(1.1, 3.4, 0);
        const fhead = mesh(new THREE.SphereGeometry(0.45, 12, 10), blow, nod);
        fhead.position.set(1.85, 4.2, 0);
        const fbeak = mesh(new THREE.ConeGeometry(0.18, 0.7, 8), M.dark, nod);
        fbeak.position.set(2.35, 4.05, 0);
        fbeak.rotation.z = -2.1;
        for (const lz of [-0.3, 0.3])
          cyl(fl, blow, 0.09, 0.09, 1.5, 0, 0, lz, 6);
        animated.push((c) => {
          nod.rotation.z = Math.sin(c * 1.3) * 0.08;
          nod.rotation.x = Math.sin(c * 0.9 + 1) * 0.05;
        });
        // the flag, the countdown
        cyl(g, M.steel, 0.06, 0.08, 7, -11.5, 0, 9, 6);
        signBoard(g, "WONDERWHELM", 3.6, 1.2, -9.6, 6.2, 9, 0, {
          bg: "#f27aa8",
          fg: "#ffffff",
        });
        cyl(g, M.wood, 0.07, 0.07, 1.6, -3.4, 0, D / 2 - 2.2, 5);
        cyl(g, M.wood, 0.07, 0.07, 1.6, -1.2, 0, D / 2 - 2.2, 5);
        signBoard(
          g,
          "DAYS UNTIL NEXT VISIT: 0",
          2.6,
          0.8,
          -2.3,
          1.6,
          D / 2 - 2.1,
          0,
          {
            bg: "#3fb8b0",
            fg: "#ffffff",
          },
        );
        // the picket fence across the front, a gap for the path
        for (let x = -W / 2 + 0.5; x < W / 2; x += 0.6) {
          if (Math.abs(x) < 1.4) continue;
          const pk = box(g, M.white, 0.12, 0.95, 0.06, x, 0, D / 2 - 0.5);
          pk.castShadow = false;
        }
        // a rail along each side of the gap
        const rw = W / 2 - 1.9;
        for (const sx of [-1, 1])
          box(
            g,
            M.white,
            rw,
            0.08,
            0.05,
            sx * (1.4 + rw / 2),
            0.7,
            D / 2 - 0.5,
          );
        break;
      }
      case "hoa": {
        // Brenda's: a two-storey house in Approved Palette Beige, a lawn
        // mown in perfect stripes, hedges squared to the inch, and the
        // community's stone entry sign on the corner
        const lawnA = new THREE.MeshStandardMaterial({
          color: 0x5f9a3a,
          roughness: 1,
        });
        const lawnB = new THREE.MeshStandardMaterial({
          color: 0x76b04a,
          roughness: 1,
        });
        const beige = new THREE.MeshStandardMaterial({
          color: 0xe9dcc0,
          roughness: 0.9,
        });
        const stone = new THREE.MeshStandardMaterial({
          color: 0xc9bfa8,
          roughness: 1,
        });
        const hedge = new THREE.MeshStandardMaterial({
          color: 0x3f6f2c,
          roughness: 1,
        });
        mats.push(lawnA, lawnB, beige, stone, hedge);
        // the stripes, across the front
        const sw = W / 8;
        for (let k = 0; k < 8; k++) {
          const st = box(
            g,
            k % 2 ? lawnA : lawnB,
            sw,
            0.08,
            D,
            -W / 2 + sw * (k + 0.5),
            0,
            0,
          );
          st.castShadow = false;
        }
        const hz = -D / 2 + 7;
        box(g, beige, 16, 6.2, 10, 0, 0, hz);
        const roof = mesh(new THREE.ConeGeometry(11, 2.8, 4, 1), M.rock, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.68);
        roof.position.set(0, 6.2 + 1.4, hz);
        box(g, M.white, 1.3, 2.3, 0.2, 0, 0, hz + 5.05);
        for (const x of [-5, 5])
          for (const y of [1.0, 3.9])
            box(g, M.glass, 2, 1.3, 0.2, x, y, hz + 5.05);
        signBoard(
          g,
          "HOA OFFICE · BY APPOINTMENT · NO EXCEPTIONS",
          3.4,
          0.4,
          0,
          2.6,
          hz + 5.17,
          0,
          {
            bg: "#ffffff",
            fg: "#2f3b6a",
          },
        );
        // hedges, squared
        for (const x of [-W / 2 + 2, W / 2 - 2])
          box(g, hedge, 1.2, 1.1, D - 6, x, 0, 1);
        box(g, hedge, 12, 0.9, 1, -2, 0, hz + 6.2);
        // the entry sign on its stone wall at the front corner
        const ex = -W / 2 + 6;
        const ez = D / 2 - 2.5;
        box(g, stone, 9, 1.6, 0.9, ex, 0, ez);
        box(g, stone, 9.4, 0.25, 1.1, ex, 1.6, ez);
        signBoard(
          g,
          "LAKESIDE POINTE PRESERVE ESTATES",
          8,
          0.7,
          ex,
          1.05,
          ez + 0.47,
          0,
          {
            bg: "#2f3b6a",
            fg: "#f2e6c4",
          },
        );
        signBoard(
          g,
          "A DEED-RESTRICTED COMMUNITY",
          5,
          0.32,
          ex,
          0.5,
          ez + 0.47,
          0,
          {
            bg: "#c9bfa8",
            fg: "#2f3b6a",
          },
        );
        for (const x of [ex - 4.2, ex + 4.2])
          cyl(g, M.yellow, 0.18, 0.18, 0.4, x, 1.85, ez, 8);
        // a flag, of course
        cyl(g, M.steel, 0.06, 0.08, 7, W / 2 - 4, 0, D / 2 - 3, 6);
        signBoard(g, "LPPE HOA", 2.6, 1, W / 2 - 5.4, 6.2, D / 2 - 3, 0, {
          bg: "#2f3b6a",
          fg: "#ffffff",
        });
        break;
      }
      case "overgrown": {
        // number 42: Gary's. A bungalow, a lawn that's three inches over
        // (darker, weedy), a recliner on the porch, a boat for sale, the
        // mailbox, and his opinion of the HOA
        const lawn = new THREE.MeshStandardMaterial({
          color: 0x58803a,
          roughness: 1,
        });
        const weed = new THREE.MeshStandardMaterial({
          color: 0x6e8f2e,
          roughness: 1,
        });
        const siding = new THREE.MeshStandardMaterial({
          color: 0xcfd8c4,
          roughness: 0.9,
        });
        mats.push(lawn, weed, siding);
        box(g, lawn, W, 0.08, D);
        const hz = -D / 2 + 6;
        box(g, siding, 15, 3.4, 9, 0, 0, hz);
        const roof = mesh(new THREE.ConeGeometry(10.2, 2.4, 4, 1), M.dark, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.65);
        roof.position.set(0, 3.4 + 1.2, hz);
        box(g, M.wood, 1.2, 2.2, 0.2, 0, 0, hz + 4.55);
        for (const x of [-4.5, 4.5])
          box(g, M.glass, 2.2, 1.3, 0.2, x, 1.1, hz + 4.55);
        // the recliner on the porch
        box(g, M.brick, 1.1, 0.5, 1.0, 3, 0.1, hz + 5.6);
        const rb = box(g, M.brick, 1.1, 0.9, 0.3, 3, 0.5, hz + 5.15);
        rb.rotation.x = -0.35;
        // weeds round the edges (the lawn itself waits for the mower)
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2;
          const x = Math.cos(a) * (W / 2 - 1.2);
          const z = Math.sin(a) * (D / 2 - 1.2);
          if (z < hz + 6) continue;
          const t = mesh(new THREE.ConeGeometry(0.35, 0.8, 5), weed, g);
          t.position.set(x, 0.4, z);
        }
        // the boat on its trailer, for sale
        const bx = W / 2 - 4;
        const bz = hz + 2;
        box(g, M.white, 2, 0.9, 5.5, bx, 0.5, bz);
        box(g, M.steel, 1.6, 0.15, 5.8, bx, 0.3, bz);
        signBoard(g, "FOR SALE $500 OBO", 1.8, 0.5, bx, 1.05, bz + 2.8, 0, {
          bg: "#ffffff",
          fg: "#c0392b",
        });
        // the mailbox, the sign
        cyl(g, M.wood, 0.06, 0.06, 1.1, -W / 2 + 2, 0, D / 2 - 0.6, 5);
        box(g, M.dark, 0.3, 0.3, 0.55, -W / 2 + 2, 1.1, D / 2 - 0.6);
        signBoard(g, "42", 0.3, 0.22, -W / 2 + 2, 1.25, D / 2 - 0.3, 0, {
          bg: "#ffffff",
          fg: "#1b1030",
        });
        cyl(g, M.wood, 0.05, 0.05, 1.3, W / 2 - 2.6, 0, D / 2 - 1, 4);
        cyl(g, M.wood, 0.05, 0.05, 1.3, W / 2 - 1.2, 0, D / 2 - 1, 4);
        signBoard(
          g,
          "NO SOLICITING · NO HOA",
          2,
          0.5,
          W / 2 - 1.9,
          1.15,
          D / 2 - 0.95,
          0,
          {
            bg: "#ffffff",
            fg: "#c0392b",
          },
        );
        break;
      }
      case "market": {
        // a Grove Market: the store across the back (a glass front under a
        // canopy, the sign), the car park in front with its lines, a cart
        // corral, light poles
        const lot = new THREE.MeshStandardMaterial({
          color: 0x3a3c40,
          roughness: 0.95,
        });
        const green = new THREE.MeshStandardMaterial({
          color: 0x2f8f5a,
          roughness: 0.6,
        });
        mats.push(lot, green);
        box(g, lot, W, 0.06, D);
        const sz = -D / 2 + 9;
        windowed(g, W - 2, 8, 16, 0, 0, sz, 2, 0xf1e6cf);
        // the canopy over the doors, green, on posts
        box(g, green, W * 0.6, 0.4, 3, 0, 4.2, sz + 9.4);
        for (const x of [-W * 0.28, -W * 0.1, W * 0.1, W * 0.28])
          cyl(g, M.white, 0.15, 0.15, 4.2, x, 0, sz + 10.6, 8);
        signBoard(g, "GROVE MARKET", 16, 2.2, 0, 6.2, sz + 8.05, 0, {
          bg: "#2f8f5a",
          fg: "#ffffff",
        });
        signBoard(g, "HOME OF THE TWO-HAND SUB", 9, 0.8, 0, 4.9, sz + 11.1, 0, {
          bg: "#f6f3ec",
          fg: "#2f8f5a",
        });
        // stall lines
        for (let k = -6; k <= 6; k++) {
          const ln = box(g, M.white, 0.12, 0.02, 5, k * 3, 0.06, D / 2 - 7);
          ln.castShadow = false;
        }
        // the cart corral and some carts
        box(g, M.steel, 4, 0.08, 0.06, W / 2 - 6, 1.0, D / 2 - 14);
        box(g, M.steel, 4, 0.08, 0.06, W / 2 - 6, 1.0, D / 2 - 15.2);
        for (let k = 0; k < 3; k++) {
          const c = box(
            g,
            M.steel,
            0.9,
            0.7,
            0.55,
            W / 2 - 7.5 + k * 0.5,
            0.35,
            D / 2 - 14.6,
          );
          c.castShadow = false;
        }
        // light poles
        for (const x of [-W / 4, W / 4]) {
          cyl(g, M.steel, 0.12, 0.15, 8, x, 0, D / 2 - 7, 8);
          box(g, M.white, 1.4, 0.25, 0.6, x, 8, D / 2 - 7);
        }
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
        // a low entrance sign on two posts, a lawn, a little clubhouse at
        // the back, a shuffleboard court, benches, and the trophy shelf
        // (empty: it's at Palm Vista)
        const club = new THREE.MeshStandardMaterial({
          color: 0xf3e6cc,
          roughness: 0.9,
        });
        mats.push(club);
        const cz = -D / 2 + 4.5;
        box(g, club, 14, 3.6, 7, 0, 0.1, cz);
        const tile = box(g, M.brick, 15, 0.5, 8, 0, 3.7, cz);
        tile.rotation.x = 0.04;
        box(g, M.glass, 3, 1.4, 0.1, -3.5, 1.2, cz + 3.55);
        box(g, M.dark, 1.2, 2.2, 0.1, 2, 0.1, cz + 3.55);
        signBoard(
          g,
          "TROPHY CASE: TEMPORARILY AT PALM VISTA",
          4,
          0.45,
          -3.5,
          2.95,
          cz + 3.6,
          0,
          {
            bg: "#ffffff",
            fg: "#b0352a",
          },
        );
        shuffleboard(g, 0, 4, 0);
        for (const x of [-12, 12]) box(g, M.wood, 2, 0.45, 0.6, x, 0.1, 4);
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
      case "village2": {
        // Palm Vista: a stone entry sign, a clubhouse with a tile roof, two
        // shuffleboard courts, palms, the champions' banner, and THE
        // TROPHY, in a glass case on a pedestal out front
        const club = new THREE.MeshStandardMaterial({
          color: 0xf6efe0,
          roughness: 0.85,
        });
        const gold = new THREE.MeshStandardMaterial({
          color: 0xf2c14e,
          roughness: 0.25,
          metalness: 0.8,
        });
        mats.push(club, gold);
        box(g, M.turf, W, 0.1, D);
        const cz = -D / 2 + 7;
        box(g, club, 20, 4.2, 10, 0, 0.1, cz);
        const roof = mesh(new THREE.ConeGeometry(14, 2.6, 4, 1), M.brick, g);
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.05, 1, 0.55);
        roof.position.set(0, 4.3 + 1.3, cz);
        for (const x of [-6, 6])
          box(g, M.glass, 3.2, 1.6, 0.1, x, 1.3, cz + 5.05);
        box(g, M.dark, 1.6, 2.4, 0.1, 0, 0.1, cz + 5.05);
        signBoard(
          g,
          "HOME OF THE 2025 SHUFFLEBOARD CHAMPIONS",
          12,
          1,
          0,
          4.9,
          cz + 5.12,
          0,
          {
            bg: "#2f6b3a",
            fg: "#f2c14e",
          },
        );
        // the trophy: on its pedestal, in its case
        const tz = cz + 8;
        box(g, M.white, 1.4, 1.1, 1.4, 0, 0.1, tz);
        box(g, M.glass, 1.2, 0.12, 1.2, 0, 2.5, tz); // the case's lid (open sides: you can see it)
        cyl(g, gold, 0.12, 0.2, 0.15, 0, 1.2, tz, 10);
        cyl(g, gold, 0.06, 0.06, 0.35, 0, 1.35, tz, 8);
        cyl(g, gold, 0.32, 0.14, 0.45, 0, 1.7, tz, 14);
        for (const sx of [-1, 1]) {
          const h = mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 12), gold, g);
          h.position.set(sx * 0.36, 1.95, tz);
          h.rotation.y = Math.PI / 2;
        }
        shuffleboard(g, -11, D / 2 - 9, 0);
        shuffleboard(g, 11, D / 2 - 9, 0);
        // the entry sign
        box(g, M.rock, 10, 1.2, 1, 0, 0, D / 2 - 1.2);
        signBoard(
          g,
          "PALM VISTA ACTIVE ADULT COMMUNITY · EST. 1987",
          9.4,
          0.7,
          0,
          0.6,
          D / 2 - 0.66,
          0,
          {
            bg: "#2f6b3a",
            fg: "#ffffff",
          },
        );
        break;
      }
      case "buffet": {
        // the Golden Trough: a long low restaurant, a golden trough on the
        // roof, the early-bird sign, a queue rail at the door, the car park
        const stucco = new THREE.MeshStandardMaterial({
          color: 0xe9c98f,
          roughness: 0.9,
        });
        const gold = new THREE.MeshStandardMaterial({
          color: 0xf2c14e,
          roughness: 0.3,
          metalness: 0.7,
        });
        mats.push(stucco, gold);
        box(g, M.asphalt, W, 0.06, D);
        const bz = -D / 2 + 9;
        box(g, stucco, W - 4, 5.5, 16, 0, 0, bz);
        box(g, M.brick, W - 3, 0.6, 17, 0, 5.5, bz);
        for (let k = -3; k <= 3; k++)
          if (k !== 0) box(g, M.glass, 4, 1.8, 0.1, k * 6, 1.2, bz + 8.05);
        box(g, M.glass, 3.4, 2.6, 0.1, 0, 0, bz + 8.05);
        // the trough, half a cylinder, gold, on the roof
        const trough = mesh(
          new THREE.CylinderGeometry(
            2.2,
            2.2,
            14,
            20,
            1,
            true,
            Math.PI / 2,
            Math.PI,
          ),
          gold,
          g,
        );
        trough.rotation.z = Math.PI / 2;
        trough.position.set(0, 8.4, bz);
        (trough.material as THREE.Material).side = THREE.DoubleSide;
        signBoard(g, "THE GOLDEN TROUGH", 18, 2.2, 0, 6.8, bz + 8.6, 0, {
          bg: "#7a2b1a",
          fg: "#f2c14e",
        });
        signBoard(
          g,
          "ALL YOU CAN EAT · EARLY BIRD 3:30-5:00 · SENIORS 10% OFF",
          12,
          0.7,
          0,
          4.4,
          bz + 8.12,
          0,
          {
            bg: "#fff6e0",
            fg: "#7a2b1a",
          },
        );
        // the queue rail, stanchions and a rope
        for (let k = 0; k < 6; k++)
          cyl(g, gold, 0.05, 0.05, 0.95, -6 + k * 1.6, 0, bz + 10, 6);
        box(g, M.coral, 8, 0.06, 0.06, -2, 0.85, bz + 10);
        for (let k = -6; k <= 6; k++) {
          const ln = box(g, M.white, 0.12, 0.02, 5, k * 3.4, 0.06, D / 2 - 5);
          ln.castShadow = false;
        }
        break;
      }
      case "hq": {
        // Wonderwhelm's corporate campus: a glass box with pink fins, a
        // giant flamingo on a plinth, the motto
        const fins = new THREE.MeshStandardMaterial({
          color: 0xf27aa8,
          roughness: 0.4,
        });
        mats.push(fins);
        box(g, M.concrete, W, 0.12, D);
        const hz = -D / 2 + 9;
        windowed(g, 26, 14, 14, 0, 0, hz, 1, 0xdfe6ee);
        for (let k = -6; k <= 6; k++)
          box(g, fins, 0.4, 14.4, 0.8, k * 2.1, 0, hz + 7.3);
        box(g, fins, 27, 0.8, 15, 0, 14, hz);
        signBoard(g, "WONDERWHELM CORPORATE", 14, 1.6, 0, 15.6, hz + 7.6, 0, {
          bg: "#f27aa8",
          fg: "#ffffff",
        });
        signBoard(
          g,
          "WHERE THE MAGIC IS MONETIZED",
          8,
          0.6,
          0,
          3.4,
          hz + 7.75,
          0,
          {
            bg: "#ffffff",
            fg: "#d0357a",
          },
        );
        // the flamingo: on one leg, on a plinth, by the drive
        const fx = W / 2 - 7;
        const fz = D / 2 - 7;
        box(g, M.white, 3, 1.2, 3, fx, 0, fz);
        cyl(g, M.pink, 0.12, 0.12, 4, fx, 1.2, fz, 8);
        const body = mesh(new THREE.SphereGeometry(1.4, 16, 12), M.pink, g);
        body.scale.set(1.5, 1, 1);
        body.position.set(fx, 6, fz);
        const neck = mesh(
          new THREE.TorusGeometry(1.1, 0.25, 8, 16, Math.PI * 1.2),
          M.pink,
          g,
        );
        neck.position.set(fx + 1.4, 7.3, fz);
        const head = mesh(new THREE.SphereGeometry(0.5, 12, 10), M.pink, g);
        head.position.set(fx + 2.4, 8.4, fz);
        break;
      }
      case "droptower": {
        // the Gravity Grinder: a tall mast, a ring of seats that rises and
        // drops, a ticket booth, the queue's switchback rails, the wait
        const steel = new THREE.MeshStandardMaterial({
          color: 0x6a7480,
          roughness: 0.4,
          metalness: 0.7,
        });
        mats.push(steel);
        box(g, M.concrete, W, 0.12, D);
        cyl(g, steel, 1.4, 1.8, 62, 0, 0, -4, 12);
        cyl(g, M.yellow, 2.2, 2.2, 1.2, 0, 62, -4, 12);
        const ring = new THREE.Group();
        g.add(ring);
        cyl(ring, M.coral, 3.4, 3.4, 1.4, 0, 0, 0, 20);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          box(
            ring,
            M.dark,
            0.7,
            1.0,
            0.5,
            Math.cos(a) * 3.6,
            -0.6,
            Math.sin(a) * 3.6,
          );
        }
        ring.position.set(0, 2, -4);
        animated.push((c) => {
          // up slowly, a pause, then the drop
          const t = c % 14;
          const y =
            t < 8
              ? 2 + (t / 8) * 55
              : t < 10
                ? 57
                : Math.max(2, 57 - (t - 10) ** 2 * 24);
          ring.position.y = y;
        });
        box(g, M.white, 3, 2.6, 2.4, -9, 0, D / 2 - 3);
        signBoard(g, "THE GRAVITY GRINDER", 10, 1.4, 0, 4.2, D / 2 - 1.2, 0, {
          bg: "#1b1030",
          fg: "#7bd389",
        });
        signBoard(g, "WAIT TIME: 5 MIN", 3.2, 0.6, -9, 3.0, D / 2 - 1.75, 0, {
          bg: "#000000",
          fg: "#ffb020",
        });
        // the switchbacks of the queue
        for (let r = 0; r < 4; r++) {
          const z = D / 2 - 6 - r * 2;
          box(g, M.steel, 12, 0.06, 0.06, 2, 0.9, z);
          for (let k = 0; k <= 4; k++)
            cyl(g, M.steel, 0.05, 0.05, 0.95, -4 + k * 3, 0, z, 6);
        }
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
        // Wonderwhelm's front gate: two striped towers with flamingo-pink
        // domes, a sweeping arch between them with the park's name, ticket
        // booths with awnings, turnstiles and flag poles
        const T = W / 2 - 3;
        for (const sx of [-1, 1]) {
          const x = sx * T;
          cyl(g, M.white, 2.6, 3.0, 14, x, 0, 0, 20);
          for (let k = 0; k < 4; k++)
            cyl(g, M.pink, 2.65, 2.65, 0.8, x, 2.5 + k * 3, 0, 20);
          cyl(g, M.teal, 3.1, 2.7, 1.2, x, 14, 0, 20);
          const dome = mesh(
            new THREE.SphereGeometry(
              2.9,
              20,
              12,
              0,
              Math.PI * 2,
              0,
              Math.PI / 2,
            ),
            M.pink,
            g,
          );
          dome.position.set(x, 15.2, 0);
          dome.scale.set(1, 1.5, 1);
          const tip = cyl(g, M.yellow, 0.05, 0.4, 2.6, x, 19.4, 0, 8);
          tip.castShadow = false;
          // a pennant on top
          const flag = mesh(new THREE.PlaneGeometry(1.6, 0.9), M.coral, g);
          flag.position.set(x + 0.8, 21.4, 0);
          flag.castShadow = false;
          animated.push((c) => (flag.rotation.y = Math.sin(c * 2 + x) * 0.4));
        }
        // the arch: a curved beam between the towers, the sign on it
        const archCurve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-T + 2, 11.5, 0),
          new THREE.Vector3(0, 19, 0),
          new THREE.Vector3(T - 2, 11.5, 0),
        );
        const arch = mesh(
          new THREE.TubeGeometry(archCurve, 32, 0.9, 10),
          M.pink,
          g,
        );
        arch.castShadow = shadows;
        const arch2 = mesh(
          new THREE.TubeGeometry(archCurve, 32, 0.35, 8),
          M.yellow,
          g,
        );
        arch2.position.y = -1.3;
        signBoard(g, "WONDERWHELM", W - 14, 3.0, 0, 13.2, 0.95, 0, {
          bg: "#f27aa8",
          fg: "#ffffff",
        });
        signBoard(g, "WONDERWHELM", W - 14, 3.0, 0, 13.2, -0.95, Math.PI, {
          bg: "#f27aa8",
          fg: "#ffffff",
        });
        // ticket booths with striped awnings, turnstiles between
        for (const sx of [-1, 1]) {
          const x = sx * (T - 6);
          box(g, M.white, 4, 3, 3, x, 0, 4);
          box(g, M.glass, 3.2, 1.2, 0.1, x, 1.2, 5.55);
          for (let k = 0; k < 5; k++) {
            const aw = box(
              g,
              k % 2 ? M.white : M.coral,
              0.9,
              0.08,
              1.6,
              x - 1.8 + k * 0.9,
              3.0,
              6.0,
            );
            aw.rotation.x = 0.35;
          }
        }
        for (let k = -3; k <= 3; k++) {
          cyl(g, M.steel, 0.35, 0.35, 1.0, k * 1.8, 0, 2.5, 10);
          box(g, M.steel, 0.1, 0.1, 0.9, k * 1.8 + 0.5, 0.85, 2.5);
        }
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
        // the show building behind the track, on the park's outer side:
        // beige, windowless, with the cast members' door into the tunnels
        const beige = new THREE.MeshStandardMaterial({
          color: 0xd9ccb0,
          roughness: 0.95,
        });
        mats.push(beige);
        const bz = D / 2 + 14;
        box(g, beige, 34, 9, 12, 0, 0, bz);
        box(g, M.concrete, 35, 0.4, 13, 0, 9, bz);
        const dz = bz + 6.02;
        box(g, M.dark, 1.5, 2.5, 0.1, 0, 0, dz);
        box(g, M.steel, 0.12, 0.12, 0.1, 0.5, 1.2, dz + 0.06);
        signBoard(g, "CAST MEMBERS ONLY", 3.6, 0.55, 0, 2.95, dz + 0.02, 0, {
          bg: "#ffffff",
          fg: "#b0352a",
        });
        signBoard(g, "THE UNDERWHELM", 6, 0.9, 0, 4.2, dz + 0.02, 0, {
          bg: "#3fb8b0",
          fg: "#ffffff",
        });
        signBoard(
          g,
          "SMILE! YOU'RE ON STAGE IN 50 FT",
          4.6,
          0.5,
          8,
          2.2,
          dz + 0.02,
          0,
          { bg: "#f27aa8", fg: "#ffffff" },
        );
        // dumpsters, pallets, a lamp over the door
        for (const x of [-11, -7.6])
          box(g, M.teal, 3, 1.5, 1.8, x, 0, dz + 1.1);
        for (let k = 0; k < 4; k++)
          box(g, M.wood, 1.2, 0.14, 1.2, 12, k * 0.15, dz + 1.2);
        box(g, M.dark, 0.6, 0.12, 0.4, 0, 3.4, dz + 0.2);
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
        // the toll plaza at the entrance: four islands with booths, three
        // lanes, a canopy with the prices on it
        const tz = D / 2 - 3;
        for (const x of [-9, -3, 3, 9]) {
          box(g, M.concrete, 1.4, 0.2, 5, x, 0, tz);
          box(g, M.white, 1.2, 2.3, 1.8, x, 0.2, tz - 0.6);
          box(g, M.glass, 1.24, 0.9, 1.2, x, 1.25, tz - 0.6);
          cyl(g, M.yellow, 0.12, 0.12, 1, x, 0.2, tz + 2.2, 8);
        }
        box(g, M.pink, 22, 0.5, 5.6, 0, 4.6, tz);
        for (const x of [-9, 9])
          cyl(g, M.white, 0.2, 0.2, 4.4, x, 0.2, tz + 2, 8);
        signBoard(
          g,
          "PARKING $35 · PREFERRED $60 · PREFERRED PLUS $95",
          20,
          0.9,
          0,
          5.35,
          tz + 2.82,
          0,
          { bg: "#ffffff", fg: "#d0357a" },
        );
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

  mergeStatic();

  /**
   * Fewer draw calls: within each landmark, every piece that never moves is
   * merged with the others of its material into one mesh. What moves is
   * found by running the animations at two times and seeing which pieces'
   * places changed (colour changes don't count: the material is shared).
   */
  function mergeStatic(): void {
    // which objects move relative to their parent
    const local = new Map<THREE.Object3D, THREE.Matrix4>();
    const snap = () =>
      root.traverse((o) => {
        o.updateMatrix();
        local.set(o, o.matrix.clone());
      });
    for (const f of animated) f(3.1, 0.016);
    snap();
    const moves = new Set<THREE.Object3D>();
    for (const f of animated) f(41.7, 0.016);
    root.traverse((o) => {
      o.updateMatrix();
      const m = local.get(o);
      if (m && !o.matrix.equals(m)) moves.add(o);
    });
    root.updateMatrixWorld(true);
    for (const g of root.children) {
      // each piece joins the others of its material under its nearest
      // moving ancestor (or the landmark itself)
      const groups = new Map<
        string,
        {
          anchor: THREE.Object3D;
          mat: THREE.Material;
          cast: boolean;
          meshes: THREE.Mesh[];
        }
      >();
      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh)
          return;
        if (moves.has(o) || Array.isArray(o.material)) return;
        let anchor: THREE.Object3D = o.parent!;
        while (anchor !== g && !moves.has(anchor)) anchor = anchor.parent!;
        const key = `${anchor.uuid}:${o.material.uuid}:${o.castShadow ? 1 : 0}`;
        let e = groups.get(key);
        if (!e)
          groups.set(
            key,
            (e = { anchor, mat: o.material, cast: o.castShadow, meshes: [] }),
          );
        e.meshes.push(o);
      });
      for (const e of groups.values()) {
        if (e.meshes.length < 2) continue;
        // the attributes every piece has (uv only if all do)
        const names = ["position", "normal", "uv", "aStyle", "aSize"].filter(
          (n) => e.meshes.every((m) => !!m.geometry.getAttribute(n)),
        );
        if (!names.includes("position") || !names.includes("normal")) continue;
        const inv = new THREE.Matrix4().copy(e.anchor.matrixWorld).invert();
        const parts = e.meshes.map((m) => {
          const src = m.geometry.index
            ? m.geometry.toNonIndexed()
            : m.geometry.clone();
          for (const n of Object.keys(src.attributes))
            if (!names.includes(n)) src.deleteAttribute(n);
          src.applyMatrix4(
            new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld),
          );
          return src;
        });
        const merged = mergeGeometries(parts, false);
        for (const p of parts) p.dispose();
        if (!merged) continue;
        geos.push(merged);
        const one = new THREE.Mesh(merged, e.mat);
        one.castShadow = e.cast;
        one.receiveShadow = shadows;
        e.anchor.add(one);
        for (const m of e.meshes) m.removeFromParent();
      }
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
