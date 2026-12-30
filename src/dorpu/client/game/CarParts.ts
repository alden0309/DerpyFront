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
  return spec.kind === "cart" ? 0.26 : WHEEL_R;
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
  if (spec.kind === "taxi")
    fixed.add(
      slab(
        roundRect(-0.28, look.roof, 0.28, look.roof + 0.22, 0.06),
        0.62,
        0.03,
      ),
      0xf2c14e,
    );
  if (spec.kind === "cop") {
    fixed.box(-0.15, look.roof, -0.65, 0.15, look.roof + 0.05, 0.65, TRIM);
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

/** A wheel: the tyre, a silver rim and a spoke bar (so the spin shows). */
export function wheelGeometry(): THREE.BufferGeometry {
  const w = new Parts();
  w.add(
    new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 18).rotateX(Math.PI / 2),
    0x1a1a1c,
  );
  w.add(
    new THREE.CylinderGeometry(
      WHEEL_R * 0.62,
      WHEEL_R * 0.62,
      0.272,
      12,
    ).rotateX(Math.PI / 2),
    0xaeb4ba,
  );
  w.add(new THREE.BoxGeometry(WHEEL_R * 1.1, 0.06, 0.28), 0x6c7177);
  w.add(new THREE.BoxGeometry(0.06, WHEEL_R * 1.1, 0.28), 0x6c7177);
  return w.build();
}
