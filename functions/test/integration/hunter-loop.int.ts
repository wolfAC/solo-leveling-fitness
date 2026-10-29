import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import type { HunterDoc, QuestDoc } from "../../src/hunters/model.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { resetHunter, runDailyReset } from "../../src/hunters/reset.js";
import { allocateStats } from "../../src/hunters/stats.js";
import { adminDb, hunterRef, questRef } from "../../src/lib/admin.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
const DAY = 86_400_000;
// 08:30 in Kolkata on Mon 2 Nov 2026.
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
  ownedEquipment: ["resistance-bands"],
};

let db: Firestore;
let n = 0;
const newUid = () => `hunter-${Date.now()}-${n++}`;

async function hunter(uid: string): Promise<HunterDoc> {
  return (await hunterRef(db, uid).get()).data() as HunterDoc;
}

async function quest(uid: string): Promise<QuestDoc> {
  const h = await hunter(uid);
  return (await questRef(db, uid, h.currentQuestDate).get()).data() as QuestDoc;
}

/** Completes every task; returns the last result with the day's total XP. */
async function finishToday(uid: string, now: number) {
  const q = await quest(uid);
  let xpGained = 0;
  let levelsGained = 0;
  let last;
  for (const task of q.tasks) {
    last = await submitQuestProgress(db, uid, { date: q.date, taskId: task.id, amount: task.target }, now);
    xpGained += last.xpGained;
    levelsGained += last.levelsGained;
  }
  return { ...last!, xpGained, levelsGained };
}

