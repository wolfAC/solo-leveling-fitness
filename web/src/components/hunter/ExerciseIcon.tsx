/**
 * Animated exercise icons: a stick figure that performs the exercise (the
 * walk icon walks, the push-up icon does push-ups). Each motion is a few key
 * poses that SVG SMIL tweens between, so there are no image or Lottie assets
 * and the figure keeps the System's thin-stroke style.
 *
 * Poses live in a 24 × 24 box, figures face right, and the floor is y = 21.
 */

type Pt = [number, number];

/** Joints: head, neck (shoulders), pelvis, and each knee/foot and elbow/wrist. */
interface Pose {
  h: Pt;
  n: Pt;
  p: Pt;
  ka: Pt;
  fa: Pt;
  kb: Pt;
  fb: Pt;
  ea: Pt;
  wa: Pt;
  eb: Pt;
  wb: Pt;
}

type Prop =
  | { kind: "weight"; r: number }
  | { kind: "wheel" }
  | { kind: "band" }
  | { kind: "bar-overhead" }
  | { kind: "rope"; apexes: [Pt, Pt][] }
  | { kind: "static"; d: string };

interface Motion {
  frames: Pose[];
  /** Seconds per full cycle. */
  dur: number;
  floor?: boolean;
  props?: Prop[];
}

/** Swap left and right limbs (the second half of a gait cycle). */
const mirror = (f: Pose): Pose => ({ ...f, ka: f.kb, fa: f.fb, kb: f.ka, fb: f.fa, ea: f.eb, wa: f.wb, eb: f.ea, wb: f.wa });
const with_ = (f: Pose, o: Partial<Pose>): Pose => ({ ...f, ...o });

const STAND: Pose = {
  h: [12, 3.6],
  n: [12, 6.4],
  p: [12, 13],
  ka: [12.2, 17],
  fa: [12, 21],
  kb: [11.8, 17],
  fb: [12, 21],
  ea: [12.1, 9.8],
  wa: [12.3, 13],
  eb: [11.9, 9.8],
  wb: [11.7, 13],
};

/** Front view: feet apart, arms down. */
const FRONT: Pose = {
  h: [12, 3.6],
  n: [12, 6.4],
  p: [12, 13],
  ka: [13.4, 17],
  fa: [14, 21],
  kb: [10.6, 17],
  fb: [10, 21],
  ea: [14, 9.8],
  wa: [14.4, 13],
  eb: [10, 9.8],
  wb: [9.6, 13],
};

const WALK_A: Pose = {
  h: [12.3, 3.8],
  n: [12.2, 6.6],
  p: [12, 13],
  ka: [13.6, 17],
  fa: [15.2, 21],
  kb: [11, 17],
  fb: [9.2, 21],
  ea: [11, 9.6],
  wa: [10, 12.4],
  eb: [13.3, 9.6],
  wb: [14.4, 12.2],
};
const WALK_B: Pose = {
  h: [12.3, 3.4],
  n: [12.2, 6.2],
  p: [12, 12.6],
  ka: [12.4, 16.8],
  fa: [12, 20.8],
  kb: [13.2, 16.3],
  fb: [11.2, 19.4],
  ea: [12.2, 9.6],
  wa: [12.6, 12.8],
  eb: [12, 9.6],
  wb: [11.8, 12.8],
};

const RUN_A: Pose = {
  h: [13.6, 4],
  n: [13.1, 6.7],
  p: [12, 12.8],
  ka: [15.2, 15.4],
  fa: [15, 19.4],
  kb: [10.6, 16.6],
  fb: [7.6, 18.4],
  ea: [10.8, 9.4],
  wa: [11.6, 11.8],
  eb: [14.6, 9.6],
  wb: [16.4, 7.8],
};
const RUN_B: Pose = {
  h: [13.6, 3.4],
  n: [13.1, 6.1],
  p: [12, 12.2],
  ka: [12.8, 16.2],
  fa: [12.2, 20.2],
  kb: [13.4, 14.6],
  fb: [10.4, 16.4],
  ea: [12.4, 9.4],
  wa: [14.2, 9.4],
  eb: [12.8, 9.2],
  wb: [14.6, 8.6],
};

