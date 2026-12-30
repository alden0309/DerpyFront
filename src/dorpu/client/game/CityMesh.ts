// DTD: the city's 3D meshes, built once from the map: the ground (a baked
// map with grass detail), roads (lane lines by road type), sidewalks, I-4 on
// its viaduct, the lakes, buildings (instanced boxes with windows drawn by a
// shader), trees and street lamps. Everything is cut into 400 m tiles so
// three.js only draws the tiles in view, and far tiles drop their trees.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash, rng } from "../../engine/Rng";
import type { Edge, World } from "../../engine/World";
import {
  LOT_STYLES,
  ROAD_SPEC,
  SIDEWALK,
  type RoadKind,
  type WorldData,
} from "../../engine/WorldData";
import {
  buildingMaterial,
  groundMaterial,
  lampMaterial,
  roadMaterial,
  roofMaterial,
  waterMaterial,
} from "./Env";
import {
  paintMaterial,
  propMaterial,
  signalLampMaterial,
  streetKit,
  wireMaterial,
} from "./Props";
import { SIGN_COLS, SIGN_COUNT, signMaterial } from "./Storefronts";
import { canvasTexture, speckle } from "./Three";
import { CROWN_GREENS, OAK, PINE, ROYAL, SABAL, treeShapes } from "./Trees";

export const TILE = 400;

