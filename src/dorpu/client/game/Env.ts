// DTD: what every material in the city shares: how dark it is (the night's
// windows and lamps), how wet (the 3 PM storm), the time (the lake's
// ripples). One set of uniforms, patched into three.js's own materials so
// they keep its lighting, shadows and fog.

import * as THREE from "three";

export interface EnvUniforms {
  uNight: { value: number };
  uWet: { value: number };
  uTime: { value: number };
}

export const env: EnvUniforms = {
  uNight: { value: 0 },
  uWet: { value: 0 },
  uTime: { value: 0 },
};

const COMMON = `
uniform float uNight;
uniform float uWet;
uniform float uTime;
varying vec3 vDpW;
varying vec3 vDpN;
float dpHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float dpNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dpHash(i), dpHash(i + vec2(1.0, 0.0)), f.x), mix(dpHash(i + vec2(0.0, 1.0)), dpHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const WORLD_VARYINGS = `
{
  vec4 dpW = vec4(transformed, 1.0);
  vec3 dpN = objectNormal;
  #ifdef USE_INSTANCING
    dpW = instanceMatrix * dpW;
    dpN = mat3(instanceMatrix) * dpN;
  #endif
  dpW = modelMatrix * dpW;
  vDpW = dpW.xyz;
  vDpN = normalize(mat3(modelMatrix) * dpN);
}
`;

function patch(
  m: THREE.Material,
  key: string,
  vertexExtra: { decl?: string; body?: string },
  fragment: {
    decl?: string;
    afterColor?: string;
    afterRoughness?: string;
    afterEmissive?: string;
    /** After the sky's reflection is gathered (iblIrradiance, radiance). */
    afterLightsMaps?: string;
    /** After the normal is set up (view space): bumps. */
    afterNormal?: string;
  },
): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = env.uNight;
    shader.uniforms.uWet = env.uWet;
    shader.uniforms.uTime = env.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\n${COMMON}\n${vertexExtra.decl ?? ""}`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\n${WORLD_VARYINGS}\n${vertexExtra.body ?? ""}`,
      );
    let f = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>\n${COMMON}\n${fragment.decl ?? ""}`,
    );
    if (fragment.afterColor)
      f = f.replace(
        "#include <color_fragment>",
        `#include <color_fragment>\n${fragment.afterColor}`,
      );
    if (fragment.afterRoughness) {
      f = f.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>\n${fragment.afterRoughness}`,
      );
    }
    if (fragment.afterEmissive) {
      f = f.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\n${fragment.afterEmissive}`,
      );
    }
    if (fragment.afterNormal) {
      f = f.replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>\n${fragment.afterNormal}`,
      );
    }
    if (fragment.afterLightsMaps) {
      f = f.replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>\n${fragment.afterLightsMaps}`,
      );
    }
    shader.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key;
}

/**
 * Materials that mirror the sky: windows, and the roads when they're wet.
 * Only the shine is taken from it (walls keep their own light), so giving
 * them the sky's reflection doesn't brighten the city.
 */
const mirrors = new Set<THREE.MeshStandardMaterial>();

/** Forgets the city's materials (the game is closing). */
export function clearCityEnv(): void {
  mirrors.clear();
}

/** The sky's reflection (from SkyRig.envMap) for the windows and the roads. */
export function setCityEnv(tex: THREE.Texture | null): void {
  for (const m of mirrors) {
    const had = !!m.envMap;
    m.envMap = tex;
    if (had !== !!tex) m.needsUpdate = true;
  }
}

/**
 * Buildings: walls in their own colour (instance colour), and on each wall
 * windows laid out from its own corners, so they sit centred in whole bays
 * with solid corners: framed panes set back into the wall (a shadowed top
 * edge, a sill below, rain streaks under it), mullions; shop fronts at
 * street level; per style: curtain-wall glass on towers, brick in courses,
 * stucco, motel doors, hotel balcony rails, warehouse roller doors, the open
 * decks of parking garages. Flat roofs show a parapet's cap and shadow.
 * Some windows are lit at night.
 *
 * The walls' size comes from the instance matrix (the city's unit boxes),
 * or the aSize attribute on a plain mesh (a box already in metres).
 */
