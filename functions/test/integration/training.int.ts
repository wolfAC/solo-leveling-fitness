import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { logWeighIn, updateOwnedEquipment } from "../../src/hunters/body.js";
import type { HunterDoc, QuestDoc, QuestTaskState } from "../../src/hunters/model.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { resetHunter } from "../../src/hunters/reset.js";
import { adminDb, hunterRef, questRef, weighInRef } from "../../src/lib/admin.js";
import { xpToNext } from "../../src/program/leveling.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
const DAY = 86_400_000;
// 08:30 in Kolkata on Mon 2 Nov 2026.
const START = Date.UTC(2026, 10, 2, 3, 0);
const DUMBBELL_EXERCISES = ["goblet-squat", "db-floor-press", "db-row", "db-rdl", "db-curls"];

const awakening: AwakeningInput = {
  displayName: "Jinwoo",
  timezone: "Asia/Kolkata",
  heightCm: 178,
  weightKg: 70,
  age: 24,
  sex: "male",
  activity: "light",
  safety: { heart: false, chestPain: false, dizziness: false, jointInjury: false, pregnant: false },
  baseline: { pushups: 20, walked1k: true },
  ownedEquipment: ["dumbbells"],
};

let db: Firestore;
let n = 0;
const newUid = () => `training-${Date.now()}-${n++}`;
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
async function quest(uid: string): Promise<QuestDoc> {
  const h = await hunter(uid);
  return (await questRef(db, uid, h.currentQuestDate).get()).data() as QuestDoc;
}
async function expectError(p: Promise<unknown>, text: string) {
  let error: unknown;
  try {
    await p;
  } catch (e) {
    error = e;
  }
  expect(String(error)).to.contain(text);
}
/** A Lv 12 hunter past Awakening Week, with today's quest rebuilt for that level. */
async function lv12(uid: string, owned: string[]) {
  await completeAwakening(db, uid, { ...awakening, ownedEquipment: owned }, START);
  await hunterRef(db, uid).update({ level: 12, awakeningStartedOn: "2026-10-01", nextResetAt: START });
  await resetHunter(db, uid, START);
}
const dumbbellTask = (q: QuestDoc) => q.tasks.find((t) => t.exerciseId && DUMBBELL_EXERCISES.includes(t.exerciseId));

