import type { Firestore } from "firebase-admin/firestore";

import { hunterRef, questRef } from "../lib/admin.js";
import { localDateKey, nextLocalMidnight } from "../lib/time.js";
import { xpToNext } from "../program/leveling.js";
import { penaltyTask } from "../program/penalty.js";
import { planEmergency } from "../program/challenges.js";
import { nextLoad } from "../program/training.js";
import type { HunterDoc, PenaltyState, QuestDoc } from "./model.js";
import { buildQuest, buildRestDay } from "./quests.js";
import { shieldsOf } from "./rewards.js";

const BATCH = 200;

/**
 * Closes yesterday's quest and creates today's for every hunter whose local
 * midnight has passed. Queries the indexed `nextResetAt` instead of scanning
 * all hunters (docs/COSTS.md → daily reset).
 */
export async function runDailyReset(db: Firestore, now: number): Promise<number> {
  let processed = 0;
  for (;;) {
    const due = await db.collection("hunters").where("nextResetAt", "<=", now).limit(BATCH).get();
    if (due.empty) return processed;
    for (const doc of due.docs) {
      await resetHunter(db, doc.id, now);
      processed += 1;
    }
  }
}

/** Rolls one hunter over to their new local day. Safe to call twice. */
export async function resetHunter(db: Firestore, uid: string, now: number): Promise<void> {
  await db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const hSnap = await tx.get(hRef);
    if (!hSnap.exists) return;
    const hunter = hSnap.data() as HunterDoc;
    if (hunter.nextResetAt > now) return;

    const oldRef = questRef(db, uid, hunter.currentQuestDate);
    const old = (await tx.get(oldRef)).data() as QuestDoc | undefined;
    const today = localDateKey(hunter.timezone, now);

    let { missedStreak, streak } = hunter;
    let penalty = hunter.penalty ?? null;
    let awakeningMissForgiven = hunter.awakeningMissForgiven ?? false;

    // A loaded exercise left unfinished counts as a failed session (§4 Load progression).
    const loads = { ...(hunter.loads ?? {}) };
    for (const t of old?.status === "active" ? old.tasks : []) {
      if (!t.load || !t.exerciseId || t.done >= t.target) continue;
      const current = loads[t.exerciseId] ?? { kg: t.load.kg, successStreak: 0, failStreak: 0 };
      loads[t.exerciseId] = nextLoad(current, false, t.load.stepKg);
    }

    // Elixir protections (§4c) are used up by the miss they cover.
    const shields = shieldsOf(hunter);
    if (old?.status === "active") {
      tx.update(oldRef, { status: "failed" });
      missedStreak += 1;
      if (shields.streak > 0) shields.streak -= 1;
      else streak = 0;
      if (old.awakeningDay !== null && !awakeningMissForgiven) {
        // Awakening Week forgives the first missed day.
        awakeningMissForgiven = true;
      } else if (!penalty) {
        // One penalty at a time; a second miss doesn't stack another.
        if (shields.penalty > 0) shields.penalty -= 1;
        else penalty = issuePenalty(hunter, old.date);
      }
    }
    // Whole days with no quest at all (the reset was late) count as misses.
    const skipped = daysBetween(hunter.currentQuestDate, today) - 1;
    if (skipped > 0) {
      missedStreak += skipped;
      streak = 0;
    }

    const updated = { ...hunter, missedStreak, streak, currentQuestDate: today, loads };
    const quest = hunter.safetyStop ? buildRestDay(updated, today, now) : buildQuest(updated, today, now);
    tx.set(questRef(db, uid, today), quest);
    tx.update(hRef, {
      // The curve steepens when Awakening Week ends.
      nextLevelXp: xpToNext(hunter.level, quest.awakeningDay !== null),
      missedStreak,
      streak,
      currentQuestDate: today,
      nextResetAt: nextLocalMidnight(hunter.timezone, now),
      awakeningMissForgiven,
      penalty,
      loads,
      // Adjustments and safety stops apply to one day only.
      nextAdjustments: null,
      safetyStop: null,
      shields,
      // Today's Emergency quest, if any (§4d); the app schedules its notification.
      emergency: planEmergency(hunter.nextResetAt, hunter.program.phase, hunter.program.lowImpact),
      challenge: null,
    });
  });
}

function issuePenalty(hunter: HunterDoc, missedDate: string): PenaltyState {
  return {
    status: "pending",
    issuedFor: missedDate,
    task: { ...penaltyTask(hunter.program), done: 0 },
    startedAt: null,
    endsAt: null,
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
