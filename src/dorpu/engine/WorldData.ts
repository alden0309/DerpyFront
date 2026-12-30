// DTD: the shape of Derp Theft Dorpu's city as the server sends it (built
// offline by scripts/dorpu/build-map.ts from the Census's roads and water,
// squeezed the way an open-world city is). Game metres, x east and y north;
// the client turns y into three.js's -z. Only the types are public: the map
// itself comes from the server, to the accounts that may play.

export type RoadKind = "hwy" | "ramp" | "art" | "st" | "path";

export interface RoadDef {
  /** Node indices at each end. */
  a: number;
  b: number;
  k: RoadKind;
  /** Index into WorldData.names, or -1. */
  n: number;
  /** The points between a and b, flat [x, y, x, y, ...]. */
  p: number[];
}

export interface WaterDef {
  /** Index into WorldData.names, or -1. */
  n: number;
  /** The shore, flat [x, y, ...], counter-clockwise. */
  p: number[];
}

/** Building styles, for colour and roof. */
export type LotStyle =
  | "tower"
  | "office"
  | "shop"
  | "house"
  | "hotel"
  | "motel"
  | "box"
  | "brick";

export const LOT_STYLES: LotStyle[] = [
  "tower",
  "office",
  "shop",
  "house",
  "hotel",
  "motel",
  "box",
  "brick",
];

export interface DistrictDef {
  id: string;
  name: string;
  /** Where its name sits on the map. */
  x: number;
  y: number;
  /** Its rough outline, flat [x, y, ...]. */
  p: number[];
}

export interface PoiDef {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  /** Facing, radians (0 = east, counter-clockwise). */
  rot: number;
  /** Footprint, metres. */
  w: number;
  d: number;
}

export interface WorldData {
  v: 1;
  seed: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** The edge of the playable city, flat [x, y, ...]. */
  edge: number[];
  /** Road nodes, flat [x, y, h, ...] (h: height above the ground). */
  nodes: number[];
  roads: RoadDef[];
  names: string[];
  water: WaterDef[];
  /**
   * Buildings, 7 numbers each: centre x, centre y, width (along the road),
   * depth, facing (milliradians), height, style (LOT_STYLES index).
   */
  lots: number[];
  /** Park trees, flat [x, y, ...]. */
  trees: number[];
  districts: DistrictDef[];
  pois: PoiDef[];
}

/** Road widths (metres, kerb to kerb) and lanes each way. */
export const ROAD_SPEC: Record<
  RoadKind,
  { width: number; lanes: number; speed: number }
> = {
  hwy: { width: 24, lanes: 3, speed: 30 },
  ramp: { width: 9, lanes: 1, speed: 18 },
  art: { width: 16, lanes: 2, speed: 16 },
  st: { width: 11, lanes: 1, speed: 12 },
  path: { width: 4, lanes: 0, speed: 0 },
};

/** How high the elevated I-4 runs. */
export const HWY_HEIGHT = 7;

/** Sidewalk width either side of a street. */
export const SIDEWALK = 3;
