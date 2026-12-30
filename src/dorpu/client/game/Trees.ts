// DTD: Florida's trees, each in a near and a far version (the city swaps a
// tile's trees between them by distance): live oaks (a thick trunk forking
// into a wide, low crown, Spanish moss hanging from it), royal palms (a
// smooth grey column, a green crownshaft, arching feathery fronds), sabal
// palms (a rough booted trunk, a ball of folded fans) and the pines out by
// the city's edge. Every shape has vertex colours; the crowns are white
// where the instance's green should go.

import * as THREE from "three";

export const OAK = 0;
export const ROYAL = 1;
export const PINE = 2;
export const SABAL = 3;

export interface TreeShape {
  trunk: THREE.BufferGeometry;
  crown: THREE.BufferGeometry;
}

/** Positions and normals (non-indexed) with one colour, appended to lists. */
class Build {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];

  add(g: THREE.BufferGeometry, hex: number): void {
    const src = g.index ? g.toNonIndexed() : g;
    if (!src.getAttribute("normal")) src.computeVertexNormals();
    const p = src.getAttribute("position");
    const n = src.getAttribute("normal");
    const c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
    }
    if (src !== g) src.dispose();
    g.dispose();
  }

  /** A raw triangle list (flat-shaded unless normals are given). */
  tris(pos: number[], hex: number): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.add(g, hex);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** A seeded random stream (the shapes are the same every time). */
function stream(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** A tapered limb from a to b (a cylinder turned to point that way). */
function limb(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  seg: number,
): THREE.BufferGeometry {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, true);
  g.translate(0, d.length() / 2, 0);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      d.clone().normalize(),
    ),
  );
  g.translate(a.x, a.y, a.z);
  return g;
}

// ------------------------------------------------------------ live oak

function oak(near: boolean): TreeShape {
  const r = stream(71);
  const trunk = new Build();
  const crown = new Build();
  const bark = 0x5e4a36;
  const seg = near ? 7 : 5;
  trunk.add(
    limb(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 2.4, 0),
      0.42,
      0.32,
      seg,
    ),
    bark,
  );
  // three big limbs, out and up
  const ends: THREE.Vector3[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + r() * 0.6;
    const end = new THREE.Vector3(
      Math.cos(a) * 2.6,
      4.6 + r() * 0.8,
      Math.sin(a) * 2.6,
    );
    ends.push(end);
    trunk.add(
      limb(new THREE.Vector3(0, 2.2, 0), end, 0.26, 0.14, near ? 6 : 4),
      bark,
    );
  }
  // the crown: lumps spread wide and low
  const lumps: [number, number, number, number][] = [
    [0, 5.6, 0, 2.6],
    ...ends.map(
      (e) =>
        [e.x * 1.15, e.y + 0.6, e.z * 1.15, 2.1 + r() * 0.5] as [
          number,
          number,
          number,
          number,
        ],
    ),
    ...ends.map((e, k) => {
      const f = ends[(k + 1) % 3];
      return [(e.x + f.x) * 0.55, 5.2 + r() * 0.6, (e.z + f.z) * 0.55, 1.8] as [
        number,
        number,
        number,
        number,
      ];
    }),
  ];
  for (const [x, y, z, s] of near ? lumps : lumps.slice(0, 4)) {
    crown.add(
      new THREE.IcosahedronGeometry(s, near ? 1 : 0)
        .scale(1, 0.62, 1)
        .translate(x, y, z),
      0xffffff,
    );
  }
  // Spanish moss: grey-green beards hanging under the lumps
  if (near) {
    for (let k = 0; k < 12; k++) {
      const L = lumps[1 + (k % (lumps.length - 1))];
      const a = r() * Math.PI * 2;
      const d = L[3] * (0.4 + r() * 0.45);
      const len = 1.0 + r() * 1.2;
      const top = L[1] - L[3] * 0.45;
      crown.add(
        new THREE.ConeGeometry(0.14 + r() * 0.08, len, 4)
          .rotateX(Math.PI)
          .translate(
            L[0] + Math.cos(a) * d,
            top - len / 2,
            L[2] + Math.sin(a) * d,
          ),
        0xc9d1c0,
      );
    }
  }
  return { trunk: trunk.build(), crown: crown.build() };
}

// ------------------------------------------------------------ royal palm

/** One arching frond out along +x from the origin: a V-folded strip with
 * leaflet-ragged edges, up then drooping. */
function frond(
  b: Build,
  len: number,
  width: number,
  segs: number,
  rise: number,
  droop: number,
  ragged: boolean,
  hex: number,
  m: THREE.Matrix4,
): void {
  const pts: THREE.Vector3[][] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const x = t * len;
    const y = rise * t * 2 - droop * t * t * 2.2;
    const w0 = width * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05));
    const w = ragged && s % 2 === 1 ? w0 * 0.55 : w0;
    const fold = w * 0.35;
    pts.push([
      new THREE.Vector3(x, y - fold, -w),
      new THREE.Vector3(x, y, 0),
      new THREE.Vector3(x, y - fold, w),
    ]);
  }
  const pos: number[] = [];
  const q = (a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    for (const v of [a, c, d]) {
      const u = v.clone().applyMatrix4(m);
      pos.push(u.x, u.y, u.z);
    }
  };
  for (let s = 0; s < segs; s++) {
    const A = pts[s];
    const B = pts[s + 1];
    for (let k = 0; k < 2; k++) {
      q(A[k], B[k], B[k + 1]);
      q(A[k], B[k + 1], A[k + 1]);
    }
  }
  b.tris(pos, hex);
}

