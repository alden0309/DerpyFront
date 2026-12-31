// DTD: the cars' shapes. Each body is its side profile (a rounded nose and
// tail, cut-outs over the wheels) pushed out across the car's width with
// bevelled edges; the glasshouse sits on top, narrower, with a painted roof.
// Per model: the paint (tinted per car), the glass, the fixed bits (bumpers,
// grille, mirrors, trim) and the lamps. Invented makes, original shapes.

import * as THREE from "three";
import type { CarSpec } from "../../engine/Physics";

/** Geometry with its own colours, merged into one buffer per material. */
export class Parts {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];

  add(g: THREE.BufferGeometry, c: number): void {
    const src = g.index ? g.toNonIndexed() : g;
    if (!src.getAttribute("normal")) src.computeVertexNormals();
    const p = src.getAttribute("position");
    const n = src.getAttribute("normal");
    const color = new THREE.Color(c);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(color.r, color.g, color.b);
    }
    if (src !== g) src.dispose();
    g.dispose();
  }

  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: number,
  ): void {
    this.add(
      new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(
        (x0 + x1) / 2,
        (y0 + y1) / 2,
        (z0 + z1) / 2,
      ),
      c,
    );
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** A shape pushed out across the car (z), centred, with rounded edges. */
function slab(
  shape: THREE.Shape,
  width: number,
  bevel: number,
  segs = 2,
): THREE.BufferGeometry {
  const depth = Math.max(0.02, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segs,
    curveSegments: 8,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** A rounded rectangle, corners of radius r (clamped). */
function roundRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): THREE.Shape {
  const k = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  const s = new THREE.Shape();
  s.moveTo(x0 + k, y0);
  s.lineTo(x1 - k, y0);
  s.quadraticCurveTo(x1, y0, x1, y0 + k);
  s.lineTo(x1, y1 - k);
  s.quadraticCurveTo(x1, y1, x1 - k, y1);
  s.lineTo(x0 + k, y1);
  s.quadraticCurveTo(x0, y1, x0, y1 - k);
  s.lineTo(x0, y0 + k);
  s.quadraticCurveTo(x0, y0, x0 + k, y0);
  return s;
}

export interface CarLook {
  /** Where the glasshouse starts and ends along the car, and how it leans. */
  c0: number;
  c1: number;
  /** The hood's and the boot's heights (the body's top line). */
  hood: number;
  deck: number;
  /** The roof's height. */
  roof: number;
  /** Rake: how far the windscreen and the back window lean in. */
  front: number;
  back: number;
}

export const GLASS = 0x1d2a36;
const BODY_BEVEL = 0.09;
const TRIM = 0x232326;
const CHROME = 0xb8bec4;
const BLACK = 0x141416;
export const WHEEL_R = 0.36;

export function wheelRadius(spec: CarSpec): number {
  return spec.kind === "cart" ? 0.26 : spec.kind === "mower" ? 0.24 : WHEEL_R;
}

function lookOf(spec: CarSpec): CarLook {
  const L = spec.len / 2;
  const H = spec.height;
  const belt = Math.min(0.95, H * 0.58);
  switch (spec.kind) {
    case "sport":
      return {
        c0: -L * 0.5,
        c1: L * 0.18,
        hood: belt - 0.12,
        deck: belt - 0.04,
        roof: H,
        front: 0.62,
        back: 0.75,
      };
    case "van":
      if (spec.seats > 4)
        return {
          c0: -L * 0.97,
          c1: L * 0.55,
          hood: belt + 0.05,
          deck: H,
          roof: H,
          front: 0.35,
          back: 0.04,
        };
      // the pickup: a cab up front, the bed behind
      return {
        c0: -L * 0.12,
        c1: L * 0.42,
        hood: belt,
        deck: belt + 0.05,
        roof: H,
        front: 0.35,
        back: 0.06,
      };
    case "suv":
      // tall glass, short hood, a nearly upright tailgate
      return {
        c0: -L * 0.9,
        c1: L * 0.36,
        hood: belt + 0.06,
        deck: belt + 0.1,
        roof: H,
        front: 0.5,
        back: 0.1,
      };
    default:
      return {
        c0: -L * 0.56,
        c1: L * 0.32,
        hood: belt - 0.04,
        deck: belt,
        roof: H,
        front: 0.45,
        back: 0.4,
      };
  }
}

/** The body's side: nose, hood, (glasshouse base), deck, tail, and the wheel arches. */
function bodyShape(
  spec: CarSpec,
  look: CarLook,
  sill: number,
  r: number,
): THREE.Shape {
  // the bevel grows the outline by BODY_BEVEL all round: draw it that much smaller
  const L = spec.len / 2 - BODY_BEVEL - 0.02;
  sill += BODY_BEVEL;
  const wb = spec.wheelbase / 2;
  const arch = r + 0.07 + BODY_BEVEL;
  const s = new THREE.Shape();
  const nose = 0.18;
  // the bottom, rear to front, rising over each wheel
  s.moveTo(-L + 0.12, sill);
  for (const wx of [-wb, wb]) {
    const dy = sill - r;
    const half = Math.sqrt(Math.max(0, arch * arch - dy * dy));
    s.lineTo(wx - half, sill);
    // over the wheel: an arc from behind it to in front of it
    const a0 = Math.atan2(dy, -half);
    const a1 = Math.atan2(dy, half);
    s.absarc(wx, r, arch, a0, a1, true);
  }
  s.lineTo(L - 0.12, sill);
  // the nose: up and round onto the hood
  s.quadraticCurveTo(L + 0.02, sill, L + 0.02, sill + 0.15);
  s.lineTo(L + 0.02, look.hood - nose);
  s.quadraticCurveTo(L, look.hood, L - nose, look.hood);
  // the hood, back to the glasshouse; the waist; the deck to the tail
  s.lineTo(look.c1 + 0.1, look.hood + 0.04);
  s.lineTo(look.c0 - 0.05, look.deck);
  s.lineTo(-L + nose, look.deck);
  s.quadraticCurveTo(-L - 0.02, look.deck, -L - 0.02, look.deck - nose);
  s.lineTo(-L - 0.02, sill + 0.15);
  s.quadraticCurveTo(-L - 0.02, sill, -L + 0.12, sill);
  return s;
}

/** The glasshouse: from the waist up to just under the roof, leaning in. */
function cabinShape(look: CarLook, base: number): THREE.Shape {
  const top = look.roof - 0.07;
  const s = new THREE.Shape();
  const k = 0.08;
  s.moveTo(look.c0, base);
  s.lineTo(look.c1, base);
  s.lineTo(look.c1 - look.front + k, top - k);
  s.quadraticCurveTo(look.c1 - look.front, top, look.c1 - look.front - k, top);
  s.lineTo(look.c0 + look.back + k, top);
  s.quadraticCurveTo(
    look.c0 + look.back,
    top,
    look.c0 + look.back - k * 0.6,
    top - k,
  );
  s.lineTo(look.c0, base);
  return s;
}

/** Paint (white: tinted per car), glass, fixed parts, lamps. */
export function modelParts(spec: CarSpec): {
  paint: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  fixed: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
} {
  const paint = new Parts();
  const glass = new Parts();
  const fixed = new Parts();
  const lamps = new Parts();
  const L = spec.len / 2;
  const W = spec.wid;
  const hw = W / 2;
  const r = wheelRadius(spec);
  const white = 0xffffff;

  if (spec.kind === "cart") {
    // a tub on wheels, a bench, a canopy on four posts
    const tub = new THREE.Shape();
    const sill = 0.22;
    tub.moveTo(-L + 0.1, sill);
    for (const wx of [-spec.wheelbase / 2, spec.wheelbase / 2]) {
      tub.lineTo(wx - r - 0.06, sill);
      tub.absarc(wx, r, r + 0.06, Math.PI + 0.3, -0.3, true);
    }
    tub.lineTo(L - 0.1, sill);
    tub.quadraticCurveTo(L + 0.05, sill, L + 0.05, sill + 0.2);
    tub.lineTo(L, 0.72);
    tub.lineTo(L * 0.3, 0.75);
    tub.lineTo(-L, 0.75);
    tub.lineTo(-L - 0.02, sill + 0.15);
    tub.quadraticCurveTo(-L - 0.02, sill, -L + 0.1, sill);
    paint.add(slab(tub, W, 0.06), white);
    paint.add(
      slab(
        roundRect(-L * 0.92, spec.height - 0.08, L * 0.62, spec.height, 0.04),
        W + 0.1,
        0.03,
        1,
      ),
      white,
    );
    for (const x of [-L * 0.8, L * 0.45])
      for (const z of [-hw + 0.06, hw - 0.06])
        fixed.add(
          new THREE.CylinderGeometry(
            0.03,
            0.03,
            spec.height - 0.83,
            6,
          ).translate(x, (spec.height + 0.75) / 2 - 0.04, z),
          CHROME,
        );
    fixed.add(
      slab(roundRect(-L * 0.6, 0.75, -L * 0.05, 1.02, 0.08), W - 0.24, 0.05),
      0xf1ead8,
    ); // the bench
    fixed.add(
      slab(roundRect(-L * 0.62, 1.0, -L * 0.48, 1.38, 0.05), W - 0.24, 0.04),
      0xf1ead8,
    ); // its back
    fixed.add(
      new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6)
        .rotateZ(0.5)
        .translate(L * 0.28, 1.0, 0),
      TRIM,
    ); // the column
    fixed.add(
      new THREE.TorusGeometry(0.15, 0.025, 6, 14)
        .rotateY(Math.PI / 2)
        .rotateZ(0.5)
        .translate(L * 0.18, 1.2, 0),
      TRIM,
    );
    glass.add(new THREE.PlaneGeometry(0.01, 0.01), GLASS); // (no glass on a cart)
    for (const z of [-hw + 0.25, hw - 0.25])
      lamps.add(
        new THREE.CylinderGeometry(0.07, 0.07, 0.04, 10)
          .rotateZ(Math.PI / 2)
          .translate(L + 0.05, 0.55, z),
        0xfff3c4,
      );
    return {
      paint: paint.build(),
      glass: glass.build(),
      fixed: fixed.build(),
      lamps: lamps.build(),
    };
  }

  if (spec.kind === "mower") {
    // a riding mower: a hood over the engine, the deck underneath, a seat
    // over the back wheels, a steering wheel on a column
    paint.box(0.1, 0.36, -0.36, L - 0.02, 0.72, 0.36, white); // the hood
    paint.box(0.18, 0.72, -0.3, L - 0.08, 0.8, 0.3, white); // its rounded top
    paint.box(-L + 0.02, 0.44, -hw + 0.05, 0.12, 0.58, hw - 0.05, white); // the rear deck and fenders
    fixed.box(-0.32, 0.1, -hw - 0.02, 0.62, 0.24, hw + 0.02, 0x2b2d31); // the mowing deck
    fixed.box(L - 0.04, 0.42, -0.28, L + 0.01, 0.66, 0.28, BLACK); // the grille
    fixed.box(-0.62, 0.58, -0.28, -0.22, 0.7, 0.28, BLACK); // the seat
    fixed.add(
      new THREE.BoxGeometry(0.08, 0.36, 0.5)
        .rotateZ(0.2)
        .translate(-0.66, 0.9, 0),
      BLACK,
    ); // its back
    fixed.add(
      new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6)
        .rotateZ(0.55)
        .translate(0.02, 0.92, 0),
      TRIM,
    ); // the column
    fixed.add(
      new THREE.TorusGeometry(0.16, 0.025, 6, 14)
        .rotateY(Math.PI / 2)
        .rotateZ(0.55)
        .translate(-0.12, 1.12, 0),
      TRIM,
    ); // the wheel
    glass.add(new THREE.PlaneGeometry(0.01, 0.01), GLASS); // (no glass on a mower)
    for (const z of [-0.2, 0.2])
      lamps.add(
        new THREE.CylinderGeometry(0.05, 0.05, 0.03, 10)
          .rotateZ(Math.PI / 2)
          .translate(L + 0.02, 0.6, z),
        0xfff3c4,
      );
    return {
      paint: paint.build(),
      glass: glass.build(),
      fixed: fixed.build(),
      lamps: lamps.build(),
    };
  }

  if (spec.kind === "truck") {
    iceCreamTruck(spec, paint, glass, fixed, lamps);
    return {
      paint: paint.build(),
      glass: glass.build(),
      fixed: fixed.build(),
      lamps: lamps.build(),
    };
  }

  const look = lookOf(spec);
  const sill = 0.3;
  // the body
  paint.add(slab(bodyShape(spec, look, sill, r), W, BODY_BEVEL, 3), white);
  // the glasshouse, and the roof on it
  const base = Math.min(look.hood, look.deck) - 0.02;
  glass.add(slab(cabinShape(look, base), W * 0.86, 0.06, 2), GLASS);
  const rx0 = look.c0 + look.back - 0.02;
  const rx1 = look.c1 - look.front + 0.02;
  paint.add(
    slab(
      roundRect(rx0, look.roof - 0.09, rx1, look.roof, 0.04),
      W * 0.88,
      0.04,
      2,
    ),
    white,
  );
  // pillars between the windows (painted)
  const mid = (look.c0 + look.c1) / 2 - 0.05;
  for (const z of [-1, 1])
    paint.box(
      mid - 0.05,
      base,
      z * W * 0.43 - 0.03,
      mid + 0.05,
      look.roof - 0.06,
      z * W * 0.43 + 0.03,
      white,
    );
  // the pickup's bed
  if (spec.kind === "van" && spec.seats <= 2) {
    const top = look.deck + 0.32;
    paint.box(
      -L - 0.02,
      look.deck,
      -hw + 0.02,
      look.c0 - 0.06,
      top,
      -hw + 0.1,
      white,
    );
    paint.box(
      -L - 0.02,
      look.deck,
      hw - 0.1,
      look.c0 - 0.06,
      top,
      hw - 0.02,
      white,
    );
    paint.box(
      -L - 0.02,
      look.deck,
      -hw + 0.02,
      -L + 0.06,
      top,
      hw - 0.02,
      white,
    );
    fixed.box(
      -L + 0.06,
      look.deck - 0.01,
      -hw + 0.1,
      look.c0 - 0.06,
      look.deck + 0.01,
      hw - 0.1,
      TRIM,
    );
  }
  // bumpers wrapping the ends (painted, a dark lip under), a grille slot,
  // skirts, mirrors, handles
  for (const e of [1, -1]) {
    const x0 = e > 0 ? L - 0.16 : -L - 0.04;
    paint.add(
      slab(
        roundRect(x0, sill - 0.04, x0 + 0.2, sill + 0.2, 0.07),
        W - 0.02,
        0.05,
      ),
      white,
    );
    fixed.box(
      x0 + 0.02,
      sill - 0.09,
      -hw + 0.12,
      x0 + 0.18,
      sill - 0.03,
      hw - 0.12,
      TRIM,
    );
  }
  fixed.box(
    L + 0.0,
    sill + 0.24,
    -hw * 0.38,
    L + 0.035,
    sill + 0.36,
    hw * 0.38,
    BLACK,
  );
  fixed.box(
    -spec.wheelbase / 2 + r + 0.12,
    sill - 0.02,
    -hw - 0.01,
    spec.wheelbase / 2 - r - 0.12,
    sill + 0.08,
    hw + 0.01,
    TRIM,
  );
  for (const z of [-1, 1]) {
    fixed.add(
      slab(
        roundRect(
          look.c1 - 0.08,
          base + 0.02,
          look.c1 + 0.1,
          base + 0.14,
          0.04,
        ),
        0.1,
        0.02,
        1,
      ).translate(0, 0, z * (hw + 0.06)),
      TRIM,
    );
    fixed.box(
      mid - 0.3,
      base - 0.12,
      z * (hw + 0.005) - 0.01,
      mid - 0.18,
      base - 0.08,
      z * (hw + 0.005) + 0.01,
      CHROME,
    );
    fixed.box(
      mid + 0.12,
      base - 0.12,
      z * (hw + 0.005) - 0.01,
      mid + 0.24,
      base - 0.08,
      z * (hw + 0.005) + 0.01,
      CHROME,
    );
  }
  // lamps: head (warm white), tail (red), the taxi's sign, the cruiser's bar base
  const ly = look.hood - 0.22;
  for (const z of [-1, 1]) {
    lamps.add(
      slab(
        roundRect(L - 0.06, ly - 0.07, L + 0.04, ly + 0.07, 0.04),
        0.34,
        0.02,
        1,
      ).translate(0, 0, z * (hw - 0.26)),
      0xfff6d5,
    );
    lamps.add(
      slab(
        roundRect(
          -L - 0.04,
          look.deck - 0.28,
          -L + 0.06,
          look.deck - 0.12,
          0.04,
        ),
        0.36,
        0.02,
        1,
      ).translate(0, 0, z * (hw - 0.24)),
      0xd61f1f,
    );
  }
  // number plates (blank: no words on anything), door seams
  for (const e of [1, -1])
    fixed.box(
      e * (L + 0.095) - 0.012,
      sill + 0.0,
      -0.26,
      e * (L + 0.095) + 0.012,
      sill + 0.15,
      0.26,
      0xf1eee4,
    );
  for (const z of [-1, 1])
    for (const sx of spec.seats > 2 && spec.kind !== "sport"
      ? [mid + 0.02, mid - 0.9]
      : [mid - 0.5]) {
      if (sx < look.c0 + 0.05) continue;
      fixed.box(
        sx - 0.006,
        sill + 0.12,
        z * (hw + 0.002) - 0.004,
        sx + 0.006,
        base - 0.02,
        z * (hw + 0.002) + 0.004,
        0x0e0e10,
      );
    }
  if (spec.kind === "suv") {
    // roof rails on posts, dark cladding round the arches, a spare on the back
    for (const z of [-1, 1]) {
      fixed.box(
        rx0 + 0.15,
        look.roof + 0.05,
        z * W * 0.36 - 0.025,
        rx1 - 0.15,
        look.roof + 0.09,
        z * W * 0.36 + 0.025,
        TRIM,
      );
      for (const x of [rx0 + 0.2, rx1 - 0.2])
        fixed.box(
          x - 0.04,
          look.roof - 0.01,
          z * W * 0.36 - 0.025,
          x + 0.04,
          look.roof + 0.06,
          z * W * 0.36 + 0.025,
          TRIM,
        );
      for (const wx of [-spec.wheelbase / 2, spec.wheelbase / 2])
        fixed.add(
          new THREE.TorusGeometry(r + 0.13, 0.05, 4, 16, Math.PI).translate(
            wx,
            r,
            z * (hw + 0.005),
          ),
          TRIM,
        );
    }
    fixed.add(
      new THREE.CylinderGeometry(0.32, 0.32, 0.2, 16)
        .rotateZ(Math.PI / 2)
        .translate(-L - 0.1, look.deck - 0.2, 0),
      0x1c1c1e,
    );
    fixed.add(
      new THREE.CylinderGeometry(0.2, 0.2, 0.22, 12)
        .rotateZ(Math.PI / 2)
        .translate(-L - 0.1, look.deck - 0.2, 0),
      0x8a8f95,
    );
  }
  if (spec.kind === "taxi") {
    fixed.add(
      slab(
        roundRect(-0.28, look.roof, 0.28, look.roof + 0.22, 0.06),
        0.62,
        0.03,
      ),
      0xf2c14e,
    );
    // a chequered band down each side
    const sq = 0.09;
    for (const z of [-1, 1])
      for (let x = -L * 0.72, k = 0; x < L * 0.62; x += sq, k++)
        for (const row of [0, 1])
          fixed.box(
            x,
            sill + 0.42 + row * sq,
            z * (hw + 0.003) - 0.003,
            x + sq,
            sill + 0.42 + (row + 1) * sq,
            z * (hw + 0.003) + 0.003,
            (k + row) % 2 ? 0x18181a : 0xf6f3ec,
          );
  }
  if (spec.kind === "cop") {
    // the light bar's base and its feet (the lenses are drawn per car, flashing)
    fixed.add(
      slab(
        roundRect(-0.17, look.roof - 0.01, 0.17, look.roof + 0.06, 0.03),
        1.36,
        0.02,
        1,
      ),
      0x111113,
    );
    // a push bar on the nose, a spotlight by the windscreen
    for (const z of [-0.42, 0.42])
      fixed.box(
        L + 0.1,
        sill - 0.02,
        z - 0.035,
        L + 0.18,
        look.hood - 0.04,
        z + 0.035,
        0x111113,
      );
    fixed.box(L + 0.14, sill + 0.3, -0.5, L + 0.2, sill + 0.38, 0.5, 0x111113);
    fixed.box(
      L + 0.14,
      look.hood - 0.16,
      -0.5,
      L + 0.2,
      look.hood - 0.08,
      0.5,
      0x111113,
    );
    fixed.add(
      new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10)
        .rotateZ(Math.PI / 2)
        .translate(look.c1 - 0.02, base + 0.08, -hw - 0.05),
      CHROME,
    );
    // a white door panel: paint stays the car's colour, the panel's fixed
    for (const z of [-1, 1])
      fixed.box(
        mid - 0.6,
        sill + 0.12,
        z * (hw + 0.012) - 0.006,
        mid + 0.55,
        look.hood - 0.08,
        z * (hw + 0.012) + 0.006,
        0xf6f3ec,
      );
  }
  return {
    paint: paint.build(),
    glass: glass.build(),
    fixed: fixed.build(),
    lamps: lamps.build(),
  };
}

