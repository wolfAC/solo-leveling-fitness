import * as THREE from "three";

import type { Appearance } from "@/lib/avatar";

import {
  arcDecal,
  Bag,
  ellipseDecal,
  loft,
  resample,
  ringAtY,
  ringLine,
  ringPoint,
  slice,
  stripDecal,
  surfaceLine,
  surfaceZ,
  tube,
  type Ring,
} from "./geometry";
import type { EmotePose } from "./emotes";
import { buildFacialHair, buildHair } from "./hair";
import { flat, outlineMaterial, toon, type RimUniform } from "./materials";

/**
 * The procedural hunter (docs/PLAN.md → Phase 10). A ~1.75-unit figure,
 * feet at y = 0, facing +z. Body shape blends continuously from three
 * 0–1 inputs (lean, heavy, muscle), like the plan's shape keys; the
 * outfit follows the 2D avatar's five rank stages.
 */

export interface RigInput {
  base: string;
  lean: number;
  heavy: number;
  muscle: number;
  /** 1–5, from `avatarStage(rank)`. */
  stage: number;
  /** S rank gets gold accents on the Monarch armour. */
  sRank: boolean;
  hairStyle: string;
  facialHair: string;
  /** Phase 11: an outfit cosmetic's colours over this stage's outfit. */
  palette?: Partial<Outfit>;
}

export interface Rig {
  root: THREE.Group;
  /** `lift` 0–1 blends in the level-up pose; `emote` blends in an emote's pose. */
  update(time: number, lift: number, emote?: EmotePose | null): void;
  setColors(a: Appearance): void;
  dispose(): void;
  triangles: number;
}

export interface Outfit {
  top: string;
  pants: string;
  shoe: string;
  sole: string;
  /** Glowing or contrasting trim. */
  trim: string;
  trimGlow: boolean;
  dark: string;
  plate?: string;
  lining?: string;
  glove?: string;
  cape?: string;
}