const PUSH_UP: Pose = {
  h: [20.2, 11.7],
  n: [18, 13],
  p: [11, 16.7],
  ka: [7, 18.9],
  fa: [3, 21],
  kb: [7, 18.9],
  fb: [3, 21],
  ea: [18, 17],
  wa: [18, 21],
  eb: [18, 17],
  wb: [18, 21],
};
const PUSH_DOWN: Pose = with_(PUSH_UP, {
  h: [20.4, 17.4],
  n: [18, 18.5],
  p: [11, 19.7],
  ka: [7, 20.3],
  kb: [7, 20.3],
  ea: [15.6, 16.6],
  eb: [15.6, 16.6],
});
const KNEE_UP: Pose = with_(PUSH_UP, { p: [12.4, 17.6], ka: [8, 21], fa: [4.4, 17.6], kb: [8, 21], fb: [4.4, 17.6] });
const KNEE_DOWN: Pose = with_(PUSH_DOWN, { p: [12.4, 19.8], ka: [8, 21], fa: [4.4, 17.8], kb: [8, 21], fb: [4.4, 17.8] });

const SIT_DOWN: Pose = {
  h: [2.2, 19],
  n: [4.4, 20],
  p: [10.6, 20],
  ka: [13.6, 15.8],
  fa: [17, 20.6],
  kb: [13.6, 15.8],
  fb: [17, 20.6],
  ea: [4.4, 16.8],
  wa: [2.6, 18],
  eb: [4.4, 16.8],
  wb: [2.6, 18],
};
const SIT_UP: Pose = with_(SIT_DOWN, { h: [13, 11.4], n: [12, 13.8], ea: [14.4, 12.6], wa: [12.6, 11.4], eb: [14.4, 12.6], wb: [12.6, 11.4] });

const SQUAT_DOWN: Pose = {
  h: [12.8, 8.4],
  n: [12, 10.8],
  p: [9.4, 16.4],
  ka: [13.4, 17.2],
  fa: [12, 21],
  kb: [13.4, 17.2],
  fb: [12, 21],
  ea: [15, 11],
  wa: [18, 11],
  eb: [15, 11],
  wb: [18, 11],
};

const LUNGE_DOWN: Pose = {
  h: [11.8, 7.2],
  n: [11.6, 10],
  p: [11.4, 16],
  ka: [15, 16],
  fa: [15.2, 21],
  kb: [10, 20.6],
  fb: [6.4, 21],
  ea: [11.4, 13],
  wa: [12.4, 15.4],
  eb: [11.2, 13],
  wb: [12, 15.4],
};
const LUNGE_UP: Pose = with_(STAND, { ka: [12.8, 17], fa: [14, 21], kb: [10.6, 17], fb: [9, 21], ea: [11.6, 9.8], wa: [12.2, 12.6], eb: [11.4, 9.8], wb: [11.6, 12.6] });

const PLANK: Pose = {
  h: [19.4, 14],
  n: [17.2, 15.4],
  p: [10.4, 18.2],
  ka: [6.8, 19.6],
  fa: [3, 21],
  kb: [6.8, 19.6],
  fb: [3, 21],
  ea: [17.2, 21],
  wa: [20.4, 21],
  eb: [17.2, 21],
  wb: [20.4, 21],
};

const HINGE_UP: Pose = with_(STAND, { wa: [12.6, 13.6], wb: [12.4, 13.6], ea: [12.3, 10], eb: [12.1, 10] });
const HINGE_DOWN: Pose = {
  h: [18.4, 11.4],
  n: [16, 12],
  p: [9.6, 13.4],
  ka: [11, 17],
  fa: [11, 21],
  kb: [11, 17],
  fb: [11, 21],
  ea: [16, 15.6],
  wa: [16, 19],
  eb: [16, 15.6],
  wb: [16, 19],
};

const ROW_DOWN: Pose = with_(HINGE_DOWN, { ea: [16, 14.4], wa: [16, 17.8], eb: [16, 14.4], wb: [16, 17.8] });
const ROW_UP: Pose = with_(HINGE_DOWN, { ea: [12.6, 10.4], wa: [14.6, 13.2], eb: [12.6, 10.4], wb: [14.6, 13.2] });

