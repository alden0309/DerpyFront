// DTD: builds Derp Theft Dorpu's city (src/dorpu/world/orlando.json) from
// the Census's TIGER/Line 2024 files: Orange County's roads, and the area
// water of Orange, Seminole, Osceola and Lake counties. The roads and lakes
// are real; the squeeze (Warp.ts), the buildings, the landmarks and every
// business are the game's own.
//
//   npx tsx scripts/dorpu/build-map.ts <roads base> <water base>... \
//     [--out src/dorpu/world/orlando.json] [--svg sketch.svg]
//
// A base is a path without its extension (.shp and .dbf beside it), e.g.
// .../tl_2024_12095_roads. The files are only read as data.

import fs from "node:fs";
import path from "node:path";
import type {
  DistrictDef,
  PoiDef,
  RoadDef,
  RoadKind,
  WaterDef,
  WorldData,
} from "../../src/dorpu/engine/WorldData";
import {
  HWY_HEIGHT,
  LOT_STYLES,
  ROAD_SPEC,
  SIDEWALK,
} from "../../src/dorpu/engine/WorldData";
import { readShapefile, type ShapeRecord } from "./Shapefile";
import { corridor, corridorOf, warp } from "./Warp";

type Pt = [number, number];

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const OUT = flag("--out") ?? "src/dorpu/world/orlando.json";
const SVG = flag("--svg");
const [ROADS, ...WATERS] = args;
if (!ROADS || WATERS.length === 0) {
  console.error("usage: build-map.ts <roads base> <water base>...");
  process.exit(1);
}

const SEED = 0x0d0e_f00d;

// --------------------------------------------------------------- the area

/** The playable city, in real corridor kilometres (along, across). */
const AREA = { u0: -2.3, u1: 19.7, v0: -3.0, v1: 3.3 };
const inArea = (u: number, v: number) =>
  u >= AREA.u0 && u <= AREA.u1 && v >= AREA.v0 && v <= AREA.v1;

/** Wonderwhelm, the theme park, has its own layout (real roads cleared). */
const PARK = { u0: 16.9, u1: 19.7, v0: 1.25, v1: 3.3 };
const inPark = (u: number, v: number) =>
  u >= PARK.u0 && u <= PARK.u1 && v >= PARK.v0 && v <= PARK.v1;

type Region = "downtown" | "idrive" | "gap";
function regionOf(u: number): Region {
  if (u < 2.4) return "downtown";
  if (u > 11.2) return "idrive";
  return "gap";
}

// ------------------------------------------------------------ road names

/** "S Orange Ave" -> "Orange Ave" (for matching). */
function baseName(full: string): string {
  return full
    .replace(/^(N|S|E|W|NE|NW|SE|SW) /, "")
    .replace(/ (N|S|E|W)$/, "")
    .trim();
}

/** Names the game shows differently (no brand names on the map). */
const RENAME: Record<string, string> = {
  "Universal Blvd": "Universe Blvd",
  "I- 4": "I-4",
  "Orange Blossom Trl": "Orange Blossom Trail",
};

const DOWNTOWN_ST = new Set([
  "Orange Ave",
  "Church St",
  "Central Blvd",
  "Pine St",
  "Washington St",
  "Jefferson St",
  "Livingston St",
  "Robinson St",
  "Amelia St",
  "Colonial Dr",
  "Rosalind Ave",
  "Magnolia Ave",
  "Garland Ave",
  "Hughey Ave",
  "Eola Dr",
  "Summerlin Ave",
  "South St",
  "Anderson St",
  "Gore St",
  "Division Ave",
  "Parramore Ave",
  "Westmoreland Dr",
  "Concord St",
  "Mills Ave",
  "Hyer Ave",
  "Highland Ave",
  "Lake Ave",
  "Jackson St",
  "Lucerne Ter",
  "Delaney Ave",
  "Ridgewood St",
  "Osceola Ave",
  "Lake Lucerne Cir",
  "Lucerne Cir",
  "Columbia St",
  "Kaley St",
  "Michigan St",
  "Princeton St",
  "Marks St",
  "Livingston Ave",
  "Hillcrest St",
  "Lake Dot Cir",
]);
const DOWNTOWN_ART = new Set([
  "Orange Ave",
  "Colonial Dr",
  "Mills Ave",
  "Anderson St",
  "Robinson St",
  "South St",
  "Westmoreland Dr",
  "Rosalind Ave",
  "Magnolia Ave",
  "Garland Ave",
  "Division Ave",
]);

const IDRIVE_ST = new Set([
  "International Dr",
  "Universal Blvd",
  "Sand Lake Rd",
  "Kirkman Rd",
  "Major Blvd",
  "Destination Pkwy",
  "Pointe Plaza Ave",
  "Westwood Blvd",
  "Carrier Dr",
  "Convention Way",
  "Turkey Lake Rd",
  "Grand National Dr",
  "Oak Ridge Rd",
  "Del Verde Way",
  "Austrian Row",
  "Republic Dr",
  "Vineland Rd",
  "Dr Phillips Blvd",
  "Canada Ave",
  "Wallace Rd",
  "Tradeshow Blvd",
  "Exhibit Dr",
  "Orangewood Blvd",
  "Westpointe Blvd",
  "Via Dellagio Way",
  "American Way",
  "Jamaican Ct",
  "Hawaiian Ct",
  "Samoan Ct",
  "Austrian Ct",
  "Restaurant Row",
  "Della Dr",
  "Apopka Vineland Rd",
  "Municipal Dr",
  "Sand Lake Commons Blvd",
  "Grand Cypress Rd",
  "Stoneywood Way",
]);
const IDRIVE_ART = new Set([
  "International Dr",
  "Universal Blvd",
  "Sand Lake Rd",
  "Kirkman Rd",
  "Turkey Lake Rd",
  "Vineland Rd",
  "Dr Phillips Blvd",
  "Apopka Vineland Rd",
  "Destination Pkwy",
]);

const GAP_ART = new Set([
  "Kirkman Rd",
  "John Young Pkwy",
  "Orange Blossom Trl",
  "Conroy Rd",
  "Vineland Rd",
  "Turkey Lake Rd",
  "Colonial Dr",
  "Michigan St",
  "Holden Ave",
  "Oak Ridge Rd",
  "Sand Lake Rd",
  "Old Winter Garden Rd",
  "Mercy Dr",
  "Gore St",
  "Lake Underhill Rd",
  "Americana Blvd",
  "Universal Blvd",
  "Millenia Blvd",
  "Grand National Dr",
  "Texas Ave",
  "Rio Grande Ave",
  "Orange Ave",
  "Westmoreland Dr",
  "Columbia St",
  "Kaley St",
  "Church St",
  "Silver Star Rd",
]);

/** A street name over a route number when a road has both. */
function nameScore(n: string): number {
  if (!n) return 0;
  if (/^(State Hwy|US Hwy|Co Rd|Alt Rte|State Rd)/.test(n)) return 1;
  return 2;
}

// ------------------------------------------------------------ selecting

const raw = readShapefile(ROADS);
const key = (p: Pt) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

function selectKind(r: ShapeRecord, u: number, v: number): RoadKind | null {
  const m = r.attrs.MTFCC;
  const full = r.attrs.FULLNAME ?? "";
  const b = baseName(full);
  if (!inArea(u, v) || inPark(u, v)) return null;
  if (m === "S1100") return full === "I- 4" ? "hwy" : null;
  if (m === "S1630") return "ramp";
  const region = regionOf(u);
  if (region === "downtown") {
    if (DOWNTOWN_ART.has(b)) return "art";
    if (DOWNTOWN_ST.has(b)) return "st";
    if (m === "S1200") return "art";
    return null;
  }
  if (region === "idrive") {
    if (IDRIVE_ART.has(b)) return "art";
    if (IDRIVE_ST.has(b)) return "st";
    return null;
  }
  if (GAP_ART.has(b)) return "art";
  if (m === "S1200") return "art";
  return null;
}

// Segment-level: overlapping features (a road with route numbers too) keep
// one copy, under its street name.
interface Seg {
  a: Pt;
  b: Pt;
  name: string;
  score: number;
  kind: RoadKind;
}
const segs = new Map<string, Seg>();
const KIND_RANK: Record<RoadKind, number> = {
  hwy: 5,
  art: 4,
  st: 3,
  ramp: 2,
  path: 1,
};
let i4Taken = false;
for (const r of raw) {
  if (r.attrs.FULLNAME === "I- 4") {
    // I-4 comes as its two carriageways: the game builds it as one road.
    if (i4Taken) continue;
    i4Taken = true;
  }
  for (const part of r.parts) {
    for (let i = 1; i < part.length; i++) {
      const a = part[i - 1];
      const b = part[i];
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const [u, v] = corridorOf(mid[0], mid[1]);
      const kind = selectKind(r, u, v);
      if (kind === null) continue;
      const ka = key(a);
      const kb = key(b);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const name = r.attrs.FULLNAME ?? "";
      const score = nameScore(name) * 10 + KIND_RANK[kind];
      const had = segs.get(k);
      if (had) {
        // the better name; the bigger road
        if (KIND_RANK[kind] > KIND_RANK[had.kind]) had.kind = kind;
        if (score > had.score) {
          had.name = name;
          had.score = score;
        }
        continue;
      }
      segs.set(k, { a, b, name, score, kind });
    }
  }
}

