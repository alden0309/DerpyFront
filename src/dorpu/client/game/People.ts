// DTD: what the game says about each person it draws (where they are, their
// pose, their look's seed) and the looks themselves: skin, clothes, hair and
// Florida dress (most wear shorts and short sleeves). Crowd.ts draws them.

import { hash, rng } from "../../engine/Rng";

export type Pose = "stand" | "drive" | "down" | "swim" | "aim" | "sit";

export interface PersonDraw {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Walk cycle phase (radians) and how big the swing is (0..1). */
  phase: number;
  swing: number;
  pose: Pose;
  /** 0..1 through falling down; which way (+1 backwards, -1 forwards). */
  fall?: number;
  fallDir?: number;
  /** Aim pitch (radians, up is +). */
  pitch?: number;
  /** A seed for their clothes and colours. */
  look: number;
  uniform?: "cop" | "goon" | "worker" | "tourist" | "guard";
  /** Swinging a fist or bat: 0..1 through the swing. */
  punch?: number;
  /** Down and dragging themselves along: the crawl's phase (radians). */
  crawl?: number;
  /** Their own colours (quest givers), instead of the seed's. */
  colors?: Partial<Look>;
}

const SKIN = [0xf1c7a5, 0xe0ac87, 0xc68c63, 0xa86f4c, 0x8a5636, 0x5e3a24];
const SHIRTS = [
  0xf26d6d, 0x55c1e8, 0xf7d154, 0x7bd389, 0xffffff, 0xff9f68, 0xb38cf2,
  0x2b2b2b, 0xf4a6c8, 0x3a6fd8, 0x1f8a70, 0xe85d75,
];
const PANTS = [
  0x3c4a6b, 0x2b2b2b, 0xc9b38f, 0x6b6b6b, 0x1f3a5f, 0x8b5a2b, 0xe9e2d0,
];
const HAIR = [
  0x2a1d14, 0x4a3020, 0x7b5531, 0xc9a35d, 0x9a9a9a, 0xe8e2d6, 0x1a1a1a,
  0xa14a2a,
];

export interface Look {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  /** 0 bald, 1 short, 2 long, 3 cap */
  style: number;
  height: number;
  build: number;
  /** Short sleeves, shorts (forearms and shins show skin), and shoes. */
  shortSleeves?: boolean;
  shorts?: boolean;
  shoes?: number;
}

const SHOES = [0xf4f4f2, 0x2b2b2b, 0x6b4a2b, 0xe85d75, 0x3a6fd8, 0xc9b38f];

export function lookOf(seed: number, uniform?: PersonDraw["uniform"]): Look {
  const r = rng(hash(seed, 0x100c));
  const l: Look = {
    skin: SKIN[Math.floor(r() * SKIN.length)],
    shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
    pants: PANTS[Math.floor(r() * PANTS.length)],
    hair: HAIR[Math.floor(r() * HAIR.length)],
    style: [0, 1, 1, 1, 2, 2, 3][Math.floor(r() * 7)],
    height: 0.92 + r() * 0.16,
    build: 0.9 + r() * 0.25,
  };
  l.shortSleeves = r() < 0.72;
  l.shorts = r() < 0.55;
  l.shoes = SHOES[Math.floor(r() * SHOES.length)];
  if (uniform === "cop") {
    l.shirt = 0x1f2f55;
    l.pants = 0x1a2340;
    l.style = 3;
    l.hair = 0x111a33;
    l.shorts = false;
    l.shoes = 0x111111;
  } else if (uniform === "goon") {
    l.shirt = 0xe86bb0;
    l.pants = 0x222222;
  } else if (uniform === "tourist") {
    // the full kit: a loud shirt, khaki shorts, white sneakers, a cap
    l.shirt = [0xff6f61, 0x4ecdc4, 0xffe66d, 0xff9ff3, 0x7bd389][
      Math.floor(r() * 5)
    ];
    l.pants = 0xd8c39a;
    l.shorts = true;
    l.shortSleeves = true;
    l.shoes = 0xf8f8f6;
    l.style = 3;
    l.hair = [0xf4f4f2, 0xe85d75, 0x3a6fd8][Math.floor(r() * 3)];
  } else if (uniform === "guard") {
    // Wonderwhelm security: a teal polo, black trousers, a pink cap
    l.shirt = 0x2f7f8f;
    l.pants = 0x232323;
    l.style = 3;
    l.hair = 0xf27aa8;
    l.shorts = false;
    l.shortSleeves = true;
    l.shoes = 0x111111;
  } else if (uniform === "worker") {
    l.shirt = 0xff7a1a;
    l.pants = 0x3c4a6b;
    l.style = 3;
    l.hair = 0xf2c14e;
    l.shorts = false;
    l.shoes = 0x6b4a2b;
  }
  return l;
}
