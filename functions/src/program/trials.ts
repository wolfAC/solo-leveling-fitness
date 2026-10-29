import type { TrackSummary } from "./gps.js";

/**
 * Rank-up Trials (docs/PLAN.md → §4 Cardio progression): the one-off test
 * that moves a hunter to the next cardio phase, like the hunter re-evaluation
 * in the anime. Keyed by the phase being left.
 */
export interface Trial {
  label: string;
  distanceKm: number;
  /** Whole session, start to finish. */
  maxMinutes: number;
  /** "Without stopping": the longest stand-still allowed. */
  maxStopSeconds: number | null;
}

export const TRIALS: Record<number, Trial> = {
  1: { label: "Walk 2 km in under 25 minutes", distanceKm: 2, maxMinutes: 25, maxStopSeconds: null },
  2: { label: "Walk or jog 3 km in under 33 minutes", distanceKm: 3, maxMinutes: 33, maxStopSeconds: null },
  3: { label: "Jog 1 km without stopping", distanceKm: 1, maxMinutes: 8.5, maxStopSeconds: 15 },
  4: { label: "Jog 5 km", distanceKm: 5, maxMinutes: 42.5, maxStopSeconds: null },
  5: { label: "Run 5 km in under 30 minutes", distanceKm: 5, maxMinutes: 30, maxStopSeconds: null },
  6: { label: "Run 10 km", distanceKm: 10, maxMinutes: 70, maxStopSeconds: null },
};

/** Minimum level to enter each phase (the phase table's level bands). */
export const PHASE_MIN_LEVEL: Record<number, number> = { 2: 6, 3: 11, 4: 21, 5: 36, 6: 51, 7: 71 };
/** Days trained in a phase before its trial opens. */
export const TRIAL_MIN_DAYS = 10;
/** Low-impact hunters stay on the walking phases. */
const LOW_IMPACT_MAX_PHASE = 2;

export type TrialBlock = "max-phase" | "low-impact" | "level" | "days" | "attempted-today";

export function trialBlock(h: {
  phase: number;
  lowImpact: boolean;
  level: number;
  trainedDaysInPhase: number;
  lastTrialDate: string | null;
  today: string;
}): TrialBlock | null {
  if (!TRIALS[h.phase]) return "max-phase";
  if (h.lowImpact && h.phase >= LOW_IMPACT_MAX_PHASE) return "low-impact";
  if (h.level < PHASE_MIN_LEVEL[h.phase + 1]) return "level";
  if (h.trainedDaysInPhase < TRIAL_MIN_DAYS) return "days";
  if (h.lastTrialDate === h.today) return "attempted-today";
  return null;
}

export type TrialFail = "distance" | "time" | "stopped";

export function judgeTrial(trial: Trial, run: TrackSummary): { passed: true } | { passed: false; reason: TrialFail } {
  if (run.distanceKm < trial.distanceKm) return { passed: false, reason: "distance" };
  if (run.totalSeconds > trial.maxMinutes * 60) return { passed: false, reason: "time" };
  if (trial.maxStopSeconds !== null && run.longestStopSeconds > trial.maxStopSeconds) {
    return { passed: false, reason: "stopped" };
  }
  return { passed: true };
}