// Ramps: only the ones that join I-4 to a road the game keeps.
{
  const touch = new Map<string, Set<RoadKind>>();
  for (const s of segs.values()) {
    for (const p of [s.a, s.b]) {
      const k = key(p);
      if (!touch.has(k)) touch.set(k, new Set());
      touch.get(k)!.add(s.kind);
    }
  }
  // ramp components
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let x = k;
    while (parent.get(x) !== x) x = parent.get(x)!;
    parent.set(k, x);
    return x;
  };
  const ramps = [...segs.entries()].filter(([, s]) => s.kind === "ramp");
  for (const [, s] of ramps) {
    for (const p of [s.a, s.b]) {
      const k = key(p);
      if (!parent.has(k)) parent.set(k, k);
    }
    parent.set(find(key(s.a)), find(key(s.b)));
  }
  const hasHwy = new Set<string>();
  const hasStreet = new Set<string>();
  for (const k of parent.keys()) {
    const kinds = touch.get(k)!;
    const root = find(k);
    if (kinds.has("hwy")) hasHwy.add(root);
    if (kinds.has("art") || kinds.has("st")) hasStreet.add(root);
  }
  for (const [k, s] of ramps) {
    const root = find(key(s.a));
    if (!hasHwy.has(root) || !hasStreet.has(root)) segs.delete(k);
  }
}

// ------------------------------------------------------------ the graph

// Nodes: points shared by more than two segments, or ends, or a change of
// name or kind. Everything is warped into game metres here.
const deg = new Map<string, number>();
for (const s of segs.values()) {
  for (const p of [s.a, s.b]) deg.set(key(p), (deg.get(key(p)) ?? 0) + 1);
}
const adj = new Map<string, Seg[]>();
for (const s of segs.values()) {
  for (const p of [s.a, s.b]) {
    const k = key(p);
    if (!adj.has(k)) adj.set(k, []);
    adj.get(k)!.push(s);
  }
}
const isNode = (k: string) => {
  const list = adj.get(k)!;
  if (list.length !== 2) return true;
  return list[0].name !== list[1].name || list[0].kind !== list[1].kind;
};

interface Chain {
  a: string;
  b: string;
  name: string;
  kind: RoadKind;
  pts: Pt[]; // game metres, a..b inclusive
}
const used = new Set<Seg>();
const chains: Chain[] = [];
const warpedOf = new Map<string, Pt>();
const W = (p: Pt): Pt => {
  const k = key(p);
  let w = warpedOf.get(k);
  if (!w) {
    w = warp(p[0], p[1]);
    warpedOf.set(k, w);
  }
  return w;
};
for (const [k0] of adj) {
  if (!isNode(k0)) continue;
  for (const s0 of adj.get(k0)!) {
    if (used.has(s0)) continue;
    const pts: Pt[] = [W(key(s0.a) === k0 ? s0.a : s0.b)];
    let s = s0;
    let at = k0;
    for (;;) {
      used.add(s);
      const next = key(s.a) === at ? s.b : s.a;
      pts.push(W(next));
      at = key(next);
      if (isNode(at)) break;
      const nx = adj.get(at)!.find((x) => !used.has(x));
      if (!nx) break;
      s = nx;
    }
    chains.push({ a: k0, b: at, name: s0.name, kind: s0.kind, pts });
  }
}
// loops with no node at all (rare): skipped

/** Douglas-Peucker. */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    const dx = bx - ax;
    const dy = by - ay;
    const L = Math.hypot(dx, dy) || 1;
    let best = -1;
    let bi = -1;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((pts[k][0] - ax) * dy - (pts[k][1] - ay) * dx) / L;
      if (d > best) {
        best = d;
        bi = k;
      }
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([i, bi], [bi, j]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

// Merge nodes that the squeeze has put almost on top of each other (a
// divided road's two crossings, say).
const nodeKeys = [...new Set(chains.flatMap((c) => [c.a, c.b]))];
const nodePos = new Map(
  nodeKeys.map((k) => [k, W(k.split(",").map(Number) as Pt)]),
);
const rep = new Map<string, string>();
// I-4's own nodes never merge with the streets under it (or a street would
// climb onto the viaduct): only nodes on the same level do.
const level = new Map<string, number>();
for (const c of chains) {
  for (const k of [c.a, c.b]) {
    const v = c.kind === "hwy" ? 2 : c.kind === "ramp" ? 1 : 0;
    level.set(k, Math.max(level.get(k) ?? 0, v));
  }
}
{
  const cell = 6;
  const grid = new Map<string, string[]>();
  const findRep = (k: string): string => {
    let x = k;
    while (rep.get(x) !== undefined && rep.get(x) !== x) x = rep.get(x)!;
    return x;
  };
  for (const k of nodeKeys) {
    rep.set(k, k);
    const [x, y] = nodePos.get(k)!;
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const o of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
          const [ox, oy] = nodePos.get(o)!;
          if (
            Math.hypot(ox - x, oy - y) < cell &&
            level.get(o) === level.get(k)
          ) {
            const ra = findRep(o);
            const rb = findRep(k);
            if (ra !== rb) rep.set(rb, ra);
          }
        }
      }
    }
    const g = `${gx},${gy}`;
    if (!grid.has(g)) grid.set(g, []);
    grid.get(g)!.push(k);
  }
  for (const k of nodeKeys) rep.set(k, findRep(k));
}

const nodeIndex = new Map<string, number>();
const nodes: number[] = [];
const nodeKind = new Map<number, Set<RoadKind>>();
function nodeOf(k: string): number {
  const r = rep.get(k)!;
  let i = nodeIndex.get(r);
  if (i === undefined) {
    i = nodes.length / 3;
    const [x, y] = nodePos.get(r)!;
    nodes.push(round(x), round(y), 0);
    nodeIndex.set(r, i);
  }
  return i;
}
function round(v: number) {
  return Math.round(v * 10) / 10;
}

const names: string[] = [];
const nameIdx = new Map<string, number>();
function nameOf(full: string): number {
  if (!full) return -1;
  const b = baseName(full);
  const shown = RENAME[b] ?? RENAME[full] ?? b;
  if (/^(State Hwy|US Hwy|Co Rd)/.test(shown)) return -1;
  let i = nameIdx.get(shown);
  if (i === undefined) {
    i = names.length;
    names.push(shown);
    nameIdx.set(shown, i);
  }
  return i;
}

const roads: RoadDef[] = [];
const seen = new Set<string>();
for (const c of chains) {
  const a = nodeOf(c.a);
  const b = nodeOf(c.b);
  const pts = simplify(c.pts, c.kind === "hwy" ? 2.5 : 1.2);
  const len = pts.reduce(
    (s, p, i) =>
      i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0,
    0,
  );
  if (a === b && len < 30) continue;
  if (len < 2) continue;
  const sig = a < b ? `${a}-${b}-${c.kind}` : `${b}-${a}-${c.kind}`;
  if (pts.length === 2 && seen.has(sig)) continue;
  seen.add(sig);
  for (const n of [a, b]) {
    if (!nodeKind.has(n)) nodeKind.set(n, new Set());
    nodeKind.get(n)!.add(c.kind);
  }
  roads.push({
    a,
    b,
    k: c.kind,
    n: nameOf(c.name),
    p: pts.slice(1, -1).flatMap(([x, y]) => [round(x), round(y)]),
  });
}

// A street that meets I-4's line in the data passes under it here: it
// gets a node of its own on the ground (only ramps climb).
{
  const twin = new Map<number, number>();
  for (const r of roads) {
    if (r.k !== "st" && r.k !== "art") continue;
    for (const end of ["a", "b"] as const) {
      const n = r[end];
      if (!nodeKind.get(n)?.has("hwy")) continue;
      let t = twin.get(n);
      if (t === undefined) {
        t = nodes.length / 3;
        nodes.push(nodes[n * 3], nodes[n * 3 + 1], 0);
        twin.set(n, t);
        nodeKind.set(t, new Set());
      }
      nodeKind.get(t)!.add(r.k);
      r[end] = t;
    }
  }
  for (const [n] of twin) {
    const still = roads.some(
      (r) => (r.a === n || r.b === n) && r.k !== "st" && r.k !== "art",
    );
    if (still)
      nodeKind.set(
        n,
        new Set(roads.filter((r) => r.a === n || r.b === n).map((r) => r.k)),
      );
  }
}