const CURL_DOWN: Pose = with_(STAND, { ea: [12, 10.2], wa: [12.4, 14], eb: [12, 10.2], wb: [12.4, 14] });
const CURL_UP: Pose = with_(STAND, { ea: [12, 10.2], wa: [14.4, 7.4], eb: [12, 10.2], wb: [14.4, 7.4] });

const HANG_DOWN: Pose = {
  h: [12, 7],
  n: [12, 9.6],
  p: [12, 15.8],
  ka: [12.8, 19.2],
  fa: [13, 22.6],
  kb: [11.2, 19.2],
  fb: [11, 22.6],
  ea: [13.8, 6.2],
  wa: [14.2, 3],
  eb: [10.2, 6.2],
  wb: [9.8, 3],
};
const HANG_UP: Pose = {
  h: [12, 1.6],
  n: [12, 4.4],
  p: [12, 10.8],
  ka: [12.6, 14.4],
  fa: [12.8, 18],
  kb: [11.4, 14.4],
  fb: [11.2, 18],
  ea: [15.8, 5.4],
  wa: [14.2, 3],
  eb: [8.2, 5.4],
  wb: [9.8, 3],
};
const KNEES_UP: Pose = with_(HANG_DOWN, { ka: [12.8, 12.6], fa: [13, 16.2], kb: [11.2, 12.6], fb: [11, 16.2] });

const PRESS_RACK: Pose = with_(FRONT, { ea: [16, 9.6], wa: [15.6, 6.4], eb: [8, 9.6], wb: [8.4, 6.4] });
const PRESS_TOP: Pose = with_(FRONT, { ea: [14.6, 3.8], wa: [14, 0.6], eb: [9.4, 3.8], wb: [10, 0.6] });
const UPRIGHT_LOW: Pose = with_(FRONT, { ea: [13.6, 10], wa: [13, 13.4], eb: [10.4, 10], wb: [11, 13.4] });
const UPRIGHT_HIGH: Pose = with_(FRONT, { ea: [16.4, 6.4], wa: [13, 7.6], eb: [7.6, 6.4], wb: [11, 7.6] });
const APART_IN: Pose = with_(FRONT, { ea: [14.6, 8.4], wa: [13, 8.8], eb: [9.4, 8.4], wb: [11, 8.8] });
const APART_OUT: Pose = with_(FRONT, { ea: [16, 7.2], wa: [20, 7.2], eb: [8, 7.2], wb: [4, 7.2] });

/** Lying on the back, arms up (bench press top). */
const LIE_UP: Pose = {
  h: [2.4, 16.6],
  n: [4.6, 17.4],
  p: [11, 17.4],
  ka: [14.6, 15],
  fa: [16, 21],
  kb: [14.6, 15],
  fb: [16, 21],
  ea: [4.6, 13.8],
  wa: [4.6, 10.4],
  eb: [4.6, 13.8],
  wb: [4.6, 10.4],
};
const LIE_DOWN: Pose = with_(LIE_UP, { ea: [7, 18.6], wa: [5.4, 15], eb: [7, 18.6], wb: [5.4, 15] });
const SKULL_DOWN: Pose = with_(LIE_UP, { wa: [2, 15], wb: [2, 15] });
const shiftY = (f: Pose, dy: number): Pose =>
  Object.fromEntries(Object.entries(f).map(([k, [x, y]]) => [k, [x, y + dy]])) as unknown as Pose;

/** Lying on the floor rather than a bench: knees up, feet planted. */
const onFloor = (f: Pose): Pose => with_(shiftY(f, 2.6), { ka: [14.6, 17.4], fa: [16, 21], kb: [14.6, 17.4], fb: [16, 21] });
/** Hands raised on parallettes, feet still on the floor. */
const feetDown = (f: Pose): Pose => with_(f, { fa: [3, 21], fb: [3, 21], ka: [7, (f.p[1] + 21) / 2], kb: [7, (f.p[1] + 21) / 2] });

const LSIT: Pose = {
  h: [12.4, 5],
  n: [12, 7.6],
  p: [12, 14],
  ka: [15.6, 14],
  fa: [19.4, 14],
  kb: [15.6, 14],
  fb: [19.4, 14],
  ea: [11.6, 11.2],
  wa: [11.6, 17.4],
  eb: [11.6, 11.2],
  wb: [11.6, 17.4],
};