function royal(near: boolean): TreeShape {
  const r = stream(13);
  const trunk = new Build();
  const crown = new Build();
  const H = 9.5;
  // the grey column, swelling a little low down, then the green crownshaft
  const prof: THREE.Vector2[] = [];
  const n = near ? 9 : 5;
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const rad =
      0.2 +
      0.08 * Math.sin(Math.PI * Math.min(1, t * 1.6)) +
      (t < 0.05 ? 0.06 : 0);
    prof.push(new THREE.Vector2(rad, t * (H - 1.6)));
  }
  trunk.add(new THREE.LatheGeometry(prof, near ? 9 : 6), 0xbdb6a6);
  trunk.add(
    new THREE.CylinderGeometry(
      0.21,
      0.24,
      1.6,
      near ? 9 : 6,
      1,
      true,
    ).translate(0, H - 0.8, 0),
    0x6f8f3e,
  );
  const N = near ? 12 : 7;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2 + r() * 0.3;
    const up = 0.35 + r() * 0.5;
    const m = new THREE.Matrix4()
      .makeTranslation(0, H, 0)
      .multiply(new THREE.Matrix4().makeRotationY(a))
      .multiply(new THREE.Matrix4().makeRotationZ(k % 3 === 0 ? 0.6 : 0.1));
    frond(
      crown,
      3.6 + r() * 0.6,
      0.55,
      near ? 12 : 5,
      up,
      1.1 + r() * 0.4,
      near,
      0xffffff,
      m,
    );
  }
  return { trunk: trunk.build(), crown: crown.build() };
}

// ------------------------------------------------------------ sabal palm

function sabal(near: boolean): TreeShape {
  const r = stream(29);
  const trunk = new Build();
  const crown = new Build();
  const H = 6.2;
  // the trunk: rings of old leaf boots, a slight lean
  const prof: THREE.Vector2[] = [];
  const rings = near ? 18 : 6;
  for (let k = 0; k <= rings; k++) {
    const t = k / rings;
    const rough = near && k % 2 === 1 ? 0.05 : 0;
    prof.push(new THREE.Vector2(0.24 + rough - t * 0.03, t * H));
  }
  const g = new THREE.LatheGeometry(prof, near ? 8 : 6);
  // lean it a touch
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++)
    p.setX(i, p.getX(i) + (p.getY(i) / H) ** 2 * 0.35);
  trunk.add(g, 0x8a7a62);
  // a ball of fans on stalks, all round
  const top = new THREE.Vector3(0.35, H, 0);
  const N = near ? 22 : 9;
  for (let k = 0; k < N; k++) {
    const a = r() * Math.PI * 2;
    const el = -0.5 + r() * 1.6; // from a little down to straight up
    const dir = new THREE.Vector3(
      Math.cos(a) * Math.cos(el),
      Math.sin(el),
      Math.sin(a) * Math.cos(el),
    );
    const stalkEnd = top.clone().addScaledVector(dir, 0.9);
    if (near) crown.add(limb(top, stalkEnd, 0.03, 0.025, 3), 0x7f8f4a);
    // a fan: folded wedges out from the stalk's end, facing up its direction
    const fan: number[] = [];
    const ribs = near ? 9 : 4;
    const R = 1.15;
    const basis = new THREE.Matrix4().lookAt(
      new THREE.Vector3(),
      dir,
      new THREE.Vector3(0, 1, 0.001),
    );
    for (let i = 0; i < ribs; i++) {
      const a0 = -1.3 + (2.6 * i) / ribs;
      const a1 = -1.3 + (2.6 * (i + 1)) / ribs;
      const fold = i % 2 ? 0.12 : -0.12;
      const v0 = new THREE.Vector3(0, 0, 0);
      const v1 = new THREE.Vector3(Math.sin(a0) * R, fold, -Math.cos(a0) * R);
      const v2 = new THREE.Vector3(Math.sin(a1) * R, -fold, -Math.cos(a1) * R);
      for (const v of [v0, v1, v2]) {
        const u = v.applyMatrix4(basis).add(stalkEnd);
        fan.push(u.x, u.y, u.z);
      }
    }
    crown.tris(fan, 0xffffff);
  }
  return { trunk: trunk.build(), crown: crown.build() };
}

// ------------------------------------------------------------ pine

function pine(near: boolean): TreeShape {
  const trunk = new Build();
  const crown = new Build();
  trunk.add(
    new THREE.CylinderGeometry(0.15, 0.25, 6, 5).translate(0, 3, 0),
    0x6b4f37,
  );
  const tiers = near ? 3 : 2;
  for (let k = 0; k < tiers; k++) {
    const y = 5 + k * 2.6;
    const s = 2.6 - k * 0.7;
    crown.add(
      new THREE.ConeGeometry(s, 4.4, near ? 8 : 6).translate(0, y + 2.2, 0),
      0xffffff,
    );
  }
  return { trunk: trunk.build(), crown: crown.build() };
}

/** Every kind's near and far shapes, by kind index. */
export function treeShapes(): { near: TreeShape; far: TreeShape }[] {
  const out: { near: TreeShape; far: TreeShape }[] = [];
  out[OAK] = { near: oak(true), far: oak(false) };
  out[ROYAL] = { near: royal(true), far: royal(false) };
  out[PINE] = { near: pine(true), far: pine(false) };
  out[SABAL] = { near: sabal(true), far: sabal(false) };
  return out;
}

/** The crowns' greens (per instance) for each kind. */
export const CROWN_GREENS: number[][] = [
  [0x587f3a, 0x66903f, 0x4e7334, 0x6f9446],
  [0x6a9a3e, 0x78a84a, 0x5f8f38],
  [0x2f5a2e, 0x386636, 0x2a4f2a],
  [0x6f8f45, 0x7d9a4e, 0x657f3e],
];