export function buildingMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.0 });
  patch(
    m,
    "dp-building-2",
    {
      decl: `attribute float aStyle;
attribute vec3 aSize;
varying float vStyle;
varying vec3 vDpL;
varying vec3 vDpS;
varying vec3 vDpLN;`,
      body: `vStyle = aStyle;
#ifdef USE_INSTANCING
  vDpS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vDpL = position * vDpS;
#else
  vDpS = aSize;
  vDpL = position;
#endif
vDpLN = objectNormal;`,
    },
    {
      decl: `varying float vStyle;
varying vec3 vDpL;
varying vec3 vDpS;
varying vec3 vDpLN;
float dpWin; float dpLit; float dpRough;
// the wall's relief (m): panes set back, frames and sills standing out
float dpH;
// a bump from that relief, from its screen-space slope (view space)
vec3 dpBump(vec3 pos, vec3 n, float h) {
  vec3 dpx = dFdx(pos);
  vec3 dpy = dFdy(pos);
  float dhx = dFdx(h);
  float dhy = dFdy(h);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - grad);
}
vec3 dpLitCol;
// 1 inside [a, b] (soft by the pixel's footprint), 0 outside
float dpBand(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}`,
      afterColor: `
        {
          vec3 an = abs(vDpLN);
          float facade = 1.0 - step(0.5, an.y);
          float roof = step(0.5, vDpLN.y);
          int st = int(vStyle + 0.5);
          // the wall's own frame: u across it from a corner, v up, fw its width
          float u = an.x > an.z ? vDpL.z * sign(vDpLN.x) : -vDpL.x * sign(vDpLN.z);
          float fw = an.x > an.z ? vDpS.z : vDpS.x;
          u += fw * 0.5;
          float v = vDpL.y;
          float H = vDpS.y;
          float px = max(fwidth(u), fwidth(v)) * 0.75 + 1e-4;
          vec3 wall = diffuseColor.rgb;
          // stucco: a soft mottle and a fine grain; rain streaks from the top
          float mott = dpNoise(vec2(u, v) * 0.6 + vDpW.xz * 0.05);
          wall *= 0.93 + 0.1 * mott + 0.04 * (dpHash(floor(vec2(u, v) * 9.0)) - 0.5) * smoothstep(0.1, 0.02, px);
          // style table: floor height, bay width, the window in its bay (fractions), ground floor height
          float fh = 3.4; float ww = 3.0; vec2 wx = vec2(0.22, 0.78); vec2 wy = vec2(0.26, 0.84); float gf = 3.6;
          int ground = 0; // 0 like the floors above, 1 shop front, 2 lobby glass, 3 roller doors
          bool mull = false;
          if (st == 1) { fh = 3.6; ww = 3.2; wx = vec2(0.1, 0.9); wy = vec2(0.2, 0.86); gf = 4.4; ground = 2; mull = true; }
          else if (st == 2) { fh = 3.4; ww = 3.0; wx = vec2(0.24, 0.76); wy = vec2(0.26, 0.84); gf = 3.8; ground = 1; }
          else if (st == 3) { fh = 3.0; ww = 3.6; wx = vec2(0.3, 0.68); wy = vec2(0.28, 0.8); gf = 0.0; }
          else if (st == 4) { fh = 3.1; ww = 3.8; wx = vec2(0.12, 0.6); wy = vec2(0.04, 0.84); gf = 4.2; ground = 2; mull = true; }
          else if (st == 5) { fh = 3.0; ww = 4.2; wx = vec2(0.5, 0.84); wy = vec2(0.3, 0.74); gf = 0.0; }
          else if (st == 6) { fh = 99.0; ww = 9.0; wx = vec2(0.0); wy = vec2(0.0); gf = 4.4; ground = 3; }
          else if (st == 7) { fh = 3.5; ww = 2.7; wx = vec2(0.26, 0.74); wy = vec2(0.22, 0.82); gf = 4.0; ground = 1; }
          float bays = floor(max(0.0, fw - 1.2) / ww);
          float u0 = (fw - bays * ww) * 0.5;
          float cu = (u - u0) / ww;
          float inBays = step(0.0, cu) * step(cu, bays);
          float fu = fract(cu);
          float floors = floor(max(0.0, H - gf - 0.9) / fh);
          float cv = (v - gf) / fh;
          float inFloors = step(0.0, cv) * step(cv, floors);
          float fv = fract(cv);
          float pu = px / ww;
          float pv = px / fh;
          // a window: its frame, its pane (inset), a sill, the recess's shadow
          float frameW = 0.09 / ww;
          float frameH = 0.09 / fh;
          float win = dpBand(fu, wx.x, wx.y, pu) * dpBand(fv, wy.x, wy.y, pv);
          float pane = dpBand(fu, wx.x + frameW, wx.y - frameW, pu) * dpBand(fv, wy.x + frameH, wy.y - frameH, pv);
          float sill = dpBand(fu, wx.x - 0.05 / ww, wx.y + 0.05 / ww, pu) * dpBand(fv, wy.x - 0.1 / fh, wy.x, pv);
          float recess = 1.0 - 0.45 * smoothstep(wy.y - frameH - 0.16 / fh, wy.y - frameH, fv) - 0.25 * (1.0 - smoothstep(wx.x + frameW, wx.x + frameW + 0.12 / ww, fu));
          float streak = (1.0 - smoothstep(0.0, 0.9 / fh, wy.x - fv)) * step(fv, wy.x) * dpBand(fu, wx.x, wx.y, pu) * 0.12;
          float mask = facade * inBays * inFloors;
          win *= mask; pane *= mask; sill *= mask; streak *= mask;
          if (mull) {
            float mu = dpBand(fu, 0.5 * (wx.x + wx.y) - 0.025 / ww, 0.5 * (wx.x + wx.y) + 0.025 / ww, pu);
            float mv = st == 1 ? dpBand(fv, mix(wy.x, wy.y, 0.72) - 0.025 / fh, mix(wy.x, wy.y, 0.72) + 0.025 / fh, pv) : 0.0;
            pane *= 1.0 - max(mu, mv);
          }
          // the motel's doors, next to each window
          float door = 0.0;
          // houses: a door in the middle of the front and the back
          if (st == 3 && an.z > an.x) {
            door = facade * dpBand(u, fw * 0.5 - 0.5, fw * 0.5 + 0.5, px) * dpBand(v, 0.0, 2.15, px);
            win *= 1.0 - dpBand(u, fw * 0.5 - 1.3, fw * 0.5 + 1.3, px) * step(v, 3.0);
            pane *= 1.0 - dpBand(u, fw * 0.5 - 1.3, fw * 0.5 + 1.3, px) * step(v, 3.0);
            sill *= 1.0 - dpBand(u, fw * 0.5 - 1.3, fw * 0.5 + 1.3, px) * step(v, 3.0);
          }
          if (st == 5) {
            float d = dpBand(fu, 0.1, 0.36, pu) * dpBand(fv, 0.0, 0.7, pv) * facade * inBays * step(0.0, cv) * step(cv, floors + 1.0);
            door = d;
            // the walkway's edge along each floor
            wall *= 1.0 - 0.35 * dpBand(fv, 0.94, 1.0, pv) * facade * step(v, H - 0.5);
          }
          // hotels: a balcony rail across the lower part of every bay
          float rail = 0.0;
          if (st == 4) {
            rail = mask * dpBand(fu, 0.04, 0.96, pu) * dpBand(fv, 0.0, 0.34, pv);
            float bars = step(0.5, fract(u * 8.0)) * smoothstep(0.08, 0.02, px);
            rail *= mix(0.6, 1.0, bars);
          }
          // brick: courses, a lintel over each window
          if (st == 7) {
            float bv = v / 0.075;
            float bu = u / 0.23 + 0.5 * mod(floor(bv), 2.0);
            // only up close (further off the courses would shimmer)
            float fade = smoothstep(0.022, 0.008, px);
            float fp = px / 0.075;
            float mortar = max(1.0 - smoothstep(0.0, 0.12 + fp, fract(bv)), 1.0 - smoothstep(0.0, 0.05 + fp * 0.33, fract(bu)));
            wall *= 1.0 + (0.18 * dpHash(floor(vec2(bu, bv))) - 0.09) * fade;
            wall = mix(wall, vec3(0.72, 0.68, 0.62), mortar * 0.55 * fade);
            float lintel = dpBand(fu, wx.x - 0.06 / ww, wx.y + 0.06 / ww, pu) * dpBand(fv, wy.y, wy.y + 0.22 / fh, pv) * mask;
            wall = mix(wall, wall * 1.25, lintel);
          }
          // concrete panels on warehouses and garages
          if (st == 6 || st == 8) {
            float joint = max(dpBand(fract(u / 3.0), 0.0, 0.006, px / 3.0), dpBand(fract(v / 3.0), 0.0, 0.006, px / 3.0));
            wall *= 1.0 - 0.18 * joint * facade;
            wall *= 0.95 + 0.08 * dpNoise(vec2(u * 0.3, v * 2.0));
          }
          // the street level: shop fronts (kick plate, mullions, a door), lobby glass, roller doors
          float shop = 0.0;
          float shopGlass = 0.0;
          if (ground == 1 || ground == 2) {
            float su = u - 0.6;
            float sw = fw - 1.2;
            float inS = facade * step(0.0, su) * step(su, sw) * dpBand(v, 0.45, gf - 0.55, px);
            float bayU = fract(su / 1.6);
            float post = dpBand(bayU, 0.0, 0.06 / 1.6, px / 1.6);
            float tr = ground == 1 ? dpBand(v, gf - 1.25, gf - 1.18, px) : 0.0;
            shop = inS;
            shopGlass = inS * (1.0 - max(post, tr));
            // the sign band over a shop front
            if (ground == 1) wall = mix(wall, wall * 0.7, facade * dpBand(v, gf - 0.5, gf - 0.05, px) * step(0.0, su) * step(su, sw));
          }
          float roller = 0.0;
          if (ground == 3) {
            float rb = floor(u / 9.0);
            float ru = fract(u / 9.0);
            roller = facade * dpBand(ru, 0.2, 0.8, px / 9.0) * dpBand(v, 0.0, 4.0, px) * step(9.0, fw) * step(0.5, dpHash(vec2(rb, floor(fw))));
            float ribs = 0.88 + 0.12 * step(0.5, fract(v * 6.0));
            wall = mix(wall, vec3(0.7, 0.72, 0.74) * ribs, roller);
          }
          // towers: a glass curtain wall, a spandrel at each slab, mullions, solid corners
          float curtain = 0.0;
          if (st == 0) {
            float corner = 1.0 - dpBand(u, 0.7, fw - 0.7, px);
            float cvv = v / 3.8;
            float spandrel = dpBand(fract(cvv), 0.0, 0.24, pv * 1.1) + step(v, 4.6);
            float mullU = dpBand(fract(u / 1.5), 0.0, 0.035, px / 1.5);
            curtain = facade * (1.0 - corner) * (1.0 - min(1.0, spandrel)) * step(v, H - 1.2);
            pane = curtain * (1.0 - mullU);
            win = curtain;
            wall = mix(wall, wall * 0.72, facade * min(1.0, spandrel) * (1.0 - corner));
            // the lobby: tall glass
            shopGlass = facade * (1.0 - corner) * dpBand(v, 0.3, 4.4, px) * (1.0 - dpBand(fract(u / 3.0), 0.0, 0.03, px / 3.0));
          }
          // parking garages: open decks between the slabs, a column every 6 m
          if (st == 8) {
            float dv = fract(v / 3.0);
            float open = dpBand(dv, 0.32, 0.88, px / 3.0) * (1.0 - dpBand(fract(u / 6.0), 0.0, 0.08, px / 6.0)) * step(0.6, v) * facade * dpBand(u, 0.5, fw - 0.5, px);
            pane = open; win = open;
          }
          // the panes' glass: sky-tinted, with blinds and curtains here and there
          vec2 cellId = vec2(floor(cu), floor(cv)) + floor(vDpW.xz / 37.0);
          float hh = dpHash(cellId);
          vec3 glass = mix(vec3(0.13, 0.18, 0.23), vec3(0.3, 0.4, 0.48), smoothstep(0.2, 1.0, fv));
          if (hh > 0.78) glass = mix(glass, vec3(0.78, 0.74, 0.66), 0.55 * step(fv, mix(wy.x, wy.y, 0.4 + 0.5 * dpHash(cellId + 3.1))));
          else if (hh > 0.7) glass = mix(glass, vec3(0.55, 0.32, 0.3), 0.35);
          if (st == 0) glass = vec3(0.2, 0.31, 0.4) * (0.9 + 0.2 * dpHash(vec2(floor(u / 1.5), floor(v / 3.8))));
          if (st == 8) glass = vec3(0.05, 0.055, 0.065);
          vec3 frameCol = st == 0 ? vec3(0.55, 0.6, 0.64) : (st == 3 || st == 5 ? vec3(0.93, 0.92, 0.88) : mix(wall, vec3(0.85), 0.35));
          vec3 c = wall;
          c *= 1.0 - streak;
          c = mix(c, wall * 1.18 + 0.04, sill);
          c = mix(c, frameCol, win * (1.0 - pane));
          c = mix(c, glass * recess, pane);
          c = mix(c, mix(wall * 0.5, vec3(0.32, 0.22, 0.16), 0.6), door);
          c = mix(c, vec3(0.92, 0.93, 0.95) * 0.8, rail * 0.6);
          // shop fronts: dark frames, glass, a kick plate
          c = mix(c, vec3(0.16, 0.16, 0.18), shop * (1.0 - shopGlass));
          c = mix(c, mix(vec3(0.2, 0.26, 0.3), vec3(0.42, 0.46, 0.44), smoothstep(0.5, gf, v)), shopGlass);
          // roofs: the parapet's cap round the edge, its shadow inside, gravel
          float edge = min(min(vDpS.x * 0.5 - abs(vDpL.x), vDpS.z * 0.5 - abs(vDpL.z)), 99.0);
          vec3 roofCol = mix(vec3(0.56, 0.56, 0.54), vec3(0.66, 0.65, 0.62), dpNoise(vDpW.xz * 0.7));
          roofCol = mix(roofCol * 0.62, roofCol, smoothstep(0.3, 1.3, edge));
          roofCol = mix(roofCol, wall * 1.05, 1.0 - smoothstep(0.22, 0.3, edge));
          c = mix(c, roofCol, roof);
          // a darker foot where the walls meet the ground; wet in the storm
          c *= mix(0.8, 1.0, smoothstep(0.0, 0.7, v) + roof);
          c *= 1.0 - uWet * 0.25 * facade;
          diffuseColor.rgb = c;
          // relief: panes and shop glass set back, frames and sills proud,
          // a recessed door, the garage decks deep
          dpH = facade * (-0.1 * pane + 0.035 * (win - pane) + 0.05 * sill - 0.08 * shopGlass - 0.12 * door);
          if (st == 0 || st == 8) dpH = facade * -0.15 * pane;
          dpWin = max(max(pane, shopGlass), door * 0.3) * (st == 8 ? 0.0 : 1.0);
          dpRough = mix(0.88, 0.14, dpWin);
          if (roof > 0.5) dpRough = 0.92;
          dpLit = step(st == 8 ? 0.85 : 0.6, dpHash(cellId + 0.37)) * pane + shopGlass * step(0.35, dpHash(vec2(floor(u / 6.0), 7.0) + floor(vDpW.xz / 50.0)));
          if (st == 8) dpLit = step(0.85, dpHash(cellId + 0.37)) * pane;
          dpLitCol = mix(vec3(1.0, 0.72, 0.4), vec3(0.85, 0.9, 1.0), step(0.75, dpHash(cellId + 9.0)));
          dpLitCol *= 0.6 + 0.5 * smoothstep(wy.y, wy.x, fv) * pane + 0.2;
        }
      `,
      afterRoughness: "roughnessFactor = dpRough;",
      afterNormal: "normal = dpBump(-vViewPosition, normal, dpH);",
      afterEmissive:
        "totalEmissiveRadiance += dpLit * uNight * dpLitCol * 0.85;",
      // the sky in the glass (not on the walls), less where it's lit inside
      afterLightsMaps: `
        #ifdef USE_ENVMAP
          iblIrradiance = vec3(0.0);
          radiance *= dpWin * 0.9 * (1.0 - dpLit * uNight * 0.8);
        #endif
      `,
    },
  );
  mirrors.add(m);
  return m;
}

