// DTD: the city as the game's physics sees it, built from WorldData: the
// road network (with I-4 up on its viaduct), the lakes, and everything solid
// (buildings, landmarks, tree trunks). Pure logic, no three.js: the client
// and the tests share it.

import {
  HWY_HEIGHT,
  ROAD_SPEC,
  SIDEWALK,
  type RoadKind,
  type WorldData,
} from "./WorldData";

export interface Edge {
  id: number;
  a: number;
  b: number;
  kind: RoadKind;
  half: number;
  name: string;
  /** Points a..b, flat x,y. */
  pts: Float64Array;
  /** Distance along the edge at each point. */
  cum: Float64Array;
  len: number;
  ha: number;
  hb: number;
  /** Up on the viaduct (or climbing to it) at either end. */
  raised: boolean;
}

export interface Node {
  x: number;
  y: number;
  h: number;
  edges: number[];
}

export interface Surface {
  /** Height of what's underfoot. */
  h: number;
  /** The road edge (or -1 for the ground). */
  e: number;
  /** Signed distance from the road's centre line (right is +). */
  lat: number;
  /** Distance along the edge. */
  along: number;
}

export interface Solid {
  cx: number;
  cy: number;
  hw: number;
  hd: number;
  c: number;
  s: number;
  top: number;
}

const CELL = 32;
const cellKey = (gx: number, gy: number) => (gx + 4096) * 8192 + (gy + 4096);

/** Water's surface, a little below the ground. */
export const WATER_LEVEL = -0.4;
/** How deep a lake is (a car that drives in sinks this far). */
export const LAKE_DEPTH = 2.2;

export class World {
  readonly nodes: Node[] = [];
  readonly edges: Edge[] = [];
  readonly names: string[];
  private readonly segHash = new Map<number, number[]>();
  private readonly solidHash = new Map<number, number[]>();
  readonly solids: Solid[] = [];
  /** Lake raster (4 m cells). */
  private readonly water: Uint8Array;
  private readonly wx0: number;
  private readonly wy0: number;
  private readonly ww: number;
  private readonly wh: number;
  readonly edge: Float64Array;
  /** Stunt ramps: wedges you can drive up and off (x, y, facing, length, width, height). */
  readonly ramps: {
    x: number;
    y: number;
    c: number;
    s: number;
    len: number;
    wid: number;
    h: number;
  }[] = [];