// Heights: I-4 runs up on its viaduct; a ramp climbs from the street to it.
for (const [n, kinds] of nodeKind) {
  if (kinds.has("hwy")) nodes[n * 3 + 2] = HWY_HEIGHT;
}
{
  // ramp nodes that touch neither: by distance along the ramps
  const rampAdj = new Map<number, { to: number; len: number }[]>();
  const lenOf = (r: RoadDef) => {
    const p = [
      nodes[r.a * 3],
      nodes[r.a * 3 + 1],
      ...r.p,
      nodes[r.b * 3],
      nodes[r.b * 3 + 1],
    ];
    let s = 0;
    for (let i = 2; i < p.length; i += 2)
      s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    return s;
  };
  for (const r of roads) {
    if (r.k !== "ramp") continue;
    const len = lenOf(r);
    for (const [x, y] of [
      [r.a, r.b],
      [r.b, r.a],
    ]) {
      if (!rampAdj.has(x)) rampAdj.set(x, []);
      rampAdj.get(x)!.push({ to: y, len });
    }
  }
  const dist = (from: (n: number) => boolean) => {
    const d = new Map<number, number>();
    const q: number[] = [];
    for (const n of rampAdj.keys()) {
      if (from(n)) {
        d.set(n, 0);
        q.push(n);
      }
    }
    while (q.length) {
      q.sort((a, b) => d.get(b)! - d.get(a)!);
      const n = q.pop()!;
      for (const e of rampAdj.get(n) ?? []) {
        const nd = d.get(n)! + e.len;
        if (nd < (d.get(e.to) ?? Infinity)) {
          d.set(e.to, nd);
          q.push(e.to);
        }
      }
    }
    return d;
  };
  const isHwy = (n: number) => nodeKind.get(n)!.has("hwy");
  const isStreet = (n: number) =>
    nodeKind.get(n)!.has("art") || nodeKind.get(n)!.has("st");
  const dh = dist(isHwy);
  const ds = dist(isStreet);
  for (const n of rampAdj.keys()) {
    if (isHwy(n) || isStreet(n)) continue;
    const a = dh.get(n) ?? Infinity;
    const b = ds.get(n) ?? Infinity;
    if (a === Infinity || b === Infinity) continue;
    nodes[n * 3 + 2] = round((HWY_HEIGHT * b) / (a + b));
  }
}

// ------------------------------------------------------------ the water

const water: WaterDef[] = [];
const waterNames: string[] = [];
function ringArea(r: Pt[]) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
const LAKE_RENAME: Record<string, string> = {};
function lakeName(n: string) {
  const full = n.replace(/^Lk /, "Lake ").replace(/ Lk$/, " Lake");
  return LAKE_RENAME[full] ?? full;
}
for (const base of WATERS) {
  for (const r of readShapefile(base)) {
    const ring = r.parts[0];
    if (!ring || ring.length < 4) continue;
    const c = ring.reduce(
      (s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length],
      [0, 0],
    );
    const [u, v] = corridorOf(c[0], c[1]);
    if (!inArea(u - 0.2, v) && !inArea(u + 0.2, v)) continue;
    const realArea = Math.abs(
      ringArea(ring.map(([lon, lat]) => [lon * 97_860, lat * 110_950] as Pt)),
    );
    const name = r.attrs.FULLNAME ?? "";
    if (realArea < (name ? 25_000 : 60_000)) continue;
    if (r.attrs.MTFCC === "H3010" && realArea < 200_000) continue; // creeks
    // a closed ring: simplified as two halves (its ends are the same point)
    const all = ring.map(([lon, lat]) => warp(lon, lat));
    const mid = Math.floor(all.length / 2);
    let pts = [
      ...simplify(all.slice(0, mid + 1), 1.0).slice(0, -1),
      ...simplify(all.slice(mid), 1.0),
    ];
    if (pts.length > 2 && key(pts[0]) === key(pts[pts.length - 1]))
      pts = pts.slice(0, -1);
    if (pts.length < 3) continue;
    if (ringArea(pts) < 0) pts.reverse();
    if (Math.abs(ringArea(pts)) < 400) continue;
    let n = -1;
    if (name) {
      const shown = lakeName(name);
      n = waterNames.indexOf(shown);
      if (n < 0) n = waterNames.push(shown) - 1;
    }
    water.push({ n, p: pts.flatMap(([x, y]) => [round(x), round(y)]) });
  }
}

// ------------------------------------------------------------ landmarks

const at = (lon: number, lat: number): Pt => warp(lon, lat);
const P = (
  id: string,
  name: string,
  kind: string,
  [x, y]: Pt,
  w: number,
  d: number,
  rot = 0,
): PoiDef => ({ id, name, kind, x: round(x), y: round(y), rot, w, d });

// The corridor runs SSW, so I-Drive's buildings face it.
const DRIVE_ROT = Math.atan2(-12_759, -8_807) + Math.PI / 2;

const pois: PoiDef[] = [
  P(
    "eola_fountain",
    "The Lake Eola Fountain",
    "fountain",
    at(-81.37305, 28.5431),
    22,
    22,
  ),
  P("city_hall", "City Hall", "civic", at(-81.3797, 28.5416), 34, 28),
  P(
    "church_street",
    "Church Street Strip",
    "plaza",
    at(-81.3809, 28.5404),
    48,
    22,
  ),
  P("arena", "Swamp Wizards Arena", "arena", at(-81.3839, 28.5392), 78, 64),
  P(
    "opera",
    "The Big Glass Opera Thing",
    "opera",
    at(-81.3765, 28.5383),
    48,
    40,
  ),
  P(
    "courthouse",
    "Orange-ish County Courthouse",
    "tower",
    at(-81.3761, 28.5465),
    34,
    34,
  ),
  P(
    "bus_station",
    "LUMP Central Bus Station",
    "station",
    at(-81.3829, 28.5468),
    40,
    26,
  ),
  P(
    "wheel",
    "The Big Spinny",
    "wheel",
    at(-81.468, 28.4433),
    60,
    60,
    DRIVE_ROT,
  ),
  P(
    "spinster_plaza",
    "Spinster Plaza",
    "plaza",
    at(-81.4689, 28.443),
    70,
    40,
    DRIVE_ROT,
  ),
  P(
    "convention",
    "Orange-ish County Convenshun Center",
    "convention",
    at(-81.4672, 28.4245),
    120,
    260,
    DRIVE_ROT,
  ),
  P(
    "flip_house",
    "The Flip-Flop House",
    "flip",
    at(-81.4704, 28.4363),
    34,
    34,
    DRIVE_ROT,
  ),
  P(
    "souvenirs",
    "Souvenir Galaxy",
    "shop",
    at(-81.46, 28.463),
    60,
    40,
    DRIVE_ROT,
  ),
  P(
    "timeshare",
    "Dez's Dream Timeshares",
    "kiosk",
    at(-81.4713, 28.4488),
    16,
    10,
    DRIVE_ROT,
  ),
  P(
    "bongo_golf",
    "Bongo River Golf",
    "golf",
    at(-81.4724, 28.44),
    110,
    80,
    DRIVE_ROT,
  ),
];

// Places on a road, facing along it (stunt ramps, quest spots): the
// nearest point of the nearest street to a real lon/lat.
function onRoad(
  id: string,
  name: string,
  kind: string,
  lon: number,
  lat: number,
  minLen = 0,
): PoiDef {
  const [tx, ty] = at(lon, lat);
  let best: { d: number; x: number; y: number; rot: number } | null = null;
  for (const r of roads) {
    if (r.k !== "art" && r.k !== "st") continue;
    const pts = roadPts(r);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < minLen) continue;
      const t = Math.max(
        0.3,
        Math.min(
          0.7,
          ((tx - ax) * (bx - ax) + (ty - ay) * (by - ay)) / (L * L),
        ),
      );
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const d = Math.hypot(x - tx, y - ty);
      if (!best || d < best.d)
        best = { d, x, y, rot: Math.atan2(by - ay, bx - ax) };
    }
  }
  return P(id, name, kind, [best!.x, best!.y], 6, 12, best!.rot);
}

// Wonderwhelm: laid out by hand in the corridor's frame.
const parkC = corridor(18.35, 2.3);
const parkPoly = [
  corridor(PARK.u0 + 0.1, PARK.v0 + 0.1),
  corridor(PARK.u1 - 0.05, PARK.v0 + 0.1),
  corridor(PARK.u1 - 0.05, PARK.v1 - 0.1),
  corridor(PARK.u0 + 0.1, PARK.v1 - 0.1),
];
pois.push(
  P(
    "park_gate",
    "Wonderwhelm Main Gate",
    "gate",
    corridor(17.2, 2.3),
    40,
    16,
    DRIVE_ROT,
  ),
  P("flamingo_spire", "The Flamingo Spire", "spire", parkC, 40, 40, DRIVE_ROT),
  P(
    "coaster",
    "The Sunburn Coaster",
    "coaster",
    corridor(19.0, 2.9),
    120,
    60,
    DRIVE_ROT,
  ),
  P(
    "lazy_river",
    "Lazy Gator River",
    "river",
    corridor(18.9, 1.65),
    90,
    40,
    DRIVE_ROT,
  ),
  P(
    "park_lot",
    "Wonderwhelm Parking (Zone Despair)",
    "parking",
    corridor(16.55, 2.4),
    120,
    80,
    DRIVE_ROT,
  ),
);