const OUTFITS: Record<number, Outfit> = {
  // E: a worn grey-blue tracksuit.
  1: { top: "#56607c", pants: "#4b5470", shoe: "#e8ecf2", sole: "#8b94a8", trim: "#e9edf4", trimGlow: false, dark: "#3a4259" },
  // D: training tee and joggers with System-blue accents.
  2: { top: "#1c2030", pants: "#2c3242", shoe: "#1d212b", sole: "#26d6fb", trim: "#26d6fb", trimGlow: true, dark: "#12151f" },
  // C: hunter's tactical jacket.
  3: { top: "#1b2848", pants: "#1f2740", shoe: "#0b0d13", sole: "#262b38", trim: "#26d6fb", trimGlow: true, dark: "#0a0d16", glove: "#10141e", plate: "#2a3247" },
  // B: the long black coat, shadow-purple lining.
  4: { top: "#11131d", pants: "#151823", shoe: "#08090d", sole: "#1a1c24", trim: "#b884e0", trimGlow: true, dark: "#06070b", plate: "#262a3a", lining: "#3d2560", glove: "#0b0c11" },
  // A/S: Monarch armour, dark plates with purple trim.
  5: { top: "#171223", pants: "#140f1f", shoe: "#1d1829", sole: "#0d0a14", trim: "#d59df0", trimGlow: true, dark: "#0b0812", plate: "#2c2442", lining: "#2e1748", glove: "#241d36", cape: "#0d0a15" },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A damped spring that chases a moving target: `omega` sets how fast
 * (rad/s), `zeta` below 1 lets it overshoot a little and settle. Two
 * semi-implicit steps per frame keep it stable at 30 fps.
 */
function spring(omega: number, zeta: number) {
  let x = 0;
  let v = 0;
  let started = false;
  return {
    to(target: number, dt: number): number {
      if (!started || dt === 0) {
        if (!started) x = target;
        started = true;
        return x;
      }
      const h = dt / 2;
      for (let i = 0; i < 2; i++) {
        v += (omega * omega * (target - x) - 2 * zeta * omega * v) * h;
        x += v * h;
      }
      return x;
    },
  };
}
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function buildRig(input: RigInput): Rig {
  const bag = new Bag();
  const { heavy, lean, muscle } = input;
  const stage = Math.min(5, Math.max(1, Math.round(input.stage)));
  const A = input.base === "b" ? 0 : 1;
  const fit: Outfit = { ...OUTFITS[stage], ...input.palette };

  /* ------------------------------------------------------------ dimensions */
  const sh = (A ? 0.205 : 0.178) + muscle * 0.034 - lean * 0.03 + heavy * 0.034;
  const chestW = sh * 0.82 + heavy * 0.06;
  const chestDf = 0.098 + muscle * 0.026 + heavy * 0.075 - lean * 0.02;
  const backD = 0.092 + muscle * 0.014 + heavy * 0.045 - lean * 0.014;
  const waistW = (A ? 0.118 : 0.108) + heavy * 0.17 - lean * 0.026 - muscle * 0.004;
  const bellyDf = 0.082 + heavy * 0.2 - lean * 0.018 - muscle * 0.004;
  const hipW = (A ? 0.146 : 0.166) + heavy * 0.095 - lean * 0.026;
  const neckR = 0.044 + heavy * 0.026 + muscle * 0.01 - lean * 0.007;
  const uArmR = 0.043 + muscle * 0.015 + heavy * 0.034 - lean * 0.012 - (1 - A) * 0.004;
  const fArmR = 0.036 + muscle * 0.009 + heavy * 0.021 - lean * 0.009 - (1 - A) * 0.003;
  const thighR = 0.072 + heavy * 0.062 + muscle * 0.01 - lean * 0.022 + (1 - A) * 0.006;
  const calfR = 0.049 + heavy * 0.03 + muscle * 0.008 - lean * 0.012;
  const shX = sh - uArmR * 0.95;
  const shY = 1.405;
  const armRest = 0.1 + heavy * 0.34 + muscle * 0.07 - lean * 0.02;
  const hunch = stage === 1 ? 1 : stage === 2 ? 0.35 : 0;

  /* -------------------------------------------------------------- materials */
  const rim: RimUniform = { value: new THREE.Color(stage >= 4 ? "#a98bff" : "#5ecbfa") };
  const ink = outlineMaterial(bag, "#060912", 0.0022);
  const skin = toon(bag, "#e0a98a", rim, { rim: 0.3, ramp: "skin" });
  const hair = toon(bag, "#15161a", rim, { rim: 0.55, side: THREE.DoubleSide });
  const beardMat = toon(bag, "#15161a", rim, { rim: 0.4 });
  const buzzMat = toon(bag, "#15161a", rim, { rim: 0.4 });
  const stubbleMat = toon(bag, "#000000", rim, { rim: 0, transparent: true, opacity: 0.5 });
  stubbleMat.depthWrite = false;
  stubbleMat.polygonOffset = true;
  stubbleMat.polygonOffsetFactor = -2;
  const browMat = flat(bag, "#15161a");
  const sclera = flat(bag, "#f3f5fa");
  const irisDark = flat(bag, "#2a1a10");
  const iris = flat(bag, "#5a3a22");
  const pupil = flat(bag, "#0b0a10");
  const shine = flat(bag, "#ffffff");
  const lash = flat(bag, "#1a1116");
  const lip = flat(bag, "#8a4a40");
  const top = toon(bag, fit.top, rim);
  const pants = toon(bag, fit.pants, rim);
  const shoe = toon(bag, fit.shoe, rim);
  const sole = fit.trimGlow && stage === 2 ? flat(bag, fit.sole) : toon(bag, fit.sole, rim);
  const trim = fit.trimGlow ? flat(bag, fit.trim) : toon(bag, fit.trim, rim, { rim: 0.2 });
  const dark = toon(bag, fit.dark, rim);
  const plate = toon(bag, fit.plate ?? fit.dark, rim, { rim: 0.7 });
  const glove = fit.glove ? toon(bag, fit.glove, rim) : skin;
  const lining = toon(bag, fit.lining ?? fit.dark, rim, { rim: 0.2, side: THREE.BackSide });
  const gold = toon(bag, "#e9bb35", rim, { rim: 0.4, emissive: "#6b4a08", emissiveIntensity: 0.6 });

  let triangles = 0;
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, outline = true) => {
    bag.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    parent.add(mesh);
    const tris = (geo.index ? geo.index.count : geo.getAttribute("position").count) / 3;
    triangles += tris;
    if (outline) {
      mesh.add(new THREE.Mesh(geo, ink));
      triangles += tris;
    }
    return mesh;
  };
  const band = (parent: THREE.Object3D, rings: Ring[], y0: number, y1: number, off: number | ((t: number, th: number) => number), mat: THREE.Material, arc?: [number, number], radial = 22) =>
    add(parent, loft(slice(rings, y0, y1, 8), { offset: off, arc, radial, capStart: false, capEnd: false }), mat);
  const line = (parent: THREE.Object3D, pts: THREE.Vector3[], r: number, mat: THREE.Material, closed = false, outline = false) =>
    add(parent, tube(pts, r, { radial: 5, segments: Math.max(6, pts.length * 2), closed, capStart: true }), mat, outline);

  const root = new THREE.Group();
  root.name = "hunter";

  /* ------------------------------------------------------------------ torso */
  const chest = new THREE.Group();
  root.add(chest);
  const torso: Ring[] = [
    { y: 0.93, w: hipW * 0.97, df: 0.09 + heavy * 0.075, db: 0.1 + heavy * 0.03, n: 2.2 },
    { y: 1.0, w: lerp(hipW, waistW, 0.6), df: bellyDf * 0.86, db: 0.088 + heavy * 0.034, n: 2.2 },
    { y: 1.07, w: waistW, df: bellyDf, db: backD * 0.9, n: 2.3 },
    { y: 1.17, w: lerp(waistW, chestW, 0.5), df: lerp(bellyDf, chestDf, 0.55), db: backD, n: 2.3 },
    { y: 1.28, w: chestW, df: chestDf, db: backD, n: 2.4 },
    { y: 1.36, w: sh * 0.92, df: chestDf * 0.93, db: backD * 0.98, n: 2.7 },
    { y: 1.42, w: sh * 0.8, df: chestDf * 0.6, db: backD * 0.78, n: 2.7 },
    { y: 1.46, w: neckR * 2.1, df: neckR * 1.15, db: neckR * 1.4, n: 2.2 },
    { y: 1.48, w: neckR * 1.2, df: neckR * 0.95, db: neckR * 1.05 },
  ];
  add(chest, loft(resample(torso, 3), { radial: 24 }), top);

  const pelvis: Ring[] = [
    { y: 0.79, w: 0.03, df: 0.03 },
    { y: 0.83, w: hipW * 0.78, df: 0.07 + heavy * 0.03, db: 0.08 + heavy * 0.03 },
    { y: 0.9, w: hipW, df: 0.086 + heavy * 0.065, db: 0.104 + heavy * 0.034 + (1 - A) * 0.012, n: 2.2 },
    { y: 0.98, w: lerp(hipW, waistW, 0.45) * 0.95, df: bellyDf * 0.76, db: (0.09 + heavy * 0.034) * 0.92, n: 2.2 },
    { y: 1.03, w: waistW * 0.88, df: bellyDf * 0.8, db: backD * 0.8, n: 2.3 },
    { y: 1.05, w: waistW * 0.45, df: bellyDf * 0.45, db: backD * 0.45 },
  ];
  const pelvisMesh = add(root, loft(resample(pelvis, 2), { radial: 22 }), pants);

  // Neck.
  const neckRings: Ring[] = [
    { y: 1.4, w: neckR * 1.15, df: neckR * 1.05, db: neckR * 1.15 },
    { y: 1.5, w: neckR, df: neckR * 0.95, db: neckR, cz: 0.004 },
    { y: 1.57, w: neckR * 0.95, df: neckR * 0.9, db: neckR * 0.95, cz: 0.006 },
  ];
  add(root, loft(resample(neckRings, 2), { radial: 16 }), skin);

  /* ------------------------------------------------------------------- legs */
  const hipX = Math.max(hipW * 0.5, thighR * 0.88);
  const footX = hipX * 0.85 + 0.022;
  // Jointed legs: hip → knee → ankle. Each pivot has an inner group offset
  // back by its own position, so the parts below are built in body space.
  interface Leg {
    side: number;
    hip: THREE.Group;
    knee: THREE.Group;
    foot: THREE.Group;
  }
  const legs: Leg[] = [];
  const HIP_Y = 0.96;
  const KNEE_Y = 0.5;
  const pivot = (parent: THREE.Object3D, at: THREE.Vector3) => {
    const joint = new THREE.Group();
    joint.position.copy(at);
    parent.add(joint);
    const inner = new THREE.Group();
    inner.position.copy(at).negate();
    joint.add(inner);
    return { joint, inner };
  };
  for (const side of [-1, 1]) {
    const cx = (y: number) => side * lerp(footX, hipX, clamp01((y - 0.06) / 0.9));
    const legKeys: [number, number, number, number, number][] = [
      [0.05, calfR * 0.58, calfR * 0.66, calfR * 0.66, 0],
      [0.11, calfR * 0.62, calfR * 0.68, calfR * 0.7, 0],
      [0.2, calfR * 0.8, calfR * 0.8, calfR * 0.95, 0],
      [0.31, calfR * 0.98, calfR * 0.86, calfR * (1.15 + muscle * 0.12), 0],
      [0.46, calfR * 0.9, calfR * 0.95, calfR * 0.85, 0.006],
      [0.56, thighR * 0.72, thighR * 0.76, thighR * 0.72, 0.004],
      [0.7, thighR * 0.88, thighR * (0.95 + muscle * 0.08), thighR * 0.9, 0],
      [0.83, thighR * 0.98, thighR, thighR, 0],
      [0.95, thighR * 0.95, thighR * 0.95, thighR, 0],
      [0.99, thighR * 0.55, thighR * 0.55, thighR * 0.55, 0],
    ];
    const leg: Ring[] = legKeys.map(([y, w, df, db, cz]) => ({ y, w, df, db, cz, cx: cx(y) }));
    const hip = pivot(root, new THREE.Vector3(cx(HIP_Y), HIP_Y, 0));
    const knee = pivot(hip.inner, new THREE.Vector3(cx(KNEE_Y), KNEE_Y, 0.006));
    // Thigh and shin overlap round the knee so a bend shows no gap.
    add(hip.inner, loft(resample(slice(leg, 0.47, 0.99, 8), 1), { radial: 18 }), pants);
    add(knee.inner, loft(resample(slice(leg, 0.05, 0.55, 8), 1), { radial: 18 }), pants);
    const thighPart = hip.inner;
    const shinPart = knee.inner;

    // Footwear: lofted heel-to-toe, then turned to point forward. The ankle pivots in the shin.
    const ankle = pivot(shinPart, new THREE.Vector3(cx(0.05), 0.06, 0.012));
    const foot = new THREE.Group();
    foot.position.set(cx(0.05), 0, 0.012);
    foot.rotation.y = side * 0.06;
    ankle.inner.add(foot);
    legs.push({ side, hip: hip.joint, knee: knee.joint, foot: ankle.joint });
    const fw = 1 + heavy * 0.1;
    const shoeKeys: [number, number, number, number][] = [
      [-0.07, 0.028, 0.02, 0.02],
      [-0.055, 0.04, 0.03, 0.045],
      [0.0, 0.045, 0.03, stage >= 3 ? 0.085 : 0.065],
      [0.06, 0.05, 0.03, 0.045],
      [0.12, 0.05, 0.028, 0.032],
      [0.165, 0.04, 0.022, 0.022],
      [0.185, 0.018, 0.012, 0.012],
    ];
    const toShoe = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
    add(foot, toShoe(loft(resample(shoeKeys.map(([y, w, df, db]) => ({ y, w: w * fw, df, db, cz: -df, n: 2.6 })), 2), { radial: 16 })), shoe);
    add(foot, toShoe(loft(resample(shoeKeys.map(([y, w]) => ({ y, w: w * fw + 0.004, df: 0.011, db: 0.011, cz: -0.012, n: 3 })), 2), { radial: 16 })), sole);

    const outer = (y: number, off: number) => {
      const r = ringAtY(leg, y);
      return ringPoint(r, side * Math.PI * 0.5, off);
    };
    if (stage === 1 || stage === 2) {
      const w = stage === 1 ? 0.006 : 0.0035;
      line(shinPart, [0.1, 0.3, 0.52].map((y) => outer(y, 0.002)), w, trim);
      line(thighPart, [0.5, 0.7, 0.9, 0.97].map((y) => outer(y, 0.002)), w, trim);
      band(shinPart, leg, 0.05, 0.1, 0.005, dark);
    }
    if (stage === 3) {
      band(shinPart, leg, 0.05, 0.23, 0.01, shoe);
      // Knee pads, hugging the knee.
      add(shinPart, loft(slice(leg, 0.43, 0.52, 4), { arc: [-0.9, 0.9], radial: 10, offset: 0.012, capStart: false, capEnd: false }), dark);
    }
    if (stage === 4) band(shinPart, leg, 0.05, 0.46, 0.01, shoe);
    if (stage === 5) {
      band(shinPart, leg, 0.05, 0.43, 0.012, plate);
      line(shinPart, ringLine(leg, 0.43, 0.014), 0.004, trim, true);
      const kp = new THREE.SphereGeometry(1, 12, 8);
      kp.scale(calfR * 1.05, calfR * 0.9, calfR * 0.8);
      const k = ringPoint(ringAtY(leg, 0.48), 0, 0);
      kp.translate(k.x, k.y, k.z - 0.006);
      add(shinPart, kp, plate);
    }
  }

  /* ------------------------------------------------------------------- arms */
  interface Arm {
    side: number;
    shoulder: THREE.Group;
    elbow: THREE.Group;
    hand: THREE.Group;
  }
  const arms: Arm[] = [];
  const handScale = (1 + heavy * 0.12 + muscle * 0.05) * (A ? 1 : 0.94);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shX, shY, -0.004 + hunch * 0.018);
    root.add(shoulder);
    const ua: Ring[] = [
      { y: -0.3, w: uArmR * 0.6, df: uArmR * 0.62 },
      { y: -0.285, w: uArmR * 0.78, df: uArmR * 0.78 },
      { y: -0.22, w: uArmR * 0.88, df: uArmR * (0.9 + muscle * 0.2), db: uArmR * 0.9 },
      { y: -0.14, w: uArmR * 0.98, df: uArmR * (1.0 + muscle * 0.32), db: uArmR * (0.98 + muscle * 0.1) },
      { y: -0.06, w: uArmR * (1.1 + muscle * 0.14), df: uArmR * 1.02, db: uArmR * 1.02 },
      { y: 0.0, w: uArmR * 1.06, df: uArmR * 0.98 },
      { y: 0.04, w: uArmR * 0.72, df: uArmR * 0.72 },
      { y: 0.056, w: uArmR * 0.2, df: uArmR * 0.2 },
    ].map((r) => ({ ...r, cx: side * 0.004 }));
    const bareUpper = stage === 2;
    add(shoulder, loft(resample(ua, 2), { radial: 16 }), bareUpper ? skin : top);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);
    const fa: Ring[] = [
      { y: -0.262, w: fArmR * 0.55, df: fArmR * 0.74 },
      { y: -0.2, w: fArmR * 0.7, df: fArmR * 0.86 },
      { y: -0.09, w: fArmR * (1.02 + muscle * 0.12), df: fArmR * (1.05 + muscle * 0.12) },
      { y: -0.02, w: fArmR * 0.95, df: fArmR * 0.95 },
      { y: 0.025, w: fArmR * 0.6, df: fArmR * 0.6 },
      { y: 0.035, w: fArmR * 0.2, df: fArmR * 0.2 },
    ];
    add(elbow, loft(resample(fa, 2), { radial: 14 }), stage === 2 ? skin : top);

    const hand = new THREE.Group();
    hand.position.set(0, -0.255, 0.004);
    hand.scale.setScalar(handScale);
    elbow.add(hand);
    const hr: Ring[] = [
      { y: -0.098, w: 0.009, df: 0.014 },
      { y: -0.085, w: 0.014, df: 0.026 },
      { y: -0.055, w: 0.017, df: 0.035 },
      { y: -0.02, w: 0.019, df: 0.035, n: 2.6 },
      { y: 0.004, w: 0.017, df: 0.028 },
      { y: 0.016, w: 0.012, df: 0.02 },
    ];
    const handMat = stage >= 5 ? plate : glove;
    add(hand, loft(resample(hr, 2), { radial: 12 }), handMat);
    add(hand, tube([new THREE.Vector3(-side * 0.008, -0.012, 0.028), new THREE.Vector3(-side * 0.012, -0.04, 0.042), new THREE.Vector3(-side * 0.01, -0.062, 0.038)], (t) => 0.011 * (1 - t * 0.35), { radial: 6, segments: 6, capEnd: true }), handMat);

    // Sleeve details by stage.
    const outerLine = (rings: Ring[], y0: number, y1: number) => surfaceLine(rings, side * Math.PI * 0.5, y0, y1, 0.002, 5);
    if (stage === 1) {
      line(shoulder, outerLine(ua, -0.28, 0.03), 0.006, trim);
      line(elbow, outerLine(fa, -0.215, 0.0), 0.006, trim);
      band(elbow, fa, -0.255, -0.215, 0.005, dark, undefined, 14);
    }
    if (stage === 2) {
      band(shoulder, ua, -0.12, 0.056, 0.006, top, undefined, 16);
      line(shoulder, ringLine(ua, -0.118, 0.007), 0.0025, trim, true);
      band(elbow, fa, -0.255, -0.21, 0.003, toon(bag, "#d9dee8", rim, { rim: 0.2 }), undefined, 14);
    }
    if (stage === 3) {
      band(elbow, fa, -0.25, -0.215, 0.005, dark, undefined, 14);
      line(elbow, ringLine(fa, -0.214, 0.006), 0.0025, trim, true);
    }
    if (stage === 4) {
      band(elbow, fa, -0.255, -0.2, 0.006, dark, undefined, 14);
      line(elbow, ringLine(fa, -0.2, 0.007), 0.003, trim, true);
      const sp = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42);
      sp.scale(uArmR * 1.75, uArmR * 1.1, uArmR * 1.6);
      sp.rotateZ(-side * 0.45);
      sp.translate(side * 0.008, 0.012, 0);
      add(shoulder, sp, plate);
    }
    if (stage === 5) {
      band(elbow, fa, -0.255, -0.05, 0.009, plate, undefined, 14);
      line(elbow, ringLine(fa, -0.05, 0.011), 0.0035, trim, true);
      // Layered pauldrons.
      for (const [k, s] of [1, 0.84, 0.68].entries()) {
        const p = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.46);
        p.scale(uArmR * 2.2 * s, uArmR * 1.25 * s, uArmR * 1.9 * s);
        p.rotateZ(-side * (0.55 + k * 0.12));
        p.translate(side * (0.012 + k * 0.022), 0.022 - k * 0.042, 0);
        add(shoulder, p, plate);
        const rimPts: THREE.Vector3[] = [];
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          rimPts.push(
            new THREE.Vector3(Math.cos(a) * uArmR * 2.2 * s * Math.sin(Math.PI * 0.46), Math.cos(Math.PI * 0.46) * uArmR * 1.25 * s, Math.sin(a) * uArmR * 1.9 * s * Math.sin(Math.PI * 0.46))
              .applyAxisAngle(new THREE.Vector3(0, 0, 1), -side * (0.55 + k * 0.12))
              .add(new THREE.Vector3(side * (0.012 + k * 0.022), 0.022 - k * 0.042, 0)),
          );
        }
        if (k === 0) line(shoulder, rimPts, 0.0045, input.sRank ? gold : trim, true);
      }
    }
    arms.push({ side, shoulder, elbow, hand });
  }

  /* ----------------------------------------------------------------- outfit */
  const front = (y0: number, y1: number, off: number, th = 0) => surfaceLine(torso, th, y0, y1, off, 8);
  if (stage === 1) {
    band(chest, torso, 1.425, 1.485, 0.012, dark, [0.35, Math.PI * 2 - 0.35]);
    band(chest, torso, 0.93, 0.965, 0.007, dark);
    line(chest, front(0.95, 1.45, 0.004), 0.0035, trim);
  }
  if (stage === 2) {
    line(chest, ringLine(torso, 1.452, 0.003), 0.003, trim, true);
    // Two chest lines: the System insignia on the training tee.
    line(chest, ringLine(torso, 1.3, 0.003, [-0.5, 0.5], 8), 0.002, trim);
  }
  if (stage === 3) {
    band(chest, torso, 1.42, 1.515, (t) => 0.012 + t * 0.012, top, [0.3, Math.PI * 2 - 0.3]);
    line(chest, ringLine(torso, 1.515, 0.025, [0.3, Math.PI * 2 - 0.3], 20), 0.0028, trim);
    line(chest, front(0.95, 1.42, 0.004), 0.0028, trim);
    band(chest, torso, 0.93, 0.97, 0.008, dark);
    // Harness: chest strap crossing to the hip, and a belt with buckle.
    const strap: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      strap.push(ringPoint(ringAtY(torso, lerp(1.43, 1.0, t)), lerp(-1.05, 0.95, t), 0.012));
    }
    add(chest, tube(strap, 0.013, { radial: 6, segments: 16, flat: 0.35, up: new THREE.Vector3(0, 0, 1) }), dark);
    const buckle = new THREE.BoxGeometry(0.04, 0.03, 0.01);
    const b = ringPoint(ringAtY(torso, 0.95), 0, 0.016);
    buckle.translate(b.x, b.y, b.z);
    add(chest, buckle, plate);
  }
  if (stage === 4) {
    band(chest, torso, 1.41, 1.545, (t) => 0.012 + t * 0.03, top, [0.45, Math.PI * 2 - 0.45]);
    line(chest, ringLine(torso, 1.545, 0.043, [0.45, Math.PI * 2 - 0.45], 20), 0.003, trim);
    for (const sd of [-1, 1]) line(chest, front(1.0, 1.42, 0.005, sd * 0.13), 0.003, trim);
    const skirtTop = ringAtY(torso, 1.0);
    const skirt: Ring[] = [
      { y: 0.34, w: hipW * 1.25 + 0.08 + heavy * 0.04, df: 0.16 + heavy * 0.08, db: 0.2 + heavy * 0.045 },
      { y: 0.6, w: hipW * 1.12 + 0.045 + heavy * 0.03, df: 0.135 + heavy * 0.08, db: 0.165 + heavy * 0.04 },
      { y: 0.85, w: hipW * 1.02 + 0.02 + heavy * 0.02, df: 0.112 + heavy * 0.075, db: 0.135 + heavy * 0.036 },
      { y: 1.0, w: skirtTop.w + 0.012, df: skirtTop.df + 0.012, db: (skirtTop.db ?? skirtTop.df) + 0.012 },
    ];
    const arc: [number, number] = [0.28, Math.PI * 2 - 0.28];
    add(chest, loft(resample(skirt, 3), { arc, radial: 26 }), top);
    add(chest, loft(resample(skirt, 3), { arc, radial: 26, offset: -0.003 }), lining, false);
    line(chest, ringLine(skirt, 0.345, 0.002, arc, 26), 0.003, trim);
    for (const th of arc) line(chest, surfaceLine(skirt, th, 0.345, 0.99, 0.002, 6), 0.003, trim);
    band(chest, torso, 0.975, 1.02, 0.016, dark);
    const buckle = new THREE.BoxGeometry(0.035, 0.03, 0.01);
    const b = ringPoint(ringAtY(torso, 0.998), 0, 0.02);
    buckle.translate(b.x, b.y, b.z);
    add(chest, buckle, plate);
  }
  if (stage === 5) {
    const plateArc: [number, number] = [-1.75, 1.75];
    band(chest, torso, 1.1, 1.43, (t) => 0.02 - t * 0.004, plate, plateArc);
    band(chest, torso, 1.15, 1.42, 0.015, plate, [Math.PI - 1.4, Math.PI + 1.4]);
    line(chest, ringLine(torso, 1.1, 0.021, plateArc, 20), 0.0035, trim);
    line(chest, front(1.11, 1.42, 0.022), 0.0035, trim);
    for (const [y0, y1] of [[1.0, 1.045], [1.05, 1.095]]) band(chest, torso, y0, y1, 0.012, plate, [-1.4, 1.4]);
    band(chest, torso, 1.42, 1.505, (t) => 0.014 + t * 0.012, plate);
    line(chest, ringLine(torso, 1.505, 0.027), 0.003, input.sRank ? gold : trim, true);
    // Tassets.
    const skirtTop = ringAtY(torso, 1.0);
    const tasset: Ring[] = [
      { y: 0.6, w: hipW * 1.15 + 0.05 + heavy * 0.03, df: 0.14 + heavy * 0.08, db: 0.165 + heavy * 0.04 },
      { y: 0.82, w: hipW * 1.04 + 0.025 + heavy * 0.02, df: 0.115 + heavy * 0.075, db: 0.14 + heavy * 0.036 },
      { y: 1.0, w: skirtTop.w + 0.014, df: skirtTop.df + 0.014, db: (skirtTop.db ?? skirtTop.df) + 0.014 },
    ];
    const tArc: [number, number] = [0.3, Math.PI * 2 - 0.3];
    add(chest, loft(resample(tasset, 3), { arc: tArc, radial: 26 }), plate);
    add(chest, loft(resample(tasset, 3), { arc: tArc, radial: 26, offset: -0.003 }), lining, false);
    line(chest, ringLine(tasset, 0.605, 0.002, tArc, 26), 0.0035, trim);
    band(chest, torso, 0.975, 1.02, 0.018, dark);
    // Cape from the shoulders.
    const cape: Ring[] = [
      { y: 0.12, w: hipW * 1.5 + 0.13, df: 0.1, db: backD + 0.22 + heavy * 0.05 },
      { y: 0.7, w: hipW * 1.3 + 0.09, df: 0.1, db: backD + 0.14 + heavy * 0.05 },
      { y: 1.15, w: sh * 1.02, df: 0.1, db: backD + 0.07 + heavy * 0.04 },
      { y: 1.44, w: sh * 0.86, df: 0.08, db: backD * 0.8 + 0.045, cz: -0.004 },
    ];
    const cArc: [number, number] = [Math.PI / 2 + 0.5, Math.PI * 1.5 - 0.5];
    const capeMat = toon(bag, fit.cape ?? fit.dark, rim, { rim: 0.6 });
    add(chest, loft(resample(cape, 3), { arc: cArc, radial: 20 }), capeMat);
    add(chest, loft(resample(cape, 3), { arc: cArc, radial: 20, offset: -0.004 }), lining, false);
    line(chest, ringLine(cape, 0.125, 0.002, cArc, 20), 0.004, trim);
  }

  /* ------------------------------------------------------------------- head */
  const head = new THREE.Group();
  const headY = 1.458;
  // Slightly oversized head for anime proportions (~6.5 heads tall).
  const headScale = 1.1;
  head.position.set(0, headY, 0.008 + hunch * 0.028);
  head.scale.setScalar(headScale);
  root.add(head);
  const jaw = 1 + heavy * 0.32 - lean * 0.08 + (A ? 0.02 : -0.03);
  const cheek = 1 + heavy * 0.13 - lean * 0.05;
  const C = { y: 0.16, z: -0.012, rx: 0.106, ry: 0.126, rz: 0.116 };
  const headRings: Ring[] = [
    { y: 0.0, w: 0.017 * jaw, df: 0.014, db: 0.014, cz: 0.056 - heavy * 0.006 },
    { y: 0.014, w: 0.038 * jaw, df: 0.03 + heavy * 0.004, db: 0.03, cz: 0.05 },
    { y: 0.04, w: 0.064 * jaw, df: 0.052 + heavy * 0.006, db: 0.058, cz: 0.034 },
    { y: 0.075, w: 0.088 * lerp(cheek, jaw, 0.5), df: 0.078 + heavy * 0.006, db: 0.084, cz: 0.014 },
    { y: 0.105, w: 0.099 * cheek, df: 0.094, db: 0.104, cz: 0.002 },
  ];
  for (const y of [0.13, 0.16, 0.19, 0.22, 0.25, 0.27, 0.282, 0.2865]) {
    const f = Math.sqrt(Math.max(0, 1 - ((y - C.y) / C.ry) ** 2));
    headRings.push({ y, w: Math.max(0.004, C.rx * f * 0.97), df: Math.max(0.004, C.rz * f * 0.93), db: Math.max(0.004, C.rz * f * 0.97), cz: C.z });
  }
  // No ink hull on the face: on the small jaw it would swallow beards lying on the skin; the rim light carries the silhouette.
  add(head, loft(resample(headRings, 3), { radial: 26 }), skin, false);

  // Ears.
  for (const side of [-1, 1]) {
    const e = new THREE.SphereGeometry(1, 10, 8);
    e.scale(0.012, 0.03, 0.018);
    e.rotateY(side * 0.35);
    const r = ringAtY(headRings, 0.112);
    e.translate(side * (r.w + 0.002), 0.11, -0.012);
    add(head, e, skin);
  }

  // Face: decals projected onto the head so they follow its curve.
  const eyeY = 0.118;
  const mouthY = 0.047;
  for (const side of [-1, 1]) {
    const ex = side * 0.043;
    add(head, ellipseDecal(headRings, ex, eyeY, 0.024, 0.019, 0.0012), sclera, false);
    add(head, ellipseDecal(headRings, ex - side * 0.002, eyeY - 0.001, 0.0145, 0.0172, 0.0018), irisDark, false);
    add(head, ellipseDecal(headRings, ex - side * 0.002, eyeY - 0.004, 0.0112, 0.0118, 0.0023), iris, false);
    add(head, ellipseDecal(headRings, ex - side * 0.002, eyeY - 0.001, 0.0052, 0.0068, 0.0028), pupil, false);
    add(head, ellipseDecal(headRings, ex - side * 0.006, eyeY + 0.006, 0.0042, 0.0042, 0.0034, 10), shine, false);
    add(head, ellipseDecal(headRings, ex + side * 0.004, eyeY - 0.008, 0.0018, 0.0018, 0.0034, 8), shine, false);
    // Upper lash line, heavier at the outer corner; a faint lower line.
    add(
      head,
      arcDecal(headRings, ex, eyeY - 0.002, 0.026, 0.022, side > 0 ? 0.12 : Math.PI - 0.12, side > 0 ? Math.PI - 0.25 : 0.25, (u) => 0.0038 + 0.0028 * (side > 0 ? 1 - u : u), 0.0032, 14),
      lash,
      false,
    );
    add(head, arcDecal(headRings, ex, eyeY + 0.002, 0.022, 0.02, side > 0 ? -0.4 : Math.PI + 0.4, side > 0 ? -1.3 : Math.PI + 1.3, () => 0.0014, 0.0016, 8), lip, false);
    // Brows: straight and a little stern.
    add(head, stripDecal(headRings, [side * 0.019, 0.147], [side * 0.068, 0.155], (u) => 0.0068 - u * 0.003, 0.003, 0.0022), browMat, false);
  }
  add(head, arcDecal(headRings, 0, mouthY + 0.012, 0.016, 0.012, -Math.PI * 0.32, -Math.PI * 0.68, (u) => 0.0018 + 0.0012 * Math.sin(u * Math.PI), 0.0015, 10), lip, false);
  {
    const n = new THREE.ConeGeometry(0.0075, 0.024, 4);
    n.rotateY(Math.PI / 4);
    n.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -0.45, 1).normalize()));
    n.translate(0, 0.084, surfaceZ(headRings, 0, 0.084) + 0.003);
    add(head, n, skin, false);
  }
  // Monarch eyes burn faintly.
  if (stage === 5) {
    const glow = flat(bag, input.sRank ? "#c79bff" : "#9a6cff", { additive: true, opacity: 0.28 });
    for (const side of [-1, 1]) add(head, ellipseDecal(headRings, side * 0.045, eyeY, 0.04, 0.022, 0.006), glow, false);
  }

  // Hair, in head space. Back of the hair sits behind the upper back.
  const backZ = (-(backD + 0.02) - head.position.z) / headScale;
  const hairGeo = buildHair(input.hairStyle, { backZ, shoulderY: (shY - headY) / headScale });
  if (hairGeo.hair) add(head, hairGeo.hair, hair);
  if (hairGeo.buzz) add(head, hairGeo.buzz, buzzMat);
  if (hairGeo.tie) add(head, hairGeo.tie, dark);
  const face = buildFacialHair(input.facialHair, headRings, mouthY, heavy);
  if (face.beard) add(head, face.beard, beardMat);
  if (face.stubble) add(head, face.stubble, stubbleMat, false);

  /* ------------------------------------------------------------------ waist */
  // The upper body hangs from a waist pivot, so bows, leans and sways bend
  // at the waist while the legs and feet stay planted.
  const WAIST_Y = 1.0;
  const waist = new THREE.Group();
  waist.position.set(0, WAIST_Y, 0);
  const upper = new THREE.Group();
  upper.position.set(0, -WAIST_Y, 0);
  waist.add(upper);
  const stays = new Set<THREE.Object3D>([pelvisMesh, ...legs.map((l) => l.hip)]);
  for (const child of [...root.children]) if (!stays.has(child)) upper.add(child);
  root.add(waist);

  /* -------------------------------------------------------------- animation */
  const headTilt = hunch * 0.14;
  const rest = new Map(arms.map((a) => [a, a.shoulder.position.clone()]));
  // Springs per joint: stiffer at the shoulder, looser and bouncier down the
  // arm, so the forearm and hand trail and settle (overlapping action).
  const armSprings = () => ({
    z: spring(12, 0.62),
    x: spring(12, 0.62),
    y: spring(11, 0.7),
    elbow: spring(9.5, 0.52),
    elbowZ: spring(9, 0.45),
    handX: spring(8, 0.42),
    handZ: spring(8, 0.4),
  });
  const springs = {
    arms: new Map(arms.map((a) => [a, armSprings()])),
    headX: spring(8, 0.6),
    headY: spring(7, 0.65),
    headZ: spring(7, 0.6),
    shrug: spring(11, 0.5),
    sway: spring(6, 0.6),
    lean: spring(6.5, 0.7),
    twist: spring(6, 0.65),
    rootY: spring(10, 0.45),
    legs: new Map(legs.map((l) => [l, { bend: spring(9, 0.55), step: spring(8, 0.6) }])),
  };
  const THIGH = HIP_Y - KNEE_Y;
  const SHIN = KNEE_Y;
  let lastTime = 0;
  const tmp = new THREE.Color();

  return {
    root,
    triangles,
    update(time, lift, emote) {
      const dt = Math.min(1 / 15, Math.max(0, time - lastTime));
      lastTime = time;
      const b = Math.sin(time * 1.6);
      const w = emote?.w ?? 0;
      const mix = (idle: number, target: number | undefined) => (target === undefined ? idle : idle + (target - idle) * w);
      // Every joint chases its target through a spring (see `spring`), so moves have weight.
      const S = springs;
      chest.scale.set(1 + 0.01 * b, 1, 1 + 0.018 * b);
      const up = 0.003 * b + S.shrug.to(w * (emote?.shrug ?? 0), dt);
      head.position.y = headY + up + lift * 0.004;
      head.rotation.x = S.headX.to(mix(headTilt + 0.012 * Math.sin(time * 0.7) - lift * 0.32, emote?.headX), dt);
      head.rotation.y = S.headY.to(mix(0.04 * Math.sin(time * 0.37), emote?.headY), dt);
      head.rotation.z = S.headZ.to(mix(0, emote?.headZ), dt);
      for (const a of arms) {
        const p = rest.get(a)!;
        const j = S.arms.get(a)!;
        // An emote's arm angle is relative to the rest pose's hang, so it suits every build.
        const pose = a.side < 0 ? emote?.R : emote?.L;
        a.shoulder.position.set(p.x, p.y + up, p.z);
        a.shoulder.rotation.z = a.side * j.z.to(mix(armRest + 0.012 * b + lift * (2.4 - armRest), pose && armRest + pose.z - 0.12), dt);
        a.shoulder.rotation.x = j.x.to(mix(0.04 * hunch - lift * 0.12 + 0.015 * Math.sin(time * 0.9 + a.side), pose?.x), dt);
        a.shoulder.rotation.y = a.side * -j.y.to(mix(0, pose?.y), dt);
        a.elbow.rotation.x = j.elbow.to(mix(-0.16 - 0.03 * b - lift * 0.22, pose?.elbow), dt);
        a.elbow.rotation.z = a.side * j.elbowZ.to(mix(0, pose?.elbowZ), dt);
        a.hand.rotation.x = j.handX.to(mix(0, pose?.handX), dt);
        a.hand.rotation.z = a.side * j.handZ.to(mix(0, pose?.handZ), dt);
      }
      // The upper body bends at the waist; the legs stay planted.
      waist.rotation.z = 0.012 * Math.sin(time * 0.55) + S.sway.to(w * (emote?.sway ?? 0), dt);
      waist.rotation.x = S.lean.to(w * (emote?.lean ?? 0), dt);
      waist.rotation.y = S.twist.to(w * (emote?.twist ?? 0), dt);

      // Legs: a slow idle weight shift from one leg to the other, plus the
      // emote's knee bends and steps. Feet stay flat; the body drops by just
      // enough to keep the straighter leg's foot on the floor.
      const shift = 0.045 * Math.sin(time * 0.42);
      let drop = Infinity;
      for (const l of legs) {
        const j = S.legs.get(l)!;
        const right = l.side < 0;
        const idleBend = 0.03 + (right ? shift : -shift) + lift * 0.05;
        const bend = j.bend.to(mix(idleBend, (emote?.knees ?? 0) + ((right ? emote?.kneeR : emote?.kneeL) ?? 0) + 0.03), dt);
        const step = j.step.to(w * ((right ? emote?.stepR : emote?.stepL) ?? 0), dt);
        const thigh = -Math.max(0, bend) - step;
        const knee = 2 * Math.max(0, bend);
        l.hip.rotation.x = thigh;
        l.knee.rotation.x = knee;
        l.foot.rotation.x = -(thigh + knee);
        const extent = THIGH * Math.cos(thigh) + SHIN * Math.cos(thigh + knee);
        drop = Math.min(drop, THIGH + SHIN - extent);
      }
      root.position.y = lift * 0.025 + S.rootY.to(w * (emote?.rootY ?? 0), dt) - drop;
    },
    setColors(a) {
      skin.color.set(a.skinTone);
      hair.color.set(a.hairColor);
      browMat.color.set(a.hairColor).multiplyScalar(0.75);
      buzzMat.color.set(a.hairColor).lerp(tmp.set(a.skinTone), 0.15);
      beardMat.color.set(a.hairColor).multiplyScalar(0.9);
      stubbleMat.color.set(a.hairColor).lerp(tmp.set(a.skinTone), 0.25).multiplyScalar(0.8);
      iris.color.set(a.eyeColor);
      irisDark.color.set(a.eyeColor).multiplyScalar(0.4);
      lip.color.set(a.skinTone).lerp(tmp.set("#7a2e2a"), 0.5).multiplyScalar(0.8);
    },
    dispose() {
      bag.dispose();
    },
  };
}