  constructor(readonly data: WorldData) {
    this.names = data.names;
    for (let i = 0; i < data.nodes.length; i += 3) {
      this.nodes.push({
        x: data.nodes[i],
        y: data.nodes[i + 1],
        h: data.nodes[i + 2],
        edges: [],
      });
    }
    for (const r of data.roads) {
      const A = this.nodes[r.a];
      const B = this.nodes[r.b];
      const pts = new Float64Array(r.p.length + 4);
      pts[0] = A.x;
      pts[1] = A.y;
      pts.set(r.p, 2);
      pts[pts.length - 2] = B.x;
      pts[pts.length - 1] = B.y;
      const n = pts.length / 2;
      const cum = new Float64Array(n);
      for (let i = 1; i < n; i++) {
        cum[i] =
          cum[i - 1] +
          Math.hypot(
            pts[i * 2] - pts[i * 2 - 2],
            pts[i * 2 + 1] - pts[i * 2 - 1],
          );
      }
      const id = this.edges.length;
      const e: Edge = {
        id,
        a: r.a,
        b: r.b,
        kind: r.k,
        half: ROAD_SPEC[r.k].width / 2,
        name: r.n >= 0 ? data.names[r.n] : "",
        pts,
        cum,
        len: cum[n - 1],
        ha: A.h,
        hb: B.h,
        raised: A.h > 0.5 || B.h > 0.5,
      };
      this.edges.push(e);
      A.edges.push(id);
      if (r.b !== r.a) B.edges.push(id);
      for (let i = 1; i < n; i++) {
        const pad = e.half + SIDEWALK + 1;
        this.hashBox(
          this.segHash,
          Math.min(pts[i * 2 - 2], pts[i * 2]) - pad,
          Math.min(pts[i * 2 - 1], pts[i * 2 + 1]) - pad,
          Math.max(pts[i * 2 - 2], pts[i * 2]) + pad,
          Math.max(pts[i * 2 - 1], pts[i * 2 + 1]) + pad,
          id * 4096 + i,
        );
      }
    }
    // Buildings and landmarks are solid; trees are trunks.
    const L = data.lots;
    for (let i = 0; i < L.length; i += 7) {
      const a = L[i + 4] / 1000;
      this.addSolid(L[i], L[i + 1], L[i + 2] / 2, L[i + 3] / 2, a, L[i + 5]);
    }
    for (const p of data.pois) {
      const box = solidOfPoi(p.kind, p.w, p.d);
      if (box) {
        this.addSolid(p.x, p.y, box[0] / 2, box[1] / 2, p.rot, box[2]);
      }
      // Bongo River Golf's fake mountain, in the middle of the course
      if (p.kind === "golf") {
        const m = poiPoint(p, GOLF_MOUNTAIN.u, GOLF_MOUNTAIN.v);
        this.addSolid(
          m.x,
          m.y,
          GOLF_MOUNTAIN.half,
          GOLF_MOUNTAIN.half,
          p.rot,
          14,
        );
      }
      // a front yard's house stands at the back of the lot (Duane's,
      // Darlene's, Pam's)
      if (
        p.kind === "yard" ||
        p.kind === "prepper" ||
        p.kind === "fanhouse" ||
        p.kind === "overgrown"
      ) {
        const h = poiPoint(p, 0, p.d / 2 - 6);
        this.addSolid(h.x, h.y, 7.5, 4.5, p.rot, 5);
      }
      // Big Earl's: the shack at the back on one side
      if (p.kind === "shack") {
        const h = poiPoint(p, -p.w / 4, p.d / 2 - 5);
        this.addSolid(h.x, h.y, 6, 4, p.rot, 4);
      }
      // clubhouses, restaurants, offices: a building at the back of the lot
      const back: Record<string, [number, number, number, number]> = {
        // [v of its middle from the back, half width, half depth, height]
        village: [4.5, 7, 3.5, 4],
        village2: [7, 10, 5, 5],
        buffet: [9, -2, 8, 6],
        hq: [9, 13, 7, 15],
      };
      const bk = back[p.kind];
      if (bk) {
        const h = poiPoint(p, 0, p.d / 2 - bk[0]);
        const hw = bk[1] < 0 ? p.w / 2 + bk[1] : bk[1];
        this.addSolid(h.x, h.y, hw, bk[2], p.rot, bk[3]);
      }
      // the drop tower's mast
      if (p.kind === "droptower") {
        const m = poiPoint(p, 0, 4);
        this.addSolid(m.x, m.y, 1.8, 1.8, p.rot, 64);
      }
      // the HOA president's house: bigger, at the back of a bigger lawn
      if (p.kind === "hoa") {
        const h = poiPoint(p, 0, p.d / 2 - 7);
        this.addSolid(h.x, h.y, 8, 5, p.rot, 7);
      }
      // the Sunburn Coaster's show building, behind the track on the park's
      // outer side (the cast members' door into the tunnels is on it)
      if (p.kind === "coaster") {
        const h = poiPoint(p, 0, -(p.d / 2 + 14));
        this.addSolid(h.x, h.y, 17, 6, p.rot, 9);
      }
      // a supermarket: the store across the back, its car park in front
      if (p.kind === "market") {
        const h = poiPoint(p, 0, p.d / 2 - 9);
        this.addSolid(h.x, h.y, p.w / 2 - 1, 8, p.rot, 8);
      }
    }
    for (let i = 0; i < data.trees.length; i += 2) {
      this.addSolid(data.trees[i], data.trees[i + 1], 0.35, 0.35, 0, 6);
    }
    // Lakes, rasterised.
    const b = data.bounds;
    this.wx0 = b.minX;
    this.wy0 = b.minY;
    this.ww = Math.ceil((b.maxX - b.minX) / 4) + 1;
    this.wh = Math.ceil((b.maxY - b.minY) / 4) + 1;
    this.water = new Uint8Array(this.ww * this.wh);
    for (const w of data.water) this.fillPoly(w.p);
    this.edge = Float64Array.from(data.edge);
    for (const p of data.pois)
      if (p.kind === "ramp") this.addRamp(p.x, p.y, p.rot);
  }

  /** A wedge, its low end at (x, y), rising along `heading`. */
  addRamp(
    x: number,
    y: number,
    heading: number,
    len = 12,
    wid = 5.5,
    h = 4,
  ): void {
    this.ramps.push({
      x,
      y,
      c: Math.cos(heading),
      s: Math.sin(heading),
      len,
      wid,
      h,
    });
  }