const ROLL_IN: Pose = {
  h: [14.6, 10.6],
  n: [13, 12.4],
  p: [9.6, 16.4],
  ka: [8.6, 21],
  fa: [4.6, 21],
  kb: [8.6, 21],
  fb: [4.6, 21],
  ea: [13.6, 15.6],
  wa: [14, 18.6],
  eb: [13.6, 15.6],
  wb: [14, 18.6],
};
const ROLL_OUT: Pose = with_(ROLL_IN, { h: [19.4, 14.4], n: [17.4, 15.6], p: [11.2, 18.4], ea: [19.6, 17.4], wa: [21.4, 18.6], eb: [19.6, 17.4], wb: [21.4, 18.6] });

const GETUP_LIE: Pose = {
  h: [2.4, 19.4],
  n: [4.6, 20],
  p: [10.6, 20],
  ka: [14.6, 20.4],
  fa: [18.6, 21],
  kb: [14.2, 17],
  fb: [16.6, 21],
  ea: [4.8, 16.6],
  wa: [5, 13],
  eb: [6.8, 20.6],
  wb: [9, 21],
};
const GETUP_SIT: Pose = {
  h: [10.6, 11.6],
  n: [10, 14],
  p: [9, 20],
  ka: [13.4, 20.4],
  fa: [17.4, 21],
  kb: [13, 17.4],
  fb: [15.6, 21],
  ea: [10.4, 10.4],
  wa: [10.8, 6.8],
  eb: [7.6, 17.6],
  wb: [6.4, 21],
};
const GETUP_STAND: Pose = with_(STAND, { ea: [12.2, 3.6], wa: [12.6, 0.6] });

const BENCH = "M2 18.2h11M4 18.2V21M11 18.2V21";
const LOW_BENCH = "M2 17h6M3 17v4M7 17v4";
const STEP = "M13 17h8M14 17v4M20 17v4";
const PULL_BAR = "M5 3h14";
const PARALLETTES = "M9.6 17.6h4M10.4 17.6v3.4M12.8 17.6v3.4";

const STEP_LOW: Pose = with_(STAND, { p: [12, 13], ka: [15, 13.6], fa: [15.4, 17], kb: [12, 17], fb: [12, 21] });
const STEP_HIGH: Pose = with_(shiftY(STAND, -4), { fa: [15.4, 17], ka: [14, 13], fb: [16.6, 17], kb: [16, 13] });

const SPLIT_DOWN: Pose = with_(LUNGE_DOWN, { kb: [8.8, 19], fb: [5.4, 17] });
const SPLIT_UP: Pose = with_(STAND, { ka: [12.6, 17], fa: [13.4, 21], kb: [9.2, 15.6], fb: [5.4, 17], ea: [11.6, 9.8], wa: [12.2, 12.6], eb: [11.4, 9.8], wb: [11.6, 12.6] });

const SWING_DOWN: Pose = with_(HINGE_DOWN, { ea: [13.6, 15], wa: [11, 17.4], eb: [13.6, 15], wb: [11, 17.4] });
const SWING_UP: Pose = with_(STAND, { ea: [15, 7.6], wa: [18.4, 7.4], eb: [15, 7.6], wb: [18.4, 7.4] });
const CLEAN_RACK: Pose = with_(STAND, { ea: [12.6, 10.4], wa: [14, 8], eb: [12.6, 10.4], wb: [14, 8] });

const JUMP_DOWN: Pose = with_(STAND, { ka: [12.8, 17], kb: [11.4, 17], ea: [10.6, 10], wa: [10, 12.6], eb: [13.4, 10], wb: [14, 12.6] });
const JUMP_UP: Pose = with_(shiftY(JUMP_DOWN, -1.6), { fa: [12.4, 19.6], fb: [11.6, 19.6] });

const DUMBBELL: Prop = { kind: "weight", r: 1.2 };
const PLATE: Prop = { kind: "weight", r: 1.9 };

/*
 * Emote poses (Phase 11), front view: the figure faces you, so its right
 * arm (eb/wb) is on the left of the icon.
 */
