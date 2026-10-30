"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, type RefObject } from "react";
import * as THREE from "three";

import { createFlameAura } from "./flameAura";

/**
 * The hunter's aura (docs/PLAN.md → Phase 10): rising motes, a ground
 * glow and, from B rank, shadow-purple flames licking up a shell around
 * the body. All additive and depth-tested, so the body hides what is
 * behind it.
 */

interface AuraLook {
  motes: number;
  moteOpacity: number;
  colorA: string;
  colorB: string;
  ground: number;
  groundColor: string;
  shell: number;
  shellA: string;
  shellB: string;
}

const LOOKS: Record<string, AuraLook> = {
  E: { motes: 10, moteOpacity: 0.25, colorA: "#9fb2cc", colorB: "#5ecbfa", ground: 0.12, groundColor: "#7f93b3", shell: 0, shellA: "#26d6fb", shellB: "#5ecbfa" },
  D: { motes: 36, moteOpacity: 0.55, colorA: "#5ecbfa", colorB: "#26d6fb", ground: 0.28, groundColor: "#3cbdf4", shell: 0, shellA: "#26d6fb", shellB: "#5ecbfa" },
  C: { motes: 70, moteOpacity: 0.75, colorA: "#26d6fb", colorB: "#bfefff", ground: 0.42, groundColor: "#26d6fb", shell: 0.35, shellA: "#1a8fd8", shellB: "#26d6fb" },
  B: { motes: 110, moteOpacity: 0.85, colorA: "#26d6fb", colorB: "#b46cf0", ground: 0.5, groundColor: "#8764a6", shell: 0.75, shellA: "#5a2a9a", shellB: "#c08af0" },
  A: { motes: 150, moteOpacity: 0.95, colorA: "#9a6cff", colorB: "#d59df0", ground: 0.6, groundColor: "#8764a6", shell: 1.0, shellA: "#5d2ba0", shellB: "#d59df0" },
  S: { motes: 200, moteOpacity: 1, colorA: "#8f5cff", colorB: "#e2b4ff", ground: 0.75, groundColor: "#9b6cd0", shell: 1.3, shellA: "#6a2fc0", shellB: "#ecc6ff" },
};

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/**
 * `colors` (an aura cosmetic, Phase 11: [main, core, edge]) swaps the rank's
 * shell for a full flame around the body (flameAura.ts) and recolours the
 * motes and ground glow.
 */
