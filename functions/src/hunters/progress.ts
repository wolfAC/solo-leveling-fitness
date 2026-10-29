import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, questRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { addXp, rankForLevel, xpToNext, type Rank } from "../program/leveling.js";
import { checkRepTiming } from "../program/reps.js";
import { FIRST_TIME_BONUS, questCompleteXp, taskXp, type FirstTimeKey, type Verification } from "../program/rewards.js";
import { checkLoad, exerciseById, newlyUnlocked, nextLoad, type Rarity } from "../program/training.js";
import type { HunterDoc, QuestDoc, RunRecord } from "./model.js";
import { assertNoPenalty } from "./penalty.js";

interface ProgressInput {
  date: string;
  taskId: string;
  /** Reps or km done since the last report: sent per set or session, never per rep. */
  amount: number;
  /** "camera" or "sensor" reps send the ms offset of each rep; absent means manual. */
  verification?: "camera" | "sensor";
  repTimes?: number[];
  /** Load used for this set; required on loaded equipment exercises. */
  kg?: number;
}

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["date", "taskId", "amount"],
  properties: {
    date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    taskId: { type: "string", maxLength: 32 },
    amount: { type: "number", exclusiveMinimum: 0, maximum: 300 },
    verification: { enum: ["camera", "sensor"] },
    repTimes: { type: "array", maxItems: 300, items: { type: "number", minimum: 0 } },
    kg: { type: "number", exclusiveMinimum: 0, maximum: 500 },
  },
};

/** Largest believable single report: 300 reps or 30 km. */
const MAX_KM_PER_REPORT = 30;
/** Progress is stored up to 2× the target (room for Overachievement in phase 6). */
const DONE_CAP_FACTOR = 2;

export interface ProgressResult {
  xpGained: number;
  level: number;
  levelsGained: number;
  rank: Rank;
  rankChanged: boolean;
  taskCompleted: boolean;
  questCompleted: boolean;
  bonuses: FirstTimeKey[];
  /** What the server counted, which can be less than what was sent. */
  counted: number;
  verification: Verification;
  /** Equipment the level-up unlocked: the "Item acquired" notices. */
  unlocked: { id: string; label: string; rarity: Rarity }[];
  /** The next session's load, when a loaded exercise was finished. */
  nextKg: number | null;
}

/** Logs reps or distance against today's quest and awards XP on the server. */
export async function submitQuestProgress(db: Firestore, uid: string, data: unknown, now: number): Promise<ProgressResult> {
  const input = validate<ProgressInput>(data, schema);

  let amount = input.amount;
  let verification: Verification = "manual";
  if (input.verification) {
    if (!input.repTimes || input.repTimes.length !== input.amount) {
      throw new HttpsError("invalid-argument", "Verified reps need one time per rep.");
    }
    const check = checkRepTiming(input.repTimes);
    if (!check.ok) throw new HttpsError("invalid-argument", "Those reps could not be verified.");
    amount = check.counted;
    verification = input.verification;
  }

  return applyProgress(db, uid, { date: input.date, taskId: input.taskId, amount, verification, kg: input.kg }, now);
}

export interface ProgressReport {
  date: string;
  taskId: string;
  amount: number;
  verification: Verification;
  /** Set by submitCardio: the checked session, kept for the dungeon map. */
  run?: RunRecord;
  /** Restrict the report to one kind of task. */
  kind?: "cardio" | "strength";
  kg?: number;
}

/** Suspicious loads allowed before the hunter is flagged for review (§3a). */
const FLAG_AFTER = 3;

/**
 * Adds an already-checked amount to today's task inside a transaction, then
 * awards task, quest and first-time XP. Shared by every progress callable.
 */