/**
 * Pitched roofs: Spanish barrel tiles on the terracotta ones (rows of
 * half-pipes down the slope, every tile a little different), shingle
 * courses on the rest; the pattern fades out with distance.
 */
export function roofMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  patch(
    m,
    "dp-roof",
    {},
    {
      decl: "float dpBarrel; vec3 dpRoofT;",
      afterColor: `
        {
          vec3 n = normalize(vDpN);
          dpRoofT = normalize(cross(n, vec3(0.0, 1.0, 0.0)) + 1e-5);
          float u = dot(vDpW, dpRoofT);
          // along the slope: the height, stretched by the pitch
          float slope = length(n.xz) / max(0.2, n.y);
          float v = vDpW.y * sqrt(1.0 + 1.0 / max(0.04, slope * slope));
          float px = max(fwidth(u), fwidth(v)) + 1e-4;
          float fade = smoothstep(0.12, 0.03, px);
          vec3 c = diffuseColor.rgb;
          bool tile = c.r > c.g * 1.35;
          float course = fract(v / (tile ? 0.34 : 0.22));
          float cell = floor(v / (tile ? 0.34 : 0.22));
          if (tile) {
            float w = fract(u / 0.26);
            dpBarrel = sin(w * 6.2832);
            c *= 0.86 + 0.26 * dpHash(vec2(floor(u / 0.26), cell));
            c *= mix(1.0, 0.72 + 0.28 * (0.5 + 0.5 * dpBarrel), fade);
          } else {
            dpBarrel = 0.0;
            float w = fract(u / 0.34 + 0.5 * mod(cell, 2.0));
            c *= 0.9 + 0.18 * dpHash(vec2(floor(u / 0.34 + 0.5 * mod(cell, 2.0)), cell));
            c *= mix(1.0, 1.0 - 0.3 * step(w, 0.04), fade);
          }
          // each course's lower lip throws a thin shadow
          c *= mix(1.0, 0.7 + 0.3 * smoothstep(0.0, 0.2, course), fade);
          c *= 1.0 - uWet * 0.3;
          diffuseColor.rgb = c;
          dpBarrel *= fade;
        }
      `,
      afterRoughness: "roughnessFactor = mix(roughnessFactor, 0.35, uWet);",
    },
  );
  // the barrels' curve in the lighting
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    before.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      normal = normalize(normal + (viewMatrix * vec4(dpRoofT * dpBarrel * 0.35, 0.0)).xyz);`,
    );
  };
  return m;
}

/** The ground: its baked map, with grass-and-dirt detail up close. */
export function groundMaterial(
  map: THREE.Texture,
  detail: THREE.Texture,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
  (m as unknown as { userData: Record<string, unknown> }).userData.detail =
    detail;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uDetail = { value: detail };
    shader.uniforms.uNight = env.uNight;
    shader.uniforms.uWet = env.uWet;
    shader.uniforms.uTime = env.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${COMMON}`)
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\n${WORLD_VARYINGS}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${COMMON}\nuniform sampler2D uDetail;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        {
          float d1 = texture2D(uDetail, vDpW.xz / 9.0).r;
          float d2 = texture2D(uDetail, vDpW.xz / 61.0).g;
          diffuseColor.rgb *= 0.78 + 0.34 * d1 * (0.7 + 0.6 * d2);
          diffuseColor.rgb *= 1.0 - uWet * 0.2;
        }`,
      );
  };
  m.customProgramCacheKey = () => "dp-ground";
  return m;
}

/** Roads: their lane-line map; darker and shinier in the rain. */
export function roadMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  patch(
    m,
    "dp-road",
    {},
    {
      afterColor: "diffuseColor.rgb *= 1.0 - uWet * 0.35;",
      // wet: glossy, in puddly patches, mirroring the storm sky
      decl: "float dpPuddle;",
      afterRoughness: `
        dpPuddle = smoothstep(0.52, 0.68, dpNoise(vDpW.xz / 3.5) * 0.55 + dpNoise(vDpW.xz / 13.0) * 0.45);
        roughnessFactor = mix(roughnessFactor, mix(0.38, 0.05, dpPuddle), uWet);
      `,
      afterLightsMaps: `
        #ifdef USE_ENVMAP
          iblIrradiance = vec3(0.0);
          radiance *= uWet * (0.3 + dpPuddle * 0.8);
        #endif
      `,
    },
  );
  mirrors.add(m);
  return m;
}

/** Lakes: a dark, glossy surface with a slow ripple. */
export function waterMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x2c6680,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = env.uTime;
    shader.uniforms.uNight = env.uNight;
    shader.uniforms.uWet = env.uWet;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${COMMON}`)
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>\n${WORLD_VARYINGS}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON}`)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec2 p = vDpW.xz;
          float t = uTime;
          vec3 n = vec3(
            sin(p.x * 0.9 + t * 1.3) * 0.5 + sin(p.y * 1.7 - t * 0.9) * 0.3 + sin((p.x + p.y) * 3.1 + t * 2.0) * 0.12,
            0.0,
            cos(p.y * 0.8 + t * 1.1) * 0.5 + cos(p.x * 1.9 + t * 0.7) * 0.3 + cos((p.x - p.y) * 2.7 - t * 1.7) * 0.12);
          normal = normalize(normal + (viewMatrix * vec4(n * (0.06 + uWet * 0.08), 0.0)).xyz);
        }`,
      );
  };
  m.customProgramCacheKey = () => "dp-water";
  return m;
}

/** Street lamps' heads: dark by day, glowing at night. */
export function lampMaterial(color = 0xffd9a0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0x777777,
    emissive: color,
    emissiveIntensity: 1,
  });
  patch(
    m,
    "dp-lamp",
    {},
    { afterEmissive: "totalEmissiveRadiance *= uNight * 2.5;" },
  );
  return m;
}