export function Aura({ rank, boostRef, colors }: { rank: string; boostRef: RefObject<number>; colors?: readonly [string, string, string] | null }) {
  const [cA, cB, cG] = colors ?? [];
  const look = useMemo<AuraLook>(() => {
    const base = LOOKS[rank] ?? LOOKS.E;
    if (!cA || !cB || !cG) return base;
    return {
      motes: Math.max(base.motes, 70),
      moteOpacity: Math.max(base.moteOpacity, 0.75),
      colorA: cA,
      colorB: cB,
      ground: Math.max(base.ground, 0.55),
      groundColor: cG,
      // The flame (below) replaces the rank's shell.
      shell: 0,
      shellA: cG,
      shellB: cB,
    };
  }, [rank, cA, cB, cG]);
  const size = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);

  const parts = useMemo(() => {
    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

    // Motes.
    const n = look.motes;
    const seeds = new Float32Array(n * 4);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n * 4; i++) seeds[i] = rnd();
    const mg = keep(new THREE.BufferGeometry());
    mg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    mg.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    mg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2);
    const mm = keep(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uBoost: { value: 0 },
          uPx: { value: 1 },
          uOpacity: { value: look.moteOpacity },
          uColorA: { value: new THREE.Color(look.colorA) },
          uColorB: { value: new THREE.Color(look.colorB) },
        },
        vertexShader: /* glsl */ `
          attribute vec4 aSeed;
          uniform float uTime, uBoost, uPx;
          varying float vA; varying float vMix;
          void main() {
            float speed = (0.08 + aSeed.w * 0.18) * (1.0 + uBoost * 3.0);
            float h = fract(aSeed.z + uTime * speed);
            float ang = aSeed.x * 6.2831 + uTime * 0.25 * (aSeed.w - 0.5) + h * 1.2;
            float r = (0.26 + aSeed.y * 0.26) * (1.0 - h * 0.3) + uBoost * 0.1;
            vec3 p = vec3(cos(ang) * r, h * 2.0, sin(ang) * r * 0.75);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = uPx * (0.012 + 0.02 * aSeed.y) * (1.0 - h * 0.5) / -mv.z;
            vA = sin(h * 3.14159) * (0.5 + 0.5 * sin(uTime * 3.0 + aSeed.x * 40.0));
            vMix = step(0.55, fract(aSeed.x * 7.13));
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColorA, uColorB; uniform float uOpacity;
          varying float vA; varying float vMix;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = pow(smoothstep(0.5, 0.0, d), 1.6) * vA * uOpacity;
            gl_FragColor = vec4(mix(uColorA, uColorB, vMix) * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    // Ground glow.
    const gg = keep(new THREE.CircleGeometry(0.85, 40));
    gg.rotateX(-Math.PI / 2);
    gg.translate(0, 0.003, 0);
    const gm = keep(
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(look.groundColor) }, uStrength: { value: look.ground }, uBoost: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xz / 0.85; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uStrength, uBoost; varying vec2 vP;
          void main() {
            float d = length(vP);
            float a = (pow(1.0 - clamp(d, 0.0, 1.0), 2.2) + smoothstep(0.06, 0.0, abs(d - 0.55)) * 0.35) * (uStrength + uBoost * 0.6);
            gl_FragColor = vec4(uColor * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    // Flame shell.
    let shell: { geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial } | null = null;
    if (look.shell > 0) {
      const profile = [
        [0.3, 0],
        [0.36, 0.25],
        [0.42, 0.85],
        [0.42, 1.35],
        [0.32, 1.75],
        [0.16, 2.0],
        [0.02, 2.1],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      const geo = keep(new THREE.LatheGeometry(profile, 28));
      const mat = keep(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: { value: 0 },
            uBoost: { value: 0 },
            uIntensity: { value: look.shell },
            uFlame: { value: rank === "C" ? 0 : 1 },
            uColorA: { value: new THREE.Color(look.shellA) },
            uColorB: { value: new THREE.Color(look.shellB) },
          },
          vertexShader: /* glsl */ `
            varying vec3 vPos; varying vec3 vN; varying vec3 vV;
            void main() {
              vPos = position;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vN = normalize(normalMatrix * normal);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader:
            NOISE +
            /* glsl */ `
            uniform float uTime, uBoost, uIntensity, uFlame; uniform vec3 uColorA, uColorB;
            varying vec3 vPos; varying vec3 vN; varying vec3 vV;
            void main() {
              float h = vPos.y / 2.1;
              float n = fbm(vec3(vPos.x * 5.0, vPos.y * 2.6 - uTime * (1.3 + uBoost * 2.0), vPos.z * 5.0));
              float tongues = smoothstep(0.42, 0.85, n + (1.0 - h) * 0.55 - 0.18);
              float soft = 0.35 * (1.0 - h);
              float body = mix(soft, tongues, uFlame);
              float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
              float a = body * (0.15 + fres) * (uIntensity + uBoost) * smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.7, 1.0, h));
              vec3 c = mix(uColorA, uColorB, clamp(n * 1.3 - 0.2 + h * 0.3, 0.0, 1.0));
              gl_FragColor = vec4(c * a, a);
            }`,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      shell = { geo, mat };
    }
    const tick = (t: number, b: number, px: number) => {
      mm.uniforms.uTime.value = t;
      mm.uniforms.uBoost.value = b;
      mm.uniforms.uPx.value = px;
      gm.uniforms.uBoost.value = b;
      if (shell) {
        shell.mat.uniforms.uTime.value = t;
        shell.mat.uniforms.uBoost.value = b * 0.8;
      }
    };
    return { mg, mm, gg, gm, shell, tick, dispose: () => disposables.forEach((d) => d.dispose()) };
  }, [look, rank]);

  useEffect(() => () => parts.dispose(), [parts]);

  // Aura cosmetics burn as a full flame around the body.
  const flame = useMemo(() => (cA && cB && cG ? createFlameAura([cA, cB, cG]) : null), [cA, cB, cG]);
  useEffect(() => () => flame?.dispose(), [flame]);

  useFrame(({ clock }) => {
    const b = boostRef.current ?? 0;
    parts.tick(clock.elapsedTime, b, size * dpr * 0.9);
    flame?.tick(clock.elapsedTime, b);
  });

  return (
    <group>
      {flame && <primitive object={flame.group} />}
      <mesh geometry={parts.gg} material={parts.gm} renderOrder={-1} />
      {parts.shell && <mesh geometry={parts.shell.geo} material={parts.shell.mat} renderOrder={2} />}
      {look.motes > 0 && <points geometry={parts.mg} material={parts.mm} renderOrder={3} frustumCulled={false} />}
    </group>
  );
}
