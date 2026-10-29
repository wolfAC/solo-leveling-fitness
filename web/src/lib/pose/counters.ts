// Rep counters for camera verification (docs/PLAN.md → §3a). Pure: they take
// MediaPipe pose landmarks frame by frame and decide when a full rep happened.
// No video leaves the phone; only the rep times are sent to the server.

/** One MediaPipe landmark: x and y are 0–1 across the image, y grows downward. */
export interface Landmark {
  x: number;
  y: number;
  visibility?: number;
}

/** MediaPipe Pose landmark indices, left side; the right side is +1. */
const L = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 } as const;
type Joint = keyof typeof L;

export type Exercise = "pushups" | "squats" | "situps";

export interface CounterUpdate {
  /** True on the frame a rep completes. */
  rep: boolean;
  /** A form cue to show, if the last attempt didn't count. */
  form: string | null;
}

export interface RepCounter {
  readonly exercise: Exercise;
  /** Completed reps and their times (ms from the counter's start). */
  readonly reps: number[];
  update(landmarks: Landmark[], t: number): CounterUpdate;
}

const MIN_VISIBILITY = 0.5;

/** Angle at `b` in degrees, 0–180. */
export function angle(a: Landmark, b: Landmark, c: Landmark): number {
  const ab = Math.atan2(a.y - b.y, a.x - b.x);
  const cb = Math.atan2(c.y - b.y, c.x - b.x);
  let deg = Math.abs(((ab - cb) * 180) / Math.PI);
  if (deg > 180) deg = 360 - deg;
  return deg;
}

/** The body side the camera sees better, as named joints, or null if neither is clear. */
function side(lm: Landmark[], joints: Joint[]): Record<Joint, Landmark> | null {
  const score = (offset: number) => joints.reduce((s, j) => s + (lm[L[j] + offset]?.visibility ?? 1), 0) / joints.length;
  const offset = score(0) >= score(1) ? 0 : 1;
  if (score(offset) < MIN_VISIBILITY) return null;
  const out = {} as Record<Joint, Landmark>;
  for (const j of joints) {
    const p = lm[L[j] + offset];
    if (!p) return null;
    out[j] = p;
  }
  return out;
}

interface Rule {
  exercise: Exercise;
  joints: Joint[];
  /** The angle that moves through the rep. */
  measure(j: Record<Joint, Landmark>): number;
  /** "down" is reached below `down`, the rep completes above `up`. */
  down: number;
  up: number;
  /** Below this but not reaching `down` is a half rep. */
  shallow: number;
  shallowCue: string;
  /** Checked at the bottom of the rep: a cue if form is off, else null. */
  formAtBottom?(j: Record<Joint, Landmark>): string | null;
  /** Sit-ups measure the other way round: the rep is curling *in*. */
  inverted?: boolean;
}

const RULES: Record<Exercise, Rule> = {
  pushups: {
    exercise: "pushups",
    joints: ["shoulder", "elbow", "wrist", "hip", "knee"],
    measure: (j) => angle(j.shoulder, j.elbow, j.wrist),
    down: 90,
    up: 155,
    shallow: 130,
    shallowCue: "Go lower: elbows to 90°.",
    // Shoulder–hip–knee, so knee push-ups (shins on the floor) are judged too.
    formAtBottom: (j) => (angle(j.shoulder, j.hip, j.knee) < 150 ? "Keep your body straight." : null),
  },
  squats: {
    exercise: "squats",
    joints: ["hip", "knee", "ankle"],
    measure: (j) => angle(j.hip, j.knee, j.ankle),
    down: 100,
    up: 160,
    shallow: 140,
    shallowCue: "Go lower: hips below your knees.",
    // y grows downward: hips below knees means a larger y.
    formAtBottom: (j) => (j.hip.y < j.knee.y - 0.02 ? "Go lower: hips below your knees." : null),
  },
  situps: {
    exercise: "situps",
    joints: ["shoulder", "hip", "knee"],
    measure: (j) => angle(j.shoulder, j.hip, j.knee),
    // Lying back opens the hip angle; sitting up closes it.
    down: 70,
    up: 125,
    shallow: 95,
    shallowCue: "Sit all the way up.",
    inverted: true,
  },
};

/**
 * A two-state counter. Push-ups and squats go "down" (angle below `down`)
 * and count on the way back "up"; sit-ups count the curl up from lying back.
 */
export function createCounter(exercise: Exercise): RepCounter {
  const rule = RULES[exercise];
  const reps: number[] = [];
  let atBottom = false;
  let bottomOk = true;
  let lowest = 180;

  return {
    exercise,
    reps,
    update(landmarks, t) {
      const j = side(landmarks, rule.joints);
      if (!j) return { rep: false, form: null };
      const a = rule.measure(j);

      if (rule.inverted) {
        // Sit-up: lying back (open) arms it; curling up (closed) is the rep.
        if (!atBottom) {
          if (a >= rule.up) {
            atBottom = true;
            lowest = 180;
          }
          return { rep: false, form: null };
        }
        lowest = Math.min(lowest, a);
        if (a <= rule.down) {
          atBottom = false;
          reps.push(t);
          return { rep: true, form: null };
        }
        if (a >= rule.up && lowest <= rule.shallow) {
          lowest = 180;
          return { rep: false, form: rule.shallowCue };
        }
        return { rep: false, form: null };
      }

      if (!atBottom) {
        lowest = Math.min(lowest, a);
        if (a <= rule.down) {
          atBottom = true;
          const cue = rule.formAtBottom?.(j) ?? null;
          bottomOk = cue === null;
          return { rep: false, form: cue };
        }
        if (a >= rule.up && lowest <= rule.shallow) {
          // Came back up without reaching the bottom: a half rep.
          lowest = 180;
          return { rep: false, form: rule.shallowCue };
        }
        if (a >= rule.up) lowest = 180;
        return { rep: false, form: null };
      }

      // Form can be fixed while still at the bottom (e.g. straightening the back).
      if (!bottomOk && a <= rule.down + 10 && (rule.formAtBottom?.(j) ?? null) === null) bottomOk = true;
      if (a >= rule.up) {
        atBottom = false;
        lowest = 180;
        if (!bottomOk) return { rep: false, form: "That one didn't count." };
        reps.push(t);
        return { rep: true, form: null };
      }
      return { rep: false, form: null };
    },
  };
}
