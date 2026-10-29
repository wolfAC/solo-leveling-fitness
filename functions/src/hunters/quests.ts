import { awakeningDayFor, dailyQuest } from "../program/progression.js";
import type { HunterDoc, QuestDoc } from "./model.js";

type QuestInputs = Pick<HunterDoc, "program" | "trainedDaysInPhase" | "missedStreak" | "awakeningStartedOn"> &
  Partial<Pick<HunterDoc, "nextAdjustments">>;

/** A fresh daily quest for `date`, built from the hunter's current program. */
export function buildQuest(hunter: QuestInputs, date: string, now: number): QuestDoc {
  const awakeningDay = awakeningDayFor(hunter.awakeningStartedOn, date);
  const tasks = dailyQuest({
    program: hunter.program,
    trainedDaysInPhase: hunter.trainedDaysInPhase,
    awakeningDay,
    missedStreak: hunter.missedStreak,
    adjustments: hunter.nextAdjustments ?? null,
  });
  return {
    date,
    phase: hunter.program.phase,
    awakeningDay,
    // Every task starts manual; it becomes verified once verified reports
    // cover its target (§3a).
    tasks: tasks.map((t) => ({ ...t, done: 0, verifiedDone: 0, completedAt: null, verification: "manual", runs: [] })),
    status: "active",
    feedbackSubmitted: false,
    xpEarned: 0,
    createdAt: now,
    completedAt: null,
  };
}

/** A safety-stop day: no tasks, never counted as a miss. */
export function buildRestDay(hunter: Pick<HunterDoc, "program" | "awakeningStartedOn">, date: string, now: number): QuestDoc {
  return {
    date,
    phase: hunter.program.phase,
    awakeningDay: awakeningDayFor(hunter.awakeningStartedOn, date),
    tasks: [],
    status: "rest",
    feedbackSubmitted: true,
    xpEarned: 0,
    createdAt: now,
    completedAt: null,
  };
}
