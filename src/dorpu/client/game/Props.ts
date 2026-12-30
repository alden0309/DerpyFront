// DTD: the street's furniture and paint, merged per city tile: kerbs,
// crosswalks, stop lines and lane arrows; traffic signals on mast arms (their
// lamps cycle in the shader), stop signs, street-name blades; hydrants,
// benches, bins, mailboxes, newspaper boxes, bus shelters; wooden power
// poles with sagging lines down the side streets; hedges, shrubs and
// fences round the houses. All original, no words or logos on anything.
// Each kind is built once (with vertex colours); every placed piece is an
// instance of it in one batched mesh (one draw call for the lot, culled by
// distance and view), the signal lamps one instanced mesh; the kerbs, the
// paint and the wires, which follow the roads, are merged per city tile.

import * as THREE from "three";
import { hash, rng } from "../../engine/Rng";
import { approachPhase } from "../../engine/Signals";
import { inPoly, type Edge, type World } from "../../engine/World";
import { SIDEWALK } from "../../engine/WorldData";
import { Parts } from "./CarParts";
import { env } from "./Env";

interface Proto {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  /** Per vertex (the signal lamps: which lamp). */
  tag?: Float32Array;
}

function proto(f: (p: Parts) => void): Proto {
  const p = new Parts();
  f(p);
  return {
    pos: Float32Array.from(p.pos),
    nor: Float32Array.from(p.nor),
    col: Float32Array.from(p.col),
  };
}

function geometryOf(pr: Proto): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pr.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pr.nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(pr.col, 3));
  if (pr.tag)
    g.setAttribute("aLamp", new THREE.Float32BufferAttribute(pr.tag, 1));
  return g;
}

const UP3 = new THREE.Vector3(0, 1, 0);

/** Road-following geometry (paint, kerbs), merged per tile. */
class Merge {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];

  /**
   * A quad from four corners (game x, height, game y), facing `n` (three's
   * frame): wound whichever way makes it face that way.
   */
  quad4(c4: number[][], n: THREE.Vector3, c: THREE.Color): void {
    const p = c4.map(([x, h, y]) => new THREE.Vector3(x, h, -y));
    const geo = new THREE.Vector3()
      .subVectors(p[1], p[0])
      .cross(new THREE.Vector3().subVectors(p[2], p[0]));
    const order = geo.dot(n) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) {
      this.pos.push(p[k].x, p[k].y, p[k].z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
    }
  }

  /** A flat quad (paint), corners in order, at height h. */
  quad(pts: number[], h: number, c: THREE.Color): void {
    const [ax, ay, bx, by, cx, cy, dx, dy] = pts;
    this.quad4(
      [
        [ax, h, ay],
        [bx, h, by],
        [cx, h, cy],
        [dx, h, dy],
      ],
      UP3,
      c,
    );
  }

  build(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** Game (x, y, height, heading) to a placement: proto +x along the heading, +z to its right. */
function at(
  x: number,
  y: number,
  h: number,
  heading: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  Q.setFromAxisAngle(Y, heading);
  return M.compose(P.set(x, h, -y), Q, S.set(sx, sy, sz));
}

// ------------------------------------------------------------ prototypes

const cyl = (r0: number, r1: number, h: number, seg = 8) =>
  new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, h / 2, 0);

