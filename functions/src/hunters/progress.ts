import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, partyRef, questRef } from "../lib/admin.js";
import { localHour } from "../lib/time.js";
import { validate } from "../lib/validate.js";
import { noteEarly } from "../program/hidden.js";
import { addXp, rankForLevel, xpToNext, type Rank } from "../program/leveling.js";
import { bonusObjectiveOpen, isOverachieved, overachieveBlock, overachievementBox, type BoxType } from "../program/loot.js";
import { goalContribution, type PartyDoc } from "../program/party.js";
import { addRankedXp, emptyRankState } from "../program/ranking.js";
import { checkRepTiming } from "../program/reps.js";
import { FIRST_TIME_BONUS, questCompleteXp, taskXp, type FirstTimeKey, type Verification } from "../program/rewards.js";
import { checkLoad, exerciseById, newlyUnlocked, nextLoad, type Rarity } from "../program/training.js";
import type { HunterDoc, QuestDoc, RunRecord } from "./model.js";
import { assertNoPenalty } from "./penalty.js";
import { writeRanking } from "./ranking.js";
import { boxesOf, countersOf, settleHidden, type ClearedHidden } from "./rewards.js";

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
  /** Every core task at 1×: the panel shows "Bonus objective available". */
  bonusObjective: boolean;
  /** The Overachievement box this report earned, if any. */
  box: BoxType | null;
  /** Hidden quests this report cleared. */
  hidden: ClearedHidden[];
  /** Progress on the party's shared goal, when this report counted toward it. */
  partyGoal: { total: number; target: number; completed: boolean } | null;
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
    // The party goal (§4e) is read now: every read must come before the first write.
    const pRef = hunter.partyId ? partyRef(db, hunter.partyId) : null;
    const party = pRef ? ((await tx.get(pRef)).data() as PartyDoc | undefined) : undefined;

    if (!quest || report.date !== hunter.currentQuestDate) {
      throw new HttpsError("failed-precondition", "Only today's quest can be updated.");
    }
    // A completed quest stays open up to 2× for the Overachievement bonus (§4c).
    if (quest.status !== "active" && quest.status !== "completed") {
      throw new HttpsError("failed-precondition", "This quest is closed.");
    }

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
    // Ranked XP (§6): verified work only, at base rates (no Awakening multiplier).
    let rankedGain = 0;
    if (taskCompleted) {
      task.completedAt = now;
      xpGained += taskXp(task.kind, task.verification, awakening);
      if (task.verification !== "manual") rankedGain += taskXp(task.kind, task.verification, false);
      if (task.kind === "cardio" && task.done >= 1) award("first1km");
      if (task.load && task.exerciseId) {
        // A session succeeds when every set was at the target load or more.
        const success = (task.setsLogged ?? []).every((set) => (set.kg ?? 0) >= task.load!.kg);
        const current = loads[task.exerciseId] ?? { kg: task.load.kg, successStreak: 0, failStreak: 0 };
        loads[task.exerciseId] = nextLoad(current, success, task.load.stepKg);
        nextKg = loads[task.exerciseId].kg;
      }
    }

    // Lifetime counters and early-training days for hidden quests (§4d).
    const counters = countersOf(hunter);
    if (task.id === "cardio") counters.lifetime.km = round1(counters.lifetime.km + added);
    else if (task.id in counters.lifetime) counters.lifetime[task.id as "pushups"] += added;
    const hour = localHour(hunter.timezone, now);
    counters.earlyDates = noteEarly(counters.earlyDates, report.date, hour);

    const wasCompleted = quest.status === "completed";
    const questCompleted = quest.tasks.every((t) => t.done >= t.target);
    let { streak, trainedDaysInPhase, missedStreak } = hunter;
    let daysSinceLastQuest: number | undefined;
    if (questCompleted && !wasCompleted) {
      quest.status = "completed";
      quest.completedAt = now;
      // The completion bonus is full only when every task was verified.
      const allVerified = quest.tasks.every((t) => t.verification !== "manual");
      xpGained += questCompleteXp(allVerified ? "sensor" : "manual", awakening);
      if (allVerified) rankedGain += questCompleteXp("sensor", false);
      streak += 1;
      trainedDaysInPhase += 1;
      missedStreak = 0;
      award("firstQuest");
      if (streak >= 3) award("streak3");
      if (hunter.lastCompletedDate) {
        daysSinceLastQuest = Math.round((Date.parse(report.date) - Date.parse(hunter.lastCompletedDate)) / 86_400_000);
      }
    }
    counters.streak = streak;

    // Overachievement (§4c): 2× every core task, verified, within the safety limits.
    const update: Record<string, unknown> = {};
    let box: BoxType | null = null;
    const over = hunter.overachieve ?? { log: [], sinceBlessed: 0, streak: 0, lastDate: null };
    const blocked = overachieveBlock({
      awakening,
      lowImpact: hunter.program.lowImpact,
      recentPain: hunter.recentPain ?? [],
      today: report.date,
      log: over.log,
      now,
    });
    if (!quest.overachieved && !blocked && isOverachieved(quest.tasks)) {
      quest.overachieved = true;
      const roll = overachievementBox(over.sinceBlessed);
      box = roll.box;
      const boxes = boxesOf(hunter);
      boxes[box] += 1;
      update.boxes = boxes;
      const consecutive = over.lastDate !== null && Math.round((Date.parse(report.date) - Date.parse(over.lastDate)) / 86_400_000) === 1;
      const overStreak = consecutive ? over.streak + 1 : 1;
      update.overachieve = { log: [now, ...over.log].slice(0, 10), sinceBlessed: roll.sinceBlessed, streak: overStreak, lastDate: report.date };
      counters.overachieveStreak = overStreak;
    }

    quest.xpEarned += xpGained;
    const leveled = addXp(hunter.level, hunter.xp, xpGained, awakening);
    const rank = rankForLevel(leveled.level);
    const unlocked = newlyUnlocked(hunter.level, leveled.level);
    const unlockedEquipment = { ...(hunter.unlockedEquipment ?? {}) };
    for (const item of unlocked) unlockedEquipment[item.id] = now;

    // Logged reps count toward the party's shared goal; finishing it gives every member a Random Box.
    const contribution = pRef ? goalContribution(party, uid, task.id, added, now) : null;
    if (pRef && contribution) {
      tx.update(pRef, { goal: contribution.goal });
      if (contribution.completed) {
        for (const member of party!.members) {
          if (member === uid) {
            const boxes = { ...((update.boxes as Record<BoxType, number> | undefined) ?? boxesOf(hunter)) };
            boxes.random += 1;
            update.boxes = boxes;
          } else {
            tx.update(hunterRef(db, member), { "boxes.random": FieldValue.increment(1) });
          }
        }
      }
    }

    const hidden = settleHidden(
      hunter,
      counters,
      { localHour: hour, runKm: report.run?.distanceKm, daysSinceLastQuest },
      now,
      update,
    );

    if (rankedGain > 0 || !hunter.ranked) {
      update.ranked = addRankedXp(hunter.ranked ?? emptyRankState(), rankedGain, report.date, now).state;
    }

    tx.set(qRef, quest);
    const fields: Record<string, unknown> = {
      ...update,
      ...(questCompleted && !wasCompleted
        ? { lastCompletedDate: report.date, bestStreak: Math.max(hunter.bestStreak ?? 0, streak) }
        : {}),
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
    };
    tx.update(hRef, fields);
    // The public ranking copy changes with power, level, rank, titles or a flag.
    if (rankedGain > 0 || leveled.levelsGained > 0 || hidden.length > 0 || fields.flagged !== (hunter.flagged ?? false) || !hunter.ranked) {
      writeRanking(tx, db, uid, { ...hunter, ...fields } as HunterDoc, now);
    }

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
      bonusObjective: !blocked && !quest.overachieved && bonusObjectiveOpen(quest.tasks),
      partyGoal: contribution ? { total: contribution.goal.total, target: contribution.goal.target, completed: contribution.completed } : null,
      box,
      hidden,
    };
  });
}

const round1 = (n: number) => Math.round(n * 10) / 10;