describe("training depth (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("swaps dumbbell work in across 30 simulated days at Lv 12, and loads progress", async () => {
    const uid = newUid();
    await lv12(uid, ["dumbbells"]);
    const seen = new Set<string>();
    const sessions = new Map<string, { count: number; startKg: number; stepKg: number }>();
    let now = START;

    for (let day = 0; day < 30; day++) {
      const q = await quest(uid);
      const task = dumbbellTask(q) as QuestTaskState;
      expect(task, `day ${day}`).to.not.equal(undefined);
      expect(task.load).to.not.equal(null);
      seen.add(task.exerciseId!);
      for (let set = 0; set < task.sets!; set++) {
        await submitQuestProgress(db, uid, { date: q.date, taskId: task.id, amount: task.perSet!, kg: task.load!.kg }, now);
      }
      for (const t of q.tasks.filter((t) => t.load)) {
        const s = sessions.get(t.exerciseId!) ?? { count: 0, startKg: t.load!.kg, stepKg: t.load!.stepKg };
        sessions.set(t.exerciseId!, { ...s, count: s.count + 1 });
      }
      // Clear the rest of the day so no penalty interrupts the run.
      for (const other of q.tasks.filter((t) => t !== task)) {
        await submitQuestProgress(
          db,
          uid,
          { date: q.date, taskId: other.id, amount: other.target, ...(other.load ? { kg: other.load.kg } : {}) },
          now,
        );
      }
      now += DAY;
      await resetHunter(db, uid, now);
    }

    expect([...seen].sort()).to.deep.equal([...DUMBBELL_EXERCISES].sort());
    // Every session was at target: one step up per two sessions of an exercise.
    const loads = (await hunter(uid)).loads!;
    expect(sessions.get("goblet-squat")!.startKg).to.equal(8);
    for (const [id, s] of sessions) {
      expect(loads[id].kg, id).to.equal(s.startKg + Math.floor(s.count / 2) * s.stepKg);
    }
  });

  it("uses bodyweight stand-ins until the dumbbells are owned, then the real thing", async () => {
    const uid = newUid();
    await lv12(uid, []);
    const without = dumbbellTask(await quest(uid))!;
    expect(without.standInFor).to.equal(without.exerciseId);
    expect(without.load).to.equal(null);

    await updateOwnedEquipment(db, uid, { owned: ["dumbbells"] });
    await resetHunter(db, uid, START + DAY);
    const withDb = dumbbellTask(await quest(uid))!;
    expect(withDb.standInFor).to.equal(null);
    expect(withDb.load!.kg).to.be.greaterThan(0);
  });

  it("deloads after two unfinished sessions", async () => {
    const uid = newUid();
    await lv12(uid, ["dumbbells"]);
    await hunterRef(db, uid).update({
      loads: Object.fromEntries(DUMBBELL_EXERCISES.map((id) => [id, { kg: 20, successStreak: 0, failStreak: 1 }])),
    });
    await resetHunter(db, uid, START + DAY); // rebuild with the 20 kg loads
    const q = await quest(uid);
    const task = dumbbellTask(q)!;
    expect(task.load!.kg).to.equal(20);
    await resetHunter(db, uid, START + 2 * DAY); // left unfinished: second failure
    expect((await hunter(uid)).loads![task.exerciseId!].kg).to.equal(20 - task.load!.stepKg);
  });

  it("requires a weight on loaded sets, refuses impossible ones and flags repeated big jumps", async () => {
    const uid = newUid();
    await lv12(uid, ["dumbbells"]);
    const q = await quest(uid);
    const task = dumbbellTask(q)!;
    const set = (kg?: number) =>
      submitQuestProgress(db, uid, { date: q.date, taskId: task.id, amount: 1, ...(kg ? { kg } : {}) }, START);

    await expectError(set(), "Enter the weight");
    await expectError(set(200), "beyond what the System can accept");
    const jump = task.load!.kg + 3 * task.load!.stepKg;
    await set(jump);
    await set(jump);
    expect((await hunter(uid)).flagged).to.equal(false);
    await set(jump);
    expect((await hunter(uid)).flagged).to.equal(true);
  });

  it("announces equipment unlocked by a level-up", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    expect(Object.keys((await hunter(uid)).unlockedEquipment!)).to.deep.equal(["bodyweight"]);
    await hunterRef(db, uid).update({ level: 4, xp: xpToNext(4, true) - 1 });
    const q = await quest(uid);
    const r = await submitQuestProgress(db, uid, { date: q.date, taskId: "squats", amount: 300 }, START);
    expect(r.level).to.equal(5);
    expect(r.unlocked).to.deep.equal([{ id: "resistance-bands", label: "Resistance bands", rarity: "common" }]);
    expect((await hunter(uid)).unlockedEquipment).to.have.property("resistance-bands");
  });

  it("records weigh-ins for the BMI history and refuses typos", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    expect((await weighInRef(db, uid, "2026-11-02").get()).data()).to.include({ weightKg: 70, bmi: 22.1 });
    await hunterRef(db, uid).update({ currentQuestDate: "2026-11-16" });
    const r = await logWeighIn(db, uid, { weightKg: 68 }, START);
    expect(r).to.deep.include({ weightKg: 68, bmi: 21.5, bmiBand: "normal" });
    expect(r.previous.weightKg).to.equal(70);
    const h = await hunter(uid);
    expect(h.profile.weightKg).to.equal(68);
    expect((await weighInRef(db, uid, h.currentQuestDate).get()).data()).to.include({ weightKg: 68 });
    await expectError(logWeighIn(db, uid, { weightKg: 95 }, START), "more than 15 kg");
  });
});
