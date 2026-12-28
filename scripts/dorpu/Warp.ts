// DTD: how real Orlando is squeezed into Derp Theft Dorpu's map. Like any
// open-world city, the game shrinks the boring bits most: Downtown and
// International Drive keep about half their real size, while the stretch of
// I-4 between them is squashed to about a tenth.
//
// The squeeze runs along the corridor (Downtown to the convention centre)
// and across it, each a smooth, always-increasing stretch of its own, so
// every road and lakeshore keeps its shape and no two places ever fold onto
// each other. North stays north.

/** Where the map is centred: Downtown (Orange Ave and Central Blvd). */
export const ORIGIN = { lat: 28.5415, lon: -81.3792 };

const KX = 111_320 * Math.cos((28.48 * Math.PI) / 180);
const KY = 110_950;

/** Real metres east and north of ORIGIN. */
export function project(lon: number, lat: number): [number, number] {
  return [(lon - ORIGIN.lon) * KX, (lat - ORIGIN.lat) * KY];
}

// The corridor runs from Downtown towards the convention centre (SSW).
const END = project(-81.469, 28.4255);
const LEN = Math.hypot(END[0], END[1]);
const DIR: [number, number] = [END[0] / LEN, END[1] / LEN];
const NRM: [number, number] = [-DIR[1], DIR[0]];

/**
 * How much each real kilometre along the corridor keeps, by distance from
 * Downtown (km): [from, scale] stops, eased between.
 */
const ALONG: [number, number][] = [
  [-4, 0.28],
  [-2.0, 0.42],
  [1.9, 0.42],
  [3.1, 0.11],
  [11.0, 0.11],
  [12.2, 0.36],
  [17.0, 0.36],
  [18.0, 0.32],
  [21, 0.3],
];
/** ...and across it (km either side of the corridor's line). */
const ACROSS: [number, number][] = [
  [-6, 0.22],
  [-3.2, 0.38],
  [2.6, 0.38],
  [4.0, 0.22],
];

function scaleAt(stops: [number, number][], km: number): number {
  if (km <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [x1, s1] = stops[i];
    if (km <= x1) {
      const [x0, s0] = stops[i - 1];
      const t = (km - x0) / (x1 - x0);
      const e = t * t * (3 - 2 * t);
      return s0 + (s1 - s0) * e;
    }
  }
  return stops[stops.length - 1][1];
}

/** The squeezed distance for `m` real metres (integral of the scale). */
function integrate(stops: [number, number][], m: number): number {
  const step = 10;
  const n = Math.ceil(Math.abs(m) / step);
  if (n === 0) return 0;
  const h = m / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += scaleAt(stops, ((i + 0.5) * h) / 1000);
  return sum * h;
}

/** A table so warping thousands of points stays quick. */
function table(stops: [number, number][], lo: number, hi: number) {
  const step = 5;
  const n = Math.ceil((hi - lo) / step);
  const out = new Float64Array(n + 1);
  const base = integrate(stops, lo);
  let acc = base;
  out[0] = base;
  for (let i = 1; i <= n; i++) {
    acc += scaleAt(stops, (lo + (i - 0.5) * step) / 1000) * step;
    out[i] = acc;
  }
  return (m: number) => {
    const f = (Math.min(hi, Math.max(lo, m)) - lo) / step;
    const i = Math.min(n - 1, Math.floor(f));
    const v = out[i] + (out[i + 1] - out[i]) * (f - i);
    // past the table's ends: carry on at the end scale
    if (m < lo) return v + (m - lo) * stops[0][1];
    if (m > hi) return v + (m - hi) * stops[stops.length - 1][1];
    return v;
  };
}

const alongT = table(ALONG, -8000, 26000);
const acrossT = table(ACROSS, -9000, 9000);

/** Game metres (x east, y north) for a real lon/lat. */
export function warp(lon: number, lat: number): [number, number] {
  const [x, y] = project(lon, lat);
  const u = x * DIR[0] + y * DIR[1];
  const v = x * NRM[0] + y * NRM[1];
  const U = alongT(u);
  const V = acrossT(v);
  return [U * DIR[0] + V * NRM[0], U * DIR[1] + V * NRM[1]];
}

/** The corridor's frame, for laying out districts by hand. */
export function corridor(alongKm: number, acrossKm: number): [number, number] {
  const U = alongT(alongKm * 1000);
  const V = acrossT(acrossKm * 1000);
  return [U * DIR[0] + V * NRM[0], U * DIR[1] + V * NRM[1]];
}

/** Real corridor coordinates (km) of a lon/lat. */
export function corridorOf(lon: number, lat: number): [number, number] {
  const [x, y] = project(lon, lat);
  return [
    (x * DIR[0] + y * DIR[1]) / 1000,
    (x * NRM[0] + y * NRM[1]) / 1000,
  ];
}