  /** The height of a ramp's surface at (x, y), or -1 if not on one. */
  rampAt(x: number, y: number): number {
    for (const r of this.ramps) {
      const dx = x - r.x;
      const dy = y - r.y;
      const u = dx * r.c + dy * r.s;
      const v = -dx * r.s + dy * r.c;
      if (u >= 0 && u <= r.len && Math.abs(v) <= r.wid / 2)
        return (r.h * u) / r.len;
    }
    return -1;
  }

  private hashBox(
    m: Map<number, number[]>,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    v: number,
  ) {
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) {
      for (let gy = Math.floor(y0 / CELL); gy <= Math.floor(y1 / CELL); gy++) {
        const k = cellKey(gx, gy);
        let list = m.get(k);
        if (!list) m.set(k, (list = []));
        list.push(v);
      }
    }
  }

  addSolid(
    cx: number,
    cy: number,
    hw: number,
    hd: number,
    a: number,
    top: number,
  ): number {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const id = this.solids.push({ cx, cy, hw, hd, c, s, top }) - 1;
    const r = Math.abs(hw * c) + Math.abs(hd * s);
    const q = Math.abs(hw * s) + Math.abs(hd * c);
    this.hashBox(this.solidHash, cx - r, cy - q, cx + r, cy + q, id);
    return id;
  }

  private fillPoly(p: number[]) {
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 1; i < p.length; i += 2) {
      y0 = Math.min(y0, p[i]);
      y1 = Math.max(y1, p[i]);
    }
    const n = p.length / 2;
    for (
      let gy = Math.max(0, Math.floor((y0 - this.wy0) / 4));
      gy <= Math.min(this.wh - 1, Math.ceil((y1 - this.wy0) / 4));
      gy++
    ) {
      const y = this.wy0 + gy * 4 + 2;
      const xs: number[] = [];
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = p[i * 2 + 1];
        const yj = p[j * 2 + 1];
        if (yi > y !== yj > y) {
          xs.push(p[i * 2] + ((y - yi) / (yj - yi)) * (p[j * 2] - p[i * 2]));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil((xs[k] - this.wx0 - 2) / 4));
        const b = Math.min(
          this.ww - 1,
          Math.floor((xs[k + 1] - this.wx0 - 2) / 4),
        );
        for (let gx = a; gx <= b; gx++) this.water[gy * this.ww + gx] = 1;
      }
    }
  }

  /** Whether (x, y) is in a lake. */
  inWater(x: number, y: number): boolean {
    const gx = Math.floor((x - this.wx0) / 4);
    const gy = Math.floor((y - this.wy0) / 4);
    if (gx < 0 || gy < 0 || gx >= this.ww || gy >= this.wh) return false;
    return this.water[gy * this.ww + gx] === 1;
  }

  /** The height of the bare ground (the lake bed in a lake). */
  groundAt(x: number, y: number): number {
    return this.inWater(x, y) ? -LAKE_DEPTH : 0;
  }

  /** Height along an edge at a distance. */
  heightOn(e: Edge, along: number): number {
    if (!e.raised) return 0;
    const t = e.len > 0 ? along / e.len : 0;
    return e.ha + (e.hb - e.ha) * Math.min(1, Math.max(0, t));
  }

  /**
   * What's underfoot at (x, y) for something at height z: the highest road
   * deck at or a little above z, or the ground. A deck far above (the
   * viaduct seen from underneath) doesn't count.
   */
  surface(x: number, y: number, z: number, step = 1.2): Surface {
    let best: Surface = { h: this.groundAt(x, y), e: -1, lat: 0, along: 0 };
    const ramp = this.ramps.length ? this.rampAt(x, y) : -1;
    if (ramp >= 0 && ramp <= z + step)
      best = { h: ramp, e: -1, lat: 0, along: 0 };
    let bestRoad: Surface | null = null;
    const list = this.segHash.get(
      cellKey(Math.floor(x / CELL), Math.floor(y / CELL)),
    );
    if (!list) return best;
    for (const v of list) {
      const id = Math.floor(v / 4096);
      const i = v % 4096;
      const e = this.edges[id];
      const ax = e.pts[i * 2 - 2];
      const ay = e.pts[i * 2 - 1];
      const bx = e.pts[i * 2];
      const by = e.pts[i * 2 + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const L2 = dx * dx + dy * dy;
      if (L2 === 0) continue;
      let t = ((x - ax) * dx + (y - ay) * dy) / L2;
      // a little past the ends, so joints have no gaps
      if (t < -0.02 || t > 1.02) {
        if (!e.raised) continue;
        if (t < -0.15 || t > 1.15) continue;
      }
      t = Math.max(0, Math.min(1, t));
      const L = Math.sqrt(L2);
      const lat = ((x - ax) * dy - (y - ay) * dx) / L;
      const half = e.half + (e.raised ? 0.5 : SIDEWALK);
      if (Math.abs(lat) > half) continue;
      const along = e.cum[i - 1] + t * L;
      const h = this.heightOn(e, along);
      if (e.raised) {
        if (h > z + step) continue; // overhead
        if (!bestRoad || h > bestRoad.h) {
          bestRoad = { h, e: id, lat, along };
        }
      } else if (
        !bestRoad ||
        (bestRoad.h <= 0.01 && Math.abs(lat) < Math.abs(bestRoad.lat))
      ) {
        bestRoad = { h, e: id, lat, along };
      }
    }
    if (bestRoad && bestRoad.h >= best.h - 0.01) best = bestRoad;
    return best;
  }

  /**
   * Pushes a circle at (x, y), standing at height z, out of anything solid.
   * Returns the push, or null if it touched nothing.
   */
  pushOut(
    x: number,
    y: number,
    z: number,
    r: number,
  ): { x: number; y: number; nx: number; ny: number } | null {
    let px = 0;
    let py = 0;
    let hit = false;
    const list = this.solidHash.get(
      cellKey(Math.floor(x / CELL), Math.floor(y / CELL)),
    );
    if (!list) return null;
    for (const id of list) {
      const b = this.solids[id];
      if (z > b.top - 0.2) continue;
      const qx = x + px;
      const qy = y + py;
      // into the box's frame
      const ox = qx - b.cx;
      const oy = qy - b.cy;
      const u = ox * b.c + oy * b.s;
      const v = -ox * b.s + oy * b.c;
      const cu = Math.max(-b.hw, Math.min(b.hw, u));
      const cv = Math.max(-b.hd, Math.min(b.hd, v));
      let du = u - cu;
      let dv = v - cv;
      const d = Math.hypot(du, dv);
      if (d >= r) continue;
      let push: number;
      if (d > 1e-6) {
        du /= d;
        dv /= d;
        push = r - d;
      } else {
        // inside: out the nearest side
        const ex = b.hw - Math.abs(u);
        const ey = b.hd - Math.abs(v);
        if (ex < ey) {
          du = Math.sign(u) || 1;
          dv = 0;
          push = ex + r;
        } else {
          du = 0;
          dv = Math.sign(v) || 1;
          push = ey + r;
        }
      }
      px += (du * b.c - dv * b.s) * push;
      py += (du * b.s + dv * b.c) * push;
      hit = true;
    }
    if (!hit) return null;
    const L = Math.hypot(px, py) || 1;
    return { x: px, y: py, nx: px / L, ny: py / L };
  }

  /** Whether (x, y, z) is inside something solid (a building, say). */
  solidAt(x: number, y: number, z: number): boolean {
    const list = this.solidHash.get(
      cellKey(Math.floor(x / CELL), Math.floor(y / CELL)),
    );
    if (!list) return false;
    for (const id of list) {
      const b = this.solids[id];
      if (z > b.top) continue;
      const ox = x - b.cx;
      const oy = y - b.cy;
      const u = ox * b.c + oy * b.s;
      const v = -ox * b.s + oy * b.c;
      if (Math.abs(u) <= b.hw && Math.abs(v) <= b.hd) return true;
    }
    return false;
  }

  /** Whether (x, y) is inside the city's edge. */
  inside(x: number, y: number): boolean {
    const p = this.edge;
    let inside = false;
    const n = p.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = p[i * 2 + 1];
      const yj = p[j * 2 + 1];
      if (
        yi > y !== yj > y &&
        x < ((p[j * 2] - p[i * 2]) * (y - yi)) / (yj - yi) + p[i * 2]
      ) {
        inside = !inside;
      }
    }
    return inside;
  }

  /** A point along an edge, `lat` metres right of its centre line. */
  pointOn(
    e: Edge,
    along: number,
    lat: number,
  ): { x: number; y: number; h: number; heading: number } {
    const a = Math.max(0, Math.min(e.len, along));
    const n = e.cum.length;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (e.cum[mid] <= a) lo = mid;
      else hi = mid;
    }
    const seg = e.cum[hi] - e.cum[lo] || 1;
    const t = (a - e.cum[lo]) / seg;
    const ax = e.pts[lo * 2];
    const ay = e.pts[lo * 2 + 1];
    const dx = e.pts[hi * 2] - ax;
    const dy = e.pts[hi * 2 + 1] - ay;
    const L = Math.hypot(dx, dy) || 1;
    // right of travel is (dy, -dx)
    return {
      x: ax + dx * t + (dy / L) * lat,
      y: ay + dy * t - (dx / L) * lat,
      h: this.heightOn(e, a),
      heading: Math.atan2(dy, dx),
    };
  }

  /** The nearest at-grade road to (x, y), within `max` metres. */
  nearestRoad(
    x: number,
    y: number,
    max = 200,
    raised = false,
  ): { e: number; along: number; dist: number } | null {
    let best = null as { e: number; along: number; dist: number } | null;
    const r = Math.ceil(max / CELL);
    const gx0 = Math.floor(x / CELL);
    const gy0 = Math.floor(y / CELL);
    const seen = new Set<number>();
    for (let ring = 0; ring <= r; ring++) {
      for (let gx = gx0 - ring; gx <= gx0 + ring; gx++) {
        for (let gy = gy0 - ring; gy <= gy0 + ring; gy++) {
          if (Math.max(Math.abs(gx - gx0), Math.abs(gy - gy0)) !== ring)
            continue;
          for (const v of this.segHash.get(cellKey(gx, gy)) ?? []) {
            if (seen.has(v)) continue;
            seen.add(v);
            const id = Math.floor(v / 4096);
            const i = v % 4096;
            const e = this.edges[id];
            if (e.kind === "path") continue;
            if (e.raised !== raised) continue;
            const ax = e.pts[i * 2 - 2];
            const ay = e.pts[i * 2 - 1];
            const dx = e.pts[i * 2] - ax;
            const dy = e.pts[i * 2 + 1] - ay;
            const L2 = dx * dx + dy * dy || 1;
            const t = Math.max(
              0,
              Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2),
            );
            const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
            if (d < max && (!best || d < best.dist)) {
              best = {
                e: id,
                along: e.cum[i - 1] + t * Math.sqrt(L2),
                dist: d,
              };
            }
          }
        }
      }
      if (best && best.dist < ring * CELL) break;
    }
    return best;
  }

  /** The street name at (x, y), if on one. */
  streetAt(x: number, y: number): string {
    const s = this.surface(x, y, 100, 200);
    if (s.e >= 0) return this.edges[s.e].name;
    const n = this.nearestRoad(x, y, 40);
    return n ? this.edges[n.e].name : "";
  }

  /** The district whose outline holds (x, y), or the nearest by centre. */
  districtAt(x: number, y: number): string {
    // the small ones first (they sit inside the big ones)
    const ds = [...this.data.districts].sort(
      (a, b) => polyArea(a.p) - polyArea(b.p),
    );
    for (const d of ds) if (inPoly(d.p, x, y)) return d.name;
    return "";
  }
}

