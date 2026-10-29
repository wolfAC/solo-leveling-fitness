import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import type { HunterDoc, PenaltyState, QuestDoc } from "../../src/hunters/model.js";
import { submitFeedback, trackGearClick } from "../../src/hunters/feedback.js";
import { enterPenaltyZone, expirePenalties, submitPenaltyProgress } from "../../src/hunters/penalty.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { buildQuest } from "../../src/hunters/quests.js";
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

async function survivePenaltyZone(uid: string, now: number) {
  const penalty = await enterPenaltyZone(db, uid, now);
  return submitPenaltyProgress(db, uid, { amount: penalty.task.target }, now + 60_000);
}

/** Completes every task; returns the last result with the day's total XP. */
async function finishToday(uid: string, now: number) {
  const q = await quest(uid);
  let xpGained = 0;
  let levelsGained = 0;
  let last;
  for (const task of q.tasks) {
    last = await submitQuestProgress(
      db,
      uid,
      { date: q.date, taskId: task.id, amount: task.target, ...(task.load ? { kg: task.load.kg } : {}) },
      now,
    );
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
    // Tasks (cardio + 3 core + 2 equipment, manual = half) + quest bonus + first 1 km.
    expect(day8.tasks.filter((t) => t.id.startsWith("x-"))).to.have.length(2);
    expect(result.xpGained).to.equal(20 + 5 * 10 + 20 + 100);
    expect(result.levelsGained).to.equal(0);
    expect((await hunter(uid)).level).to.equal(before.level);
  });

  it("fails a missed day, breaks the streak and steps targets back after two misses", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await finishToday(uid, START);
    await resetHunter(db, uid, START + DAY);

    await resetHunter(db, uid, START + 2 * DAY); // day 2 missed: forgiven in Awakening Week
    let h = await hunter(uid);
    expect(h.streak).to.equal(0);
    expect(h.missedStreak).to.equal(1);
    expect(h.awakeningMissForgiven).to.equal(true);
    expect(h.penalty).to.equal(null);
    expect((await questRef(db, uid, "2026-11-03").get()).data()!.status).to.equal("failed");

    await resetHunter(db, uid, START + 3 * DAY); // day 3 missed: Penalty Zone
    h = await hunter(uid);
    expect(h.missedStreak).to.equal(2);
    expect(h.penalty).to.include({ status: "pending", issuedFor: "2026-11-04" });
    const q = await quest(uid);
    // 60% Awakening target × 0.9 step-back on 1.05 km (1 trained day).
    expect(q.tasks.find((t) => t.id === "cardio")!.target).to.equal(0.6);

    await survivePenaltyZone(uid, START + 3 * DAY);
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

describe("Penalty Zone and Status Check (emulator)", function () {
  this.timeout(30_000);

  before(() => {
    db = adminDb();
  });

  /** Awakens, clears day 1, then misses days 2 (forgiven) and 3 (penalty). */
  async function penalisedHunter() {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await finishToday(uid, START);
    await resetHunter(db, uid, START + DAY);
    await resetHunter(db, uid, START + 2 * DAY);
    await resetHunter(db, uid, START + 3 * DAY);
    return uid;
  }

  async function checkStatus(uid: string, answers: { chipId: string; severity: "mild" | "moderate" | "sharp" }[], now: number) {
    const h = await hunter(uid);
    return submitFeedback(db, uid, { date: h.currentQuestDate, answers }, now);
  }

  it("blocks XP and stat points until the penalty is survived", async () => {
    const uid = await penalisedHunter();
    const now = START + 3 * DAY;
    const date = (await hunter(uid)).currentQuestDate;
    await expectError(submitQuestProgress(db, uid, { date, taskId: "squats", amount: 5 }, now), "failed-precondition");
    await expectError(allocateStats(db, uid, { stat: "strength", points: 1 }), "failed-precondition");
    await expectError(submitPenaltyProgress(db, uid, { amount: 5 }, now), "failed-precondition");
  });

  it("starts the 4-hour clock on entry, once, and clears on completion", async () => {
    const uid = await penalisedHunter();
    const enteredAt = START + 3 * DAY + 5 * 3_600_000;
    const first = await enterPenaltyZone(db, uid, enteredAt);
    const again = await enterPenaltyZone(db, uid, enteredAt + 60_000);
    expect(first.endsAt).to.equal(enteredAt + 4 * 3_600_000);
    expect(again.endsAt).to.equal(first.endsAt);
    expect((await hunter(uid)).penaltyEndsAt).to.equal(first.endsAt);

    const target = first.task.target;
    expect(await submitPenaltyProgress(db, uid, { amount: 10 }, enteredAt + 1000)).to.deep.equal({ outcome: "progress", done: 10, target });
    // Cleared in seconds: also the "Swift Survivor" hidden quest (under half the time).
    expect(await submitPenaltyProgress(db, uid, { amount: target }, enteredAt + 2000)).to.deep.equal({
      outcome: "cleared",
      hidden: [{ id: "swift-survivor", title: "Swift Survivor", box: "random" }],
    });

    const h = await hunter(uid);
    expect(h.penalty).to.equal(null);
    expect(h.penaltyEndsAt).to.equal(null);
    expect(h.lastPenalty).to.include({ result: "cleared" });
    await submitQuestProgress(db, uid, { date: h.currentQuestDate, taskId: "squats", amount: 5 }, enteredAt + 3000);
  });

  it("fails softly when time runs out: a quarter of XP, never a level", async () => {
    const uid = await penalisedHunter();
    const before = await hunter(uid);
    const entered = await enterPenaltyZone(db, uid, START + 3 * DAY);
    await expirePenalties(db, entered.endsAt! + 1);

    const after = await hunter(uid);
    expect(after.penalty).to.equal(null);
    expect(after.level).to.equal(before.level);
    expect(after.xp).to.equal(before.xp - Math.floor(before.xp / 4));
    expect(after.lastPenalty).to.include({ result: "failed", xpLost: Math.floor(before.xp / 4) });
  });

  it("fails a late survival report too, and never stacks a second penalty", async () => {
    const uid = await penalisedHunter();
    await resetHunter(db, uid, START + 4 * DAY); // missed again while pending
    expect((await hunter(uid)).penalty).to.include({ issuedFor: "2026-11-04" });

    const entered = await enterPenaltyZone(db, uid, START + 4 * DAY);
    const late = await submitPenaltyProgress(db, uid, { amount: 5 }, entered.endsAt! + 1);
    expect(late.outcome).to.equal("failed");
  });

  it("allows one Status Check per completed quest, with chips from trained areas only", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await expectError(checkStatus(uid, [], START), "failed-precondition");
    await finishToday(uid, START);
    await expectError(checkStatus(uid, [{ chipId: "hands-raw", severity: "mild" }], START), "invalid-argument");
    await expectError(checkStatus(uid, [{ chipId: "made-up", severity: "mild" }], START), "invalid-argument");
    await checkStatus(uid, [], START);
    await expectError(checkStatus(uid, [], START), "already-exists");
  });

  it("applies moderate shin pain to the next quest only, and logs gear impressions", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await finishToday(uid, START);
    const result = await checkStatus(uid, [{ chipId: "shin-pain", severity: "moderate" }, { chipId: "wrist-pain", severity: "mild" }], START);
    expect(result.adjustments).to.deep.include({ forceWalk: true, swaps: { pushups: "Knuckle push-ups" } });
    expect(result.gear).to.include.members(["shoe-max-cushion", "wrist-wraps"]);

    await resetHunter(db, uid, START + DAY);
    const day2 = await quest(uid);
    const unadjusted = buildQuest({ ...(await hunter(uid)), nextAdjustments: null }, day2.date, START + DAY);
    expect(day2.tasks[0].target).to.equal(Math.round(unadjusted.tasks[0].target * 0.7 * 10) / 10);
    expect(day2.tasks[1].label).to.equal("Knuckle push-ups");
    expect((await hunter(uid)).nextAdjustments).to.equal(null);

    await finishToday(uid, START + DAY);
    await resetHunter(db, uid, START + 2 * DAY);
    expect((await quest(uid)).tasks[1].label).to.equal("Knee push-ups");

    const impressions = await db.collection("gearImpressions").where("uid", "==", uid).get();
    expect(impressions.size).to.equal(result.gear.length);
    await trackGearClick(db, uid, { gearId: "wrist-wraps", source: "status-check" }, START);
    expect((await db.collection("gearClicks").where("uid", "==", uid).get()).size).to.equal(1);
    await expectError(trackGearClick(db, uid, { gearId: "jetpack", source: "gear-page" }, START), "invalid-argument");
  });

  it("turns chest pain into a rest day and suspends an outstanding penalty", async () => {
    const uid = await penalisedHunter();
    await survivePenaltyZone(uid, START + 3 * DAY);
    await finishToday(uid, START + 3 * DAY);
    // Put a pending penalty back to check the stop suspends it.
    const pending: PenaltyState = {
      status: "pending",
      issuedFor: "2026-11-04",
      task: { label: "Escape squats", target: 34, unit: "reps", done: 0 },
      startedAt: null,
      endsAt: null,
    };
    await hunterRef(db, uid).update({ penalty: pending });

    const result = await checkStatus(uid, [{ chipId: "chest-pain", severity: "mild" }], START + 3 * DAY);
    expect(result.stop).to.deep.equal({ reason: "red-flag", chipIds: ["chest-pain"] });
    expect(result.gear).to.deep.equal([]);
    expect((await hunter(uid)).penalty).to.equal(null);

    await resetHunter(db, uid, START + 4 * DAY);
    const rest = await quest(uid);
    expect(rest).to.include({ status: "rest" });
    expect(rest.tasks).to.deep.equal([]);
    await expectError(submitQuestProgress(db, uid, { date: rest.date, taskId: "cardio", amount: 1 }, START + 4 * DAY), "failed-precondition");

    // The rest day is never a miss, and the next day is a normal quest.
    const streakBefore = (await hunter(uid)).missedStreak;
    await resetHunter(db, uid, START + 5 * DAY);
    const h = await hunter(uid);
    expect(h.missedStreak).to.equal(streakBefore);
    expect(h.penalty).to.equal(null);
    expect((await quest(uid)).status).to.equal("active");
  });

  it("raises the alert after the same pain three days running", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    for (let day = 0; day < 3; day++) {
      const now = START + day * DAY;
      await finishToday(uid, now);
      const result = await checkStatus(uid, [{ chipId: "knee-pain", severity: "mild" }], now);
      expect(result.stop?.reason ?? null, `day ${day + 1}`).to.equal(day === 2 ? "repeated-pain" : null);
      await resetHunter(db, uid, now + DAY);
    }
    expect((await quest(uid)).status).to.equal("rest");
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