const WAVE_A: Pose = with_(FRONT, { h: [11.7, 3.6], eb: [8.8, 4.8], wb: [6.8, 1.8] });
const WAVE_B: Pose = with_(FRONT, { h: [11.8, 3.6], eb: [8.8, 4.8], wb: [9.8, 1.2] });
const NOD: Pose = with_(FRONT, { h: [12, 4.8] });
const STRETCH: Pose = with_(shiftY(FRONT, -0.4), { fa: [14, 21], fb: [10, 21], ea: [13.2, 3.4], wa: [13.4, 0.4], eb: [10.8, 3.4], wb: [10.6, 0.4] });
const STRETCH_LEAN: Pose = with_(STRETCH, { h: [12.8, 3.3], ea: [14.2, 3.4], wa: [15, 0.6], eb: [11.8, 3.2], wb: [12.4, 0.4] });
const SALUTE: Pose = with_(FRONT, { eb: [8.4, 6.6], wb: [10.6, 3.4] });
const SHRUG: Pose = with_(FRONT, { h: [12.7, 3.2], n: [12, 5.8], ea: [14.4, 9.4], wa: [17, 8.2], eb: [9.6, 9.4], wb: [7, 8.2] });
const PUMP_LOW: Pose = with_(FRONT, { eb: [9.8, 8.4], wb: [9.4, 5.8] });
const PUMP_HIGH: Pose = with_(shiftY(FRONT, -0.6), { fa: [14, 21], fb: [10, 21], ka: [13.4, 16.6], kb: [10.6, 16.6], eb: [9.4, 5.4], wb: [9.2, 1.8] });
const BOW: Pose = with_(STAND, { h: [16.2, 8.6], n: [14.6, 7.8], ea: [15.2, 11.2], wa: [15, 14.2], eb: [14.8, 11.2], wb: [14.6, 14.2] });
const FLEX_A: Pose = with_(FRONT, { ea: [16, 6.8], wa: [16.2, 3.4], eb: [8, 6.8], wb: [7.8, 3.4] });
const FLEX_B: Pose = with_(FRONT, { ea: [16.4, 6.4], wa: [15.4, 3.2], eb: [7.6, 6.4], wb: [8.6, 3.2] });
const CLAP_OPEN: Pose = with_(FRONT, { ea: [14, 9.4], wa: [16, 8.4], eb: [10, 9.4], wb: [8, 8.4] });
const CLAP_SHUT: Pose = with_(FRONT, { ea: [13.8, 9.4], wa: [12.4, 8.6], eb: [10.2, 9.4], wb: [11.6, 8.6] });
const VICTORY: Pose = with_(FRONT, { h: [12, 3.4], ea: [14.4, 4], wa: [16.6, 1.2], eb: [9.6, 4], wb: [7.4, 1.2] });
const VICTORY_JUMP: Pose = with_(shiftY(VICTORY, -1.6), { fa: [14.4, 19.8], fb: [9.6, 19.8] });
const ARISE_MID: Pose = with_(FRONT, { eb: [9.6, 8.2], wb: [8.4, 5.4] });
const ARISE_UP: Pose = with_(FRONT, { h: [12, 3.3], eb: [10.4, 3.6], wb: [9.8, 0.4] });
const COMMAND: Pose = with_(FRONT, { h: [11.6, 3.7], eb: [8.8, 6.6], wb: [5.2, 6.4] });
const COMMAND_B: Pose = with_(COMMAND, { wb: [4.8, 6.0] });

