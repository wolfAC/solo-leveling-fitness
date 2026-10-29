import { awakeningDayFor, dailyQuest } from "../program/progression.js";
import type { HunterDoc, QuestDoc } from "./model.js";

type QuestInputs = Pick<HunterDoc, "program" | "trainedDaysInPhase" | "missedStreak" | "awakeningStartedOn">;

/** A fresh daily quest for `date`, built from the hunter's current program. */
export function buildQuest(hunter: QuestInputs, date: string, now: number): QuestDoc {
  const awakeningDay = awakeningDayFor(hunter.awakeningStartedOn, date);
  const tasks = dailyQuest({
    program: hunter.program,
    trainedDaysInPhase: hunter.trainedDaysInPhase,
    awakeningDay,
    missedStreak: hunter.missedStreak,
  });
  return {
    date,
    phase: hunter.program.phase,
    awakeningDay,
    // Phase 1 has no verification yet, so every entry is manual (§3a).
    tasks: tasks.map((t) => ({ ...t, done: 0, completedAt: null, verification: "manual" })),
    status: "active",
    xpEarned: 0,
    createdAt: now,
    completedAt: null,
  };
}
