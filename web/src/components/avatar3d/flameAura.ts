import * as THREE from "three";

/**
 * The flame aura for aura cosmetics (Phase 11): a teardrop of fire around
 * the whole body, white-hot at the core, with flame tongues licking upward
 * and streaks rising through it, in the style of an anime power-up.
 *
 * Two camera-facing layers, billboarded in the vertex shader so the
 * turntable doesn't turn them: a strong one behind the body (which hides
 * it, so the hunter stands inside the fire) and a faint one in front that
 * tints the body. Pure three.js, shared by the live Aura and the store's
 * thumbnails. Colours: [main, core, edge].
 */

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
`;

/** Quad size in body units (the body is about 1.76 tall, feet at 0). */
const WIDTH = 2.3;
const HEIGHT = 2.75;
const BOTTOM = -0.18;

const vertexShader = /* glsl */ `
  uniform float uDepth, uBoost;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Billboard anchored at the feet: the quad spreads along the screen's axes and grows upward with the flare.
    float s = length(modelMatrix[1].xyz);
    float grow = 1.0 + uBoost * 0.3;
    vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    c.xy += vec2(position.x * ${WIDTH.toFixed(3)} * grow, (position.y + 0.5) * ${HEIGHT.toFixed(3)} * grow + ${BOTTOM.toFixed(3)}) * s;
    c.z += uDepth * s;
    gl_Position = projectionMatrix * c;
  }
`;

const fragmentShader =
  NOISE +
  /* glsl */ `
  uniform float uTime, uBoost, uStrength;
  uniform vec3 uMain, uCore, uEdge;
  varying vec2 vUv;
  const float PI = 3.14159265;

  // Teardrop half-width at height y (0 at the feet, 1 at the tip).
  float profile(float y) {
    y = clamp(y, 0.0, 1.0);
    return 0.8 * sin(PI * pow(y, 0.58));
  }

  void main() {
    vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
    float t = uTime * (1.0 + uBoost * 0.8);

    // Rising, licking noise bends the outline; more at the top, where the tongues are.
    float n = fbm(vec3(p.x * 2.4, p.y * 3.2 - t * 2.1, t * 0.35));
    float n2 = fbm(vec3(p.x * 5.0 + 3.1, p.y * 5.5 - t * 3.4, t * 0.6));
    float y = p.y - (n - 0.45) * 0.32 * smoothstep(0.15, 1.0, p.y);
    float w = profile(y) * (0.9 + (n2 - 0.5) * 0.5 * (0.4 + p.y));
    float d = abs(p.x) / max(w, 1e-3);

    float body = smoothstep(1.05, 0.55, d);
    float core = smoothstep(0.62, 0.0, d) * smoothstep(0.02, 0.22, p.y) * (1.0 - smoothstep(0.5, 0.85, p.y));
    float rim = smoothstep(0.5, 0.92, d) * smoothstep(1.15, 0.9, d);

    // Thin streaks shooting up through the fire.
    float s = fbm(vec3(p.x * 11.0, p.y * 1.4 - t * 3.6, t * 0.8));
    float streak = smoothstep(0.58, 0.82, s) * body;

    // Fade out at the very bottom and let the tip flicker away.
    float fade = smoothstep(0.0, 0.07, p.y) * (1.0 - smoothstep(0.82, 1.0, p.y + (n - 0.5) * 0.25));

    vec3 col = uEdge * rim * 1.1 + uMain * body * 0.8 + uCore * core * 1.15 + uCore * streak * 0.55;
    float a = clamp(body * 0.8 + core * 0.5 + streak * 0.3, 0.0, 1.0) * fade;
    float k = uStrength * (1.0 + uBoost * 0.9);
    gl_FragColor = vec4(col * fade * k, a * k);
  }
`;

export interface FlameAura {
  group: THREE.Group;
  /** Seconds, and the emote / level-up flare 0–1. */
  tick(time: number, boost: number): void;
  dispose(): void;
}

export function createFlameAura(colors: readonly [string, string, string]): FlameAura {
  const geo = new THREE.PlaneGeometry(1, 1);
  const layer = (depth: number, strength: number, order: number) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBoost: { value: 0 },
        uDepth: { value: depth },
        uStrength: { value: strength },
        uMain: { value: new THREE.Color(colors[0]) },
        uCore: { value: new THREE.Color(colors[1]) },
        uEdge: { value: new THREE.Color(colors[2]) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return { mesh, mat };
  };
  // Behind the body, then a faint sheet in front of it.
  const back = layer(-0.45, 1, 1);
  const front = layer(0.5, 0.22, 4);
  const group = new THREE.Group();
  group.add(back.mesh, front.mesh);

  return {
    group,
    tick(time, boost) {
      for (const m of [back.mat, front.mat]) {
        m.uniforms.uTime.value = time;
        m.uniforms.uBoost.value = boost;
      }
    },
    dispose() {
      geo.dispose();
      back.mat.dispose();
      front.mat.dispose();
    },
  };
}