const MOTIONS: Record<string, Motion> = {
  walk: { frames: [WALK_A, WALK_B, mirror(WALK_A), mirror(WALK_B)], dur: 1.1, floor: true },
  run: { frames: [RUN_A, RUN_B, mirror(RUN_A), mirror(RUN_B)], dur: 0.62, floor: true },
  pushups: { frames: [PUSH_UP, PUSH_DOWN], dur: 1.4, floor: true },
  "knee-pushups": { frames: [KNEE_UP, KNEE_DOWN], dur: 1.4, floor: true },
  situps: { frames: [SIT_DOWN, SIT_UP], dur: 1.6, floor: true },
  squats: { frames: [STAND, SQUAT_DOWN], dur: 1.5, floor: true },
  lunges: { frames: [LUNGE_UP, LUNGE_DOWN], dur: 1.6, floor: true },
  plank: { frames: [PLANK, with_(PLANK, { p: [10.4, 17.7], ka: [6.8, 19.4] })], dur: 2.6, floor: true },
  "rope-skips": {
    frames: [JUMP_DOWN, JUMP_UP, JUMP_DOWN, JUMP_UP],
    dur: 0.9,
    floor: true,
    props: [
      {
        kind: "rope",
        apexes: [
          [
            [7, -3],
            [17, -3],
          ],
          [
            [23, 4],
            [23, 22],
          ],
          [
            [17, 25],
            [7, 25],
          ],
          [
            [1, 22],
            [1, 4],
          ],
        ],
      },
    ],
  },
  "band-rows": { frames: [ROW_DOWN, ROW_UP], dur: 1.5, floor: true },
  "band-pull-aparts": { frames: [APART_IN, APART_OUT], dur: 1.5, floor: true, props: [{ kind: "band" }] },
  "dead-hang": { frames: [HANG_DOWN, with_(HANG_DOWN, { fa: [13.6, 22.4], fb: [11.6, 22.4], ka: [13.1, 19.1], kb: [11.5, 19.1] })], dur: 2.4, props: [{ kind: "static", d: PULL_BAR }] },
  "pull-up-negatives": { frames: [HANG_UP, HANG_DOWN], dur: 2.2, props: [{ kind: "static", d: PULL_BAR }] },
  "hanging-knee-raises": { frames: [HANG_DOWN, KNEES_UP], dur: 1.6, props: [{ kind: "static", d: PULL_BAR }] },
  "goblet-squat": {
    frames: [with_(STAND, { ea: [12.8, 10.2], wa: [13.6, 8.6], eb: [12.8, 10.2], wb: [13.6, 8.6] }), with_(SQUAT_DOWN, { ea: [13.2, 13.4], wa: [14, 11.6], eb: [13.2, 13.4], wb: [14, 11.6] })],
    dur: 1.6,
    floor: true,
    props: [DUMBBELL],
  },
  "db-floor-press": { frames: [onFloor(LIE_DOWN), onFloor(LIE_UP)], dur: 1.5, floor: true, props: [DUMBBELL] },
  "db-row": { frames: [ROW_DOWN, ROW_UP], dur: 1.5, floor: true, props: [DUMBBELL] },
  "db-rdl": { frames: [HINGE_UP, HINGE_DOWN], dur: 1.8, floor: true, props: [DUMBBELL] },
  "db-curls": { frames: [CURL_DOWN, CURL_UP], dur: 1.4, floor: true, props: [DUMBBELL] },
  "ab-rollouts": { frames: [ROLL_IN, ROLL_OUT], dur: 1.8, floor: true, props: [{ kind: "wheel" }] },
  "l-sit": { frames: [LSIT, shiftY(LSIT, -0.6)], dur: 2.2, props: [{ kind: "static", d: PARALLETTES }] },
  "deep-push-ups": { frames: [feetDown(shiftY(PUSH_UP, -2)), feetDown(shiftY(PUSH_DOWN, -0.4))], dur: 1.5, floor: true, props: [{ kind: "static", d: "M16.6 19h3M17 19v2M19.2 19v2" }] },
  "kb-swings": { frames: [SWING_DOWN, SWING_UP], dur: 1.3, floor: true, props: [PLATE] },
  "kb-get-ups": { frames: [GETUP_LIE, GETUP_SIT, GETUP_STAND, GETUP_SIT], dur: 4, floor: true, props: [DUMBBELL] },
  "kb-cleans": { frames: [SWING_DOWN, CLEAN_RACK], dur: 1.4, floor: true, props: [PLATE] },
  "bench-db-press": { frames: [LIE_DOWN, LIE_UP], dur: 1.5, floor: true, props: [DUMBBELL, { kind: "static", d: BENCH }] },
  "step-ups": { frames: [STEP_LOW, STEP_HIGH], dur: 1.6, floor: true, props: [{ kind: "static", d: STEP }] },
  "bulgarian-split-squats": { frames: [SPLIT_UP, SPLIT_DOWN], dur: 1.7, floor: true, props: [{ kind: "static", d: LOW_BENCH }] },
  "ez-curls": { frames: [CURL_DOWN, CURL_UP], dur: 1.4, floor: true, props: [PLATE] },
  "skull-crushers": { frames: [LIE_UP, SKULL_DOWN], dur: 1.5, floor: true, props: [PLATE, { kind: "static", d: BENCH }] },
  "upright-rows": { frames: [UPRIGHT_LOW, UPRIGHT_HIGH], dur: 1.4, floor: true, props: [{ kind: "bar-overhead" }] },
  "back-squat": {
    frames: [with_(STAND, { ea: [10.4, 8.4], wa: [12.4, 6.4], eb: [10.4, 8.4], wb: [12.4, 6.4] }), with_(SQUAT_DOWN, { ea: [10.2, 12.8], wa: [12.2, 10.8], eb: [10.2, 12.8], wb: [12.2, 10.8] })],
    dur: 1.7,
    floor: true,
    props: [PLATE],
  },
  deadlift: { frames: [HINGE_UP, with_(HINGE_DOWN, { p: [9, 15], ka: [12.6, 17.4], kb: [12.6, 17.4] })], dur: 1.9, floor: true, props: [PLATE] },
  "overhead-press": { frames: [PRESS_RACK, PRESS_TOP], dur: 1.5, floor: true, props: [{ kind: "bar-overhead" }] },
  "bent-over-row": { frames: [ROW_DOWN, ROW_UP], dur: 1.5, floor: true, props: [PLATE] },
  "weighted-push-ups": { frames: [PUSH_UP, PUSH_DOWN], dur: 1.6, floor: true },
  "weighted-pull-ups": { frames: [HANG_DOWN, HANG_UP], dur: 1.8, props: [{ kind: "static", d: PULL_BAR }] },

  // Emotes: each icon acts out its emote (Phase 11). Loops start on the key pose so a glance reads it.
  "emote-wave": { frames: [WAVE_A, WAVE_B], dur: 0.9, floor: true },
  "emote-nod": { frames: [NOD, FRONT, NOD, FRONT, FRONT], dur: 2, floor: true },
  "emote-stretch": { frames: [STRETCH, STRETCH_LEAN, STRETCH, FRONT], dur: 3, floor: true },
  "emote-salute": { frames: [SALUTE, SALUTE, SALUTE, FRONT], dur: 2.6, floor: true },
  "emote-shrug": { frames: [SHRUG, SHRUG, FRONT], dur: 1.8, floor: true },
  "emote-fist-pump": { frames: [PUMP_LOW, PUMP_HIGH], dur: 0.7, floor: true },
  "emote-bow": { frames: [BOW, BOW, STAND, STAND], dur: 2.6, floor: true },
  "emote-flex": { frames: [FLEX_A, FLEX_B], dur: 0.9, floor: true },
  "emote-clap": { frames: [CLAP_OPEN, CLAP_SHUT], dur: 0.45, floor: true },
  "emote-victory": { frames: [VICTORY, VICTORY_JUMP], dur: 0.8, floor: true },
  "emote-arise": { frames: [ARISE_UP, ARISE_UP, ARISE_UP, FRONT, ARISE_MID], dur: 3, floor: true },
  "emote-monarch-command": { frames: [COMMAND, COMMAND_B, COMMAND, COMMAND_B, FRONT], dur: 3.2, floor: true },
};