/**
 * The Sundae Driver: a cab up front, a tall box behind with a serving hatch
 * and a striped awning on the kerb side, menu pictures, and a giant cone on
 * the roof. Painted parts take the truck's colour; the trim is pastel.
 */
function iceCreamTruck(
  spec: CarSpec,
  paint: Parts,
  glass: Parts,
  fixed: Parts,
  lamps: Parts,
): void {
  const L = spec.len / 2;
  const W = spec.wid;
  const hw = W / 2;
  const H = spec.height;
  const r = wheelRadius(spec);
  const sill = 0.32;
  const white = 0xffffff;
  const PINK = 0xf27fa6;
  const CREAM = 0xfbf4e4;
  const boxFront = L * 0.25;
  // the lower body: arches, a blunt nose
  paint.add(
    slab(
      bodyShape(
        spec,
        {
          c0: boxFront,
          c1: L * 0.5,
          hood: 1.08,
          deck: 1.02,
          roof: H,
          front: 0,
          back: 0,
        },
        sill,
        r,
      ),
      W,
      BODY_BEVEL,
      3,
    ),
    white,
  );
  // the box, cream, with a pink band round its foot
  fixed.add(
    slab(roundRect(-L - 0.02, 0.98, boxFront, H, 0.16), W, 0.07, 2),
    CREAM,
  );
  for (const z of [-1, 1])
    fixed.box(
      -L - 0.01,
      1.0,
      z * (hw + 0.004) - 0.004,
      boxFront - 0.02,
      1.16,
      z * (hw + 0.004) + 0.004,
      PINK,
    );
  fixed.box(-L - 0.04, 1.0, -hw + 0.02, -L - 0.02, 1.16, hw - 0.02, PINK);
  // the cab: windscreen and side glass, its roof
  const cab = {
    c0: boxFront,
    c1: L * 0.74,
    hood: 1.08,
    deck: 1.08,
    roof: 2.22,
    front: 0.42,
    back: 0,
  };
  glass.add(slab(cabinShape(cab, 1.06), W * 0.9, 0.05, 2), GLASS);
  paint.add(
    slab(
      roundRect(boxFront - 0.02, 2.13, cab.c1 - cab.front + 0.03, 2.22, 0.04),
      W * 0.92,
      0.03,
      1,
    ),
    white,
  );
  // the serving hatch (kerb side, +z): dark glass, a shelf, a striped awning
  const h0 = -L * 0.78;
  const h1 = -L * 0.06;
  glass.box(h0, 1.38, hw - 0.01, h1, 2.18, hw + 0.012, GLASS);
  fixed.box(h0 - 0.04, 2.18, hw, h1 + 0.04, 2.24, hw + 0.02, PINK);
  fixed.box(h0, 1.3, hw, h1, 1.36, hw + 0.24, 0xe8e2d0);
  const stripes = 7;
  for (let k = 0; k < stripes; k++) {
    const x0 = h0 - 0.08 + ((h1 - h0 + 0.16) * k) / stripes;
    const x1 = h0 - 0.08 + ((h1 - h0 + 0.16) * (k + 1)) / stripes;
    fixed.add(
      new THREE.BoxGeometry(x1 - x0, 0.03, 0.6)
        .rotateX(0.42)
        .translate((x0 + x1) / 2, 2.34, hw + 0.27),
      k % 2 ? CREAM : PINK,
    );
  }
  // menu pictures: lollies on both sides
  const lolly = (x: number, z: number, c: number) => {
    fixed.add(
      slab(
        roundRect(x - 0.13, 1.55, x + 0.13, 1.98, 0.1),
        0.012,
        0,
        1,
      ).translate(0, 0, z),
      c,
    );
    fixed.box(x - 0.025, 1.36, z - 0.006, x + 0.025, 1.56, z + 0.006, 0xe3c08d);
  };
  [0x8fd3f4, 0xf9e07f, 0xb5e48c, 0xf7a8c8].forEach((c, k) =>
    lolly(-L + 0.55 + k * 0.62, -hw - 0.012, c),
  );
  lolly(boxFront - 0.32, hw + 0.012, 0xb5e48c);
  // the cone on the roof: waffle, two scoops, a cherry
  const cx = -L * 0.38;
  fixed.add(
    new THREE.CylinderGeometry(0.3, 0.03, 0.85, 14).translate(cx, H + 0.42, 0),
    0xd9a35b,
  );
  fixed.add(
    new THREE.SphereGeometry(0.34, 16, 10).translate(cx, H + 0.86, 0),
    0xf7a8c8,
  );
  fixed.add(
    new THREE.SphereGeometry(0.27, 14, 9).translate(cx, H + 1.18, 0),
    CREAM,
  );
  fixed.add(
    new THREE.SphereGeometry(0.08, 10, 7).translate(cx, H + 1.48, 0),
    0xd61f2f,
  );
  // the jingle speaker on the cab roof
  fixed.add(
    new THREE.CylinderGeometry(0.16, 0.07, 0.3, 12)
      .rotateZ(-Math.PI / 2)
      .translate(cab.c1 - cab.front - 0.25, 2.32, 0),
    0xd8dadc,
  );
  // bumpers, grille, step, mirrors
  fixed.box(
    L - 0.06,
    sill - 0.06,
    -hw + 0.04,
    L + 0.1,
    sill + 0.14,
    hw - 0.04,
    CHROME,
  );
  fixed.box(
    -L - 0.12,
    sill - 0.08,
    -hw + 0.1,
    -L + 0.04,
    sill + 0.08,
    hw - 0.1,
    0x2a2a2c,
  );
  fixed.box(L + 0.02, 0.62, -hw * 0.5, L + 0.05, 0.92, hw * 0.5, BLACK);
  for (const z of [-1, 1]) {
    fixed.box(
      cab.c1 - 0.1,
      1.5,
      z * (hw + 0.02) - 0.02,
      cab.c1 - 0.06,
      1.54,
      z * (hw + 0.26) + 0.02,
      TRIM,
    );
    fixed.box(
      cab.c1 - 0.12,
      1.4,
      z * (hw + 0.24) - 0.04,
      cab.c1 - 0.04,
      1.78,
      z * (hw + 0.24) + 0.04,
      TRIM,
    );
  }
  fixed.box(
    -spec.wheelbase / 2 + r + 0.12,
    sill - 0.02,
    -hw - 0.01,
    spec.wheelbase / 2 - r - 0.12,
    sill + 0.08,
    hw + 0.01,
    TRIM,
  );
  // number plates
  for (const e of [1, -1])
    fixed.box(
      e * (L + 0.11) - 0.02,
      sill - 0.02,
      -0.26,
      e * (L + 0.11) + 0.02,
      sill + 0.13,
      0.26,
      0xf1eee4,
    );
  // lamps: round heads, tall tails, amber corner lights up top
  for (const z of [-1, 1]) {
    lamps.add(
      new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14)
        .rotateZ(Math.PI / 2)
        .translate(L + 0.04, 0.8, z * (hw - 0.3)),
      0xfff6d5,
    );
    lamps.box(
      -L - 0.05,
      1.25,
      z * (hw - 0.14) - 0.08,
      -L - 0.01,
      1.7,
      z * (hw - 0.14) + 0.08,
      0xd61f1f,
    );
    for (const x of [-L + 0.02, boxFront - 0.06])
      lamps.box(
        x - 0.04,
        H - 0.1,
        z * (hw - 0.06) - 0.04,
        x + 0.04,
        H - 0.04,
        z * (hw - 0.06) + 0.04,
        0xffb23a,
      );
  }
}

