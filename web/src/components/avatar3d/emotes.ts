/**
 * Emotes (docs/PLAN.md → Phase 11): short poses blended over the idle
 * animation. Each returns, for a time t in seconds, a weight (0 at rest, 1
 * fully in the emote) and the joint angles it wants. The rig chases these
 * targets through springs (rig.ts), so moves accelerate, overshoot a touch
 * and settle, and forearms and hands trail the upper arm. Poses here only
 * need to say where each part should be, with an anticipation beat before
 * big moves and the body joining in (sway, twist, lean, bounce).
 *
 * Arms are given per side: R is the hunter's right (x < 0), L the left.
 * Angles are radians and mirror for the left arm:
 * - `z` raises the arm out to the side, `x` swings it forward (negative),
 *   `y` turns it in across the body (positive);
 * - `elbow` bends the forearm forward (negative), `elbowZ` swings it out to
 *   the side (positive, the waving motion);
 * - `handX` flexes the wrist forward (negative), `handZ` flicks it outward.
 */

export interface ArmPose {
  z: number;
  x: number;
  elbow: number;
  y?: number;
  elbowZ?: number;
  handX?: number;
  handZ?: number;
}

export interface EmotePose {
  w: number;
  R?: ArmPose;
  L?: ArmPose;
  /** Head pitch (positive looks down), yaw (positive turns to its left) and roll. */
  headX?: number;
  headY?: number;
  headZ?: number;
  /** Shoulders raised, in units. */
  shrug?: number;
  /** Legs: both knees bend (radians at the hip; the knee bends twice that), each knee's extra bend, and each leg stepping forward. */
  knees?: number;
  kneeR?: number;
  kneeL?: number;
  stepR?: number;
  stepL?: number;
  /** Whole body: lift off the floor (units, for hops); upper body lean forward, twist and side sway at the waist (radians). */
  rootY?: number;
  lean?: number;
  twist?: number;
  sway?: number;
  /** Extra aura flare, 0–1. */
  boost?: number;
}

interface Emote {
  duration: number;
  pose(t: number): Omit<EmotePose, "w">;
}

const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const smooth = (k: number) => {
  k = clamp01(k);
  return k * k * (3 - 2 * k);
};
/** 0 → 1 between seconds a and b, eased. */
const ramp = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const TAU = Math.PI * 2;
const wave = (t: number, hz: number, phase = 0) => Math.sin(t * TAU * hz + phase);
/** A snappy beat: quick hit, slower release (0–1). */
const beat = (t: number, hz: number) => Math.pow(Math.max(0, Math.sin(t * TAU * hz)), 0.6);

/** Ease in over `a` seconds and out over the last `b`; the springs round it off further. */
function envelope(t: number, d: number, a = 0.18, b = 0.4): number {
  if (t <= 0 || t >= d) return 0;
  return Math.min(smooth(t / a), smooth((d - t) / b));
}

/** The relaxed arm, slightly away from the body. */
const loose = (extra: Partial<ArmPose> = {}): ArmPose => ({ z: 0.16, x: 0.04, elbow: -0.22, ...extra });

