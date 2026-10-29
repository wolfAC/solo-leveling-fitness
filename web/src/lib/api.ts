"use client";

import { httpsCallable } from "firebase/functions";

import { firebase } from "@/lib/firebase";
import type { Activity, BmiBand, PaceClass, PenaltyState, Rank, Rarity, StatName, Verification } from "@/lib/game";

function call<In, Out>(name: string) {
  return async (data: In): Promise<Out> => (await httpsCallable<In, Out>(firebase().functions, name)(data)).data;
}

export interface AwakeningInput {
  displayName: string;
  timezone: string;
  heightCm: number;
  weightKg: number;
  age: number;
  sex: "male" | "female" | null;
  activity: Activity;
  safety: { heart: boolean; chestPain: boolean; dizziness: boolean; jointInjury: boolean; pregnant: boolean };
  baseline: { pushups: number | null; walked1k: boolean | null };
  ownedEquipment: string[];
}

export interface AwakeningResult {
  bmi: number;
  bmiBand: BmiBand;
  lowImpact: boolean;
  phase: number;
}

export interface ProgressResult {
  xpGained: number;
  level: number;
  levelsGained: number;
  rank: Rank;
  rankChanged: boolean;
  taskCompleted: boolean;
  questCompleted: boolean;
  bonuses: ("firstQuest" | "first1km" | "streak3")[];
  counted: number;
  verification: Verification;
  unlocked: { id: string; label: string; rarity: Rarity }[];
  nextKg: number | null;
}

export interface WeighInResult {
  weightKg: number;
  bmi: number;
  bmiBand: BmiBand;
  previous: { weightKg: number; bmi: number };
}

export interface TrackPoint {
  lat: number;
  lng: number;
  t: number;
  acc: number;
}

export interface TrackInput {
  source: "shell" | "browser";
  points: TrackPoint[];
  steps: number | null;
  mockedCount: number;
}

export interface CardioResult extends ProgressResult {
  distanceKm: number;
  paceSecPerKm: number;
  paceClass: PaceClass;
}

export interface TrialResult {
  passed: boolean;
  reason: "distance" | "time" | "stopped" | null;
  phase: number;
  distanceKm: number;
  totalSeconds: number;
}

export const completeAwakening = call<AwakeningInput, AwakeningResult>("completeAwakening");

export const submitCardio = call<TrackInput & { date: string; taskId: string }, CardioResult>("submitCardio");

export const submitTrial = call<TrackInput, TrialResult>("submitTrial");

export const submitQuestProgress = call<
  { date: string; taskId: string; amount: number; verification?: "camera" | "sensor"; repTimes?: number[]; kg?: number },
  ProgressResult
>(
  "submitQuestProgress",
);

export const updateOwnedEquipment = call<{ owned: string[] }, { owned: string[] }>("updateOwnedEquipment");

export const logWeighIn = call<{ weightKg: number }, WeighInResult>("logWeighIn");

export const allocateStats = call<{ stat: StatName; points: number }, Record<StatName, number>>("allocateStats");

export const enterPenaltyZone = call<Record<string, never>, PenaltyState>("enterPenaltyZone");

export type PenaltyResult =
  | { outcome: "progress"; done: number; target: number }
  | { outcome: "cleared" }
  | { outcome: "failed"; xpLost: number };

export const submitPenaltyProgress = call<{ amount: number }, PenaltyResult>("submitPenaltyProgress");

export type Severity = "mild" | "moderate" | "sharp";

export interface FeedbackResult {
  adjustments: {
    factors: Record<"cardio" | "lower" | "upper" | "core", number>;
    forceWalk: boolean;
    swaps: Record<string, string>;
  } | null;
  tips: string[];
  gear: string[];
  stop: { reason: "red-flag" | "repeated-pain"; chipIds: string[] } | null;
}

export const submitFeedback = call<{ date: string; answers: { chipId: string; severity: Severity }[] }, FeedbackResult>(
  "submitFeedback",
);

export const trackGearClick = call<{ gearId: string; source: "status-check" | "gear-page" }, { ok: true }>(
  "trackGearClick",
);

/** Emulator only: moves the server clock forward a day and runs the reset. */
export const devAdvanceDay = call<Record<string, never>, { now: number }>("devAdvanceDay");