/**
 * A wheel: a tyre with rounded shoulders, a dished silver rim with five
 * spokes (so the spin shows) and a hub cap.
 */
export function wheelGeometry(): THREE.BufferGeometry {
  const w = new Parts();
  const R = WHEEL_R;
  const tyre = [
    new THREE.Vector2(R * 0.64, -0.13),
    new THREE.Vector2(R * 0.94, -0.13),
    new THREE.Vector2(R, -0.08),
    new THREE.Vector2(R, 0.08),
    new THREE.Vector2(R * 0.94, 0.13),
    new THREE.Vector2(R * 0.64, 0.13),
  ];
  w.add(new THREE.LatheGeometry(tyre, 14).rotateX(Math.PI / 2), 0x1a1a1c);
  // the rim's barrel and its face, set in a little
  w.add(
    new THREE.CylinderGeometry(R * 0.64, R * 0.64, 0.24, 14, 1, true).rotateX(
      Math.PI / 2,
    ),
    0x8d9399,
  );
  for (const side of [-1, 1]) {
    w.add(
      new THREE.CircleGeometry(R * 0.64, 14)
        .rotateY(side > 0 ? 0 : Math.PI)
        .translate(0, 0, side * 0.08),
      0x3a3d41,
    );
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      w.add(
        new THREE.BoxGeometry(R * 0.5, 0.055, 0.035)
          .translate(R * 0.31, 0, 0)
          .rotateZ(a)
          .translate(0, 0, side * 0.1),
        0xc3c8cd,
      );
    }
    w.add(
      new THREE.CylinderGeometry(R * 0.16, R * 0.2, 0.05, 8)
        .rotateX(Math.PI / 2)
        .translate(0, 0, side * 0.115),
      0xd4d8dc,
    );
  }
  return w.build();
}

/** A far wheel: a plain short cylinder, tyre and rim (for cars past ~70 m). */
export function farWheelGeometry(): THREE.BufferGeometry {
  const w = new Parts();
  w.add(
    new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 10).rotateX(Math.PI / 2),
    0x1a1a1c,
  );
  w.add(
    new THREE.CylinderGeometry(WHEEL_R * 0.62, WHEEL_R * 0.62, 0.27, 8).rotateX(
      Math.PI / 2,
    ),
    0xaeb4ba,
  );
  return w.build();
}
