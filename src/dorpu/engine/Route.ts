// DTD: the GPS. The shortest drive from one point to another along the
// roads (Dijkstra over the road network), as points to draw.

import type { World } from "./World";

export interface RoutePlan {
  /** Points along the way, flat [x, y, ...]. */
  pts: number[];
  /** Metres. */
  length: number;
  /** The roads it takes, in order (the start's and the goal's included). */
  edges?: number[];
}

class Heap {
  private readonly k: number[] = [];
  private readonly v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k;
    const v = this.v;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.k;
    const v = this.v;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

export function planRoute(
  world: World,
  fx: number,
  fy: number,
  tx: number,
  ty: number,
  /** Up on the viaduct (I-4) at either end: start or finish on it, not under it. */
  opts: { fromRaised?: boolean; toRaised?: boolean } = {},
): RoutePlan | null {
  const a =
    (opts.fromRaised ? world.nearestRoad(fx, fy, 60, true) : null) ??
    world.nearestRoad(fx, fy, 400) ??
    world.nearestRoad(fx, fy, 400, true);
  const b =
    (opts.toRaised ? world.nearestRoad(tx, ty, 60, true) : null) ??
    world.nearestRoad(tx, ty, 400);
  if (!a || !b) return null;
  const ea = world.edges[a.e];
  const eb = world.edges[b.e];
  const n = world.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const prevEdge = new Int32Array(n).fill(-1);
  const heap = new Heap();
  // start from both ends of the start edge
  dist[ea.a] = a.along;
  dist[ea.b] = ea.len - a.along;
  heap.push(dist[ea.a], ea.a);
  heap.push(dist[ea.b], ea.b);
  // the goal: either end of the goal edge, plus the bit along it
  const goalA = b.along;
  const goalB = eb.len - b.along;
  let best = Infinity;
  let bestEnd = -1;
  while (heap.size) {
    const [d, u] = heap.pop();
    if (d > dist[u]) continue;
    if (d > best) break;
    // the edge we came in on (at the start: whichever we started along)
    const inKind =
      prevEdge[u] >= 0
        ? world.edges[prevEdge[u]].kind
        : u === ea.a || u === ea.b
          ? ea.kind
          : null;
    // onto the goal's edge from here: only by a way a car can go
    const canJoin = !(
      (inKind === "hwy" && (eb.kind === "art" || eb.kind === "st")) ||
      (eb.kind === "hwy" && (inKind === "art" || inKind === "st"))
    );
    if (canJoin && u === eb.a && d + goalA < best) {
      best = d + goalA;
      bestEnd = u;
    }
    if (canJoin && u === eb.b && d + goalB < best) {
      best = d + goalB;
      bestEnd = u;
    }
    for (const id of world.nodes[u].edges) {
      const e = world.edges[id];
      if (e.kind === "path") continue;
      // on and off the highway only by its ramps (a street that meets the
      // viaduct at a node is under it, or a drop with a barrier between)
      if (
        (inKind === "hwy" && (e.kind === "art" || e.kind === "st")) ||
        (e.kind === "hwy" && (inKind === "art" || inKind === "st"))
      )
        continue;
      // nor a ramp too steep to drive (a few short ones dive under the
      // viaduct from beside it, with its barrier in the way)
      if (e.kind === "ramp" && Math.abs(e.ha - e.hb) > e.len * 0.12) continue;
      const v = e.a === u ? e.b : e.a;
      const nd = d + e.len;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        prevEdge[v] = id;
        heap.push(nd, v);
      }
    }
  }
  if (bestEnd < 0) return null;
  // back from the goal's end node
  const chain: { e: number; from: number }[] = [];
  for (let v = bestEnd; prev[v] >= 0; v = prev[v])
    chain.push({ e: prevEdge[v], from: prev[v] });
  chain.reverse();
  const pts: number[] = [];
  const startNode = chain.length ? chain[0].from : bestEnd;
  // along the start edge to its end node
  pushPart(world, pts, a.e, a.along, startNode === ea.a ? 0 : ea.len);
  for (const c of chain) {
    const e = world.edges[c.e];
    pushPart(
      world,
      pts,
      c.e,
      c.from === e.a ? 0 : e.len,
      c.from === e.a ? e.len : 0,
    );
  }
  pushPart(world, pts, b.e, bestEnd === eb.a ? 0 : eb.len, b.along);
  return { pts, length: best, edges: [a.e, ...chain.map((c) => c.e), b.e] };
}

/** The points of edge `id` from distance s0 to s1 (either way). */
function pushPart(
  world: World,
  out: number[],
  id: number,
  s0: number,
  s1: number,
): void {
  const e = world.edges[id];
  const n = e.cum.length;
  const p0 = world.pointOn(e, s0, 0);
  out.push(p0.x, p0.y);
  if (s1 >= s0) {
    for (let i = 0; i < n; i++)
      if (e.cum[i] > s0 && e.cum[i] < s1)
        out.push(e.pts[i * 2], e.pts[i * 2 + 1]);
  } else {
    for (let i = n - 1; i >= 0; i--)
      if (e.cum[i] < s0 && e.cum[i] > s1)
        out.push(e.pts[i * 2], e.pts[i * 2 + 1]);
  }
  const p1 = world.pointOn(e, s1, 0);
  out.push(p1.x, p1.y);
}