class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  vert(
    x: number,
    h: number,
    y: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
  ): number {
    this.pos.push(x, h, -y);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  build(): THREE.BufferGeometry | null {
    if (this.idx.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

interface Tile {
  key: string;
  cx: number;
  cy: number;
  roads: Map<string, Geo>;
  walls: Geo;
  lots: number[];
  trees: { x: number; y: number; kind: number; s: number }[];
  lamps: { x: number; y: number; a: number }[];
  group: THREE.Group;
  detail: THREE.Group;
  /** Its trees' meshes, to swap between the near and far shapes. */
  treeMeshes: {
    kind: number;
    trunk: THREE.InstancedMesh;
    crown: THREE.InstancedMesh;
  }[];
  near: boolean;
}

const STYLE_COLORS: Record<string, number[]> = {
  tower: [0x8aa2b8, 0x9fb3c4, 0x6f8ba3, 0xb7c4cf, 0x7d9bb0],
  office: [0xd9d2c3, 0xc2b8a3, 0xa9b0b5, 0xe3ddd0, 0xcfc6b4],
  shop: [0xf2d7b6, 0xf6c6a8, 0xa8d8d0, 0xf5e6a8, 0xe8b4b8, 0xf4efe6],
  house: [0xf7f0e1, 0xf1d9b5, 0xcfe3d6, 0xf6d3c3, 0xdfe7ef, 0xf3e3a9],
  hotel: [0xf3b7a2, 0x9fd8cf, 0xf6e2b3, 0xf6f1ea, 0xe7a7b8, 0xb8d4f0],
  motel: [0xf6c36e, 0x7ec8c0, 0xf28c74, 0xeeeeee],
  box: [0xd8d3c8, 0xbdb6a7, 0xe6dfd1],
  brick: [0x9b5a44, 0xa8674e, 0x8a4d3b, 0xb57a5a],
  garage: [0xc9c5bd, 0xbab6ae, 0xd4d0c8],
};
/** A style the client makes from some big plain blocks: the window shader's index for it. */
const GARAGE = 8;
const AWNING_COLORS = [
  0x1f8a83, 0xe2547a, 0xf2c14e, 0x2b4f9e, 0xf28c74, 0x2f8f5a, 0x7a3b8f,
];
const ROOF_COLORS = [0xb5543a, 0x6b6e72, 0x7a5a45, 0x9c6b4e, 0x5d6a74];

export interface City {
  root: THREE.Group;
  /** Show near tiles' details (trees, lamps), hide far ones. */
  update(camX: number, camY: number): void;
  /** The baked ground map (for the minimap). */
  groundCanvas: HTMLCanvasElement;
  groundBounds: { minX: number; minY: number; maxX: number; maxY: number };
  dispose(): void;
}

export function buildCity(
  world: World,
  opts: { shadows: boolean; propReach?: number },
): City {
  const data = world.data;
  const root = new THREE.Group();
  root.name = "city";
  const tiles = new Map<string, Tile>();
  const tileOf = (x: number, y: number): Tile => {
    const gx = Math.floor(x / TILE);
    const gy = Math.floor(y / TILE);
    const key = `${gx},${gy}`;
    let t = tiles.get(key);
    if (!t) {
      t = {
        key,
        cx: (gx + 0.5) * TILE,
        cy: (gy + 0.5) * TILE,
        roads: new Map(),
        walls: new Geo(),
        lots: [],
        trees: [],
        lamps: [],
        group: new THREE.Group(),
        detail: new THREE.Group(),
        treeMeshes: [],
        near: false,
      };
      t.group.add(t.detail);
      tiles.set(key, t);
    }
    return t;
  };
  const geoOf = (t: Tile, k: string) => {
    let g = t.roads.get(k);
    if (!g) t.roads.set(k, (g = new Geo()));
    return g;
  };

  // ---------------------------------------------------------- roads
  const pillarSpots: {
    x: number;
    y: number;
    h: number;
    a: number;
    w: number;
  }[] = [];
  for (const e of world.edges) {
    const n = e.pts.length / 2;
    const mid = Math.floor(n / 2);
    const t = tileOf(e.pts[mid * 2], e.pts[mid * 2 + 1]);
    const hs = new Float64Array(n);
    for (let i = 0; i < n; i++) hs[i] = world.heightOn(e, e.cum[i]);
    const half = e.half;
    const base = e.raised ? 0 : 0.08;
    ribbon(geoOf(t, e.kind), e, hs, -half, half, base, 0, 1, true);
    if (!e.raised && e.kind !== "path") {
      ribbon(
        geoOf(t, "walk"),
        e,
        hs,
        -half - SIDEWALK,
        -half + 0.2,
        0.05,
        0,
        1,
        true,
      );
      ribbon(
        geoOf(t, "walk"),
        e,
        hs,
        half - 0.2,
        half + SIDEWALK,
        0.05,
        0,
        1,
        true,
      );
    }
    if (e.raised) viaduct(t, e, hs);
    if (!e.raised && (e.kind === "art" || e.kind === "st") && e.len > 30) {
      for (let s = 15; s < e.len - 10; s += 38) {
        const side = Math.floor(s / 38) % 2 === 0 ? 1 : -1;
        const p = world.pointOn(e, s, side * (half + 1.0));
        tileOf(p.x, p.y).lamps.push({
          x: p.x,
          y: p.y,
          a: p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        });
      }
      // palms down the avenues, both sides, between the lamps
      if (e.kind === "art") {
        const r = rng(hash(e.id, 0x9a1));
        for (let s = 34; s < e.len - 10; s += 19) {
          for (const side of [-1, 1]) {
            if (r() < 0.25) continue;
            const p = world.pointOn(
              e,
              s + (r() - 0.5) * 4,
              side * (half + SIDEWALK - 0.7),
            );
            if (world.solidAt(p.x, p.y, 1)) continue;
            tileOf(p.x, p.y).trees.push({
              x: p.x,
              y: p.y,
              kind: ROYAL,
              s: 0.95 + r() * 0.35,
            });
          }
        }
      }
    }
  }
  // junctions: a plain asphalt disc over the lane lines
  for (let i = 0; i < world.nodes.length; i++) {
    const N = world.nodes[i];
    if (N.edges.length < 2) continue;
    let r = 0;
    for (const id of N.edges) r = Math.max(r, world.edges[id].half);
    const t = tileOf(N.x, N.y);
    const g = geoOf(t, "junction");
    const segs = 16;
    const h = N.h + (N.h > 0.5 ? 0.02 : 0.095);
    const c = g.vert(N.x, h, N.y, 0, 1, 0, N.x / 12, N.y / 12);
    const ring: number[] = [];
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const x = N.x + Math.cos(a) * r;
      const y = N.y + Math.sin(a) * r;
      ring.push(g.vert(x, h, y, 0, 1, 0, x / 12, y / 12));
    }
    for (let k = 0; k < segs; k++) g.tri(c, ring[k], ring[(k + 1) % segs]);
  }

  function ribbon(
    g: Geo,
    e: Edge,
    hs: Float64Array,
    lo: number,
    hi: number,
    lift: number,
    u0: number,
    u1: number,
    up: boolean,
  ) {
    const n = e.pts.length / 2;
    let prevL = -1;
    let prevR = -1;
    for (let i = 0; i < n; i++) {
      const x = e.pts[i * 2];
      const y = e.pts[i * 2 + 1];
      // direction in and out
      const ia = Math.max(0, i - 1);
      const ib = Math.min(n - 1, i + 1);
      let dx1 = x - e.pts[ia * 2];
      let dy1 = y - e.pts[ia * 2 + 1];
      let dx2 = e.pts[ib * 2] - x;
      let dy2 = e.pts[ib * 2 + 1] - y;
      const l1 = Math.hypot(dx1, dy1) || 1;
      const l2 = Math.hypot(dx2, dy2) || 1;
      dx1 /= l1;
      dy1 /= l1;
      dx2 /= l2;
      dy2 /= l2;
      if (i === 0) {
        dx1 = dx2;
        dy1 = dy2;
      }
      if (i === n - 1) {
        dx2 = dx1;
        dy2 = dy1;
      }
      let tx = dx1 + dx2;
      let ty = dy1 + dy2;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      // right of travel, and the miter
      const rx = ty;
      const ry = -tx;
      const miter = Math.min(2.5, 1 / Math.max(0.4, tx * dx1 + ty * dy1));
      const h = hs[i] + lift;
      const v = e.cum[i] / 12;
      const L = g.vert(
        x + rx * lo * miter,
        h,
        y + ry * lo * miter,
        0,
        up ? 1 : -1,
        0,
        u0,
        v,
      );
      const R = g.vert(
        x + rx * hi * miter,
        h,
        y + ry * hi * miter,
        0,
        up ? 1 : -1,
        0,
        u1,
        v,
      );
      if (prevL >= 0) {
        if (up) {
          g.tri(prevL, prevR, R);
          g.tri(prevL, R, L);
        } else {
          g.tri(prevL, R, prevR);
          g.tri(prevL, L, R);
        }
      }
      prevL = L;
      prevR = R;
    }
  }

  /**
   * A vertical strip along the edge at lateral offset `lat`, from h+a to
   * h+b, left open for `skip0` metres at the start and `skip1` at the end
   * (where a ramp joins the highway).
   */
  function wall(
    g: Geo,
    e: Edge,
    hs: Float64Array,
    lat: number,
    a: number,
    b: number,
    skip0 = 0,
    skip1 = 0,
  ) {
    const n = e.pts.length / 2;
    let p0 = -1;
    let p1 = -1;
    for (let i = 0; i < n; i++) {
      if (e.cum[i] < skip0 || e.cum[i] > e.len - skip1) {
        p0 = p1 = -1;
        continue;
      }
      const x = e.pts[i * 2];
      const y = e.pts[i * 2 + 1];
      const ia = Math.max(0, i - 1);
      const ib = Math.min(n - 1, i + 1);
      let tx = e.pts[ib * 2] - e.pts[ia * 2];
      let ty = e.pts[ib * 2 + 1] - e.pts[ia * 2 + 1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const rx = ty;
      const ry = -tx;
      const side = Math.sign(lat) || 1;
      const nx = rx * side;
      const ny = ry * side;
      const v = e.cum[i] / 4;
      const lo = g.vert(
        x + rx * lat,
        hs[i] + a,
        y + ry * lat,
        nx,
        0,
        -ny,
        0,
        v,
      );
      const hi = g.vert(
        x + rx * lat,
        hs[i] + b,
        y + ry * lat,
        nx,
        0,
        -ny,
        1,
        v,
      );
      if (p0 >= 0) {
        g.tri(p0, lo, hi);
        g.tri(p0, hi, p1);
      }
      p0 = lo;
      p1 = hi;
    }
  }

  function viaduct(t: Tile, e: Edge, hs: Float64Array) {
    const g = t.walls;
    const half = e.half;
    ribbon(
      g,
      e,
      hs.map((h) => h - 1.1),
      -half - 0.3,
      half + 0.3,
      0,
      0,
      1,
      false,
    );
    // barriers open where another raised road joins (a ramp onto I-4)
    const joins = (n: number) =>
      world.nodes[n].edges.filter((id) => id !== e.id && world.edges[id].raised)
        .length > 0;
    const open = (n: number) => (joins(n) ? (e.kind === "ramp" ? 45 : 28) : 0);
    const s0 = open(e.a);
    const s1 = open(e.b);
    wall(g, e, hs, -half - 0.3, -1.1, 0.0);
    wall(g, e, hs, half + 0.3, -1.1, 0.0);
    wall(g, e, hs, -half + 0.1, 0, 0.95, s0, s1);
    wall(g, e, hs, half - 0.1, 0, 0.95, s0, s1);
    if (e.kind === "hwy") {
      wall(g, e, hs, -0.3, 0, 0.85);
      wall(g, e, hs, 0.3, 0, 0.85);
    }
    for (let s = 12; s < e.len - 6; s += 34) {
      const p = world.pointOn(e, s, 0);
      if (p.h < 2.5) continue;
      pillarSpots.push({
        x: p.x,
        y: p.y,
        h: p.h - 1.1,
        a: p.heading,
        w: e.kind === "hwy" ? half * 1.2 : half * 0.8,
      });
    }
  }

  // ---------------------------------------------------------- lots, trees
  const L = data.lots;
  for (let i = 0; i < L.length; i += 7) tileOf(L[i], L[i + 1]).lots.push(i);
  const wheel = data.pois.find((p) => p.kind === "wheel");
  const park = data.districts.find((d) => d.id === "wonderwhelm");
  for (let i = 0; i < data.trees.length; i += 2) {
    const x = data.trees[i];
    const y = data.trees[i + 1];
    const r = rng(hash(i, 0x77ee));
    const nearDrive = wheel
      ? Math.hypot(x - wheel.x, y - wheel.y) < 1400
      : false;
    const inPark = park ? Math.hypot(x - park.x, y - park.y) < 700 : false;
    const palmOdds = nearDrive || inPark ? 0.7 : 0.3;
    const palm = r() < palmOdds;
    tileOf(x, y).trees.push({
      x,
      y,
      kind: palm ? (r() < 0.5 ? ROYAL : SABAL) : OAK,
      s: palm ? 0.8 + r() * 0.45 : 0.75 + r() * 0.6,
    });
  }
  // a wall of pines just outside the city's edge
  {
    const p = world.edge;
    const n = p.length / 2;
    const r = rng(0x9e7);
    // which side is outside: the edge runs counter-clockwise or not
    let area = 0;
    for (let i = 0, j = n - 1; i < n; j = i++)
      area += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
    const out = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const bx = p[((i + 1) % n) * 2];
      const by = p[((i + 1) % n) * 2 + 1];
      const len = Math.hypot(bx - ax, by - ay);
      const tx = (bx - ax) / len;
      const ty = (by - ay) / len;
      const nx = ty * out;
      const ny = -tx * out;
      for (let s = 0; s < len; s += 7) {
        for (const d of [6, 16, 27, 40, 56]) {
          const j = (r() - 0.5) * 6;
          const x = ax + tx * (s + j) + nx * (d + r() * 5);
          const y = ay + ty * (s + j) + ny * (d + r() * 5);
          tileOf(x, y).trees.push({ x, y, kind: PINE, s: 0.9 + r() * 0.7 });
        }
      }
    }
  }

  // ---------------------------------------------------------- materials
  const roadTex = makeRoadTextures();
  const roadMats: Record<string, THREE.Material> = {};
  for (const k of ["hwy", "ramp", "art", "st", "path", "junction"])
    roadMats[k] = roadMaterial(roadTex[k]);
  const walkMat = roadMaterial(roadTex.walk);
  (walkMat as THREE.MeshStandardMaterial).polygonOffsetFactor = -1;
  (walkMat as THREE.MeshStandardMaterial).polygonOffsetUnits = -1;
  roadMats.walk = walkMat;
  const concrete = new THREE.MeshStandardMaterial({
    color: 0xb9b4aa,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const bMat = buildingMaterial();
  const roofMat = roofMaterial();
  const trunkMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });
  const trees = treeShapes();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x55595e,
    roughness: 0.6,
    metalness: 0.4,
  });
  const lampMat = lampMaterial();
  // the street furniture and paint (Props.ts)
  const propMat = propMaterial();
  const paintMat = paintMaterial();
  const wireMat = wireMaterial();
  const signalMat = signalLampMaterial();
  const kit = streetKit(world, (x, y) => tileOf(x, y).key, {
    props: propMat,
    lamps: signalMat,
  });
  kit.props.castShadow = opts.shadows;
  kit.props.receiveShadow = opts.shadows;
  root.add(kit.props);
  if (kit.lamps) root.add(kit.lamps);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const roofGeo = prismGeometry();
  const hipGeo = hipGeometry();
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 7.5, 6).translate(
    0,
    3.75,
    0,
  );
  const armGeo = new THREE.BoxGeometry(2.2, 0.1, 0.1).translate(1.1, 7.4, 0);
  const headGeo = new THREE.BoxGeometry(1.0, 0.2, 0.5).translate(2.1, 7.28, 0);
  const shared = [
    boxGeo,
    roofGeo,
    hipGeo,
    ...trees.flatMap((k) => [
      k.near.trunk,
      k.near.crown,
      k.far.trunk,
      k.far.crown,
    ]),
    poleGeo,
    armGeo,
    headGeo,
  ];

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  /** Marks what can be merged across tiles (by kind). */
  const tag = <T extends THREE.Object3D>(o: T, kind: string): T => {
    o.userData.merge = kind;
    return o;
  };
  const finish = (mesh: THREE.InstancedMesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = opts.shadows;
    mesh.receiveShadow = opts.shadows;
    return mesh;
  };

  // flat roofs: a cornice and some rooftop kit; shops: an awning and a sign
  const trimMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const awningMat = new THREE.MeshStandardMaterial({
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const signMat = signMaterial();
  const off = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const tiltQ = new THREE.Quaternion();
  const place = (
    i: number,
    ox: number,
    oy: number,
    oz: number,
    sx: number,
    sy: number,
    sz: number,
    tilt = 0,
  ) => {
    q.setFromAxisAngle(yAxis, L[i + 4] / 1000);
    off.set(ox, oy, oz).applyQuaternion(q);
    pos.set(L[i] + off.x, off.y, -L[i + 1] + off.z);
    if (tilt) q.multiply(tiltQ.setFromAxisAngle(xAxis, tilt));
    scl.set(sx, sy, sz);
    return m4.compose(pos, q, scl);
  };
  function addRoofsAndFronts(
    t: Tile,
    flat: { i: number; s: string; c: THREE.Color }[],
  ): void {
    const units: [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ][] = [];
    const cornice = new THREE.InstancedMesh(boxGeo, trimMat, flat.length);
    const shops = flat.filter((f) => f.s === "shop" && L[f.i + 2] >= 7);
    flat.forEach(({ i, s, c }, k) => {
      const w = L[i + 2];
      const d = L[i + 3];
      const h = Math.max(3, L[i + 5]);
      const r = rng(hash(i, 0xac));
      cornice.setMatrixAt(k, place(i, 0, h - 0.25, 0, w + 0.45, 0.6, d + 0.45));
      cornice.setColorAt(
        k,
        col.copy(c).multiplyScalar(s === "garage" ? 0.85 : 0.78),
      );
      if (s === "garage") return;
      if (s === "tower") {
        // a plant room on top: a smaller block, sometimes a second step
        units.push([i, 0, h, 0, w * 0.45, 3.2, d * 0.45, 0xb9c2ca]);
        if (r() < 0.5)
          units.push([i, 0, h + 3.2, 0, w * 0.22, 2.2, d * 0.22, 0xb9c2ca]);
        return;
      }
      const n = w * d > 300 ? 3 : w * d > 120 ? 2 : 1;
      for (let a = 0; a < n; a++) {
        const ox = (r() - 0.5) * Math.max(0, w - 4);
        const oz = (r() - 0.5) * Math.max(0, d - 4);
        units.push([i, ox, h, oz, 1.8, 1.1, 1.4, 0xcfd3d6]);
      }
    });
    t.group.add(tag(finish(cornice), "cornice"));
    if (units.length) {
      const kit = new THREE.InstancedMesh(boxGeo, trimMat, units.length);
      units.forEach(([i, ox, oy, oz, sx, sy, sz, c], k) => {
        kit.setMatrixAt(k, place(i, ox, oy, oz, sx, sy, sz));
        kit.setColorAt(k, col.set(c));
      });
      t.detail.add(tag(finish(kit), "kit"));
    }
    if (!shops.length) return;
    const awnings = new THREE.InstancedMesh(boxGeo, awningMat, shops.length);
    const signs = new THREE.InstancedMesh(boxGeo, signMat, shops.length);
    const cells = new Float32Array(shops.length * 2);
    shops.forEach(({ i }, k) => {
      const w = L[i + 2];
      const d = L[i + 3];
      const h = Math.max(3, L[i + 5]);
      const r = rng(hash(i, 0x5165));
      // the front: the side nearer the street (local +z is the -normal side)
      const a = L[i + 4] / 1000;
      const near = world.nearestRoad(L[i], L[i + 1], 60);
      let front = 1;
      if (near) {
        const e = world.edges[near.e];
        const p = world.pointOn(e, near.along, 0);
        front =
          (p.x - L[i]) * Math.sin(a) - (p.y - L[i + 1]) * Math.cos(a) >= 0
            ? 1
            : -1;
      }
      const ay = Math.min(3.2, h - 0.9);
      // a canopy sloping down to the street
      awnings.setMatrixAt(
        k,
        place(
          i,
          0,
          ay - 0.35,
          front * (d / 2 + 0.85),
          w * 0.92,
          0.1,
          1.8,
          front * 0.38,
        ),
      );
      awnings.setColorAt(
        k,
        col.set(AWNING_COLORS[Math.floor(r() * AWNING_COLORS.length)]),
      );
      const sw = Math.min(w * 0.75, 8.5);
      const sy = Math.min(ay + 0.35, h - 1.2);
      // a box whose front face is the sign: turned so that face looks out
      const m = place(i, 0, sy, front * (d / 2 + 0.12), sw, 1.05, 0.2);
      if (front < 0) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
      signs.setMatrixAt(k, m);
      const cell = Math.floor(r() * SIGN_COUNT);
      cells[k * 2] = cell % SIGN_COLS;
      cells[k * 2 + 1] = Math.floor(cell / SIGN_COLS);
    });
    signs.geometry = boxGeo.clone();
    signs.geometry.setAttribute(
      "aCell",
      new THREE.InstancedBufferAttribute(cells, 2),
    );
    t.detail.add(tag(finish(awnings), "awnings"), tag(finish(signs), "signs"));
    signs.castShadow = false;
  }

  for (const t of tiles.values()) {
    const tk = kit.tiles.get(t.key);
    if (tk?.kerbs) {
      const m = new THREE.Mesh(tk.kerbs, propMat);
      m.receiveShadow = opts.shadows;
      t.group.add(tag(m, "kerbs"));
    }
    if (tk?.paint) {
      const m = new THREE.Mesh(tk.paint, paintMat);
      m.receiveShadow = opts.shadows;
      m.renderOrder = 3;
      t.group.add(tag(m, "paint"));
    }
    if (tk?.wires)
      t.detail.add(tag(new THREE.LineSegments(tk.wires, wireMat), "wires"));
    for (const [k, g] of t.roads) {
      const geo = g.build();
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, roadMats[k] ?? roadMats.st);
      mesh.receiveShadow = opts.shadows;
      mesh.renderOrder = k === "junction" ? 2 : k === "walk" ? 0 : 1;
      t.group.add(tag(mesh, `road:${k}`));
    }
    const wg = t.walls.build();
    if (wg) {
      const mesh = new THREE.Mesh(wg, concrete);
      mesh.castShadow = opts.shadows;
      mesh.receiveShadow = opts.shadows;
      t.group.add(tag(mesh, "walls"));
    }
    // buildings
    if (t.lots.length) {
      const mesh = new THREE.InstancedMesh(boxGeo.clone(), bMat, t.lots.length);
      const style = new Float32Array(t.lots.length);
      const houses: number[] = [];
      const flat: { i: number; s: string; c: THREE.Color }[] = [];
      t.lots.forEach((i, k) => {
        let s: string = LOT_STYLES[L[i + 6]];
        let st = L[i + 6];
        const r = rng(hash(i, 0xb1d));
        const h = Math.max(3, L[i + 5]);
        // tall plain blocks: mostly parking garages, the rest get windows
        // (only the low warehouses stay blank); some big offices are garages
        const roll = rng(hash(i, 0x9a7))();
        if (s === "box" && h >= 9) {
          if (roll < 0.6) {
            s = "garage";
            st = GARAGE;
          } else {
            s = "office";
            st = LOT_STYLES.indexOf("office");
          }
        } else if (
          s === "office" &&
          h >= 9 &&
          L[i + 2] * L[i + 3] >= 600 &&
          roll < 0.25
        ) {
          s = "garage";
          st = GARAGE;
        }
        pos.set(L[i], 0, -L[i + 1]);
        q.setFromAxisAngle(yAxis, L[i + 4] / 1000);
        scl.set(L[i + 2], h, L[i + 3]);
        m4.compose(pos, q, scl);
        mesh.setMatrixAt(k, m4);
        const pal = STYLE_COLORS[s];
        col
          .set(pal[Math.floor(r() * pal.length)])
          .multiplyScalar(0.92 + r() * 0.12);
        mesh.setColorAt(k, col);
        style[k] = st;
        if (s === "house" || s === "motel") houses.push(i);
        else flat.push({ i, s, c: col.clone() });
      });
      mesh.geometry.setAttribute(
        "aStyle",
        new THREE.InstancedBufferAttribute(style, 1),
      );
      t.group.add(tag(finish(mesh), "buildings"));
      // pitched roofs: hipped or gabled, half and half
      for (const [geo, hip] of [
        [roofGeo, false],
        [hipGeo, true],
      ] as const) {
        const list = houses.filter((i) => (hash(i, 0x41b) % 2 === 1) === hip);
        if (!list.length) continue;
        const roofs = new THREE.InstancedMesh(geo, roofMat, list.length);
        list.forEach((i, k) => {
          const r = rng(hash(i, 0x5007));
          pos.set(L[i], Math.max(3, L[i + 5]), -L[i + 1]);
          q.setFromAxisAngle(yAxis, L[i + 4] / 1000);
          scl.set(
            L[i + 2] * 1.08,
            Math.min(L[i + 2], L[i + 3]) * 0.35,
            L[i + 3] * 1.08,
          );
          m4.compose(pos, q, scl);
          roofs.setMatrixAt(k, m4);
          roofs.setColorAt(
            k,
            col.set(ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)]),
          );
        });
        t.group.add(tag(finish(roofs), hip ? "roofs:hip" : "roofs:gable"));
      }
      if (flat.length) addRoofsAndFronts(t, flat);
    }
    // trees (far shapes to start with; update() swaps in the near ones)
    trees.forEach((shape, kind) => {
      const cols = CROWN_GREENS[kind];
      const list = t.trees.filter((x) => x.kind === kind);
      if (!list.length) return;
      const trunk = new THREE.InstancedMesh(
        shape.far.trunk,
        trunkMat,
        list.length,
      );
      const crown = new THREE.InstancedMesh(
        shape.far.crown,
        leafMat,
        list.length,
      );
      t.treeMeshes.push({ kind, trunk, crown });
      list.forEach((tr, k) => {
        const r = rng(hash(Math.round(tr.x * 10), Math.round(tr.y * 10)));
        pos.set(tr.x, 0, -tr.y);
        q.setFromAxisAngle(yAxis, r() * Math.PI * 2);
        scl.set(tr.s, tr.s * (0.85 + r() * 0.3), tr.s);
        m4.compose(pos, q, scl);
        trunk.setMatrixAt(k, m4);
        crown.setMatrixAt(k, m4);
        crown.setColorAt(k, col.set(cols[Math.floor(r() * cols.length)]));
      });
      t.detail.add(finish(trunk), finish(crown));
    });
    // lamps
    if (t.lamps.length) {
      const pole = new THREE.InstancedMesh(poleGeo, poleMat, t.lamps.length);
      const arm = new THREE.InstancedMesh(armGeo, poleMat, t.lamps.length);
      const head = new THREE.InstancedMesh(headGeo, lampMat, t.lamps.length);
      t.lamps.forEach((l, k) => {
        pos.set(l.x, 0, -l.y);
        q.setFromAxisAngle(yAxis, l.a);
        scl.set(1, 1, 1);
        m4.compose(pos, q, scl);
        pole.setMatrixAt(k, m4);
        arm.setMatrixAt(k, m4);
        head.setMatrixAt(k, m4);
      });
      t.detail.add(
        tag(finish(pole), "lampPole"),
        tag(finish(arm), "lampArm"),
        tag(finish(head), "lampHead"),
      );
      head.castShadow = false;
    }
    root.add(t.group);
  }

  // pillars, all in one
  if (pillarSpots.length) {
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    shared.push(geo);
    const mesh = new THREE.InstancedMesh(geo, concrete, pillarSpots.length * 2);
    let k = 0;
    for (const p of pillarSpots) {
      for (const side of [-1, 1]) {
        const lat = p.w * 0.45 * side;
        const x = p.x + Math.sin(p.a) * lat;
        const y = p.y - Math.cos(p.a) * lat;
        pos.set(x, 0, -y);
        q.setFromAxisAngle(yAxis, p.a);
        scl.set(1.4, p.h, 1.4);
        m4.compose(pos, q, scl);
        mesh.setMatrixAt(k++, m4);
      }
    }
    root.add(finish(mesh));
  }

  // ---------------------------------------------------------- water
  const waterGeos: THREE.BufferGeometry[] = [];
  for (const w of data.water) {
    const shape = new THREE.Shape();
    for (let i = 0; i < w.p.length; i += 2) {
      if (i === 0) shape.moveTo(w.p[i], w.p[i + 1]);
      else shape.lineTo(w.p[i], w.p[i + 1]);
    }
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.04, 0);
    waterGeos.push(g);
  }
  const waterMat = waterMaterial();
  if (waterGeos.length) {
    const merged = mergeSimple(waterGeos);
    const waterMesh = new THREE.Mesh(merged, waterMat);
    waterMesh.receiveShadow = opts.shadows;
    waterMesh.renderOrder = 3;
    root.add(waterMesh);
  }

  // ---------------------------------------------------------- ground
  const ground = bakeGround(world);
  const groundTex = new THREE.CanvasTexture(ground.canvas);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.anisotropy = 4;
  const detail = detailTexture();
  const gb = ground.bounds;
  const plane = new THREE.PlaneGeometry(
    gb.maxX - gb.minX,
    gb.maxY - gb.minY,
    1,
    1,
  );
  plane.rotateX(-Math.PI / 2);
  plane.translate((gb.minX + gb.maxX) / 2, 0, -(gb.minY + gb.maxY) / 2);
  const groundMat = groundMaterial(groundTex, detail);
  const groundMesh = new THREE.Mesh(plane, groundMat);
  groundMesh.receiveShadow = opts.shadows;
  root.add(groundMesh);

  mergeTagged();

  /**
   * Fewer draw calls: the city was built tile by tile (so trees can be
   * swapped near and far by tile); everything else that's cheap to draw
   * whole (roads, kerbs, paint, wires, every building, roof, cornice,
   * awning, sign and street lamp) is merged across the tiles into one mesh
   * of each kind. Fog hides what's past the tiles' old reach anyway.
   */
  function mergeTagged(): void {
    const groups = new Map<string, THREE.Object3D[]>();
    root.traverse((o) => {
      const k = o.userData.merge as string | undefined;
      if (!k) return;
      let l = groups.get(k);
      if (!l) groups.set(k, (l = []));
      l.push(o);
    });
    for (const [k, list] of groups) {
      if (list.length < 2) continue;
      const first = list[0];
      let merged: THREE.Object3D | null = null;
      if (first instanceof THREE.InstancedMesh) {
        const meshes = list as THREE.InstancedMesh[];
        const total = meshes.reduce((n, m) => n + m.count, 0);
        const base = first.geometry;
        const geo = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(base.attributes)) {
          if (a instanceof THREE.InstancedBufferAttribute) {
            const arr = new Float32Array(total * a.itemSize);
            let o = 0;
            for (const m of meshes) {
              const src = m.geometry.getAttribute(name).array as Float32Array;
              arr.set(src.subarray(0, m.count * a.itemSize), o);
              o += m.count * a.itemSize;
            }
            geo.setAttribute(
              name,
              new THREE.InstancedBufferAttribute(arr, a.itemSize),
            );
          } else geo.setAttribute(name, (a as THREE.BufferAttribute).clone());
        }
        if (base.index) geo.setIndex(base.index.clone());
        const one = new THREE.InstancedMesh(geo, first.material, total);
        let o = 0;
        const colors = meshes.some((m) => m.instanceColor);
        if (colors) one.setColorAt(0, new THREE.Color(1, 1, 1));
        for (const m of meshes) {
          one.instanceMatrix.array.set(
            m.instanceMatrix.array.subarray(0, m.count * 16),
            o * 16,
          );
          if (colors) {
            const dst = one.instanceColor!.array as Float32Array;
            if (m.instanceColor)
              dst.set(
                (m.instanceColor.array as Float32Array).subarray(
                  0,
                  m.count * 3,
                ),
                o * 3,
              );
            else dst.fill(1, o * 3, (o + m.count) * 3);
          }
          o += m.count;
        }
        one.instanceMatrix.needsUpdate = true;
        if (one.instanceColor) one.instanceColor.needsUpdate = true;
        one.computeBoundingSphere();
        merged = one;
      } else if (
        first instanceof THREE.Mesh ||
        first instanceof THREE.LineSegments
      ) {
        const geo = mergeGeometries(
          (list as THREE.Mesh[]).map((m) => m.geometry),
          false,
        );
        if (!geo) continue;
        geo.computeBoundingSphere();
        merged =
          first instanceof THREE.LineSegments
            ? new THREE.LineSegments(geo, first.material)
            : new THREE.Mesh(geo, (first as THREE.Mesh).material);
      }
      if (!merged) continue;
      // the small rooftop kit and the lamps' arms and heads cast no shadow
      // (too small to see in it, and now drawn city-wide)
      merged.castShadow =
        first.castShadow && !["kit", "lampArm", "lampHead"].includes(k);
      merged.receiveShadow = first.receiveShadow;
      merged.renderOrder = first.renderOrder;
      merged.name = k;
      root.add(merged);
      for (const o of list) {
        o.removeFromParent();
        const g = (o as THREE.Mesh).geometry;
        if (!shared.includes(g)) g.dispose();
      }
    }
  }

  const tileList = [...tiles.values()];
  return {
    root,
    groundCanvas: ground.canvas,
    groundBounds: ground.bounds,
    update(camX, camY) {
      for (const t of tileList) {
        const d = Math.hypot(t.cx - camX, t.cy - camY);
        t.detail.visible = d < 900;
        t.group.visible = d < 1700;
        // trees: the detailed shapes near, the plain ones further off
        const near = d < 430;
        if (near !== t.near) {
          t.near = near;
          for (const m of t.treeMeshes) {
            const sh = near ? trees[m.kind].near : trees[m.kind].far;
            m.trunk.geometry = sh.trunk;
            m.crown.geometry = sh.crown;
          }
        }
      }
      kit.update(camX, camY, opts.propReach ?? 380);
    },
    dispose() {
      kit.dispose();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments)
          o.geometry.dispose();
      });
      for (const g of shared) g.dispose();
      for (const m of Object.values(roadMats)) m.dispose();
      for (const t of Object.values(roadTex)) t.dispose();
      for (const m of [
        concrete,
        bMat,
        roofMat,
        trunkMat,
        leafMat,
        poleMat,
        lampMat,
        waterMat,
        groundMat,
        trimMat,
        awningMat,
        signMat,
        propMat,
        paintMat,
        wireMat,
        signalMat,
      ])
        m.dispose();
      groundTex.dispose();
      detail.dispose();
    },
  };
}