export function inPoly(p: ArrayLike<number>, x: number, y: number): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const yi = p[i * 2 + 1];
    const yj = p[j * 2 + 1];
    if (
      yi > y !== yj > y &&
      x < ((p[j * 2] - p[i * 2]) * (y - yi)) / (yj - yi) + p[i * 2]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function polyArea(p: number[]): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    a += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
  }
  return Math.abs(a / 2);
}

/**
 * What of a landmark is solid: [width, depth, height] of its core, or null
 * for the ones you can walk or drive through (plazas, parking, the park).
 */
/** Where the golf course's mountain stands, in the course's own frame. */
export const GOLF_MOUNTAIN = { u: -16, v: -4, half: 8 };

/** A point in a landmark's own frame (u along its rotation, v across) in the world. */
export function poiPoint(
  p: { x: number; y: number; rot: number },
  u: number,
  v: number,
): { x: number; y: number } {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return { x: p.x + u * c - v * s, y: p.y + u * s + v * c };
}

export function solidOfPoi(
  kind: string,
  w: number,
  d: number,
): [number, number, number] | null {
  switch (kind) {
    case "civic":
    case "hospital":
    case "police":
    case "arena":
    case "opera":
    case "tower":
    case "convention":
    case "flip":
    case "shop":
      return [w, d, 40];
    case "fountain":
      // the island it stands on, out in the lake
      return [w * 0.75, d * 0.75, 4];
    case "wheel":
      return [w * 0.3, d * 0.3, 8];
    case "spire":
      return [w * 0.5, d * 0.5, 60];
    case "kiosk":
      return [w * 0.6, d * 0.6, 3];
    default:
      return null;
  }
}

export { HWY_HEIGHT };
