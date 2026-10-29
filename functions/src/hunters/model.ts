import type { BmiBand } from "../program/bmi.js";
import type { Rank } from "../program/leveling.js";
import type { Activity, ProgramState, QuestTask } from "../program/progression.js";
import type { FirstTimeKey, Verification } from "../program/rewards.js";

export type StatName = "strength" | "agility" | "sense" | "vitality" | "intelligence";
export const STAT_NAMES: StatName[] = ["strength", "agility", "sense", "vitality", "intelligence"];

/** `hunters/{uid}`: one document per player, written only by functions. */
export interface HunterDoc {
  displayName: string;
  onboarded: true;
  createdAt: number;
  timezone: string;

  level: number;
  xp: number;
  /** XP needed for the next level, so clients never duplicate the curve. */
  nextLevelXp: number;
  rank: Rank;
  freePoints: number;
  stats: Record<StatName, number>;

  streak: number;
  missedStreak: number;
  trainedDaysInPhase: number;
  /** Local date the hunter awakened; Awakening Week is days 1–7 from here. */
  awakeningStartedOn: string;
  currentQuestDate: string;
  /** UTC ms of the hunter's next local midnight; `dailyReset` queries on it. */
  nextResetAt: number;
  firstTime: Record<FirstTimeKey, boolean>;

  profile: {
    heightCm: number;
    weightKg: number;
    age: number;
    sex: "male" | "female" | null;
    activity: Activity;
    bmi: number;
    bmiBand: BmiBand;
    lowImpact: boolean;
    baseline: { pushups: number | null; walked1k: boolean | null };
  };
  program: ProgramState;
  ownedEquipment: string[];
}

export interface QuestTaskState extends QuestTask {
  done: number;
  completedAt: number | null;
  verification: Verification;
}

/** `hunters/{uid}/dailyQuests/{YYYY-MM-DD}`. */
export interface QuestDoc {
  date: string;
  phase: number;
  awakeningDay: number | null;
  tasks: QuestTaskState[];
  status: "active" | "completed" | "failed";
  xpEarned: number;
  createdAt: number;
  completedAt: number | null;
}
