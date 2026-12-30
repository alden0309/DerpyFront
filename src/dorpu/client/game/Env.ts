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
 * Buildings: walls in their own colour (instance colour), windows by the
 * storey on every wall (more glass on towers, shop fronts at street level,
 * none on big boxes), some lit at night; darker flat roofs.
 */
export function buildingMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
  patch(
    m,
    "dp-building",
    {
      decl: "attribute float aStyle;\nvarying float vStyle;",
      body: "vStyle = aStyle;",
    },
    {
      decl: "varying float vStyle;\nfloat dpWin; float dpLit;",
      afterColor: `
        {
          float facade = 1.0 - step(0.5, abs(vDpN.y));
          float roof = step(0.5, vDpN.y);
          vec3 t = normalize(vec3(-vDpN.z, 0.0, vDpN.x) + 1e-5);
          float u = dot(vDpW, t);
          float v = vDpW.y;
          int st = int(vStyle + 0.5);
          float fh = 3.4; float ww = 2.8; vec2 x0 = vec2(0.2, 0.8); vec2 y0 = vec2(0.3, 0.85);
          if (st == 0) { fh = 3.6; ww = 1.6; x0 = vec2(0.04, 0.96); y0 = vec2(0.08, 0.96); }
          else if (st == 3) { fh = 3.0; ww = 4.2; x0 = vec2(0.32, 0.62); y0 = vec2(0.32, 0.78); }
          else if (st == 4) { fh = 3.1; ww = 3.4; x0 = vec2(0.12, 0.7); y0 = vec2(0.25, 0.9); }
          else if (st == 5) { fh = 3.2; ww = 4.0; x0 = vec2(0.5, 0.8); y0 = vec2(0.3, 0.8); }
          else if (st == 6) { fh = 50.0; ww = 50.0; x0 = vec2(2.0, 2.0); y0 = vec2(2.0, 2.0); }
          else if (st == 7) { fh = 3.3; ww = 2.4; x0 = vec2(0.25, 0.75); y0 = vec2(0.28, 0.82); }
          // parking garages: open decks between slabs, a column every 6 m
          else if (st == 8) { fh = 3.0; ww = 6.0; x0 = vec2(0.07, 0.93); y0 = vec2(0.34, 0.86); }
          vec2 cell = vec2(u / ww, (v - 0.3) / fh);
          vec2 f = fract(cell);
          float w = step(x0.x, f.x) * step(f.x, x0.y) * step(y0.x, f.y) * step(f.y, y0.y);
          // shop fronts: one tall pane at street level
          float shopFront = (st == 2 || st == 7 || st == 1) ? step(0.4, v) * step(v, 3.4) * step(0.08, fract(u / 6.0)) * step(fract(u / 6.0), 0.92) : 0.0;
          float upper = st == 8 ? step(0.6, v) : step(3.6, v);
          if (st == 2) upper = upper * step(0.5, fract(cell.y * 0.5)); // small shops: fewer upper windows
          dpWin = facade * max(w * (st == 3 ? 1.0 : upper), shopFront) * (st == 6 ? 0.0 : 1.0);
          dpLit = step(st == 8 ? 0.85 : 0.62, dpHash(floor(cell) + floor(vDpW.xz / 40.0))) * dpWin;
          vec3 glass = mix(vec3(0.16, 0.22, 0.28), vec3(0.32, 0.42, 0.5), step(0.5, f.y));
          if (st == 0) glass = vec3(0.24, 0.36, 0.46);
          if (st == 8) glass = vec3(0.06, 0.065, 0.075);
          diffuseColor.rgb = mix(diffuseColor.rgb, glass, dpWin * 0.92);
          diffuseColor.rgb *= mix(1.0, 0.55, roof);
          // a darker band where the walls meet the ground
          diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(0.0, 0.6, v));
          diffuseColor.rgb *= 1.0 - uWet * 0.25 * facade;
        }
      `,
      afterRoughness:
        "roughnessFactor = mix(roughnessFactor, vStyle > 7.5 ? 0.95 : 0.18, dpWin);",
      afterEmissive:
        "totalEmissiveRadiance += dpLit * uNight * vec3(1.0, 0.7, 0.36) * 0.75;",
      // the sky in the glass (not on the walls), less where it's lit inside
      afterLightsMaps: `
        #ifdef USE_ENVMAP
          iblIrradiance = vec3(0.0);
          radiance *= dpWin * (vStyle > 7.5 ? 0.0 : 0.9) * (1.0 - dpLit * uNight * 0.8);
        #endif
      `,
    },
  );
  mirrors.add(m);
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