function prototypes() {
  const hydrant = proto((p) => {
    p.add(cyl(0.16, 0.16, 0.06, 10), 0xc9a227);
    p.add(cyl(0.12, 0.13, 0.5, 10).translate(0, 0.06, 0), 0xf2c230);
    p.add(
      new THREE.SphereGeometry(
        0.13,
        10,
        6,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      ).translate(0, 0.56, 0),
      0x2f7a3a,
    );
    p.add(cyl(0.03, 0.03, 0.06, 6).translate(0, 0.68, 0), 0x2f7a3a);
    for (const s of [-1, 1])
      p.add(
        cyl(0.05, 0.05, 0.12, 8)
          .rotateZ((s * Math.PI) / 2)
          .translate(s * 0.12, 0.38, 0),
        0x2f7a3a,
      );
    p.add(
      cyl(0.065, 0.065, 0.1, 8)
        .rotateX(Math.PI / 2)
        .translate(0, 0.36, 0.13),
      0x2f7a3a,
    );
  });
  const bench = proto((p) => {
    const wood = 0x8a5a36;
    const iron = 0x2a2a2c;
    p.box(-0.9, 0.42, -0.26, 0.9, 0.48, 0.12, wood);
    p.box(-0.9, 0.58, 0.18, 0.9, 0.9, 0.24, wood);
    for (const x of [-0.75, 0.75])
      p.box(x - 0.03, 0, -0.22, x + 0.03, 0.9, 0.2, iron);
  });
  const bin = proto((p) => {
    p.add(cyl(0.28, 0.25, 0.92, 10), 0x2f4a3a);
    p.add(cyl(0.31, 0.31, 0.08, 10).translate(0, 0.9, 0), 0x22342a);
  });
  const mailbox = proto((p) => {
    const blue = 0x2b4f9e;
    for (const x of [-0.2, 0.2])
      for (const z of [-0.2, 0.2])
        p.box(x - 0.03, 0, z - 0.03, x + 0.03, 0.22, z + 0.03, 0x1f2a44);
    p.box(-0.26, 0.22, -0.26, 0.26, 0.95, 0.26, blue);
    p.add(
      new THREE.CylinderGeometry(0.26, 0.26, 0.52, 12, 1, false, 0, Math.PI)
        .rotateX(Math.PI / 2)
        .rotateZ(Math.PI / 2)
        .translate(0, 0.95, 0),
      blue,
    );
    p.box(0.255, 0.78, -0.16, 0.27, 0.86, 0.16, 0xd8dade);
  });
  const papers = proto((p) => {
    [0xd23b3b, 0xf2c230, 0x3a77c9].forEach((c, k) => {
      const z = -0.5 + k * 0.48;
      p.box(-0.2, 0.0, z - 0.03, 0.2, 0.42, z + 0.03, 0x2a2a2c);
      p.box(-0.21, 0.42, z - 0.2, 0.21, 1.0, z + 0.2, c);
      p.box(0.21, 0.6, z - 0.15, 0.225, 0.92, z + 0.15, 0x9fb4c4);
    });
  });
  const shelter = proto((p) => {
    const frame = 0x3b4248;
    for (const x of [-1.8, 1.8])
      for (const z of [-0.7, 0.7])
        p.box(x - 0.05, 0, z - 0.05, x + 0.05, 2.5, z + 0.05, frame);
    p.box(-1.95, 2.5, -0.85, 1.95, 2.62, 0.85, 0xdfe3e6);
    // the back glass, and an ad panel at one end (a bright blank card)
    p.box(-1.8, 0.25, 0.66, 1.8, 2.3, 0.7, 0x9fb7c6);
    p.box(1.76, 0.2, -0.6, 1.84, 2.2, 0.6, 0xf4f1e8);
    p.box(1.745, 0.35, -0.5, 1.75, 2.05, 0.5, 0x7ec8c0);
    // a bench inside
    p.box(-1.2, 0.44, 0.3, 1.2, 0.5, 0.62, 0x6d7378);
    for (const x of [-1.0, 1.0])
      p.box(x - 0.04, 0, 0.42, x + 0.04, 0.44, 0.5, frame);
    // the stop's sign, out by the kerb
    p.box(-2.6, 0, -0.55, -2.54, 2.9, -0.49, 0x8a9096);
    p.box(-2.58, 2.3, -0.84, -2.56, 2.9, -0.2, 0x2b5fb0);
    p.box(-2.585, 2.36, -0.78, -2.555, 2.5, -0.26, 0xf4f4f4);
  });
  const signalPole = proto((p) => {
    p.add(cyl(0.2, 0.24, 0.5, 10), 0x5d6166);
    p.add(cyl(0.13, 0.15, 6.4, 10), 0x6a6f75);
    p.add(cyl(0.14, 0.14, 0.15, 10).translate(0, 6.4, 0), 0x5d6166);
    // the walk light on the pole
    p.box(0.14, 2.6, -0.14, 0.42, 3.0, 0.14, 0x2a2a2c);
  });
  // the mast arm: 1 m long along +z, scaled to the road
  const arm = proto((p) => {
    p.add(
      new THREE.CylinderGeometry(0.08, 0.1, 1, 8)
        .rotateX(Math.PI / 2)
        .translate(0, 6.0, 0.5),
      0x6a6f75,
    );
  });
  // a signal head facing +x (the traffic it controls comes from +x)
  const head = proto((p) => {
    p.box(-0.14, -0.95, -0.18, 0.14, 0.05, 0.18, 0x232426);
    p.box(-0.02, -1.08, -0.3, 0.02, 0.18, 0.3, 0x2c2d30); // the backplate
    for (let k = 0; k < 3; k++) {
      const y = -0.17 - k * 0.3;
      p.box(0.14, y + 0.1, -0.14, 0.3, y + 0.13, 0.14, 0x1a1a1c); // visor
    }
  });
  // the head's three lamps (tagged 0 red, 1 amber, 2 green)
  const lampsP: Proto = (() => {
    const p = new Parts();
    const tags: number[] = [];
    for (let k = 0; k < 3; k++) {
      const before = p.pos.length;
      p.add(
        new THREE.CircleGeometry(0.11, 12)
          .rotateY(Math.PI / 2)
          .translate(0.145, -0.17 - k * 0.3, 0),
        [0xff2a1a, 0xffa51a, 0x2aff7a][k],
      );
      for (let i = before; i < p.pos.length; i += 3) tags.push(k);
    }
    return {
      pos: Float32Array.from(p.pos),
      nor: Float32Array.from(p.nor),
      col: Float32Array.from(p.col),
      tag: Float32Array.from(tags),
    };
  })();
  const stop = proto((p) => {
    p.box(-0.03, 0, -0.03, 0.03, 2.6, 0.03, 0x8a9096);
    p.add(
      new THREE.CircleGeometry(0.38, 8, Math.PI / 8)
        .rotateY(Math.PI / 2)
        .translate(0.04, 2.3, 0),
      0xc8202a,
    );
    p.add(
      new THREE.CircleGeometry(0.33, 8, Math.PI / 8)
        .rotateY(Math.PI / 2)
        .translate(0.045, 2.3, 0),
      0xd82a32,
    );
    p.add(
      new THREE.CircleGeometry(0.38, 8, Math.PI / 8)
        .rotateY(-Math.PI / 2)
        .translate(0.035, 2.3, 0),
      0xa0a4a8,
    );
  });
  // a street-name post: two blank green blades, crossed
  const nameSign = proto((p) => {
    p.box(-0.04, 0, -0.04, 0.04, 3.4, 0.04, 0x8a9096);
    p.box(-0.6, 3.0, -0.012, 0.6, 3.22, 0.012, 0xf2f2f2);
    p.box(-0.58, 3.02, -0.016, 0.58, 3.2, 0.016, 0x1f6b3a);
    p.box(-0.012, 3.24, -0.6, 0.012, 3.46, 0.6, 0xf2f2f2);
    p.box(-0.016, 3.26, -0.58, 0.016, 3.44, 0.58, 0x1f6b3a);
  });
  const pole = proto((p) => {
    const wood = 0x6b5238;
    p.add(cyl(0.13, 0.16, 10.6, 8), wood);
    p.box(-0.06, 9.6, -1.2, 0.06, 9.75, 1.2, 0x5a4530);
    for (const z of [-1.0, 0, 1.0])
      p.add(cyl(0.05, 0.06, 0.18, 6).translate(0, 9.75, z), 0x8fb0a3);
    p.box(-0.04, 8.8, -0.5, 0.04, 8.86, 0.5, 0x5a4530);
  });
  const transformer = proto((p) => {
    p.add(cyl(0.28, 0.28, 0.9, 10).translate(0.36, 7.6, 0), 0x8a9095);
    p.add(cyl(0.3, 0.3, 0.06, 10).translate(0.36, 8.5, 0), 0x6f757a);
  });
  const shrub = proto((p) => {
    p.add(
      new THREE.IcosahedronGeometry(0.62, 0)
        .scale(1, 0.7, 1)
        .translate(0, 0.38, 0),
      0xffffff,
    );
    p.add(
      new THREE.IcosahedronGeometry(0.42, 0)
        .scale(1, 0.75, 1)
        .translate(0.4, 0.3, 0.2),
      0xe6e6e6,
    );
  });
  // 1.6 m of clipped hedge: rounded lumps, a little uneven
  const hedge = proto((p) => {
    p.add(
      new THREE.IcosahedronGeometry(0.62, 1)
        .scale(1.05, 0.95, 0.72)
        .translate(-0.35, 0.62, 0),
      0xffffff,
    );
    p.add(
      new THREE.IcosahedronGeometry(0.6, 1)
        .scale(1.05, 1.0, 0.7)
        .translate(0.4, 0.6, 0.02),
      0xeeeeee,
    );
    p.box(-0.8, 0.0, -0.36, 0.8, 0.5, 0.36, 0xd8d8d8);
  });
  // one 2.4 m fence panel (along x) and its post
  const fence = proto((p) => {
    p.box(-1.2, 0.05, -0.03, 1.2, 1.8, 0.03, 0xb08a5e);
    p.box(-1.25, 0, -0.06, -1.15, 1.95, 0.06, 0x8d6c47);
  });
  return {
    hydrant,
    bench,
    bin,
    mailbox,
    papers,
    shelter,
    signalPole,
    arm,
    head,
    lampsP,
    stop,
    nameSign,
    pole,
    transformer,
    shrub,
    hedge,
    fence,
  };
}

