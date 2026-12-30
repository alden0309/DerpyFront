// DTD: after the scene is drawn: ambient occlusion in the corners and under
// things (from the scene's own depth, so the animated crowd counts too),
// bloom on what glows (neon, lit windows, headlamps), a colour grade (warmer
// in the golden hour, cooler and flatter in the storm, a soft vignette),
// then tone mapping. Medium skips the occlusion; Low skips all of it.

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import {
  FullScreenQuad,
  Pass,
} from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { TierConfig } from "./Graphics";

/** Draws the scene into its own target (with a depth texture the occlusion reads), then hands the picture on. */
class ScenePass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  private readonly copy: FullScreenQuad;
  private readonly copyMat: THREE.ShaderMaterial;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    samples: number,
  ) {
    super();
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.target.texture } },
      vertexShader:
        "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader:
        "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }",
      depthTest: false,
      depthWrite: false,
    });
    this.copy = new FullScreenQuad(this.copyMat);
  }

  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
  }

  render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(read);
    this.copy.render(renderer);
  }

  dispose(): void {
    this.target.dispose();
    this.copyMat.dispose();
    this.copy.dispose();
  }
}

const GRADE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSat: { value: 1.08 },
    uWarm: { value: 0 },
    uStorm: { value: 0 },
    uVignette: { value: 0.32 },
  },
  vertexShader:
    "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSat;
    uniform float uWarm;
    uniform float uStorm;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      // a little richer colour, less in the storm
      c.rgb = mix(vec3(l), c.rgb, uSat - uStorm * 0.3);
      // golden hour warmth; the storm's grey-green
      c.rgb *= mix(vec3(1.0), vec3(1.08, 0.98, 0.86), uWarm);
      c.rgb *= mix(vec3(1.0), vec3(0.92, 0.97, 1.0), uStorm);
      // a gentle S-curve on the shadows, then the vignette
      c.rgb = c.rgb / (1.0 + 0.04 * c.rgb) * 1.04;
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVignette * smoothstep(0.35, 0.85, length(d * vec2(1.2, 1.0)));
      gl_FragColor = c;
    }
  `,
};

const BLOOM_HIGH_PASS = `
  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform float uNear;
  uniform float uFar;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  varying vec2 vUv;
  void main() {
    vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(6.0));
    float z = texture2D(tDepth, vUv).x;
    float dist = (uNear * uFar) / (uFar - z * (uFar - uNear));
    float v = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float a = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v) * step(dist, 1700.0);
    gl_FragColor = vec4(c * a, 1.0);
  }
`;

export class Post {
  private readonly composer: EffectComposer;
  private readonly scenePass: ScenePass;
  private readonly ao: GTAOPass | null = null;
  private readonly bloom: UnrealBloomPass | null = null;
  private readonly grade: ShaderPass | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    cfg: TierConfig,
  ) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(renderer, rt);
    this.scenePass = new ScenePass(scene, camera, cfg.msaa);
    this.composer.addPass(this.scenePass);
    if (cfg.ao) {
      // made with its own g-buffer, then pointed at the scene's depth instead
      // (normals rebuilt from depth). Passing the depth in the constructor
      // trips over a g-buffer target three.js never made; this way that
      // target exists but is never drawn into, so it takes no memory.
      this.ao = new GTAOPass(scene, camera, 1, 1);
      this.ao.setGBuffer(this.scenePass.target.depthTexture!);
      this.ao.updateGtaoMaterial({
        radius: 0.6,
        distanceExponent: 1.4,
        thickness: 1.2,
        scale: 1.1,
        samples: 12,
      });
      this.ao.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 6,
        rings: 2,
        samples: 12,
      });
      this.ao.blendIntensity = 0.85;
      this.composer.addPass(this.ao);
    }
    if (cfg.bloom) {
      this.bloom = new UnrealBloomPass(
        new THREE.Vector2(256, 256),
        0.35,
        0.45,
        1.05,
      );
      // only the city glows, not the sky (it's brighter than the brightest
      // sign, and blurred it would fog the whole picture): what's past the
      // fog is left out, by the scene's depth, and the rest is capped
      const hp = this.bloom.materialHighPassFilter;
      hp.uniforms.tDepth = { value: this.scenePass.target.depthTexture };
      hp.uniforms.uNear = { value: camera.near };
      hp.uniforms.uFar = { value: camera.far };
      hp.fragmentShader = BLOOM_HIGH_PASS;
      hp.needsUpdate = true;
      hp.uniforms.smoothWidth.value = 0.35;
      this.composer.addPass(this.bloom);
    }
    if (cfg.grade) {
      this.grade = new ShaderPass(GRADE);
      this.composer.addPass(this.grade);
    }
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.scenePass.setSize(
      Math.floor(w * pixelRatio),
      Math.floor(h * pixelRatio),
    );
  }

  /** The light of the moment: night (bloom up), the golden hour, the storm. */
  setMood(night: number, golden: number, storm: number): void {
    if (this.bloom) {
      // by day only the brightest glints; at night the lit windows, the
      // signs, the lamps and the headlights
      this.bloom.strength = 0.15 + night * 0.5;
      this.bloom.threshold = 2.1 - night * 1.55;
    }
    if (this.grade) {
      this.grade.uniforms.uWarm.value = golden;
      this.grade.uniforms.uStorm.value = storm;
    }
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    this.scenePass.dispose();
    this.ao?.dispose();
    this.bloom?.dispose();
    this.grade?.dispose();
    this.composer.dispose();
  }
}