// Park roads: a loop inside the fence, joined to the nearest real road.
{
  const loop: Pt[] = [];
  const N = 28;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    loop.push(corridor(18.35 + 1.15 * Math.cos(t), 2.28 + 0.9 * Math.sin(t)));
  }
  const first = nodes.length / 3;
  for (let i = 0; i < 4; i++) {
    const p = loop[(i * N) / 4];
    nodes.push(round(p[0]), round(p[1]), 0);
  }
  const nm = nameOf("Wonderwhelm Way");
  for (let q = 0; q < 4; q++) {
    const inner: number[] = [];
    for (let i = (q * N) / 4 + 1; i < ((q + 1) * N) / 4; i++)
      inner.push(round(loop[i][0]), round(loop[i][1]));
    roads.push({
      a: first + q,
      b: first + ((q + 1) % 4),
      k: "st",
      n: nm,
      p: inner,
    });
  }
  // the gate road: from the loop's north end to the closest real node
  const gateNode = first + 2;
  const gx = nodes[gateNode * 3];
  const gy = nodes[gateNode * 3 + 1];
  let best = -1;
  let bd = Infinity;
  for (let n = 0; n < first; n++) {
    if (nodes[n * 3 + 2] !== 0) continue;
    const d = Math.hypot(nodes[n * 3] - gx, nodes[n * 3 + 1] - gy);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  if (best >= 0)
    roads.push({
      a: gateNode,
      b: best,
      k: "art",
      n: nameOf("Wonderwhelm Way"),
      p: [],
    });
}

// Districts, for the map and the "you are here" banner.
const D = (id: string, name: string, c: Pt, poly: Pt[]): DistrictDef => ({
  id,
  name,
  x: round(c[0]),
  y: round(c[1]),
  p: poly.flatMap(([x, y]) => [round(x), round(y)]),
});
const box = (u0: number, u1: number, v0: number, v1: number): Pt[] => [
  corridor(u0, v0),
  corridor(u1, v0),
  corridor(u1, v1),
  corridor(u0, v1),
];
const districts: DistrictDef[] = [
  D("downtown", "Downtown", at(-81.3792, 28.5415), box(-1.6, 1.4, -1.5, 1.5)),
  D("eola", "Lake Eola", at(-81.3731, 28.5446), box(-0.9, 0.2, 0.6, 1.4)),
  D(
    "parramore",
    "Parramore",
    at(-81.3905, 28.5405),
    box(-0.6, 1.4, -1.6, -0.7),
  ),
  D(
    "thornton",
    "Thornton Park",
    at(-81.3685, 28.542),
    box(-1.8, -0.6, 0.6, 1.8),
  ),
  D("lucerne", "Lake Lucerne", at(-81.3815, 28.533), box(0.4, 1.6, -0.6, 0.6)),
  D(
    "obt",
    "Orange Blossom Trail",
    at(-81.3975, 28.5205),
    box(1.6, 5.5, -1.2, 0.6),
  ),
  D("corridor", "The I-4 Corridor", corridor(7, 0), box(3, 11, -1.2, 1.2)),
  D("millenia", "Millenia", corridor(8.6, 1.4), box(7, 10, 0.5, 2.4)),
  D(
    "idrive",
    "International Drive",
    at(-81.469, 28.444),
    box(11.2, 17.3, -1.4, 1.2),
  ),
  D(
    "phillips",
    "Dr. Phillips",
    at(-81.495, 28.448),
    box(11.5, 17, -2.95, -1.4),
  ),
  D("wonderwhelm", "Wonderwhelm", parkC, parkPoly),
];

// ------------------------------------------------------------ buildings

// An occupancy grid (2 m cells): roads and their sidewalks, water, the
// landmarks; then buildings, each in a cell nobody's using.
const B = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
const edgePts: Pt[] = [];
{
  const n = 24;
  const add = (u: number, v: number) => edgePts.push(corridor(u, v));
  for (let i = 0; i <= n; i++)
    add(AREA.u0 + ((AREA.u1 - AREA.u0) * i) / n, AREA.v0);
  for (let i = 1; i <= n; i++)
    add(AREA.u1, AREA.v0 + ((AREA.v1 - AREA.v0) * i) / n);
  for (let i = 1; i <= n; i++)
    add(AREA.u1 - ((AREA.u1 - AREA.u0) * i) / n, AREA.v1);
  for (let i = 1; i < n; i++)
    add(AREA.u0, AREA.v1 - ((AREA.v1 - AREA.v0) * i) / n);
}
for (const [x, y] of edgePts) {
  B.minX = Math.min(B.minX, x);
  B.minY = Math.min(B.minY, y);
  B.maxX = Math.max(B.maxX, x);
  B.maxY = Math.max(B.maxY, y);
}
const CELL = 2;
const GW = Math.ceil((B.maxX - B.minX) / CELL) + 1;
const GH = Math.ceil((B.maxY - B.minY) / CELL) + 1;
const grid = new Uint8Array(GW * GH); // 0 free, 1 road, 2 water, 3 reserved, 4 built
const gi = (x: number, y: number) => {
  const cx = Math.floor((x - B.minX) / CELL);
  const cy = Math.floor((y - B.minY) / CELL);
  if (cx < 0 || cy < 0 || cx >= GW || cy >= GH) return -1;
  return cy * GW + cx;
};

function pointInPoly(x: number, y: number, p: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

function stampPoly(poly: Pt[], v: number, pad = 0) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  for (let y = y0 - pad; y <= y1 + pad; y += CELL) {
    for (let x = x0 - pad; x <= x1 + pad; x += CELL) {
      if (pointInPoly(x, y, poly)) {
        const i = gi(x, y);
        if (i >= 0 && grid[i] < v) grid[i] = v;
      }
    }
  }
}

function stampSeg(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  half: number,
  v: number,
) {
  const L = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(L / (CELL * 0.7)));
  for (let s = 0; s <= steps; s++) {
    const x = ax + ((bx - ax) * s) / steps;
    const y = ay + ((by - ay) * s) / steps;
    const r = Math.ceil(half / CELL);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.hypot(dx * CELL, dy * CELL) > half) continue;
        const i = gi(x + dx * CELL, y + dy * CELL);
        if (i >= 0 && grid[i] < v) grid[i] = v;
      }
    }
  }
}

const roadPts = (r: RoadDef): Pt[] => {
  const out: Pt[] = [[nodes[r.a * 3], nodes[r.a * 3 + 1]]];
  for (let i = 0; i < r.p.length; i += 2) out.push([r.p[i], r.p[i + 1]]);
  out.push([nodes[r.b * 3], nodes[r.b * 3 + 1]]);
  return out;
};
pois.push(
  onRoad("comeback_ramp", "The Unfinished Ramp", "ramp", -81.408, 28.512, 90),
);

/** A place beside the nearest street, facing it (its front on the kerb). */
function besideRoad(
  id: string,
  name: string,
  kind: string,
  lon: number,
  lat: number,
  w: number,
  d: number,
): PoiDef {
  const r = onRoad(id, name, kind, lon, lat, w * 0.8);
  const [tx, ty] = at(lon, lat);
  // the side of the road the real place is on
  const nx = -Math.sin(r.rot);
  const ny = Math.cos(r.rot);
  const side = (tx - r.x) * nx + (ty - r.y) * ny >= 0 ? 1 : -1;
  const off = 8 + SIDEWALK + d / 2 + 3;
  // facing the road: the building's +y (its front) towards it
  return P(
    id,
    name,
    kind,
    [r.x + nx * off * side, r.y + ny * off * side],
    w,
    d,
    side > 0 ? r.rot : r.rot + Math.PI,
  );
}
pois.push(
  besideRoad(
    "gramma_jo",
    "Two-Wheels Golf Carts",
    "lot",
    -81.3975,
    28.5205,
    44,
    34,
  ),
  besideRoad(
    "hospital",
    "Mostly Regional Medical Center",
    "hospital",
    -81.3785,
    28.5262,
    40,
    34,
  ),
  besideRoad(
    "police_hq",
    "Orlando-ish PD Headquarters",
    "police",
    -81.3884,
    28.547,
    36,
    28,
  ),
  besideRoad(
    "sunset_shuffle",
    "Sunset Shuffle Retirement Village",
    "village",
    -81.401,
    28.496,
    40,
    30,
  ),
  // Duane Pickett's place: a bungalow with a big front yard, north of downtown
  besideRoad("duane_house", "Duane's Place", "yard", -81.3905, 28.556, 30, 28),
);

