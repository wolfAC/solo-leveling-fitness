import { expect } from "chai";

import { angle, createCounter, type Exercise, type Landmark } from "../src/lib/pose/counters";

// Replays of generated pose landmarks through the rep counters (§8: "rep
// counter tests that replay pose-landmark JSON"). Real recorded clips can be
// dropped into test/fixtures/ and replayed the same way.

const I = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 };

/** The point `len` from `b` such that the angle a–b–c is `deg`. */
function place(a: Landmark, b: Landmark, deg: number, len: number): Landmark {
  const base = Math.atan2(a.y - b.y, a.x - b.x);
  const r = base + (deg * Math.PI) / 180;
  return { x: b.x + Math.cos(r) * len, y: b.y + Math.sin(r) * len, visibility: 1 };
}

function frame(points: Partial<Record<keyof typeof I, Landmark>>): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }));
  for (const [name, p] of Object.entries(points)) lm[I[name as keyof typeof I]] = { visibility: 1, ...p };
  return lm;
}

function pushup(elbow: number, bodyStraight = true, onKnees = false): Landmark[] {
  const shoulder = { x: 0.4, y: 0.5 };
  const el = { x: 0.4, y: 0.62 };
  const hip = { x: 0.62, y: bodyStraight ? 0.5 : 0.36 };
  const knee = { x: 0.8, y: 0.5 };
  // On the knees, the shins fold up behind; the body line stops at the knee.
  const ankle = onKnees ? { x: 0.88, y: 0.38 } : { x: 0.95, y: 0.5 };
  return frame({ shoulder, elbow: el, wrist: place(shoulder, el, elbow, 0.12), hip, knee, ankle });
}

function squat(knee: number): Landmark[] {
  const ankle = { x: 0.5, y: 0.85 };
  const k = { x: 0.5, y: 0.65 };
  return frame({ ankle, knee: k, hip: place(ankle, k, knee, 0.18) });
}

function situp(hipAngle: number): Landmark[] {
  const knee = { x: 0.65, y: 0.6 };
  const hip = { x: 0.45, y: 0.72 };
  return frame({ knee, hip, shoulder: place(knee, hip, hipAngle, 0.2) });
}

/** Feeds angles one frame per 100 ms; returns reps and every form cue. */
function replay(exercise: Exercise, frames: Landmark[][]) {
  const counter = createCounter(exercise);
  const cues: string[] = [];
  frames.forEach((f, i) => {
    const u = counter.update(f, i * 100);
    if (u.form) cues.push(u.form);
  });
  return { reps: counter.reps.length, cues };
}

const sweep = (from: number, to: number, steps = 8) =>
  Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
const rep = (top: number, bottom: number) => [...sweep(top, bottom), ...sweep(bottom, top)];

describe("pose geometry", () => {
  it("measures joint angles", () => {
    const b = { x: 0, y: 0 };
    expect(angle({ x: 1, y: 0 }, b, { x: 0, y: 1 })).to.be.closeTo(90, 1e-9);
    expect(angle({ x: 1, y: 0 }, b, { x: -1, y: 0 })).to.be.closeTo(180, 1e-9);
    expect(angle({ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.3 }, place({ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.3 }, 70, 0.1))).to.be.closeTo(70, 1e-6);
  });
});

describe("push-up counter", () => {
  it("counts full push-ups", () => {
    const angles = [...rep(170, 80), ...rep(170, 75), ...rep(170, 85)];
    expect(replay("pushups", angles.map((a) => pushup(a))).reps).to.equal(3);
  });

  it("counts knee push-ups, judging the body line to the knees", () => {
    expect(replay("pushups", [...rep(170, 80), ...rep(170, 80)].map((a) => pushup(a, true, true))).reps).to.equal(2);
  });

  it("does not count half reps and says why", () => {
    const r = replay("pushups", rep(170, 115).map((a) => pushup(a)));
    expect(r.reps).to.equal(0);
    expect(r.cues).to.include("Go lower: elbows to 90°.");
  });

  it("does not count a rep with sagging hips", () => {
    const r = replay("pushups", rep(170, 80).map((a) => pushup(a, false)));
    expect(r.reps).to.equal(0);
    expect(r.cues).to.include("Keep your body straight.");
  });

  it("ignores frames where the body is out of view", () => {
    const hidden = Array.from({ length: 20 }, () => frame({}));
    expect(replay("pushups", hidden).reps).to.equal(0);
  });
});

describe("squat counter", () => {
  it("counts squats that reach depth", () => {
    expect(replay("squats", [...rep(175, 80), ...rep(175, 85)].map(squat)).reps).to.equal(2);
  });

  it("does not count shallow squats", () => {
    const r = replay("squats", rep(175, 125).map(squat));
    expect(r.reps).to.equal(0);
    expect(r.cues).to.include("Go lower: hips below your knees.");
  });
});

describe("sit-up counter", () => {
  it("counts sit-ups from lying back to curled up", () => {
    // Start lying back (~150°), curl to ~55°, lie back again.
    const angles = [...rep(150, 55), ...rep(150, 60)];
    expect(replay("situps", angles.map(situp)).reps).to.equal(2);
  });

  it("does not count a crunch that stops halfway", () => {
    const r = replay("situps", rep(150, 90).map(situp));
    expect(r.reps).to.equal(0);
    expect(r.cues).to.include("Sit all the way up.");
  });
});
