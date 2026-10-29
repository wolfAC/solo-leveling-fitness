import type { BmiBand } from "../program/bmi.js";
import type { Rank } from "../program/leveling.js";
import type { SafetyStop } from "../program/feedbackRules.js";
import type { PenaltyTask } from "../program/penalty.js";
import type { Activity, ProgramState, QuestAdjustments, QuestTask } from "../program/progression.js";
import type { PaceClass } from "../program/gps.js";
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
  /** Awakening Week forgives the first missed day (§4). */
  awakeningMissForgiven: boolean;

  /** Penalty Zone for a missed quest; blocks XP and stat points until survived. */
  penalty: PenaltyState | null;
  /** Mirrors `penalty.endsAt` while active, so the hourly sweep can query it. */
  penaltyEndsAt: number | null;
  lastPenalty: { result: "cleared" | "failed"; xpLost: number; at: number } | null;

  /** Changes from the last Status Check, used once by the next quest. */
  nextAdjustments: QuestAdjustments | null;
  /** Red flag or repeated pain: the next day is a rest day and penalties pause. */
  safetyStop: (SafetyStop & { date: string }) | null;
  /** Pain chips from the last three Status Checks, newest first. */
  recentPain: { date: string; chips: string[] }[];
  /** Gear suggested by recent Status Checks, newest first. */
  suggestedGear: string[];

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
  /** Local date of the last Rank-up Trial attempt: one attempt a day. */
  lastTrialDate?: string | null;
  lastTrial?: { phase: number; passed: boolean; reason: string | null; at: number } | null;
}

export interface QuestTaskState extends QuestTask {
  done: number;
  /** The part of `done` that came from camera, sensor or GPS reports. */
  verifiedDone?: number;
  completedAt: number | null;
  /** "manual" until verified reports cover the target. */
  verification: Verification;
  /** Cardio sessions logged with GPS, for the dungeon map. */
  runs?: RunRecord[];
}

/** One GPS-checked session (docs/PLAN.md → §3a). */
export interface RunRecord {
  distanceKm: number;
  movingSeconds: number;
  paceSecPerKm: number;
  paceClass: PaceClass;
  /** Encoded polyline, at most 300 points. */
  route: string;
  at: number;
}

export interface PenaltyState {
  status: "pending" | "active";
  /** Date of the missed quest. */
  issuedFor: string;
  task: PenaltyTask & { done: number };
  startedAt: number | null;
  endsAt: number | null;
}

/** `hunters/{uid}/dailyQuests/{YYYY-MM-DD}`. */
export interface QuestDoc {
  date: string;
  phase: number;
  awakeningDay: number | null;
  tasks: QuestTaskState[];
  /** "rest" is a safety-stop day: no tasks, never a miss. */
  status: "active" | "completed" | "failed" | "rest";
  feedbackSubmitted: boolean;
  xpEarned: number;
  createdAt: number;
  completedAt: number | null;
}