/** Which motion a quest task shows. */
export function motionFor(task: { id: string; label: string; exerciseId?: string | null }): string {
  if (task.exerciseId && MOTIONS[task.exerciseId]) return task.exerciseId;
  if (task.id === "cardio") return /jog|run/i.test(task.label) ? "run" : "walk";
  if (task.id === "pushups") return /knee/i.test(task.label) ? "knee-pushups" : "pushups";
  return MOTIONS[task.id] ? task.id : "walk";
}

const pt = ([x, y]: Pt) => `${x} ${y}`;
const SPLINE = "0.45 0 0.55 1";

/** One SMIL tween across the frames, looping back to the first. */
function Tween({ attr, values, dur }: { attr: string; values: string[]; dur: number }) {
  const loop = [...values, values[0]];
  return (
    <animate
      attributeName={attr}
      values={loop.join(";")}
      dur={`${dur}s`}
      repeatCount="indefinite"
      calcMode="spline"
      keyTimes={loop.map((_, i) => (i / (loop.length - 1)).toFixed(3)).join(";")}
      keySplines={Array(loop.length - 1).fill(SPLINE).join(";")}
    />
  );
}

const LIMBS: (keyof Pose)[][] = [
  ["n", "p"],
  ["p", "ka", "fa"],
  ["p", "kb", "fb"],
  ["n", "ea", "wa"],
  ["n", "eb", "wb"],
];

