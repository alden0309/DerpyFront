// DTD: the game's metres (x east, y north, z up) in three.js's frame
// (x east, y up, z south), and small shared helpers.

import * as THREE from "three";

export function toV3(
  x: number,
  y: number,
  z: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  return out.set(x, z, -y);
}

/** Heading (radians, 0 = east, counter-clockwise) to a rotation about three's y. */
export function headingToYaw(h: number): number {
  return h;
}

/** A seeded colour jitter. */
export function jitter(c: number, amount: number, r: number): THREE.Color {
  const col = new THREE.Color(c);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  col.setHSL(
    hsl.h + (r - 0.5) * amount * 0.1,
    hsl.s,
    Math.min(1, Math.max(0, hsl.l + (r - 0.5) * amount)),
  );
  return col;
}

export function canvasTexture(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
  repeat = true,
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = 4;
  return t;
}

/** Speckle noise over a filled colour, for asphalt, concrete, grass. */
export function speckle(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  base: string,
  amount: number,
  seed = 1,
): void {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
}
