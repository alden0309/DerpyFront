// DTD: a small reader for the ESRI shapefiles the Census publishes (TIGER):
// polylines and polygons (.shp) with their attribute table (.dbf). Enough for
// scripts/dorpu/build-map.ts, which turns the county roads and water into
// Derp Theft Dorpu's map. The files are data from outside: nothing in them is
// ever run, and every length read is bounds-checked against the buffer.

import fs from "node:fs";

export interface ShapeRecord {
  /** Parts (rings for polygons, lines for polylines), as [lon, lat] pairs. */
  parts: [number, number][][];
  attrs: Record<string, string>;
}

function readDbf(buf: Buffer): Record<string, string>[] {
  if (buf.length < 32) throw new Error("dbf too short");
  const count = buf.readUInt32LE(4);
  const headerLen = buf.readUInt16LE(8);
  const recordLen = buf.readUInt16LE(10);
  if (headerLen > buf.length || recordLen === 0) throw new Error("bad dbf");
  const fields: { name: string; len: number }[] = [];
  for (let o = 32; o + 32 <= headerLen && buf[o] !== 0x0d; o += 32) {
    const name = buf
      .subarray(o, o + 11)
      .toString("latin1")
      .replace(/\0.*$/s, "");
    fields.push({ name, len: buf[o + 16] });
  }
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < count; i++) {
    let o = headerLen + i * recordLen + 1; // first byte: deleted flag
    if (o + recordLen - 1 > buf.length) break;
    const row: Record<string, string> = {};
    for (const f of fields) {
      row[f.name] = buf
        .subarray(o, o + f.len)
        .toString("utf8")
        .trim();
      o += f.len;
    }
    rows.push(row);
  }
  return rows;
}

/** Reads `<base>.shp` and `<base>.dbf` (polyline or polygon shapes). */
export function readShapefile(base: string): ShapeRecord[] {
  const shp = fs.readFileSync(`${base}.shp`);
  const attrs = readDbf(fs.readFileSync(`${base}.dbf`));
  const out: ShapeRecord[] = [];
  let o = 100;
  let i = 0;
  while (o + 8 <= shp.length) {
    const lenWords = shp.readInt32BE(o + 4);
    const start = o + 8;
    const end = start + lenWords * 2;
    if (lenWords < 0 || end > shp.length) break;
    o = end;
    const type = shp.readInt32LE(start);
    const row = attrs[i++] ?? {};
    if (type !== 3 && type !== 5) continue; // polyline, polygon
    const numParts = shp.readInt32LE(start + 36);
    const numPoints = shp.readInt32LE(start + 40);
    const partsAt = start + 44;
    const pointsAt = partsAt + numParts * 4;
    if (numParts < 0 || numPoints < 0 || pointsAt + numPoints * 16 > end) {
      continue;
    }
    const starts: number[] = [];
    for (let p = 0; p < numParts; p++) {
      starts.push(shp.readInt32LE(partsAt + p * 4));
    }
    starts.push(numPoints);
    const parts: [number, number][][] = [];
    for (let p = 0; p < numParts; p++) {
      const pts: [number, number][] = [];
      for (let k = starts[p]; k < starts[p + 1]; k++) {
        const at = pointsAt + k * 16;
        pts.push([shp.readDoubleLE(at), shp.readDoubleLE(at + 8)]);
      }
      parts.push(pts);
    }
    out.push({ parts, attrs: row });
  }
  return out;
}