export function ExerciseIcon({ motion, className = "size-6" }: { motion: string; className?: string }) {
  const m = MOTIONS[motion] ?? MOTIONS.walk;
  const f0 = m.frames[0];
  const line = (joints: (keyof Pose)[]) => (f: Pose) => joints.map((j) => pt(f[j])).join(" ");

  return (
    <svg
      viewBox="0 0 24 24"
      className={`exercise-icon ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {m.floor && <path d="M1 21.6h22" strokeWidth={0.8} opacity={0.45} />}
      {m.props?.map((prop, i) => {
        if (prop.kind === "static") return <path key={i} d={prop.d} strokeWidth={1.2} opacity={0.75} />;
        if (prop.kind === "weight" || prop.kind === "wheel") {
          const r = prop.kind === "wheel" ? 1.6 : prop.r;
          return (
            <circle key={i} cx={f0.wa[0]} cy={f0.wa[1]} r={r} fill={prop.kind === "weight" ? "currentColor" : "none"} strokeWidth={1.2}>
              <Tween attr="cx" values={m.frames.map((f) => String(f.wa[0]))} dur={m.dur} />
              <Tween attr="cy" values={m.frames.map((f) => String(f.wa[1] + (prop.kind === "wheel" ? 0.8 : 0)))} dur={m.dur} />
            </circle>
          );
        }
        if (prop.kind === "band" || prop.kind === "bar-overhead") {
          const d = (f: Pose) =>
            prop.kind === "band" ? `M${pt(f.wa)}L${pt(f.wb)}` : `M${f.wb[0] - 2.4} ${f.wb[1]}L${f.wa[0] + 2.4} ${f.wa[1]}`;
          return (
            <path key={i} d={d(f0)} strokeWidth={prop.kind === "band" ? 1 : 1.4} opacity={prop.kind === "band" ? 0.7 : 1}>
              <Tween attr="d" values={m.frames.map(d)} dur={m.dur} />
            </path>
          );
        }
        // Jump rope: from the hands round an apex that circles the figure.
        const d = (f: Pose, [c1, c2]: [Pt, Pt]) => `M${pt(f.wb)}C${pt(c1)} ${pt(c2)} ${pt(f.wa)}`;
        return (
          <path key={i} d={d(f0, prop.apexes[0])} strokeWidth={0.9} opacity={0.8}>
            <Tween attr="d" values={m.frames.map((f, j) => d(f, prop.apexes[j % prop.apexes.length]))} dur={m.dur} />
          </path>
        );
      })}
      {LIMBS.map((joints) => (
        <polyline key={joints.join("")} points={line(joints)(f0)}>
          <Tween attr="points" values={m.frames.map(line(joints))} dur={m.dur} />
        </polyline>
      ))}
      <circle cx={f0.h[0]} cy={f0.h[1]} r={1.9} fill="currentColor" stroke="none">
        <Tween attr="cx" values={m.frames.map((f) => String(f.h[0]))} dur={m.dur} />
        <Tween attr="cy" values={m.frames.map((f) => String(f.h[1]))} dur={m.dur} />
      </circle>
    </svg>
  );
}

export const EXERCISE_MOTIONS = Object.keys(MOTIONS).filter((m) => !m.startsWith("emote-"));

/** An emote's icon, acting out the emote. */
export function EmoteIcon({ emote, className = "size-6" }: { emote: string; className?: string }) {
  return <ExerciseIcon motion={MOTIONS[`emote-${emote}`] ? `emote-${emote}` : "emote-wave"} className={className} />;
}