type Kind = Exclude<keyof ReturnType<typeof prototypes>, "lampsP">;
/** How far out each kind is drawn, as a share of the tier's prop reach. */
const REACH: Record<Kind, number> = {
  hydrant: 0.45,
  bench: 0.5,
  bin: 0.5,
  mailbox: 0.5,
  papers: 0.45,
  shelter: 0.8,
  signalPole: 1,
  arm: 1,
  head: 1,
  stop: 0.6,
  nameSign: 0.6,
  pole: 1,
  transformer: 0.8,
  shrub: 0.5,
  hedge: 0.7,
  fence: 0.6,
};

// ------------------------------------------------------------ paint

const WHITE = new THREE.Color(0xf2f0e8);
const GREENS = [0x5b8f3f, 0x6a9b45, 0x4f8238, 0x76a04c].map(
  (c) => new THREE.Color(c),
);
const SHRUB_TINTS = [0x4f7f36, 0x3f6e2f, 0x6a8f3e, 0x7a5d8f, 0xc85a7a].map(
  (c) => new THREE.Color(c),
);

/** A road-arrow outline (pointing +x), as triangles in local metres. */
const ARROW: number[][] = [
  // shaft
  [-1.6, -0.12, 0.4, -0.12, 0.4, 0.12, -1.6, 0.12],
  // head
  [0.4, -0.45, 1.4, 0, 1.4, 0, 0.4, 0.45],
];

