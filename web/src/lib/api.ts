"use client";

import { httpsCallable } from "firebase/functions";

import { firebase } from "@/lib/firebase";
import type { Activity, BmiBand, Rank, StatName } from "@/lib/game";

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
}

export const completeAwakening = call<AwakeningInput, AwakeningResult>("completeAwakening");

export const submitQuestProgress = call<{ date: string; taskId: string; amount: number }, ProgressResult>(
  "submitQuestProgress",
);

export const allocateStats = call<{ stat: StatName; points: number }, Record<StatName, number>>("allocateStats");

/** Emulator only: moves the server clock forward a day and runs the reset. */
export const devAdvanceDay = call<Record<string, never>, { now: number }>("devAdvanceDay");
