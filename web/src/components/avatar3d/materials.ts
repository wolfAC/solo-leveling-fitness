import * as THREE from "three";

import type { Bag } from "./geometry";

/** Three-step ramp for flat, cel-shaded light. Shared by every rig; never disposed (tiny). */
const ramps: Record<string, THREE.DataTexture> = {};
function toonRamp(kind: "cloth" | "skin"): THREE.DataTexture {
  if (!ramps[kind]) {
    // Skin keeps a light shadow step so faces stay clean, as in cel-shaded anime.
    const r = new THREE.DataTexture(new Uint8Array(kind === "skin" ? [175, 225, 255] : [105, 175, 255]), 3, 1, THREE.RedFormat);
    r.minFilter = THREE.NearestFilter;
    r.magFilter = THREE.NearestFilter;
    r.generateMipmaps = false;
    r.needsUpdate = true;
    ramps[kind] = r;
  }
  return ramps[kind];
}

export interface RimUniform {
  value: THREE.Color;
}

/**
 * Cel-shaded material with a crisp System-blue rim on the silhouette,
 * strongest on the right so the figure reads as lit from behind.
 */
export function toon(
  bag: Bag,
  color: THREE.ColorRepresentation,
  rim: RimUniform,
  opts: { rim?: number; ramp?: "cloth" | "skin"; side?: THREE.Side; emissive?: THREE.ColorRepresentation; emissiveIntensity?: number; transparent?: boolean; opacity?: number } = {},
): THREE.MeshToonMaterial {
  const m = bag.add(
    new THREE.MeshToonMaterial({
      color,
      gradientMap: toonRamp(opts.ramp ?? "cloth"),
      side: opts.side ?? THREE.FrontSide,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
    }),
  );
  const strength = { value: opts.rim ?? 0.45 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = rim;
    shader.uniforms.uRimStrength = strength;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;")
      .replace(
        "#include <opaque_fragment>",
        [
          "float rimF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);",
          "float rimSide = 0.3 + 0.7 * smoothstep(-0.3, 0.5, normal.x + normal.y * 0.4);",
          "outgoingLight += uRimColor * smoothstep(0.58, 0.72, rimF) * rimSide * uRimStrength;",
          "#include <opaque_fragment>",
        ].join("\n"),
      );
  };
  m.customProgramCacheKey = () => "hunter-rim";
  return m;
}

/** Unlit colour for decals and glowing trim. */
export function flat(bag: Bag, color: THREE.ColorRepresentation, opts: { transparent?: boolean; opacity?: number; additive?: boolean } = {}) {
  return bag.add(
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: opts.transparent || opts.additive || false,
      opacity: opts.opacity ?? 1,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !opts.additive,
      toneMapped: false,
    }),
  );
}

/** Inverted-hull ink line: back faces pushed out along view-space normals, width roughly constant on screen. */
export function outlineMaterial(bag: Bag, color: THREE.ColorRepresentation, width: number) {
  return bag.add(
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uWidth: { value: width } },
      vertexShader: /* glsl */ `
        uniform float uWidth;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          float w = uWidth * max(-mv.z, 0.5);
          mv.xyz += n * w;
          // Push the hull back so it only shows at silhouettes, never over hair or beards lying on the skin.
          mv.z -= w * 0.8;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() { gl_FragColor = vec4(uColor, 1.0); }`,
      side: THREE.BackSide,
    }),
  );
}
