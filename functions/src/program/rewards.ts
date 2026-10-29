import type { TaskKind } from "./progression.js";

export type Verification = "manual" | "sensor" | "camera" | "gps";

/** Base XP for finishing one task, before multipliers. */
const TASK_XP: Record<TaskKind, number> = { cardio: 40, strength: 20 };
export const QUEST_COMPLETE_XP = 40;
export const AWAKENING_XP_MULTIPLIER = 3;
/** Manual entries earn half (docs/PLAN.md → §3a). */
const MANUAL_FACTOR = 0.5;

/** One-off "first time" bonuses during the opening days (§4 Awakening Week). */
export const FIRST_TIME_BONUS = {
  firstQuest: 100,
  first1km: 100,
  streak3: 150,
} as const;

export type FirstTimeKey = keyof typeof FIRST_TIME_BONUS;

export function taskXp(kind: TaskKind, verification: Verification, awakening: boolean): number {
  return scale(TASK_XP[kind], verification, awakening);
}

export function questCompleteXp(verification: Verification, awakening: boolean): number {
  return scale(QUEST_COMPLETE_XP, verification, awakening);
}

function scale(base: number, verification: Verification, awakening: boolean): number {
  const factor = (verification === "manual" ? MANUAL_FACTOR : 1) * (awakening ? AWAKENING_XP_MULTIPLIER : 1);
  return Math.round(base * factor);
}