const EMOTES: Record<string, Emote> = {
  wave: {
    duration: 3,
    pose: (t) => {
      const up = ramp(t, 0, 0.35);
      const s = wave(t, 2.1) * ramp(t, 0.3, 0.6);
      return {
        R: { z: lerp(0.4, 2.2, up), x: -0.25, elbow: lerp(-0.4, -0.5, up), y: 0.1, elbowZ: 0.42 * s, handZ: 0.28 * wave(t, 2.1, -0.9) * up, handX: -0.1 },
        L: loose({ z: 0.1 }),
        headZ: 0.1 * up,
        headY: -0.14 * up,
        headX: -0.04,
        sway: 0.035 * up + 0.012 * s,
        twist: -0.1 * up,
        kneeL: 0.12 * up,
        kneeR: -0.03 * up,
      };
    },
  },
  nod: {
    duration: 1.9,
    pose: (t) => {
      const n = ramp(t, 0.05, 0.3) - ramp(t, 0.35, 0.6) + 0.7 * (ramp(t, 0.65, 0.9) - ramp(t, 0.95, 1.25));
      return { headX: 0.32 * n - 0.03, lean: 0.035 * n, R: loose(), L: loose(), shrug: 0.004 * n, knees: 0.035 * n };
    },
  },
  stretch: {
    duration: 3.2,
    pose: (t) => {
      const up = ramp(t, 0.1, 0.8);
      const s = wave(t, 0.45) * ramp(t, 0.8, 1.2);
      const arm: ArmPose = { z: lerp(0.4, 2.95, up), x: -0.1, elbow: lerp(-0.6, -0.08, up), y: 0.12 * up, handX: 0.3 * up };
      return {
        R: arm,
        L: arm,
        headX: -0.28 * up,
        lean: -0.06 * up,
        sway: 0.1 * s,
        rootY: 0.022 * up,
        shrug: 0.02 * up,
        knees: -0.03 * up,
        kneeR: 0.08 * Math.max(0, s),
        kneeL: 0.08 * Math.max(0, -s),
      };
    },
  },
  salute: {
    duration: 2.7,
    pose: (t) => {
      const snap = ramp(t, 0.15, 0.38);
      const dip = Math.exp(-((t - 0.1) ** 2) / 0.006);
      return {
        R: { z: lerp(0.2, 1.4, snap), x: lerp(0.1, -0.6, snap), elbow: lerp(-0.4, -2.15, snap), y: 0.15 * snap, handZ: -0.25 * snap, handX: 0.15 * snap },
        L: loose({ z: 0.05, x: 0, elbow: -0.08 }),
        headX: -0.06 * snap + 0.05 * dip,
        lean: -0.05 * snap + 0.03 * dip,
        shrug: 0.006 * snap,
        rootY: 0.004 * snap,
        knees: -0.03 * snap + 0.06 * dip,
      };
    },
  },
  shrug: {
    duration: 2.4,
    pose: (t) => {
      const up = ramp(t, 0.1, 0.35) - 0.3 * ramp(t, 0.75, 1.05) + 0.2 * ramp(t, 1.05, 1.3);
      const arm: ArmPose = { z: lerp(0.2, 0.62, up), x: lerp(0, -0.35, up), elbow: lerp(-0.3, -1.4, up), y: -0.2 * up, handZ: 0.5 * up, handX: 0.3 * up };
      return { R: arm, L: arm, shrug: 0.04 * up, headZ: 0.18 * up, headY: 0.08 * up, headX: -0.04 * up, twist: 0.06 * up, sway: -0.02 * up, kneeR: 0.13 * up };
    },
  },
  "fist-pump": {
    duration: 2.3,
    pose: (t) => {
      const wind = ramp(t, 0, 0.25) - ramp(t, 0.25, 0.45);
      const pumping = ramp(t, 0.35, 0.5);
      const p = beat(t - 0.45, 1.7) * pumping;
      return {
        R: { z: 0.45, x: lerp(-0.6, -0.9 - 0.85 * p, pumping) + 0.35 * wind, elbow: -2.05 + 0.3 * p, y: 0.15, handX: 0.2 },
        L: loose({ x: 0.15 * p, elbow: -0.5, z: 0.22 }),
        knees: 0.2 * wind + 0.1 * (1 - p) * pumping,
        rootY: 0.012 * p,
        headX: -0.1 * p + 0.06 * wind,
        twist: -0.08 * pumping,
        lean: -0.03 * p + 0.04 * wind,
        stepL: 0.1 * pumping,
      };
    },
  },
  bow: {
    duration: 3,
    pose: (t) => {
      const down = ramp(t, 0.2, 0.8) - ramp(t, 1.9, 2.5);
      return {
        // Right hand to the chest, left behind the back: a formal bow.
        R: { z: 0.12, x: -0.32 * down, elbow: -0.2 - 1.45 * down, y: 0.75 * down, handX: -0.25 * down, handZ: -0.2 * down },
        L: { z: 0.12, x: 0.4 * down, elbow: -0.2 - 1.2 * down, y: 0.45 * down },
        headX: 0.65 * down,
        lean: 0.3 * down,
        knees: 0.07 * down,
        shrug: -0.006 * down,
      };
    },
  },
  flex: {
    duration: 2.9,
    pose: (t) => {
      const dip = Math.exp(-((t - 0.12) ** 2) / 0.008);
      const up = ramp(t, 0.15, 0.45);
      const turn = wave(t, 0.55) * ramp(t, 0.5, 0.8);
      const squeeze = beat(t, 1.6) * up;
      const arm = (side: number): ArmPose => ({
        z: lerp(0.3, 1.05, up),
        x: lerp(0, -1.45, up),
        elbow: lerp(-0.6, -1.85, up) - 0.12 * squeeze,
        y: -0.1,
        handX: -0.35 * up - 0.15 * squeeze,
        elbowZ: 0.08 * side * turn,
      });
      return {
        R: arm(-1),
        L: arm(1),
        shrug: 0.015 * up + 0.006 * squeeze,
        headY: 0.32 * turn,
        twist: 0.12 * turn,
        knees: 0.24 * dip + 0.07 * up,
        kneeR: 0.06 * Math.max(0, turn),
        kneeL: 0.06 * Math.max(0, -turn),
        headX: 0.04,
      };
    },
  },
  clap: {
    duration: 2.4,
    pose: (t) => {
      const ready = ramp(t, 0.05, 0.3);
      const open = 1 - beat(t - 0.3, 2.4);
      const arm: ArmPose = { z: lerp(0.2, -0.14 + 0.36 * open, ready), x: lerp(0, -1.2, ready), elbow: lerp(-0.3, -0.8, ready), y: 0.2 * ready, handZ: -0.25 * ready };
      return {
        R: arm,
        L: arm,
        knees: 0.08 * (1 - open) * ready,
        headX: 0.05 + 0.04 * (1 - open),
        lean: 0.03 * ready,
        sway: 0.015 * wave(t, 1.2),
        kneeR: 0.05 * Math.max(0, wave(t, 0.6)),
        kneeL: 0.05 * Math.max(0, -wave(t, 0.6)),
      };
    },
  },
  victory: {
    duration: 3,
    pose: (t) => {
      const crouch = ramp(t, 0, 0.22) - ramp(t, 0.22, 0.38);
      const up = ramp(t, 0.25, 0.45);
      const hop = beat(t - 0.45, 1.4) * up;
      const shake = 0.12 * wave(t, 5) * up;
      const arm = (k: number): ArmPose => ({
        z: lerp(0.25, 2.5, up) + k * shake,
        x: lerp(0.35 * crouch, -0.3, up),
        elbow: lerp(-0.5, -0.45 - 0.25 * hop, up),
        handX: -0.3 * up,
      });
      return {
        R: arm(1),
        L: arm(-1),
        knees: 0.42 * crouch + 0.16 * (1 - hop) * up,
        rootY: 0.06 * hop,
        lean: 0.1 * crouch - 0.05 * up,
        headX: 0.1 * crouch - 0.25 * up,
        sway: 0.03 * wave(t, 0.7) * up,
        boost: 0.35 * up,
      };
    },
  },
  arise: {
    duration: 3.6,
    pose: (t) => {
      const gather = ramp(t, 0.1, 0.7);
      const rise = ramp(t, 0.9, 2.2);
      return {
        R: { z: lerp(0.3, 0.2, rise), x: lerp(-0.2 - 0.5 * gather, -2.15, rise), elbow: lerp(-0.9 * gather, -0.12, rise), y: 0.15, handX: lerp(0.5, -0.3, rise) },
        L: loose({ z: 0.32, x: 0.25 * gather, elbow: -0.35 }),
        headX: 0.25 * gather - 0.45 * rise,
        lean: 0.09 * gather - 0.09 * rise,
        knees: 0.2 * gather * (1 - rise),
        stepR: 0.16 * gather,
        rootY: 0.012 * rise,
        twist: -0.12 * gather + 0.06 * rise,
        boost: rise,
      };
    },
  },
  "monarch-command": {
    duration: 3.4,
    pose: (t) => {
      const sweep = ramp(t, 0.2, 0.9);
      const breathe = wave(t, 0.5) * sweep;
      return {
        R: { z: lerp(0.1, 0.5, sweep), x: lerp(-0.5, -1.38, sweep), elbow: lerp(-1.4, -0.06, sweep), y: lerp(0.9, -0.1, sweep), handX: 0.1 },
        L: loose({ z: 0.12, x: 0.08, elbow: -0.3 }),
        twist: lerp(0.2, -0.22, sweep),
        headY: lerp(0.15, -0.12, sweep),
        headX: 0.12 * sweep,
        lean: -0.03 * sweep,
        stepR: 0.22 * sweep,
        kneeL: 0.1 * sweep,
        shrug: 0.006 * breathe,
        boost: 0.55 * sweep + 0.15 * breathe,
      };
    },
  },
};

export const EMOTE_IDS = Object.keys(EMOTES);

/** The moment that sums each emote up, for still pictures (store cards): seconds in. */
const KEY_TIME: Record<string, number> = {
  wave: 1.2,
  nod: 0.34,
  stretch: 1.05,
  salute: 1,
  shrug: 0.55,
  "fist-pump": 0.65,
  bow: 1.4,
  flex: 0.95,
  clap: 0.42,
  victory: 0.7,
  arise: 2.4,
  "monarch-command": 1.6,
};
export const emoteKeyTime = (id: string) => KEY_TIME[id] ?? emoteDuration(id) / 2;

export const emoteDuration = (id: string) => EMOTES[id]?.duration ?? 0;

/** The emote's pose at t seconds in, or null once it has finished. */
export function emotePose(id: string, t: number): EmotePose | null {
  const e = EMOTES[id];
  if (!e || t >= e.duration) return null;
  return { w: envelope(t, e.duration), ...e.pose(t) };
}