export async function applyProgress(db: Firestore, uid: string, report: ProgressReport, now: number): Promise<ProgressResult> {
  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const qRef = questRef(db, uid, report.date);
    const [hSnap, qSnap] = await Promise.all([tx.get(hRef), tx.get(qRef)]);
    if (!hSnap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const hunter = hSnap.data() as HunterDoc;
    const quest = qSnap.data() as QuestDoc | undefined;
    assertNoPenalty(hunter);

    if (!quest || report.date !== hunter.currentQuestDate) {
      throw new HttpsError("failed-precondition", "Only today's quest can be updated.");
    }
    if (quest.status !== "active") throw new HttpsError("failed-precondition", "This quest is closed.");

    const task = quest.tasks.find((t) => t.id === report.taskId);
    if (!task) throw new HttpsError("not-found", "No such task in today's quest.");
    if (report.kind && task.kind !== report.kind) throw new HttpsError("invalid-argument", `That is not a ${report.kind} task.`);
    if (task.unit === "km" && report.amount > MAX_KM_PER_REPORT) {
      throw new HttpsError("invalid-argument", `At most ${MAX_KM_PER_REPORT} km per report.`);
    }

    // Loaded exercises: the weight is bounded, never trusted (§3a).
    let loadFlags = hunter.loadFlags ?? 0;
    if (task.load) {
      if (report.kg === undefined) throw new HttpsError("invalid-argument", "Enter the weight you used.");
      const rule = exerciseById(task.exerciseId!)?.load;
      const check = rule ? checkLoad(report.kg, task.load, rule, hunter.profile.weightKg, hunter.level) : { ok: true as const, suspicious: false };
      if (!check.ok) throw new HttpsError("invalid-argument", "That weight is beyond what the System can accept at your level.");
      if (check.suspicious) loadFlags += 1;
      task.setsLogged = [...(task.setsLogged ?? []), { amount: report.amount, kg: report.kg, at: now }];
    } else if (task.exerciseId) {
      task.setsLogged = [...(task.setsLogged ?? []), { amount: report.amount, kg: null, at: now }];
    }

    const awakening = quest.awakeningDay !== null;
    const wasDone = task.done >= task.target;
    const cap = task.target * DONE_CAP_FACTOR;
    const before = task.done;
    task.done = Math.min(cap, round1(task.done + report.amount));
    const added = round1(task.done - before);
    if (report.verification !== "manual") {
      task.verifiedDone = Math.min(task.done, round1((task.verifiedDone ?? 0) + added));
      if (task.verifiedDone >= task.target) task.verification = report.verification;
    }
    if (report.run) task.runs = [...(task.runs ?? []), report.run];
    const taskCompleted = !wasDone && task.done >= task.target;

    let xpGained = 0;
    const bonuses: FirstTimeKey[] = [];
    const firstTime = { ...hunter.firstTime };
    const award = (key: FirstTimeKey) => {
      if (firstTime[key]) return;
      firstTime[key] = true;
      bonuses.push(key);
      xpGained += FIRST_TIME_BONUS[key];
    };

    const loads = { ...(hunter.loads ?? {}) };
    let nextKg: number | null = null;
    if (taskCompleted) {
      task.completedAt = now;
      xpGained += taskXp(task.kind, task.verification, awakening);
      if (task.kind === "cardio" && task.done >= 1) award("first1km");
      if (task.load && task.exerciseId) {
        // A session succeeds when every set was at the target load or more.
        const success = (task.setsLogged ?? []).every((set) => (set.kg ?? 0) >= task.load!.kg);
        const current = loads[task.exerciseId] ?? { kg: task.load.kg, successStreak: 0, failStreak: 0 };
        loads[task.exerciseId] = nextLoad(current, success, task.load.stepKg);
        nextKg = loads[task.exerciseId].kg;
      }
    }

    const questCompleted = quest.tasks.every((t) => t.done >= t.target);
    let { streak, trainedDaysInPhase, missedStreak } = hunter;
    if (questCompleted) {
      quest.status = "completed";
      quest.completedAt = now;
      // The completion bonus is full only when every task was verified.
      const allVerified = quest.tasks.every((t) => t.verification !== "manual");
      xpGained += questCompleteXp(allVerified ? "sensor" : "manual", awakening);
      streak += 1;
      trainedDaysInPhase += 1;
      missedStreak = 0;
      award("firstQuest");
      if (streak >= 3) award("streak3");
    }

    quest.xpEarned += xpGained;
    const leveled = addXp(hunter.level, hunter.xp, xpGained, awakening);
    const rank = rankForLevel(leveled.level);
    const unlocked = newlyUnlocked(hunter.level, leveled.level);
    const unlockedEquipment = { ...(hunter.unlockedEquipment ?? {}) };
    for (const item of unlocked) unlockedEquipment[item.id] = now;

    tx.set(qRef, quest);
    tx.update(hRef, {
      level: leveled.level,
      xp: leveled.xp,
      nextLevelXp: xpToNext(leveled.level, awakening),
      freePoints: hunter.freePoints + leveled.freePointsGained,
      rank,
      streak,
      trainedDaysInPhase,
      missedStreak,
      firstTime,
      loads,
      loadFlags,
      flagged: (hunter.flagged ?? false) || loadFlags >= FLAG_AFTER,
      unlockedEquipment,
    });

    return {
      xpGained,
      level: leveled.level,
      levelsGained: leveled.levelsGained,
      rank,
      rankChanged: rank !== hunter.rank,
      taskCompleted,
      questCompleted,
      bonuses,
      counted: added,
      verification: task.verification,
      unlocked: unlocked.map(({ id, label, rarity }) => ({ id, label, rarity })),
      nextKg,
    };
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;
