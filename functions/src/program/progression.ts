import type { BmiBand } from "./bmi.js";

/**
 * Training program (docs/PLAN.md → §4). Pure functions only: the callables
 * feed them hunter state and store what they return.
 *
 * Levels drive rewards; difficulty is driven by days actually trained in the
 * current phase, so fast Awakening-Week levels never jump a beginner into
 * hard training.
 */

export type CardioMode = "walk" | "brisk-walk" | "walk-jog" | "jog" | "run";

interface CardioPhase {
  mode: CardioMode;
  label: string;
  minKm: number;
  maxKm: number;
}

/** Phase 1–7 daily cardio targets, ramping from minKm to maxKm. */
export const CARDIO_PHASES: Record<number, CardioPhase> = {
  1: { mode: "walk", label: "Walk", minKm: 1, maxKm: 2 },
  2: { mode: "brisk-walk", label: "Brisk walk", minKm: 3, maxKm: 3 },
  3: { mode: "walk-jog", label: "Walk-jog", minKm: 2, maxKm: 3 },
  4: { mode: "jog", label: "Jog", minKm: 2, maxKm: 4 },
  5: { mode: "run", label: "Run", minKm: 5, maxKm: 5 },
  6: { mode: "run", label: "Run", minKm: 5, maxKm: 8 },
  7: { mode: "run", label: "Run", minKm: 10, maxKm: 10 },
};

/** Low-impact hunters stay on walking phases. */
const LOW_IMPACT_MAX_PHASE = 2;
const RAMP_DAYS = 20;
const SLOW_RAMP_DAYS = 30;
const SLOW_START_KM = 0.5;
const REP_CAP = 100;
export const AWAKENING_DAYS = 7;
export const AWAKENING_TARGET_FACTOR = 0.6;
const MISSED_STEP_BACK_FACTOR = 0.9;

export type Activity = "none" | "light" | "active" | "very-active";

export interface ProgramState {
  phase: number;
  lowImpact: boolean;
  /** Obese BMI, a failed 1 km walk or low-impact: start at 0.5 km and ramp slower. */
  slowStart: boolean;
  baseReps: { pushups: number; situps: number; squats: number };
}

export interface ProgramInputs {
  bmiBand: BmiBand;
  lowImpact: boolean;
  activity: Activity;
  /** Most push-ups in one minute, if the baseline test was taken. */
  baselinePushups?: number;
  walked1k?: boolean;
}

/** Starting phase and reps from onboarding (§4 → Starting point, Strength reps). */
export function startingProgram(input: ProgramInputs): ProgramState {
  const slowStart = input.lowImpact || input.bmiBand === "obese" || input.walked1k === false;

  let phase = 1;
  if (!slowStart && input.activity === "active") phase = 2;
  if (!slowStart && input.activity === "very-active") phase = 3;
  if (input.lowImpact) phase = Math.min(phase, LOW_IMPACT_MAX_PHASE);

  const pushups =
    input.baselinePushups !== undefined
      ? Math.max(5, Math.round(input.baselinePushups * 0.55))
      : defaultPushups(input.bmiBand);

  return {
    phase,
    lowImpact: input.lowImpact,
    slowStart,
    baseReps: {
      pushups,
      situps: Math.round(pushups * 1.2),
      squats: Math.round(pushups * 1.5),
    },
  };
}

function defaultPushups(band: BmiBand): number {
  if (band === "normal") return 8;
  if (band === "over") return 6;
  return 5;
}

export type AdjustCategory = "cardio" | "lower" | "upper" | "core";

/** Status Check changes applied when the next quest is built (§4b). */
export interface QuestAdjustments {
  factors: Record<AdjustCategory, number>;
  /** Cardio is walked, whatever the phase. */
  forceWalk: boolean;
  /** Task id → replacement label, e.g. knuckle push-ups for wrist pain. */
  swaps: Record<string, string>;
}

/** Which body area each task trains, for Status Check chips and adjustments. */
export const TASK_CATEGORY: Record<string, AdjustCategory> = {
  cardio: "cardio",
  pushups: "upper",
  situps: "core",
  squats: "lower",
};

export interface QuestInputs {
  program: ProgramState;
  trainedDaysInPhase: number;
  /** 1–7 during Awakening Week, otherwise null. */
  awakeningDay: number | null;
  /** Days missed in a row before today. */
  missedStreak: number;
  /** From yesterday's Status Check, if it changed anything. */
  adjustments?: QuestAdjustments | null;
}

export type TaskKind = "cardio" | "strength";

export interface QuestTask {
  id: string;
  kind: TaskKind;
  label: string;
  /** Body area trained, for Status Check chips and adjustments. */
  category: AdjustCategory;
  target: number;
  unit: "reps" | "km" | "sec";
}

/** The day's quest: one cardio task plus push-ups, sit-ups and squats. */
export function dailyQuest(input: QuestInputs): QuestTask[] {
  const { program, trainedDaysInPhase } = input;
  const factor =
    (input.awakeningDay !== null ? AWAKENING_TARGET_FACTOR : 1) *
    (input.missedStreak >= 2 ? MISSED_STEP_BACK_FACTOR : 1);

  const adjust = (category: AdjustCategory) => input.adjustments?.factors[category] ?? 1;
  const swapped = (id: string, label: string) => input.adjustments?.swaps[id] ?? label;

  const phase = CARDIO_PHASES[program.phase];
  const minKm = program.phase === 1 && program.slowStart ? SLOW_START_KM : phase.minKm;
  const rampDays = program.slowStart ? SLOW_RAMP_DAYS : RAMP_DAYS;
  const ramp = Math.min(1, trainedDaysInPhase / rampDays);
  const km = Math.max(0.3, roundTenth((minKm + (phase.maxKm - minKm) * ramp) * factor * adjust("cardio")));

  // +10% every 6 trained days, capped at the manhwa's 100.
  const repGrowth = 1 + 0.1 * Math.floor(trainedDaysInPhase / 6);
  const reps = (base: number, category: AdjustCategory) =>
    Math.max(1, Math.min(REP_CAP, Math.round(base * repGrowth * factor * adjust(category))));
  const cardioLabel = input.adjustments?.forceWalk && phase.mode !== "walk" ? "Walk" : phase.label;

  return [
    { id: "cardio", kind: "cardio", label: cardioLabel, category: "cardio", target: km, unit: "km" },
    {
      id: "pushups",
      kind: "strength",
      label: swapped("pushups", program.phase < 3 ? "Knee push-ups" : "Push-ups"),
      category: "upper",
      target: reps(program.baseReps.pushups, "upper"),
      unit: "reps",
    },
    {
      id: "situps",
      kind: "strength",
      label: swapped("situps", "Sit-ups"),
      category: "core",
      target: reps(program.baseReps.situps, "core"),
      unit: "reps",
    },
    {
      id: "squats",
      kind: "strength",
      label: swapped("squats", "Squats"),
      category: "lower",
      target: reps(program.baseReps.squats, "lower"),
      unit: "reps",
    },
  ];
}

/** Day number within Awakening Week (1–7), or null once it is over. */
export function awakeningDayFor(startDateKey: string, todayKey: string): number | null {
  const days = Math.round((Date.parse(todayKey) - Date.parse(startDateKey)) / 86_400_000);
  const day = days + 1;
  return day >= 1 && day <= AWAKENING_DAYS ? day : null;
}

/** Rounds to one decimal without float noise (0.6, not 0.6000000000000001). */
function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}
