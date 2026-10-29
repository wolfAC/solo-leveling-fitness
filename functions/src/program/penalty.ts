import type { ProgramState } from "./progression.js";

/**
 * Penalty Zone rules (docs/PLAN.md → §7 Penalty Zone, §6 completePenalty).
 * The 4-hour SURVIVAL clock starts when the hunter next opens the app, not at
 * midnight, so a missed day can't expire while they sleep.
 */

export const PENALTY_DURATION_MS = 4 * 3_600_000;
/** Share of current-level XP lost on failing; never drops a level. */
export const PENALTY_XP_LOSS = 0.25;

export interface PenaltyTask {
  label: string;
  target: number;
  unit: "reps" | "km";
}

/** Survival task: escape squats, or a walk for low-impact hunters. */
export function penaltyTask(program: ProgramState): PenaltyTask {
  if (program.lowImpact) return { label: "Walk", target: 0.5, unit: "km" };
  return { label: "Escape squats", target: Math.min(50, Math.max(20, program.baseReps.squats * 2)), unit: "reps" };
}

export function penaltyXpLoss(xp: number): number {
  return Math.floor(xp * PENALTY_XP_LOSS);
}