function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
    off += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

/** A gable roof: a triangular prism 1 wide, 1 deep, 1 high, ridge along x. */
function prismGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const h = 1;
  const v = [
    // left slope
    -0.5,
    0,
    0.5,
    0.5,
    0,
    0.5,
    0.5,
    h,
    0,
    -0.5,
    h,
    0,
    // right slope
    0.5,
    0,
    -0.5,
    -0.5,
    0,
    -0.5,
    -0.5,
    h,
    0,
    0.5,
    h,
    0,
    // ends
    -0.5,
    0,
    -0.5,
    -0.5,
    0,
    0.5,
    -0.5,
    h,
    0,
    0.5,
    0,
    0.5,
    0.5,
    0,
    -0.5,
    0.5,
    h,
    0,
  ];
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 11, 12, 13]);
  g.computeVertexNormals();
  return g;
}

/** A hipped roof on the unit footprint: four slopes up to a short ridge. */
function hipGeometry(): THREE.BufferGeometry {
  const r = 0.28;
  const A = [-0.5, 0, 0.5];
  const B = [0.5, 0, 0.5];
  const C = [0.5, 0, -0.5];
  const D = [-0.5, 0, -0.5];
  const P = [-0.5 + r, 1, 0];
  const Q = [0.5 - r, 1, 0];
  const v = [
    ...A,
    ...B,
    ...Q,
    ...A,
    ...Q,
    ...P, // front slope
    ...C,
    ...D,
    ...P,
    ...C,
    ...P,
    ...Q, // back slope
    ...B,
    ...C,
    ...Q, // the ends
    ...D,
    ...A,
    ...P,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function makeRoadTextures(): Record<string, THREE.Texture> {
  const out: Record<string, THREE.Texture> = {};
  const lanes = (
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    k: RoadKind,
  ) => {
    const n = ROAD_SPEC[k].lanes;
    const width = ROAD_SPEC[k].width;
    const px = (m: number) => (m / width) * w;
    const mid = w / 2;
    const line = (x: number, color: string, lw: number, dash: boolean) => {
      g.fillStyle = color;
      if (dash) {
        for (let y = 0; y < h; y += h / 2) g.fillRect(x - lw / 2, y, lw, h / 4);
      } else g.fillRect(x - lw / 2, 0, lw, h);
    };
    const white = "rgba(236,236,228,0.9)";
    const yellow = "rgba(240,196,60,0.95)";
    // edge lines
    line(px(0.5), white, 3, false);
    line(w - px(0.5), white, 3, false);
    if (k === "st") line(mid, yellow, 3, true);
    if (k === "art") {
      line(mid - 3, yellow, 2.5, false);
      line(mid + 3, yellow, 2.5, false);
    }
    if (k === "hwy" || k === "art") {
      for (let i = 1; i < n; i++) {
        line(mid - px(i * 3.3), white, 2.5, true);
        line(mid + px(i * 3.3), white, 2.5, true);
      }
    }
  };
  for (const k of ["hwy", "ramp", "art", "st"] as RoadKind[]) {
    out[k] = canvasTexture(128, 256, (g) => {
      speckle(g, 128, 256, "#45474a", 22, 7);
      lanes(g, 128, 256, k);
    });
  }
  out.path = canvasTexture(64, 64, (g) => speckle(g, 64, 64, "#c9b48a", 30, 3));
  out.junction = canvasTexture(128, 128, (g) =>
    speckle(g, 128, 128, "#45474a", 22, 9),
  );
  out.walk = canvasTexture(64, 64, (g) => {
    speckle(g, 64, 64, "#b9b5ab", 18, 5);
    g.fillStyle = "rgba(90,90,90,0.35)";
    g.fillRect(0, 0, 64, 1);
  });
  return out;
}

function detailTexture(): THREE.Texture {
  const t = canvasTexture(256, 256, (g) => {
    const img = g.createImageData(256, 256);
    let s = 12345;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    // value noise, two octaves in r and g
    const grid = (n: number) => Array.from({ length: n * n }, rnd);
    const g1 = grid(16);
    const g2 = grid(8);
    const sample = (gr: number[], n: number, x: number, y: number) => {
      const fx = (x / 256) * n;
      const fy = (y / 256) * n;
      const x0 = Math.floor(fx) % n;
      const y0 = Math.floor(fy) % n;
      const x1 = (x0 + 1) % n;
      const y1 = (y0 + 1) % n;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const a = gr[y0 * n + x0] * (1 - tx) + gr[y0 * n + x1] * tx;
      const b = gr[y1 * n + x0] * (1 - tx) + gr[y1 * n + x1] * tx;
      return a * (1 - ty) + b * ty;
    };
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        img.data[i] = Math.floor(
          (sample(g1, 16, x, y) * 0.6 + rnd() * 0.4) * 255,
        );
        img.data[i + 1] = Math.floor(sample(g2, 8, x, y) * 255);
        img.data[i + 2] = 128;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** The ground's map: grass, the city's paved pads, sandy lake shores. */
function bakeGround(world: World): {
  canvas: HTMLCanvasElement;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
} {
  const d: WorldData = world.data;
  const M = 1400;
  const bounds = {
    minX: d.bounds.minX - M,
    minY: d.bounds.minY - M,
    maxX: d.bounds.maxX + M,
    maxY: d.bounds.maxY + M,
  };
  const W = bounds.maxX - bounds.minX;
  const H = bounds.maxY - bounds.minY;
  const S = 2048 / Math.max(W, H);
  const c = document.createElement("canvas");
  c.width = Math.ceil(W * S);
  c.height = Math.ceil(H * S);
  const g = c.getContext("2d")!;
  const X = (x: number) => (x - bounds.minX) * S;
  const Y = (y: number) => (bounds.maxY - y) * S;
  const path = (p: ArrayLike<number>) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) {
      if (i === 0) g.moveTo(X(p[i]), Y(p[i + 1]));
      else g.lineTo(X(p[i]), Y(p[i + 1]));
    }
    g.closePath();
  };
  g.fillStyle = "#3f5a2d";
  g.fillRect(0, 0, c.width, c.height);
  path(d.edge);
  g.fillStyle = "#7f9c4f";
  g.fill();
  // paved pads under town buildings, plazas and lots
  g.fillStyle = "#a9a497";
  const L = d.lots;
  for (let i = 0; i < L.length; i += 7) {
    const style = LOT_STYLES[L[i + 6]];
    if (style === "house") continue;
    const a = L[i + 4] / 1000;
    const pad =
      style === "box" || style === "hotel" || style === "motel" ? 10 : 4;
    rect(L[i], L[i + 1], L[i + 2] + pad * 2, L[i + 3] + pad * 2, a);
  }
  for (const p of d.pois) {
    g.fillStyle = p.kind === "parking" ? "#55575a" : "#b7ae9c";
    rect(p.x, p.y, p.w + 16, p.d + 16, p.rot);
  }
  const park = d.districts.find((x) => x.id === "wonderwhelm");
  if (park) {
    path(park.p);
    g.fillStyle = "#d8c9b0";
    g.fill();
  }
  // lakes: a sandy shore and a dark bed
  for (const w of d.water) {
    path(w.p);
    g.lineWidth = Math.max(1.5, 7 * S);
    g.strokeStyle = "#cdb98a";
    g.stroke();
    g.fillStyle = "#30483a";
    g.fill();
  }
  return { canvas: c, bounds };

  function rect(cx: number, cy: number, w: number, h: number, a: number) {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    g.beginPath();
    const pts = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ];
    pts.forEach(([u, v], i) => {
      const x = cx + u * ca - v * sa;
      const y = cy + u * sa + v * ca;
      if (i === 0) g.moveTo(X(x), Y(y));
      else g.lineTo(X(x), Y(y));
    });
    g.closePath();
    g.fill();
  }
}
