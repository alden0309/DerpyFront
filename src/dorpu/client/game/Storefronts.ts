// DTD: the strip malls' signs. One texture holds every sign (two columns,
// sixteen rows); each sign picks its cell by an instance attribute. All the
// businesses are invented. The signs are unlit, so they glow at night.

import * as THREE from "three";
import { canvasTexture } from "./Three";

export const SIGN_COLS = 2;
export const SIGN_ROWS = 16;

const NAMES = [
  "SUB-TROPICAL SUBS",
  "GATOR NAILS & SPA",
  "LOVEBUG CAR WASH",
  "HUMIDITY HAIR",
  "TROPI-CASH PAWN",
  "SINKHOLE PIZZA",
  "HURRICANE SHUTTER OUTLET",
  "SNOWBIRD PHARMACY",
  "LIZARD LAUNDROMAT",
  "TOLL ROAD TACOS",
  "HOA LEGAL HELP",
  "BOIL-WATER BBQ",
  "3 PM UMBRELLAS",
  "GOLF CART CITY",
  "ORANGE-ISH JUICE",
  "FLIP-FLOP WAREHOUSE",
  "CONE ZONE ICE CREAM",
  "TIMESHARE ESCAPE CO.",
  "RETENTION POND BAIT",
  "SUNBURN PHARMACY",
  "AIR CON KINGS",
  "EARLY BIRD DINER",
  "MOSQUITO TATTOO",
  "I-4 AUTO GLASS",
  "BEACH-ADJACENT SURF",
  "PALMETTO PAWN",
  "GATOR WRESTLING GYM",
  "STORM DRAIN PLUMBING",
  "SWAMP CABBAGE CAFE",
  "SPRING BREAK LIQUORS",
  "THEME PARK TICKETS (MAYBE)",
  "LOST SANDAL CLAIMS",
];

const SCHEMES: [string, string][] = [
  ["#1b6f6a", "#fff4e6"],
  ["#e2547a", "#ffffff"],
  ["#ffd27a", "#2a1a10"],
  ["#2b4f9e", "#ffe9a8"],
  ["#f28c74", "#1b1030"],
  ["#f6f3ec", "#c0392b"],
  ["#3a1840", "#ffd27a"],
  ["#2f8f5a", "#ffffff"],
];

let atlas: THREE.CanvasTexture | null = null;

function signAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const W = 1024;
  const H = 1024;
  const cw = W / SIGN_COLS;
  const ch = H / SIGN_ROWS;
  atlas = canvasTexture(
    W,
    H,
    (g) => {
      NAMES.forEach((name, i) => {
        const col = i % SIGN_COLS;
        const row = Math.floor(i / SIGN_COLS);
        const [bg, fg] = SCHEMES[i % SCHEMES.length];
        // rows count up from the bottom (as texture v does)
        const x = col * cw;
        const y = H - (row + 1) * ch;
        g.fillStyle = bg;
        g.fillRect(x, y, cw, ch);
        g.strokeStyle = fg;
        g.lineWidth = 3;
        g.strokeRect(x + 5, y + 5, cw - 10, ch - 10);
        g.fillStyle = fg;
        let size = 40;
        g.font = `900 ${size}px "Archivo Variable", Arial, sans-serif`;
        while (g.measureText(name).width > cw - 36 && size > 16) {
          size -= 2;
          g.font = `900 ${size}px "Archivo Variable", Arial, sans-serif`;
        }
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(name, x + cw / 2, y + ch / 2 + 2);
      });
    },
    false,
  );
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** The signs' material: each instance shows its cell (aCell: column, row). */
export function signMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: signAtlas() });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aCell;")
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = (uv + aCell) * vec2(${(1 / SIGN_COLS).toFixed(6)}, ${(1 / SIGN_ROWS).toFixed(6)});
        #endif`,
      );
  };
  m.customProgramCacheKey = () => "dp-signs";
  return m;
}

/** How many different signs there are. */
export const SIGN_COUNT = NAMES.length;
