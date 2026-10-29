// Client view of the documents Cloud Functions write. The server is the
// source of truth (functions/src/hunters/model.ts); keep the two in step.

export type Rank = "E" | "D" | "C" | "B" | "A" | "S";
export type StatName = "strength" | "agility" | "sense" | "vitality" | "intelligence";
export type Activity = "none" | "light" | "active" | "very-active";
export type BmiBand = "under" | "normal" | "over" | "obese";

export interface Hunter {
  displayName: string;
  timezone: string;
  level: number;
  xp: number;
  nextLevelXp: number;
  rank: Rank;
  freePoints: number;
  stats: Record<StatName, number>;
  streak: number;
  missedStreak: number;
  trainedDaysInPhase: number;
  awakeningStartedOn: string;
  currentQuestDate: string;
  nextResetAt: number;
  profile: {
    heightCm: number;
    weightKg: number;
    age: number;
    bmi: number;
    bmiBand: BmiBand;
    lowImpact: boolean;
  };
  program: { phase: number; lowImpact: boolean; slowStart: boolean };
  penalty: PenaltyState | null;
  lastPenalty: { result: "cleared" | "failed"; xpLost: number; at: number } | null;
  safetyStop: { reason: "red-flag" | "repeated-pain"; chipIds: string[]; date: string } | null;
  suggestedGear: string[];
  lastTrialDate?: string | null;
  lastTrial?: { phase: number; passed: boolean; reason: string | null; at: number } | null;
}

/**
 * Rank-up Trials, mirrored from functions/src/program/trials.ts for display;
 * the server decides who may attempt one and whether it passed.
 */
export const TRIALS: Record<number, { label: string; distanceKm: number }> = {
  1: { label: "Walk 2 km in under 25 minutes", distanceKm: 2 },
  2: { label: "Walk or jog 3 km in under 33 minutes", distanceKm: 3 },
  3: { label: "Jog 1 km without stopping", distanceKm: 1 },
  4: { label: "Jog 5 km", distanceKm: 5 },
  5: { label: "Run 5 km in under 30 minutes", distanceKm: 5 },
  6: { label: "Run 10 km", distanceKm: 10 },
};
const PHASE_MIN_LEVEL: Record<number, number> = { 2: 6, 3: 11, 4: 21, 5: 36, 6: 51, 7: 71 };
const TRIAL_MIN_DAYS = 10;

/** Whether the trial out of the current phase is open today. */
export function trialOpen(h: Hunter): boolean {
  const phase = h.program.phase;
  if (!TRIALS[phase]) return false;
  if (h.program.lowImpact && phase >= 2) return false;
  return h.level >= PHASE_MIN_LEVEL[phase + 1] && h.trainedDaysInPhase >= TRIAL_MIN_DAYS && h.lastTrialDate !== h.currentQuestDate;
}

export interface PenaltyState {
  status: "pending" | "active";
  issuedFor: string;
  task: { label: string; target: number; unit: "reps" | "km"; done: number };
  startedAt: number | null;
  endsAt: number | null;
}

export type Verification = "manual" | "sensor" | "camera" | "gps";
export type PaceClass = "walk" | "brisk-walk" | "jog" | "run";

export interface RunRecord {
  distanceKm: number;
  movingSeconds: number;
  paceSecPerKm: number;
  paceClass: PaceClass;
  /** Encoded polyline for the dungeon map. */
  route: string;
  at: number;
}

export interface QuestTask {
  id: string;
  kind: "cardio" | "strength";
  label: string;
  target: number;
  unit: "reps" | "km";
  done: number;
  verifiedDone?: number;
  verification: Verification;
  runs?: RunRecord[];
  completedAt: number | null;
}

export interface Quest {
  date: string;
  phase: number;
  awakeningDay: number | null;
  tasks: QuestTask[];
  status: "active" | "completed" | "failed" | "rest";
  feedbackSubmitted: boolean;
  xpEarned: number;
}

/** Status Check category each quest task trains (functions/src/program/progression.ts). */
export const TASK_CATEGORY: Record<string, string> = {
  cardio: "cardio",
  pushups: "upper",
  situps: "core",
  squats: "lower",
};

/** BMI for the onboarding readout; the server recomputes it. */
export function bmi(heightCm: number, weightKg: number): number {
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function bmiBand(value: number): BmiBand {
  if (value < 18.5) return "under";
  if (value < 25) return "normal";
  if (value < 30) return "over";
  return "obese";
}

export const BMI_LABEL: Record<BmiBand, string> = {
  under: "Underweight",
  normal: "Normal",
  over: "Overweight",
  obese: "Obese",
};

/** HP and MP for the STATS window, derived from stats and level. */
export function vitals(hunter: Pick<Hunter, "level" | "stats">) {
  return {
    hp: 100 + hunter.stats.vitality * 10 + hunter.level * 10,
    mp: 10 + hunter.stats.intelligence * 10,
  };
}

export const CARDIO_PHASE_NAMES: Record<number, string> = {
  1: "Walk",
  2: "Brisk walk",
  3: "Walk-jog",
  4: "Jog",
  5: "Run",
  6: "Endurance",
  7: "Monarch",
};

export const EQUIPMENT: { id: string; label: string }[] = [
  { id: "jump-rope", label: "Jump rope" },
  { id: "resistance-bands", label: "Resistance bands" },
  { id: "pull-up-bar", label: "Pull-up bar" },
  { id: "dumbbells", label: "Dumbbells" },
  { id: "ab-wheel-parallettes", label: "Ab wheel / parallettes" },
  { id: "kettlebell", label: "Kettlebell" },
  { id: "adjustable-bench", label: "Adjustable bench" },
  { id: "ez-bar", label: "EZ bar" },
  { id: "barbell", label: "Barbell + plates" },
  { id: "weighted-vest", label: "Weighted vest" },
];
