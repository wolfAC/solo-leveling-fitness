import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { submitCardio } from "../../src/hunters/cardio.js";
import type { HunterDoc, QuestDoc } from "../../src/hunters/model.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { submitTrial } from "../../src/hunters/trial.js";
import { adminDb, hunterRef, questRef } from "../../src/lib/admin.js";
import { drive, track, walk1k } from "../fixtures/tracks.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
// 08:30 in Kolkata on Mon 2 Nov 2026, after the fixture tracks were recorded.
const START = Date.UTC(2026, 10, 2, 3, 0);

const awakening: AwakeningInput = {
  displayName: "Jinwoo",
  timezone: "Asia/Kolkata",
  heightCm: 178,
  weightKg: 68,
  age: 24,
  sex: "male",
  activity: "light",
  safety: { heart: false, chestPain: false, dizziness: false, jointInjury: false, pregnant: false },
  baseline: { pushups: 20, walked1k: true },
  ownedEquipment: [],
};

let db: Firestore;
let n = 0;
const newUid = () => `verified-${Date.now()}-${n++}`;
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
async function quest(uid: string): Promise<QuestDoc> {
  const h = await hunter(uid);
  return (await questRef(db, uid, h.currentQuestDate).get()).data() as QuestDoc;
}
/** Human-looking rep times, about 1.8 s apart. */
const repTimes = (count: number) => Array.from({ length: count }, (_, i) => i * 1800 + (i % 3) * 170);

describe("verified activity (emulator)", function () {
  this.timeout(30_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("gives camera reps full XP and manual reps half", async () => {
    const camera = newUid();
    const manual = newUid();
    await completeAwakening(db, camera, awakening, START);
    await completeAwakening(db, manual, awakening, START);
    const q = await quest(camera);
    const pushups = q.tasks.find((t) => t.id === "pushups")!;

    const verified = await submitQuestProgress(
      db,
      camera,
      { date: q.date, taskId: "pushups", amount: pushups.target, verification: "camera", repTimes: repTimes(pushups.target) },
      START,
    );
    const typed = await submitQuestProgress(db, manual, { date: q.date, taskId: "pushups", amount: pushups.target }, START);

    expect(verified.verification).to.equal("camera");
    expect(typed.verification).to.equal("manual");
    expect(verified.xpGained).to.equal(typed.xpGained * 2);
    expect((await quest(camera)).tasks.find((t) => t.id === "pushups")!.verifiedDone).to.equal(pushups.target);
  });

  it("refuses scripted rep timing and counts only full-speed reps", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    const { date } = await quest(uid);

    const even = Array.from({ length: 10 }, (_, i) => i * 1500);
    let error: unknown;
    try {
      await submitQuestProgress(db, uid, { date, taskId: "squats", amount: 10, verification: "camera", repTimes: even }, START);
    } catch (e) {
      error = e;
    }
    expect(String(error)).to.contain("could not be verified");

    const r = await submitQuestProgress(
      db,
      uid,
      { date, taskId: "squats", amount: 4, verification: "camera", repTimes: [0, 200, 2000, 4100] },
      START,
    );
    expect(r.counted).to.equal(3);
  });

  it("counts a GPS walk from the shell as verified distance and keeps its route", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    const { date } = await quest(uid);

    const r = await submitCardio(
      db,
      uid,
      { date, taskId: "cardio", source: "shell", points: walk1k(), steps: 1350, mockedCount: 0 },
      START,
    );
    expect(r.distanceKm).to.be.within(0.95, 1.1);
    expect(r.taskCompleted).to.equal(true);
    expect(r.verification).to.equal("gps");
    const cardio = (await quest(uid)).tasks.find((t) => t.id === "cardio")!;
    expect(cardio.runs).to.have.length(1);
    expect(cardio.runs![0].route).to.be.a("string");
  });

  it("counts browser GPS as manual, and rejects a drive", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    const { date } = await quest(uid);

    const r = await submitCardio(db, uid, { date, taskId: "cardio", source: "browser", points: walk1k(), steps: null, mockedCount: 0 }, START);
    expect(r.verification).to.equal("manual");

    let error: unknown;
    try {
      await submitCardio(db, uid, { date, taskId: "cardio", source: "shell", points: drive(), steps: null, mockedCount: 0 }, START);
    } catch (e) {
      error = e;
    }
    expect(String(error)).to.contain("faster than 20 km/h");
  });

  it("opens the trial at the right level and days, and moves to the next phase on a pass", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    const twoKm = track([{ speed: 1.6, seconds: 1320 }]); // ~2.1 km in 22 minutes
    const attempt = () => submitTrial(db, uid, { source: "shell", points: twoKm, steps: 2600, mockedCount: 0 }, START);

    let error: unknown;
    try {
      await attempt();
    } catch (e) {
      error = e;
    }
    expect(String(error)).to.contain("level is too low");

    await hunterRef(db, uid).update({ level: 6, trainedDaysInPhase: 10 });
    const result = await attempt();
    expect(result).to.include({ passed: true, phase: 2 });
    const h = await hunter(uid);
    expect(h.program.phase).to.equal(2);
    expect(h.trainedDaysInPhase).to.equal(0);

    error = undefined;
    await hunterRef(db, uid).update({ level: 11, trainedDaysInPhase: 10 });
    try {
      await attempt();
    } catch (e) {
      error = e;
    }
    expect(String(error)).to.contain("One attempt per day");
  });

  it("records a failed trial without moving phase", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await hunterRef(db, uid).update({ level: 6, trainedDaysInPhase: 10 });
    const slow = track([{ speed: 1.3, seconds: 1800 }]); // ~2.3 km in 30 minutes
    const r = await submitTrial(db, uid, { source: "shell", points: slow, steps: 3000, mockedCount: 0 }, START);
    expect(r).to.include({ passed: false, reason: "time", phase: 1 });
    expect((await hunter(uid)).program.phase).to.equal(1);
  });
});