for (const r of roads) {
  const pts = roadPts(r);
  // the viaduct's pillars only: buildings stay clear of it anyway
  const half = ROAD_SPEC[r.k].width / 2 + (r.k === "path" ? 0 : SIDEWALK);
  for (let i = 1; i < pts.length; i++) {
    stampSeg(
      pts[i - 1][0],
      pts[i - 1][1],
      pts[i][0],
      pts[i][1],
      half + (r.k === "hwy" ? 4 : 0.5),
      1,
    );
  }
}
for (const w of water) {
  const poly: Pt[] = [];
  for (let i = 0; i < w.p.length; i += 2) poly.push([w.p[i], w.p[i + 1]]);
  stampPoly(poly, 2, 6);
}
stampPoly(parkPoly, 3);
// Landmarks keep off the roads. Each one that isn't meant to sit on one (a
// plaza, a gate, a ramp, the fountain in its lake, the park's own, laid out
// by hand) moves to the nearest spot to where it belongs whose footprint is
// clear and whose front faces a street, turned square to the streets round
// there. One that can't fit nearby shrinks a little (not the golf course:
// its holes are laid out to its size).
const roadOnly = grid.slice();
const ON_ROAD_KINDS = new Set(["plaza", "gate", "ramp", "fountain"]);
const HAND_PLACED = new Set([
  "park_gate",
  "flamingo_spire",
  "coaster",
  "lazy_river",
  "park_lot",
]);
function reserve(p: PoiDef): void {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  const hw = p.w / 2 + 6;
  const hd = p.d / 2 + 6;
  const corners: Pt[] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ].map(([x, y]) => [p.x + x * c - y * s, p.y + x * s + y * c]);
  stampPoly(corners, 3);
}
const SETTLE_R = 420;
const OFFSETS: Pt[] = [];
for (let oy = -SETTLE_R; oy <= SETTLE_R; oy += 4) {
  for (let ox = -SETTLE_R; ox <= SETTLE_R; ox += 4)
    if (Math.hypot(ox, oy) <= SETTLE_R) OFFSETS.push([ox, oy]);
}
OFFSETS.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
function footprintClear(
  x: number,
  y: number,
  hw: number,
  hd: number,
  a: number,
): boolean {
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let u = -hw; u <= hw + 0.01; u += CELL) {
    for (let v = -hd; v <= hd + 0.01; v += CELL) {
      const i = gi(x + u * c - v * s, y + u * s + v * c);
      if (i < 0 || grid[i] !== 0) return false;
    }
  }
  return true;
}
/** A street within a few metres of the front (the -v side). */
function frontsStreet(x: number, y: number, d: number, rot: number): boolean {
  const fx = Math.sin(rot);
  const fy = -Math.cos(rot);
  for (let k = d / 2; k <= d / 2 + 14; k += 1) {
    const i = gi(x + fx * k, y + fy * k);
    if (i >= 0 && roadOnly[i] === 1) return true;
  }
  return false;
}
function settle(p: PoiDef): void {
  const angles: number[] = [((p.rot % Math.PI) + Math.PI) % Math.PI];
  for (const r of roads) {
    if (r.k === "hwy" || r.k === "ramp" || r.k === "path") continue;
    const pts = roadPts(r);
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1][0] + pts[i][0]) / 2;
      const my = (pts[i - 1][1] + pts[i][1]) / 2;
      if (Math.hypot(mx - p.x, my - p.y) > 200) continue;
      const a =
        ((Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]) %
          Math.PI) +
          Math.PI) %
        Math.PI;
      if (
        !angles.some(
          (b) => Math.min(Math.abs(a - b), Math.PI - Math.abs(a - b)) < 0.09,
        )
      )
        angles.push(a);
    }
  }
  const tries = angles.slice(0, 10);
  // the nearest clear spot at each size; a smaller one wins if it's much nearer
  let best: {
    x: number;
    y: number;
    rot: number;
    scale: number;
    moved: number;
    score: number;
  } | null = null;
  for (const scale of p.kind === "golf" ? [1] : [1, 0.85, 0.7, 0.55]) {
    const w = p.w * scale;
    const d = p.d * scale;
    find: for (const [ox, oy] of OFFSETS) {
      const moved = Math.hypot(ox, oy);
      const score = moved + (1 - scale) * 400;
      if (best && score >= best.score) break;
      const x = p.x + ox;
      const y = p.y + oy;
      for (const a of tries) {
        if (!footprintClear(x, y, w / 2 + 2, d / 2 + 2, a)) continue;
        for (const rot of [a, a + Math.PI]) {
          if (!frontsStreet(x, y, d, rot)) continue;
          best = { x, y, rot, scale, moved, score };
          break find;
        }
      }
    }
  }
  if (!best) {
    console.warn(`  ${p.id}: no clear spot, left where it is`);
    return;
  }
  if (best.moved > 1 || best.scale < 1)
    console.log(
      `  ${p.id}: moved ${Math.round(best.moved)} m${best.scale < 1 ? `, ${Math.round(best.scale * 100)}% size` : ""}`,
    );
  p.x = round(best.x);
  p.y = round(best.y);
  p.rot = Math.round(best.rot * 1e4) / 1e4;
  p.w = Math.round(p.w * best.scale * 10) / 10;
  p.d = Math.round(p.d * best.scale * 10) / 10;
}
for (const p of pois)
  if (ON_ROAD_KINDS.has(p.kind) || HAND_PLACED.has(p.id)) reserve(p);
for (const p of pois) {
  if (ON_ROAD_KINDS.has(p.kind) || HAND_PLACED.has(p.id)) continue;
  settle(p);
  reserve(p);
}
// Lake Eola's park: a lawn ring around the lake.
const eola = water.find((w) => waterNames[w.n] === "Lake Eola");
const eolaPoly: Pt[] = [];
if (eola) {
  for (let i = 0; i < eola.p.length; i += 2)
    eolaPoly.push([eola.p[i], eola.p[i + 1]]);
}