describe("hunter loop (emulator)", function () {
  this.timeout(30_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("awakens a hunter with server-side BMI, plan and first quest", async () => {
    const uid = newUid();
    const result = await completeAwakening(db, uid, awakening, START);
    expect(result).to.deep.equal({ bmi: 21.5, bmiBand: "normal", lowImpact: false, phase: 1 });

    const h = await hunter(uid);
    expect(h.awakeningStartedOn).to.equal("2026-11-02");
    expect(new Date(h.nextResetAt).toISOString()).to.equal("2026-11-02T18:30:00.000Z");
    const q = await quest(uid);
    expect(q.awakeningDay).to.equal(1);
    expect(q.tasks.find((t) => t.id === "cardio")!.target).to.equal(0.6);
  });

  it("refuses a second awakening and bad input", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await expectError(completeAwakening(db, uid, awakening, START), "already-exists");
    await expectError(completeAwakening(db, newUid(), { ...awakening, heightCm: 20 }, START), "invalid-argument");
    await expectError(completeAwakening(db, newUid(), { ...awakening, isAdmin: true }, START), "invalid-argument");
    await expectError(completeAwakening(db, newUid(), { ...awakening, timezone: "Mars/Olympus" }, START), "invalid-argument");
  });

  it("switches on low-impact mode when any safety answer is yes", async () => {
    const uid = newUid();
    const result = await completeAwakening(db, uid, { ...awakening, safety: { ...awakening.safety, jointInjury: true } }, START);
    expect(result.lowImpact).to.equal(true);
    expect((await hunter(uid)).program.slowStart).to.equal(true);
  });

  it("plays 8 days: 60% targets and fast levels in Awakening Week, full targets from day 8", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);

    for (let day = 1; day <= 7; day++) {
      const now = START + (day - 1) * DAY;
      const q = await quest(uid);
      expect(q.awakeningDay, `day ${day}`).to.equal(day);
      const result = await finishToday(uid, now);
      expect(result.questCompleted).to.equal(true);
      await resetHunter(db, uid, now + DAY);
    }

    const afterWeek = await hunter(uid);
    expect(afterWeek.level).to.be.within(6, 8);
    expect(afterWeek.streak).to.equal(7);
    expect(afterWeek.trainedDaysInPhase).to.equal(7);
    expect(afterWeek.firstTime).to.deep.equal({ firstQuest: true, first1km: false, streak3: true });
    expect(afterWeek.freePoints).to.equal((afterWeek.level - 1) * 3);

    expect(afterWeek.nextLevelXp).to.equal(Math.round(100 * afterWeek.level ** 1.6));

    const day8 = await quest(uid);
    expect(day8.date).to.equal("2026-11-09");
    expect(day8.awakeningDay).to.equal(null);
    // Full target, ramped by 7 trained days: 1 + (2 - 1) * 7/20 = 1.35 → 1.4 km.
    expect(day8.tasks.find((t) => t.id === "cardio")!.target).to.equal(1.4);
    expect(day8.tasks.find((t) => t.id === "pushups")!.target).to.equal(12);

    // Day-8 XP uses no multiplier and the steeper curve.
    const before = await hunter(uid);
    const result = await finishToday(uid, START + 7 * DAY);
    expect(result.xpGained).to.equal(20 + 3 * 10 + 20 + 100); // tasks + quest bonus (manual = half) + first 1 km
    expect(result.levelsGained).to.equal(0);
    expect((await hunter(uid)).level).to.equal(before.level);
  });

  it("fails a missed day, breaks the streak and steps targets back after two misses", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await finishToday(uid, START);
    await resetHunter(db, uid, START + DAY);

    await resetHunter(db, uid, START + 2 * DAY); // day 2 missed
    let h = await hunter(uid);
    expect(h.streak).to.equal(0);
    expect(h.missedStreak).to.equal(1);
    expect((await questRef(db, uid, "2026-11-03").get()).data()!.status).to.equal("failed");

    await resetHunter(db, uid, START + 3 * DAY); // day 3 missed
    h = await hunter(uid);
    expect(h.missedStreak).to.equal(2);
    const q = await quest(uid);
    // 60% Awakening target × 0.9 step-back on 1.05 km (1 trained day).
    expect(q.tasks.find((t) => t.id === "cardio")!.target).to.equal(0.6);

    await finishToday(uid, START + 3 * DAY);
    expect((await hunter(uid)).missedStreak).to.equal(0);
  });

  it("counts whole skipped days when the reset runs late, and is safe to run twice", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await resetHunter(db, uid, START + 3 * DAY);
    await resetHunter(db, uid, START + 3 * DAY);
    const h = await hunter(uid);
    expect(h.currentQuestDate).to.equal("2026-11-05");
    expect(h.missedStreak).to.equal(3);
  });

  it("only updates today's open quest and caps stored progress at 2× target", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await expectError(submitQuestProgress(db, uid, { date: "2026-11-01", taskId: "cardio", amount: 1 }, START), "failed-precondition");
    await expectError(submitQuestProgress(db, uid, { date: "2026-11-02", taskId: "flying", amount: 1 }, START), "not-found");
    await expectError(submitQuestProgress(db, uid, { date: "2026-11-02", taskId: "cardio", amount: 31 }, START), "invalid-argument");

    await submitQuestProgress(db, uid, { date: "2026-11-02", taskId: "squats", amount: 300 }, START);
    const squats = (await quest(uid)).tasks.find((t) => t.id === "squats")!;
    expect(squats.done).to.equal(squats.target * 2);
  });

  it("awards a task's XP only once", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    const first = await submitQuestProgress(db, uid, { date: "2026-11-02", taskId: "situps", amount: 50 }, START);
    const again = await submitQuestProgress(db, uid, { date: "2026-11-02", taskId: "situps", amount: 5 }, START);
    expect(first.xpGained).to.equal(30);
    expect(again.xpGained).to.equal(0);
  });

  it("spends ability points and refuses to overspend", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await finishToday(uid, START);
    const h = await hunter(uid);
    expect(h.freePoints).to.be.greaterThan(0);
    const stats = await allocateStats(db, uid, { stat: "agility", points: 1 });
    expect(stats.agility).to.equal(h.stats.agility + 1);
    await expectError(allocateStats(db, uid, { stat: "agility", points: 99 }), "failed-precondition");
    await expectError(allocateStats(db, uid, { stat: "luck", points: 1 }), "invalid-argument");
  });

  it("runDailyReset only touches hunters whose midnight has passed", async () => {
    const kolkata = newUid();
    const losAngeles = newUid();
    // At START it is 08:30 on 2 Nov in Kolkata but 19:00 on 1 Nov in Los Angeles.
    await completeAwakening(db, kolkata, awakening, START);
    await completeAwakening(db, losAngeles, { ...awakening, timezone: "America/Los_Angeles" }, START);
    expect((await hunter(losAngeles)).currentQuestDate).to.equal("2026-11-01");

    // 10:00 UTC on 2 Nov: LA has passed midnight (08:00 UTC), Kolkata's is at 18:30 UTC.
    await runDailyReset(db, Date.UTC(2026, 10, 2, 10, 0));
    expect((await hunter(kolkata)).currentQuestDate).to.equal("2026-11-02");
    expect((await quest(kolkata)).status).to.equal("active");
    expect((await hunter(losAngeles)).currentQuestDate).to.equal("2026-11-02");
  });
});

async function expectError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expect((error as { code?: string }).code).to.equal(code);
    return;
  }
  expect.fail(`expected ${code}`);
}
