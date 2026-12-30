// DTD: graphics settings. Low, Medium or High, or Auto, which picks one by
// the graphics card the browser reports (a weak laptop gets Low or Medium,
// a gaming card High). Each tier is a set of switches the game reads.

import type * as THREE from "three";

export type Tier = "low" | "medium" | "high";
export type Quality = Tier | "auto";

export interface TierConfig {
  tier: Tier;
  /** Render scale cap (the screen's pixel ratio is capped at this). */
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  /** How far the sun's shadow box reaches round the player (m). */
  shadowReach: number;
  /** Multisampling in the scene render (0: none). */
  msaa: number;
  ao: boolean;
  bloom: boolean;
  /** Colour grading, vignette and the like (a cheap full-screen pass). */
  grade: boolean;
  /** People and cars in the city, as a share of the full number. */
  crowd: number;
  /** Street furniture and small props are drawn this far out (m). */
  propReach: number;
  /** People this close (m) get the detailed body, the rest the light one. */
  peopleNear: number;
}

const TIERS: Record<Tier, TierConfig> = {
  low: {
    tier: "low",
    pixelRatio: 1,
    shadows: false,
    shadowSize: 0,
    shadowReach: 0,
    msaa: 0,
    ao: false,
    bloom: false,
    grade: false,
    crowd: 0.55,
    propReach: 160,
    peopleNear: 0,
  },
  medium: {
    tier: "medium",
    pixelRatio: 1,
    shadows: true,
    shadowSize: 1024,
    shadowReach: 70,
    msaa: 2,
    ao: false,
    bloom: true,
    grade: true,
    crowd: 0.8,
    propReach: 260,
    peopleNear: 18,
  },
  high: {
    tier: "high",
    pixelRatio: 1.5,
    shadows: true,
    shadowSize: 2048,
    shadowReach: 95,
    msaa: 4,
    ao: true,
    bloom: true,
    grade: true,
    crowd: 1,
    propReach: 380,
    peopleNear: 32,
  },
};

/** The graphics card's name, if the browser will say. */
export function gpuName(
  gl: WebGL2RenderingContext | WebGLRenderingContext,
): string {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    return String(name ?? "");
  } catch {
    return "";
  }
}

/** A tier for this machine: software rendering and phones Low, integrated graphics Medium, the rest High. */
export function detectTier(gpu: string, nav: Navigator = navigator): Tier {
  const g = gpu.toLowerCase();
  const mobile = /android|iphone|ipad|mobile/i.test(nav.userAgent);
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return "low";
  if (mobile || /mali|adreno|powervr|apple gpu/.test(g)) return "low";
  const mem = (nav as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (mem <= 4) return "low";
  if (
    /intel|uhd|iris|hd graphics|radeon\(tm\) graphics|vega \d+ graphics/.test(g)
  )
    return "medium";
  if (/nvidia|geforce|rtx|gtx|quadro|radeon|amd|apple m\d/.test(g))
    return "high";
  return "medium";
}

export function tierConfig(
  q: Quality,
  renderer: THREE.WebGLRenderer,
): TierConfig {
  const tier = q === "auto" ? detectTier(gpuName(renderer.getContext())) : q;
  return TIERS[tier];
}