/** A seeded random stream (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);

type Zone = "core" | "downtown" | "residential" | "idrive" | "strip" | "suburb";
function zoneAt(x: number, y: number): Zone {
  const dCore = Math.hypot(x - 0, y - 0);
  if (dCore < 260) return "core";
  if (dCore < 700) return "downtown";
  const wheel = at(-81.468, 28.4433);
  const dI = Math.hypot(x - wheel[0], y - wheel[1]);
  if (dI < 900) return "idrive";
  if (dCore < 1300) return "residential";
  return dI < 1500 ? "strip" : "suburb";
}

interface LotSpec {
  w: [number, number];
  d: [number, number];
  h: [number, number];
  style: () => string;
  gap: number;
  setback: number;
}
const pick = (xs: string[]) => () => xs[Math.floor(rand() * xs.length)];
const ZONES: Record<Zone, LotSpec> = {
  core: {
    w: [22, 36],
    d: [22, 34],
    h: [24, 96],
    style: pick(["tower", "tower", "office", "brick"]),
    gap: 2,
    setback: 1,
  },
  downtown: {
    w: [16, 30],
    d: [16, 28],
    h: [8, 30],
    style: pick(["office", "brick", "brick", "shop"]),
    gap: 2,
    setback: 1,
  },
  residential: {
    w: [10, 15],
    d: [10, 15],
    h: [5, 8],
    style: pick(["house", "house", "house", "brick"]),
    gap: 4,
    setback: 4,
  },
  idrive: {
    w: [26, 56],
    d: [22, 44],
    h: [8, 48],
    style: pick(["hotel", "hotel", "box", "shop", "shop"]),
    gap: 6,
    setback: 5,
  },
  strip: {
    w: [20, 40],
    d: [16, 30],
    h: [5, 14],
    style: pick(["motel", "shop", "box", "shop"]),
    gap: 5,
    setback: 6,
  },
  suburb: {
    w: [10, 14],
    d: [10, 14],
    h: [4, 7],
    style: pick(["house", "house", "house", "shop"]),
    gap: 5,
    setback: 5,
  },
};
const rr = ([a, b]: [number, number]) => a + (b - a) * rand();

function footprintFree(
  cx: number,
  cy: number,
  w: number,
  d: number,
  ang: number,
  pad: number,
): boolean {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  for (let v = -d / 2 - pad; v <= d / 2 + pad; v += CELL * 0.8) {
    for (let u = -w / 2 - pad; u <= w / 2 + pad; u += CELL * 0.8) {
      const i = gi(cx + u * c - v * s, cy + u * s + v * c);
      if (i < 0 || grid[i] !== 0) return false;
    }
  }
  if (
    eolaPoly.length &&
    Math.hypot(cx - eolaPoly[0][0], cy - eolaPoly[0][1]) < 400
  ) {
    // the lawn around the lake
    for (const [px, py] of eolaPoly)
      if (Math.hypot(px - cx, py - cy) < 28 + Math.max(w, d) / 2) return false;
  }
  return pointInPoly(cx, cy, edgePts);
}
function stampFootprint(
  cx: number,
  cy: number,
  w: number,
  d: number,
  ang: number,
) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  for (let v = -d / 2; v <= d / 2; v += CELL * 0.6) {
    for (let u = -w / 2; u <= w / 2; u += CELL * 0.6) {
      const i = gi(cx + u * c - v * s, cy + u * s + v * c);
      if (i >= 0) grid[i] = 4;
    }
  }
}

const lots: number[] = [];
const styleIdx = (s: string) =>
  LOT_STYLES.indexOf(s as (typeof LOT_STYLES)[number]);
for (const r of roads) {
  if (r.k === "hwy" || r.k === "ramp" || r.k === "path") continue;
  const pts = roadPts(r);
  const half = ROAD_SPEC[r.k].width / 2 + SIDEWALK;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 8) continue;
    const tx = (bx - ax) / L;
    const ty = (by - ay) / L;
    const ang = Math.atan2(ty, tx);
    for (const side of [1, -1]) {
      const nx = -ty * side;
      const ny = tx * side;
      let s = 4;
      while (s < L - 4) {
        const mx = ax + tx * s;
        const my = ay + ty * s;
        const spec = ZONES[zoneAt(mx, my)];
        const w = rr(spec.w);
        let placed = false;
        for (const dScale of [1, 0.7, 0.5]) {
          const d = rr(spec.d) * dScale;
          const off = half + spec.setback + d / 2;
          const cx = mx + tx * (w / 2) + nx * off;
          const cy = my + ty * (w / 2) + ny * off;
          if (footprintFree(cx, cy, w, d, ang, spec.gap / 2)) {
            stampFootprint(cx, cy, w + spec.gap, d + spec.gap, ang);
            let h = rr(spec.h);
            if (zoneAt(cx, cy) === "core")
              h *= 1 - Math.min(0.6, Math.hypot(cx, cy) / 500);
            const style = spec.style();
            lots.push(
              round(cx),
              round(cy),
              round(w),
              round(d),
              Math.round(ang * 1000),
              Math.round(h),
              styleIdx(style),
            );
            placed = true;
            break;
          }
        }
        s += placed ? w + spec.gap : 6;
      }
    }
  }
}

// Then the blocks' insides, in town: the biggest building that fits,
// square to the nearest road.
{
  const segHash = new Map<string, number[]>();
  const SH = 60;
  const segList: [number, number, number, number][] = [];
  for (const r of roads) {
    if (r.k === "hwy" || r.k === "ramp" || r.k === "path") continue;
    const pts = roadPts(r);
    for (let i = 1; i < pts.length; i++) {
      const id =
        segList.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]]) - 1;
      const x0 = Math.floor(Math.min(pts[i - 1][0], pts[i][0]) / SH);
      const x1 = Math.floor(Math.max(pts[i - 1][0], pts[i][0]) / SH);
      const y0 = Math.floor(Math.min(pts[i - 1][1], pts[i][1]) / SH);
      const y1 = Math.floor(Math.max(pts[i - 1][1], pts[i][1]) / SH);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gy = y0; gy <= y1; gy++) {
          const k = `${gx},${gy}`;
          if (!segHash.has(k)) segHash.set(k, []);
          segHash.get(k)!.push(id);
        }
      }
    }
  }
  const nearestAngle = (x: number, y: number): number | null => {
    let best = Infinity;
    let ang: number | null = null;
    const gx = Math.floor(x / SH);
    const gy = Math.floor(y / SH);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const id of segHash.get(`${gx + dx},${gy + dy}`) ?? []) {
          const [ax, ay, bx, by] = segList[id];
          const vx = bx - ax;
          const vy = by - ay;
          const L2 = vx * vx + vy * vy || 1;
          const t = Math.max(
            0,
            Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2),
          );
          const d = Math.hypot(ax + vx * t - x, ay + vy * t - y);
          if (d < best) {
            best = d;
            ang = Math.atan2(vy, vx);
          }
        }
      }
    }
    return best < 90 ? ang : null;
  };
  const FILL: Zone[] = ["core", "downtown", "idrive"];
  for (let y = B.minY; y < B.maxY; y += 6) {
    for (let x = B.minX; x < B.maxX; x += 6) {
      const i = gi(x, y);
      if (i < 0 || grid[i] !== 0) continue;
      const zone = zoneAt(x, y);
      if (!FILL.includes(zone)) continue;
      const ang = nearestAngle(x, y);
      if (ang === null) continue;
      const spec = ZONES[zone];
      for (const k of [1, 0.75, 0.55, 0.4]) {
        const w = rr(spec.w) * k;
        const d = rr(spec.d) * k;
        if (w < 8 || d < 8) break;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        // grow away from the corner we're at
        const cx = x + (w / 2) * c - (d / 2) * sn;
        const cy = y + (w / 2) * sn + (d / 2) * c;
        if (footprintFree(cx, cy, w, d, ang, spec.gap / 2)) {
          stampFootprint(cx, cy, w + spec.gap, d + spec.gap, ang);
          let h = rr(spec.h) * (0.6 + 0.4 * k);
          if (zone === "core") h *= 1 - Math.min(0.6, Math.hypot(cx, cy) / 500);
          lots.push(
            round(cx),
            round(cy),
            round(w),
            round(d),
            Math.round(ang * 1000),
            Math.round(h),
            styleIdx(spec.style()),
          );
          break;
        }
      }
    }
  }
}

// Trees: in the lawns and the empty land, never on a road or a roof.
const trees: number[] = [];
{
  const tr = rng(SEED ^ 0x7ee5);
  for (let k = 0; k < 26000; k++) {
    const x = B.minX + (B.maxX - B.minX) * tr();
    const y = B.minY + (B.maxY - B.minY) * tr();
    const i = gi(x, y);
    if (i < 0 || grid[i] !== 0) continue;
    if (!pointInPoly(x, y, edgePts)) continue;
    // a clear margin round it
    let ok = true;
    for (const [dx, dy] of [
      [3, 0],
      [-3, 0],
      [0, 3],
      [0, -3],
    ]) {
      const j = gi(x + dx, y + dy);
      if (j < 0 || grid[j] === 1 || grid[j] === 2 || grid[j] === 4) ok = false;
    }
    if (!ok) continue;
    trees.push(round(x), round(y));
    grid[i] = 4;
  }
}

// Places added after the city was laid out (so nothing else moves): each
// goes beside the street nearest where it belongs, facing it, on a spot
// clear of every road and lake; the buildings and trees already there make
// way for it.
function lateBesideRoad(
  id: string,
  name: string,
  kind: string,
  [tx, ty]: Pt,
  w: number,
  d: number,
): PoiDef {
  const segs: { d: number; ax: number; ay: number; bx: number; by: number }[] =
    [];
  for (const r of roads) {
    if (r.k !== "art" && r.k !== "st") continue;
    const pts = roadPts(r);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay);
      if (L < w * 0.9) continue;
      const t = ((tx - ax) * (bx - ax) + (ty - ay) * (by - ay)) / (L * L);
      const c = Math.max(0, Math.min(1, t));
      segs.push({
        d: Math.hypot(ax + (bx - ax) * c - tx, ay + (by - ay) * c - ty),
        ax,
        ay,
        bx,
        by,
      });
    }
  }
  segs.sort((a, b) => a.d - b.d);
  // every road's segments, for the clearance check
  const all: {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    half: number;
  }[] = [];
  for (const r of roads) {
    const pts = roadPts(r);
    const half = ROAD_SPEC[r.k].width / 2 + (r.k === "path" ? 0 : SIDEWALK);
    for (let i = 1; i < pts.length; i++)
      all.push({
        ax: pts[i - 1][0],
        ay: pts[i - 1][1],
        bx: pts[i][0],
        by: pts[i][1],
        half,
      });
  }
  const segDist = (px: number, py: number, q: (typeof all)[number]) => {
    const L2 = (q.bx - q.ax) ** 2 + (q.by - q.ay) ** 2 || 1;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((px - q.ax) * (q.bx - q.ax) + (py - q.ay) * (q.by - q.ay)) / L2,
      ),
    );
    return Math.hypot(
      q.ax + (q.bx - q.ax) * t - px,
      q.ay + (q.by - q.ay) * t - py,
    );
  };
  for (const sg of segs.slice(0, 60)) {
    const rot = Math.atan2(sg.by - sg.ay, sg.bx - sg.ax);
    const nx = -Math.sin(rot);
    const ny = Math.cos(rot);
    for (const t of [0.5, 0.35, 0.65]) {
      const rx = sg.ax + (sg.bx - sg.ax) * t;
      const ry = sg.ay + (sg.by - sg.ay) * t;
      for (const side of [1, -1]) {
        const off = 8 + SIDEWALK + d / 2 + 3;
        const cx = rx + nx * off * side;
        const cy = ry + ny * off * side;
        // the footprint's corners and middle: clear of roads and water
        const ca = Math.cos(rot);
        const sa = Math.sin(rot);
        let ok = true;
        for (const [u, v] of [
          [0, 0],
          [-w / 2, -d / 2],
          [w / 2, -d / 2],
          [-w / 2, d / 2],
          [w / 2, d / 2],
          [0, d / 2],
          [0, -d / 2],
        ]) {
          const px = cx + u * ca - v * sa;
          const py = cy + u * sa + v * ca;
          if (all.some((q) => segDist(px, py, q) < q.half + 1)) ok = false;
          if (water.some((wa) => pointInPoly(px, py, polyOf(wa)))) ok = false;
          if (!ok) break;
        }
        if (!ok) continue;
        const p = P(
          id,
          name,
          kind,
          [cx, cy],
          w,
          d,
          side > 0 ? rot : rot + Math.PI,
        );
        // make way: buildings and trees on the spot go
        const inside = (x: number, y: number, m: number) => {
          const dx = x - cx;
          const dy = y - cy;
          return (
            Math.abs(dx * ca + dy * sa) < w / 2 + m &&
            Math.abs(-dx * sa + dy * ca) < d / 2 + m
          );
        };
        for (let i = lots.length - 7; i >= 0; i -= 7) {
          const m = Math.max(lots[i + 2], lots[i + 3]) / 2;
          if (inside(lots[i], lots[i + 1], m)) lots.splice(i, 7);
        }
        for (let i = trees.length - 2; i >= 0; i -= 2)
          if (inside(trees[i], trees[i + 1], 2)) trees.splice(i, 2);
        return p;
      }
    }
  }
  throw new Error(`no room for ${id}`);
}
function polyOf(wa: WaterDef): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < wa.p.length; i += 2) out.push([wa.p[i], wa.p[i + 1]]);
  return out;
}
pois.push(
  // Big Earl's bait shack and gator-removal yard, on the east side of Lake Holden
  lateBesideRoad(
    "earl_shack",
    "Big Earl's Nuisance Gator Removal",
    "shack",
    [-30, -1338],
    34,
    26,
  ),
  // Darlene Spackle's house, ready for anything, north-west of downtown
  lateBesideRoad(
    "darlene_house",
    "Darlene's Place",
    "prepper",
    [-560, 830],
    30,
    28,
  ),
  // three Grove Markets (supermarkets), well apart
  lateBesideRoad(
    "grove_market_1",
    "Grove Market (Thornton Park)",
    "market",
    [560, 140],
    48,
    40,
  ),
  lateBesideRoad(
    "grove_market_2",
    "Grove Market (Parramore)",
    "market",
    [-620, -420],
    48,
    40,
  ),
  lateBesideRoad(
    "grove_market_3",
    "Grove Market (College Park)",
    "market",
    [-180, 760],
    48,
    40,
  ),
  // Pass-Holder Pam's house, painted the park's pink, north of downtown
  lateBesideRoad("pam_house", "Pam's Place", "fanhouse", [250, 750], 30, 28),
  // Lakeside Pointe Preserve Estates, by Lake Lancaster: the HOA
  // president's house (with the entry sign), and number 42, whose lawn is
  // three inches over
  lateBesideRoad(
    "brenda_house",
    "Lakeside Pointe Preserve Estates",
    "hoa",
    [520, -545],
    32,
    30,
  ),
  lateBesideRoad("lawn_42", "42 Lakeside Pointe", "overgrown", [600, -610], 30, 34),
  // the snowbirds' early-bird buffet, out along the corridor
  lateBesideRoad(
    "buffet",
    "The Golden Trough Buffet",
    "buffet",
    [-1000, -1550],
    50,
    40,
  ),
  // Sunset Shuffle's great rival, out in Dr. Phillips
  lateBesideRoad(
    "palm_vista",
    "Palm Vista Active Adult Community",
    "village2",
    [-2700, -1750],
    46,
    40,
  ),
  // Wonderwhelm's corporate offices, by the park's car park
  lateBesideRoad(
    "ww_hq",
    "Wonderwhelm Corporate Campus",
    "hq",
    [-1250, -3500],
    40,
    34,
  ),
  // the rival attraction on I-Drive: a drop tower
  lateBesideRoad(
    "grinder",
    "The Gravity Grinder",
    "droptower",
    [-1800, -2350],
    30,
    30,
  ),
  // stunt jumps: ramps a third of the way along long straight streets
  // (on the road, facing along it), well apart
  ...(
    [
      ["jump_1", "Stunt Jump: Retention Pond Leap", -1034, -1478, -0.399],
      ["jump_2", "Stunt Jump: Robinson Rocket", 822, 236, 0.06],
      ["jump_3", "Stunt Jump: Vineland Vault", -3170, -3402, 1.664],
      ["jump_4", "Stunt Jump: Church St Hallelujah", -1012, -110, -3.08],
      ["jump_5", "Stunt Jump: Summerlin Soar", 391, -648, -1.605],
      ["jump_6", "Stunt Jump: Westmoreland Whoops", -501, 1023, 1.537],
      ["jump_7", "Stunt Jump: Sand Lake Skip", -415, -2088, -0.4],
      ["jump_8", "Stunt Jump: Citrus Launch", -1790, -986, -0.402],
      ["jump_9", "Stunt Jump: Trail Blazer", -415, -1250, -0.994],
      ["jump_10", "Stunt Jump: Colonial Catapult", -721, 481, -3.087],
      ["jump_11", "Stunt Jump: Ridgewood Ripper", 237, 243, 0.057],
      ["jump_12", "Stunt Jump: Galaxy Brain", -1262, -2664, -0.406],
      ["jump_13", "Stunt Jump: Tourist Trap", -2060, -1796, 1.59],
      ["jump_14", "Stunt Jump: Holden Your Breath", 162, -1634, 2.745],
    ] as const
  ).map(([id, name, x, y, rot]) => P(id, name, "ramp", [x, y], 6, 12, rot)),
);

// The fountain stands out in the lake, at its middle (moved last, so the
// shore spot it held stays an open lawn and nothing else shifts).
{
  const f = pois.find((p) => p.id === "eola_fountain");
  if (f && eolaPoly.length > 2) {
    let A = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0, j = eolaPoly.length - 1; i < eolaPoly.length; j = i++) {
      const [x0, y0] = eolaPoly[j];
      const [x1, y1] = eolaPoly[i];
      const c = x0 * y1 - x1 * y0;
      A += c;
      cx += (x0 + x1) * c;
      cy += (y0 + y1) * c;
    }
    f.x = round(cx / (3 * A));
    f.y = round(cy / (3 * A));
  }
}

const world: WorldData = {
  v: 1,
  seed: SEED,
  bounds: {
    minX: round(B.minX),
    minY: round(B.minY),
    maxX: round(B.maxX),
    maxY: round(B.maxY),
  },
  edge: edgePts.flatMap(([x, y]) => [round(x), round(y)]),
  nodes,
  roads,
  names,
  water: water.map((w) => ({ n: w.n < 0 ? -1 : names.length + w.n, p: w.p })),
  lots,
  trees,
  districts,
  pois,
};
world.names = [...names, ...waterNames];

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(world));
console.log(
  `wrote ${OUT}: ${roads.length} roads, ${nodes.length / 3} nodes, ${water.length} lakes, ${lots.length / 7} buildings, ${trees.length / 2} trees, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB; bounds ${Math.round(B.maxX - B.minX)} x ${Math.round(B.maxY - B.minY)} m`,
);

// ------------------------------------------------------------ the sketch

interface View {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A plan of the map (or a part of it), as SVG, for showing the owner. */
function sketch(
  file: string,
  view: View,
  sc: number,
  title: string,
  zoom: boolean,
) {
  const pad = 40;
  const legendW = zoom ? 0 : 330;
  const Wd = (view.maxX - view.minX) * sc + pad * 2 + legendW;
  const Ht = (view.maxY - view.minY) * sc + pad * 2 + 40;
  const X = (x: number) => ((x - view.minX) * sc + pad).toFixed(1);
  const Y = (y: number) => ((view.maxY - y) * sc + pad + 40).toFixed(1);
  const poly = (p: number[]) => {
    let s = "";
    for (let i = 0; i < p.length; i += 2)
      s += `${i ? "L" : "M"}${X(p[i])},${Y(p[i + 1])}`;
    return s;
  };
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Wd.toFixed(0)}" height="${Ht.toFixed(0)}" viewBox="0 0 ${Wd.toFixed(0)} ${Ht.toFixed(0)}" font-family="Arial, sans-serif">`,
  );
  out.push(
    `<defs><clipPath id="c"><rect x="${pad}" y="${pad + 40}" width="${((view.maxX - view.minX) * sc).toFixed(0)}" height="${((view.maxY - view.minY) * sc).toFixed(0)}"/></clipPath></defs>`,
  );
  out.push(`<rect width="100%" height="100%" fill="#1d2b1f"/>`);
  out.push(
    `<text x="${pad}" y="${pad + 8}" font-size="26" font-weight="bold" fill="#fff">${esc(title)}</text>`,
  );
  out.push(`<g clip-path="url(#c)">`);
  out.push(
    `<path d="${poly(world.edge)}Z" fill="#cfd8b8" stroke="#6b7a55" stroke-width="2"/>`,
  );
  const DCOL: Record<string, string> = {
    downtown: "#f2c14e",
    idrive: "#f78154",
    wonderwhelm: "#e86bb0",
    corridor: "#9bc1bc",
    obt: "#b5a48b",
    millenia: "#a3b18a",
    phillips: "#a3b18a",
  };
  for (const d of districts) {
    if (!DCOL[d.id]) continue;
    out.push(
      `<path d="${poly(d.p)}Z" fill="${DCOL[d.id]}" fill-opacity="0.28" stroke="${DCOL[d.id]}" stroke-width="1.5" stroke-dasharray="6 4"/>`,
    );
  }
  for (const w of water)
    out.push(
      `<path d="${poly(w.p)}Z" fill="#3d8fd1" stroke="#2c6aa0" stroke-width="0.6"/>`,
    );
  for (let i = 0; i < lots.length; i += 7) {
    const [cx, cy, w, d, ang, h] = lots.slice(i, i + 6);
    if (
      cx < view.minX - 80 ||
      cx > view.maxX + 80 ||
      cy < view.minY - 80 ||
      cy > view.maxY + 80
    )
      continue;
    const a = ang / 1000;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const pts = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ].flatMap(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
    const shade = Math.max(70, 200 - h * 1.6);
    out.push(
      `<path d="${poly(pts)}Z" fill="rgb(${shade},${shade - 10},${shade - 25})"/>`,
    );
  }
  if (zoom) {
    for (let i = 0; i < trees.length; i += 2) {
      const [x, y] = [trees[i], trees[i + 1]];
      if (x < view.minX || x > view.maxX || y < view.minY || y > view.maxY)
        continue;
      out.push(
        `<circle cx="${X(x)}" cy="${Y(y)}" r="${(3 * sc).toFixed(1)}" fill="#5f8f4e"/>`,
      );
    }
  }
  const ROADCOL: Record<RoadKind, [string, number]> = {
    hwy: ["#d64545", 24],
    ramp: ["#e07a5f", 9],
    art: ["#ffffff", 16],
    st: ["#f4f1de", 11],
    path: ["#c2b280", 4],
  };
  for (const k of ["st", "art", "ramp", "hwy"] as RoadKind[]) {
    for (const pass of [0, 1]) {
      for (const r of roads) {
        if (r.k !== k) continue;
        const p = roadPts(r).flat();
        const w = ROADCOL[k][1] * sc + (pass ? 0 : 1.6);
        out.push(
          `<path d="${poly(p)}" fill="none" stroke="${pass ? ROADCOL[k][0] : "#333"}" stroke-width="${Math.max(pass ? 1.2 : 2.4, w).toFixed(1)}" stroke-linecap="round"/>`,
        );
      }
    }
  }
  if (zoom) {
    // street names, once each, on their longest piece
    const best = new Map<
      number,
      { len: number; x: number; y: number; a: number }
    >();
    for (const r of roads) {
      if (r.n < 0 || r.k === "ramp") continue;
      const p = roadPts(r);
      for (let i = 1; i < p.length; i++) {
        const len = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        const mx = (p[i][0] + p[i - 1][0]) / 2;
        const my = (p[i][1] + p[i - 1][1]) / 2;
        if (
          mx < view.minX ||
          mx > view.maxX ||
          my < view.minY ||
          my > view.maxY
        )
          continue;
        if (len > (best.get(r.n)?.len ?? 60)) {
          let a =
            (Math.atan2(-(p[i][1] - p[i - 1][1]), p[i][0] - p[i - 1][0]) *
              180) /
            Math.PI;
          if (a > 90) a -= 180;
          if (a < -90) a += 180;
          best.set(r.n, { len, x: mx, y: my, a });
        }
      }
    }
    for (const [n, b] of best) {
      out.push(
        `<text transform="translate(${X(b.x)},${Y(b.y)}) rotate(${b.a.toFixed(1)})" font-size="10" fill="#444" text-anchor="middle" dy="3.5" stroke="#f4f1de" stroke-width="2.5" paint-order="stroke">${esc(names[n])}</text>`,
      );
    }
  }
  pois.forEach((p, i) => {
    out.push(
      `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="9" fill="#222" stroke="#fff" stroke-width="1.5"/>`,
    );
    out.push(
      `<text x="${X(p.x)}" y="${Y(p.y)}" dy="3.5" font-size="10" font-weight="bold" fill="#fff" text-anchor="middle">${i + 1}</text>`,
    );
    if (zoom)
      out.push(
        `<text x="${(Number(X(p.x)) + 12).toFixed(1)}" y="${(Number(Y(p.y)) + 4).toFixed(1)}" font-size="12" font-weight="bold" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(p.name)}</text>`,
      );
  });
  if (!zoom) {
    for (const d of districts) {
      if (!DCOL[d.id]) continue;
      out.push(
        `<text x="${X(d.x)}" y="${Y(d.y)}" font-size="${["downtown", "idrive", "wonderwhelm", "corridor"].includes(d.id) ? 22 : 15}" font-weight="bold" fill="#1b1b1b" stroke="#fff" stroke-width="4" paint-order="stroke" text-anchor="middle" dy="-16">${esc(d.name.toUpperCase())}</text>`,
      );
    }
  }
  out.push(`</g>`);
  // scale bar, north
  const sb = zoom ? 100 : 500;
  out.push(
    `<rect x="${pad}" y="${(Ht - 22).toFixed(0)}" width="${(sb * sc).toFixed(1)}" height="6" fill="#fff"/><text x="${pad}" y="${(Ht - 28).toFixed(0)}" font-size="12" fill="#fff">${sb} m in game</text>`,
  );
  out.push(
    `<text x="${((view.maxX - view.minX) * sc + pad).toFixed(0)}" y="${pad + 8}" font-size="18" fill="#fff" text-anchor="end">N ↑</text>`,
  );
  if (!zoom) {
    const lx = (view.maxX - view.minX) * sc + pad * 2;
    let ly = pad + 70;
    out.push(
      `<text x="${lx}" y="${ly}" font-size="16" font-weight="bold" fill="#fff">Landmarks</text>`,
    );
    ly += 24;
    pois.forEach((p, i) => {
      out.push(
        `<circle cx="${lx + 9}" cy="${ly - 4}" r="9" fill="#222" stroke="#fff" stroke-width="1.5"/><text x="${lx + 9}" y="${ly - 0.5}" font-size="10" font-weight="bold" fill="#fff" text-anchor="middle">${i + 1}</text><text x="${lx + 26}" y="${ly}" font-size="13" fill="#eee">${esc(p.name)}</text>`,
      );
      ly += 23;
    });
    ly += 16;
    out.push(
      `<text x="${lx}" y="${ly}" font-size="16" font-weight="bold" fill="#fff">Roads</text>`,
    );
    ly += 22;
    for (const [k, label] of [
      ["hwy", "I-4 (elevated, with its real ramps)"],
      ["art", "Avenues and boulevards"],
      ["st", "Streets"],
    ] as [RoadKind, string][]) {
      out.push(
        `<rect x="${lx}" y="${ly - 9}" width="30" height="${k === "hwy" ? 8 : 6}" fill="${ROADCOL[k][0]}" stroke="#333"/><text x="${lx + 40}" y="${ly}" font-size="13" fill="#eee">${label}</text>`,
      );
      ly += 22;
    }
    out.push(
      `<rect x="${lx}" y="${ly - 10}" width="30" height="10" fill="#3d8fd1"/><text x="${lx + 40}" y="${ly}" font-size="13" fill="#eee">Lakes (real shorelines)</text>`,
    );
    ly += 22;
    out.push(
      `<rect x="${lx}" y="${ly - 10}" width="30" height="10" fill="rgb(140,130,115)"/><text x="${lx + 40}" y="${ly}" font-size="13" fill="#eee">Buildings (generated; darker = taller)</text>`,
    );
    ly += 34;
    for (const line of [
      "Real roads: Census TIGER/Line 2024, Orange County.",
      "Real lakes: TIGER area water, Orange, Seminole,",
      "Osceola and Lake counties.",
      "Squeezed like an open-world city: Downtown and",
      "I-Drive at about 40% of real size, the I-4",
      "corridor between them at about 11%.",
      "Every business, landmark and the park are invented.",
    ]) {
      out.push(
        `<text x="${lx}" y="${ly}" font-size="12" fill="#bbb">${esc(line)}</text>`,
      );
      ly += 17;
    }
  }
  out.push("</svg>");
  fs.writeFileSync(file, out.join("\n"));
  console.log(`wrote ${file}`);
}

if (SVG) {
  sketch(SVG, B, 0.2, "Derp Theft Dorpu: the map plan", false);
  const z = { minX: -820, minY: -700, maxX: 760, maxY: 620 };
  sketch(
    SVG.replace(/\.svg$/, "-downtown.svg"),
    z,
    0.75,
    "Downtown, Lake Eola and Parramore (zoomed in)",
    true,
  );
}