export interface TileKit {
  /** Kerbs and road paint. */
  kerbs: THREE.BufferGeometry | null;
  paint: THREE.BufferGeometry | null;
  wires: THREE.BufferGeometry | null;
}

export interface StreetKit {
  /** All the furniture (one draw call), and the signals' lamps. */
  props: THREE.BatchedMesh;
  lamps: THREE.InstancedMesh | null;
  tiles: Map<string, TileKit>;
  /** Shows the pieces within reach of (x, y) (m; scaled per kind). */
  update(x: number, y: number, reach: number): void;
  dispose(): void;
}

/** Everything, per tile key (the key function is the city's). */
export function streetKit(
  world: World,
  keyOf: (x: number, y: number) => string,
  materials: { props: THREE.Material; lamps: THREE.Material },
): StreetKit {
  const K = prototypes();
  // the placed pieces, kept as plain numbers until the batch is made
  const placed: { kind: Kind; m: THREE.Matrix4; tint?: number }[] = [];
  const lampAt: { m: THREE.Matrix4; phase: number }[] = [];
  const put = (kind: Kind, m: THREE.Matrix4, tint?: THREE.Color) =>
    placed.push({ kind, m: m.clone(), tint: tint?.getHex() });
  const tiles = new Map<
    string,
    { kerbs: Merge; paint: Merge; wires: number[] }
  >();
  const T = (x: number, y: number) => {
    const k = keyOf(x, y);
    let t = tiles.get(k);
    if (!t)
      tiles.set(k, (t = { kerbs: new Merge(), paint: new Merge(), wires: [] }));
    return t;
  };
  const data = world.data;
  const downtown = data.districts.find((d) => d.id === "downtown");
  const inDowntown = (x: number, y: number) =>
    !!downtown && inPoly(downtown.p, x, y);
  const clear = (x: number, y: number) => !world.solidAt(x, y, 0.5);
  const tint = new THREE.Color();

  // how big each junction's disc is (kerbs and props keep out of it)
  const nodeR = world.nodes.map((N) => {
    let r = 0;
    for (const id of N.edges) r = Math.max(r, world.edges[id].half);
    return N.edges.length >= 2 ? r : 0;
  });
  const street = (e: Edge) =>
    !e.raised && (e.kind === "art" || e.kind === "st");

  // ---- kerbs: a strip down each side of every street (its top and its
  // face to the road), broken at the junctions
  const UP = new THREE.Vector3(0, 1, 0);
  const KERB = new THREE.Color(0xbab5ab);
  const FACE = new THREE.Color(0x9f9a90);
  const nrm = new THREE.Vector3();
  for (const e of world.edges) {
    if (!street(e)) continue;
    const s0 = nodeR[e.a] + 0.6;
    const s1 = e.len - nodeR[e.b] - 0.6;
    if (s1 - s0 < 2) continue;
    // sample at the polyline's points (and the cut ends)
    const ss = [s0];
    for (let i = 0; i < e.cum.length; i++)
      if (e.cum[i] > s0 && e.cum[i] < s1) ss.push(e.cum[i]);
    ss.push(s1);
    for (const side of [-1, 1]) {
      const mid = world.pointOn(e, (s0 + s1) / 2, 0);
      const tk = T(mid.x, mid.y);
      let prev: { a: [number, number]; b: [number, number]; h: number } | null =
        null;
      for (const s of ss) {
        const a = world.pointOn(e, s, side * (e.half - 0.02));
        const b = world.pointOn(e, s, side * (e.half + 0.22));
        const cur = {
          a: [a.x, a.y] as [number, number],
          b: [b.x, b.y] as [number, number],
          h: a.heading,
        };
        if (prev) {
          // its top
          tk.kerbs.quad4(
            [
              [prev.a[0], 0.15, prev.a[1]],
              [cur.a[0], 0.15, cur.a[1]],
              [cur.b[0], 0.15, cur.b[1]],
              [prev.b[0], 0.15, prev.b[1]],
            ],
            UP,
            KERB,
          );
          // its face, toward the road's middle (right of travel is (hy, -hx))
          const hx = Math.cos(cur.h);
          const hy = Math.sin(cur.h);
          nrm.set(-side * hy, 0, -side * hx);
          tk.kerbs.quad4(
            [
              [prev.a[0], 0.06, prev.a[1]],
              [cur.a[0], 0.06, cur.a[1]],
              [cur.a[0], 0.15, cur.a[1]],
              [prev.a[0], 0.15, prev.a[1]],
            ],
            nrm,
            FACE,
          );
        }
        prev = cur;
      }
    }
  }

  // ---- junctions: crosswalks, stop lines, arrows, signals, signs
  for (let n = 0; n < world.nodes.length; n++) {
    const N = world.nodes[n];
    if (N.h > 0.5 || N.edges.length < 3) continue;
    const approaches = N.edges
      .map((id) => world.edges[id])
      .filter((e) => street(e) && e.len > nodeR[n] + 12);
    if (approaches.length < 3) continue;
    const big = approaches.some((e) => e.kind === "art");
    const r0 = nodeR[n] + 0.8;
    const t = T(N.x, N.y);
    let named = false;
    for (const e of approaches) {
      const toward = e.b === n; // travelling along the edge brings you here
      const sAt = (d: number) => (toward ? e.len - d : d);
      // the side the arriving traffic keeps to
      const right = toward ? 1 : -1;
      // the crosswalk: bars along the road, the width of it
      const cw = 3.0;
      for (let lat = -e.half + 0.5; lat < e.half - 0.3; lat += 1.1) {
        const a = world.pointOn(e, sAt(r0), lat);
        const b = world.pointOn(e, sAt(r0 + cw), lat);
        const a2 = world.pointOn(e, sAt(r0), lat + 0.55);
        const b2 = world.pointOn(e, sAt(r0 + cw), lat + 0.55);
        t.paint.quad(
          [a.x, a.y, b.x, b.y, b2.x, b2.y, a2.x, a2.y],
          0.115,
          WHITE,
        );
      }
      // the stop line, across the arriving lanes
      {
        const s = r0 + cw + 1.2;
        const l0 = right > 0 ? 0.2 : -e.half + 0.2;
        const l1 = right > 0 ? e.half - 0.2 : -0.2;
        const a = world.pointOn(e, sAt(s), l0);
        const b = world.pointOn(e, sAt(s), l1);
        const a2 = world.pointOn(e, sAt(s + 0.45), l0);
        const b2 = world.pointOn(e, sAt(s + 0.45), l1);
        t.paint.quad(
          [a.x, a.y, b.x, b.y, b2.x, b2.y, a2.x, a2.y],
          0.115,
          WHITE,
        );
      }
      // arrows in the arriving lanes
      const lanes = e.kind === "art" ? [2.0, 6.0] : [2.75];
      for (const lane of lanes) {
        const c = world.pointOn(e, sAt(r0 + cw + 8), right * lane);
        const head = c.heading + (toward ? 0 : Math.PI);
        const cs = Math.cos(head);
        const sn = Math.sin(head);
        for (const q of ARROW) {
          const pts: number[] = [];
          for (let k = 0; k < 8; k += 2) {
            const lx = q[k] * 1.3;
            const ly = q[k + 1] * 1.3;
            pts.push(c.x + lx * cs - ly * sn, c.y + lx * sn + ly * cs);
          }
          T(c.x, c.y).paint.quad(pts, 0.115, WHITE);
        }
      }
      // a signal on the near-right corner at big junctions, a stop sign at small ones
      const corner = world.pointOn(e, sAt(r0 - 0.4), right * (e.half + 1.2));
      // facing the arriving traffic
      const facing = corner.heading + (toward ? Math.PI : 0);
      if (!clear(corner.x, corner.y)) continue;
      if (big) {
        put("signalPole", at(corner.x, corner.y, 0, facing));
        // the arm reaches over the arriving lanes: the pole's right as it faces them
        const reach = e.half + 0.6;
        put("arm", at(corner.x, corner.y, 0, facing, 1, 1, reach));
        // the cross roads' lights run half a cycle apart
        const phase = approachPhase(world, e, n);
        const heads =
          e.kind === "art" ? [reach - 2.2, reach - 6.0] : [reach - 2.8];
        for (const off of heads) {
          const hx = corner.x + Math.sin(facing) * off;
          const hy = corner.y - Math.cos(facing) * off;
          const m = at(hx, hy, 5.95, facing);
          put("head", m);
          lampAt.push({ m: m.clone(), phase });
        }
      } else if (e.kind === "st") {
        put("stop", at(corner.x, corner.y, 0, facing));
      }
      if (!named) {
        named = true;
        const q = world.pointOn(e, sAt(r0 - 0.4), -right * (e.half + 1.4));
        if (clear(q.x, q.y)) put("nameSign", at(q.x, q.y, 0, q.heading));
      }
    }
  }

  // ---- along the streets: hydrants, bins, benches, mailboxes, papers, bus stops
  for (const e of world.edges) {
    if (!street(e) || e.len < 30) continue;
    const r = rng(hash(e.id, 0x5ee7));
    const s0 = nodeR[e.a] + 6;
    const s1 = e.len - nodeR[e.b] - 6;
    if (s1 <= s0) continue;
    const dt = inDowntown(e.pts[0], e.pts[1]);
    // +x toward the road (turned by `turn`)
    const along = (
      kind: Kind,
      s: number,
      side: number,
      lat: number,
      turn = 0,
    ) => {
      const p = world.pointOn(e, s, side * (e.half + lat));
      if (!clear(p.x, p.y)) return;
      const head = p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + turn;
      put(kind, at(p.x, p.y, 0.05, head));
    };
    for (let s = s0 + r() * 30; s < s1; s += 70 + r() * 50)
      along("hydrant", s, r() < 0.5 ? 1 : -1, 0.7);
    if (e.kind === "art" || dt) {
      for (let s = s0 + 10 + r() * 20; s < s1; s += 55 + r() * 30) {
        const side = r() < 0.5 ? 1 : -1;
        along("bin", s, side, 0.75);
        // benches face the road, their length along it
        if (r() < 0.45) along("bench", s + 3, side, 1.9, -Math.PI / 2);
        if (dt && r() < 0.3) along("papers", s - 3, side, 2.2);
      }
      // a bus stop on the right every few hundred metres
      for (let s = s0 + 40 + r() * 80; s < s1 - 10; s += 260 + r() * 120) {
        const p = world.pointOn(e, s, e.half + 1.6);
        if (!clear(p.x, p.y)) continue;
        // its back (+z) away from the road
        put("shelter", at(p.x, p.y, 0.05, p.heading));
      }
    }
    for (let s = s0 + r() * 120; s < s1; s += 190 + r() * 90)
      along("mailbox", s, r() < 0.5 ? 1 : -1, 0.8);
  }

  // ---- power poles and their lines down the side streets (not downtown)
  for (const e of world.edges) {
    if (e.raised || e.kind !== "st" || e.len < 60) continue;
    if (inDowntown(e.pts[0], e.pts[1])) continue;
    const r = rng(hash(e.id, 0xb01e));
    const side = r() < 0.5 ? 1 : -1;
    let prev: THREE.Vector3[] | null = null;
    for (let s = 8 + r() * 10; s < e.len - 6; s += 34 + r() * 6) {
      const p = world.pointOn(e, s, side * (e.half + SIDEWALK + 0.6));
      if (!clear(p.x, p.y)) {
        prev = null;
        continue;
      }
      // the crossarm across the line's run
      put("pole", at(p.x, p.y, 0, p.heading));
      if (r() < 0.25)
        put(
          "transformer",
          at(p.x, p.y, 0, p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2)),
        );
      const ends = [-1.0, 0, 1.0].map((z) => {
        const lx = p.x + Math.sin(p.heading) * z;
        const ly = p.y - Math.cos(p.heading) * z;
        return new THREE.Vector3(lx, 9.93, -ly);
      });
      if (prev) {
        const t = T(p.x, p.y);
        for (let w = 0; w < 3; w++) {
          const a = prev[w];
          const b = ends[w];
          const segs = 8;
          const sag = (u: number) => 4 * u * (1 - u) * 0.55;
          for (let k = 0; k < segs; k++) {
            const u0 = k / segs;
            const u1 = (k + 1) / segs;
            t.wires.push(
              a.x + (b.x - a.x) * u0,
              a.y + (b.y - a.y) * u0 - sag(u0),
              a.z + (b.z - a.z) * u0,
              a.x + (b.x - a.x) * u1,
              a.y + (b.y - a.y) * u1 - sag(u1),
              a.z + (b.z - a.z) * u1,
            );
          }
        }
      }
      prev = ends;
    }
  }

  // ---- houses: shrubs by the front wall, a hedge along the front, a fence round the back
  const L = data.lots;
  for (let i = 0; i < L.length; i += 7) {
    const st = L[i + 6];
    if (st !== 3 && st !== 5) continue;
    const x = L[i];
    const y = L[i + 1];
    const w = L[i + 2];
    const d = L[i + 3];
    const a = L[i + 4] / 1000;
    const r = rng(hash(i, 0x4ed9e));
    // which way the front faces: toward the nearest street (the lot's local +z, or -z)
    const near = world.nearestRoad(x, y, 60);
    let front = 1;
    if (near) {
      const e = world.edges[near.e];
      const p = world.pointOn(e, near.along, 0);
      front = (p.x - x) * Math.sin(a) - (p.y - y) * Math.cos(a) >= 0 ? 1 : -1;
    }
    // local (u across the width, v along local +z) to the world
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const toW = (u: number, v: number) => ({
      x: x + u * ca + v * sa,
      y: y + u * sa - v * ca,
    });
    const onRoad = (px: number, py: number) => {
      const n = world.nearestRoad(px, py, 20);
      return !!n && n.dist < world.edges[n.e].half + SIDEWALK + 0.3;
    };
    const ok = (px: number, py: number) => clear(px, py) && !onRoad(px, py);
    const nS = Math.max(2, Math.floor(w / 3));
    for (let k = 0; k < nS; k++) {
      const u = -w / 2 + ((k + 0.5) * w) / nS + (r() - 0.5);
      if (Math.abs(u) < 1.2) continue; // the front door
      const p = toW(u, front * (d / 2 + 0.9));
      if (!ok(p.x, p.y)) continue;
      const sc = 0.7 + r() * 0.6;
      tint.copy(SHRUB_TINTS[Math.floor(r() * SHRUB_TINTS.length)]);
      put("shrub", at(p.x, p.y, 0, r() * 6.28, sc, sc, sc), tint);
    }
    if (st === 5) continue; // motels: just the shrubs
    const hv = front * (d / 2 + 3.2);
    for (const [u0, u1] of [
      [-w / 2 - 1.5, -1.6],
      [1.6, w / 2 + 1.5],
    ]) {
      if (u1 - u0 < 1) continue;
      tint.copy(GREENS[Math.floor(r() * GREENS.length)]);
      const hs = 0.85 + r() * 0.3;
      for (let u = u0 + 0.8; u < u1; u += 1.5) {
        const p = toW(u, hv);
        if (!ok(p.x, p.y)) continue;
        put("hedge", at(p.x, p.y, 0, a + (r() - 0.5) * 0.08, 1, hs, 1), tint);
      }
    }
    if (r() < 0.45) continue; // not every yard is fenced
    const fv = -front * (d / 2 + 4);
    const fu = w / 2 + 2.5;
    const panel = (pu: number, pv: number, acrossWidth: boolean) => {
      const p = toW(pu, pv);
      if (!ok(p.x, p.y)) return;
      put("fence", at(p.x, p.y, 0, acrossWidth ? a : a + Math.PI / 2));
    };
    for (let u = -fu + 1.2; u < fu; u += 2.4) panel(u, fv, true);
    for (let k = 0; ; k++) {
      const v = fv + front * (1.2 + k * 2.4);
      if (front > 0 ? v > hv - 0.6 : v < hv + 0.6) break;
      panel(-fu, v, false);
      panel(fu, v, false);
    }
  }

  // ---- the batch: every kind's geometry once, an instance per piece
  const kinds = Object.keys(REACH) as Kind[];
  const geos = new Map<Kind, THREE.BufferGeometry>();
  let verts = 0;
  for (const k of kinds) {
    const g = geometryOf(K[k]);
    geos.set(k, g);
    verts += g.getAttribute("position").count;
  }
  const props = new THREE.BatchedMesh(
    Math.max(1, placed.length),
    verts,
    0,
    materials.props,
  );
  const ids = new Map<Kind, number>();
  for (const k of kinds) ids.set(k, props.addGeometry(geos.get(k)!));
  const where = new Float32Array(placed.length * 2);
  const kindOf: Kind[] = [];
  const col = new THREE.Color();
  placed.forEach((p, i) => {
    const id = props.addInstance(ids.get(p.kind)!);
    props.setMatrixAt(id, p.m);
    props.setColorAt(id, col.set(p.tint ?? 0xffffff));
    where[i * 2] = p.m.elements[12];
    where[i * 2 + 1] = -p.m.elements[14];
    kindOf.push(p.kind);
  });
  props.perObjectFrustumCulled = true;
  props.sortObjects = false;
  for (const g of geos.values()) g.dispose();

  let lamps: THREE.InstancedMesh | null = null;
  if (lampAt.length) {
    const g = geometryOf(K.lampsP);
    const phase = new Float32Array(lampAt.length);
    lamps = new THREE.InstancedMesh(g, materials.lamps, lampAt.length);
    lampAt.forEach((l, i) => {
      lamps!.setMatrixAt(i, l.m);
      phase[i] = l.phase;
    });
    g.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
    lamps.computeBoundingSphere();
  }

  const out = new Map<string, TileKit>();
  for (const [k, t] of tiles) {
    let wires: THREE.BufferGeometry | null = null;
    if (t.wires.length) {
      wires = new THREE.BufferGeometry();
      wires.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(t.wires, 3),
      );
      wires.computeBoundingSphere();
    }
    out.set(k, { kerbs: t.kerbs.build(), paint: t.paint.build(), wires });
  }

  let lastX = Infinity;
  let lastY = Infinity;
  let lastReach = -1;
  return {
    props,
    lamps,
    tiles: out,
    update(x, y, reach) {
      if (Math.hypot(x - lastX, y - lastY) < 15 && reach === lastReach) return;
      lastX = x;
      lastY = y;
      lastReach = reach;
      for (let i = 0; i < kindOf.length; i++) {
        const R = reach * REACH[kindOf[i]];
        const dx = where[i * 2] - x;
        const dy = where[i * 2 + 1] - y;
        props.setVisibleAt(i, dx * dx + dy * dy < R * R);
      }
    },
    dispose() {
      props.dispose();
      lamps?.geometry.dispose();
      lamps?.dispose();
      for (const t of out.values()) {
        t.kerbs?.dispose();
        t.paint?.dispose();
        t.wires?.dispose();
      }
    },
  };
}

/** The furniture: painted metal, wood, plants (all vertex colours). */
export function propMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.75,
    metalness: 0.05,
  });
}

/** Road paint: drawn over the asphalt. */
export function paintMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  return m;
}

export function wireMaterial(): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({ color: 0x1c1c1e });
}

/**
 * The signals' lamps: every junction cycles green, amber, red (one road's
 * lights half a cycle from the cross road's), lit bright enough to bloom.
 */
export function signalLampMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = env.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aLamp;\nattribute float aPhase;\nvarying vec2 vLamp;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvLamp = vec2(aLamp, aPhase);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nvarying vec2 vLamp;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          float t = fract(uTime / 34.0 + vLamp.y);
          float on = vLamp.x < 0.5 ? step(0.5, t) : vLamp.x < 1.5 ? step(0.43, t) * step(t, 0.5) : step(t, 0.43);
          diffuseColor.rgb *= mix(0.12, 3.2, on);
        }`,
      );
  };
  m.customProgramCacheKey = () => "dp-signal";
  return m;
}
