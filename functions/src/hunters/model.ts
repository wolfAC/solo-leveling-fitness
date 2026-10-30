import type { Appearance } from "../program/avatar.js";
import type { BmiBand } from "../program/bmi.js";
import type { Equipped } from "../program/cosmetics.js";
import type { Rank } from "../program/leveling.js";
import type { SafetyStop } from "../program/feedbackRules.js";
import type { PenaltyTask } from "../program/penalty.js";
import type { Activity, ProgramState, QuestAdjustments, QuestTask } from "../program/progression.js";
import type { PaceClass } from "../program/gps.js";
import type { FirstTimeKey, Verification } from "../program/rewards.js";
import type { ChallengeExercise, EmergencyQuest, Grade } from "../program/challenges.js";
import type { HiddenCounters } from "../program/hidden.js";
import type { BoxType } from "../program/loot.js";
import type { RankState } from "../program/ranking.js";
import type { LoadState, TrainingTask } from "../program/training.js";
import type { MyRank } from "./ranking.js";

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

  /** Equipment id → when its level unlocked it (the inventory). */
  unlockedEquipment?: Record<string, number>;
  /** Exercise id → current working load (§4 Load progression); one map, no extra reads. */
  loads?: Record<string, LoadState>;
  /** Logged loads well above target; three set `flagged`, which hides the hunter from rankings. */
  loadFlags?: number;
  flagged?: boolean;
  /** Local date of the last weigh-in; the app asks again after 14 days. */
  lastWeighInDate?: string | null;
  /** Phase 10: the 3D avatar's chosen look. */
  appearance?: Appearance;
  /** UTC ms of the last monthly height-and-weight check. */
  lastBodyCheckAt?: number;
  /** Others see the real build only when this is on (off by default). */
  showBuild?: boolean;

  // --- Rewards (docs/PLAN.md → §4c, §4d, §6). All maps on this document, so
  // the transactions that already read it pay nothing extra.
  wallet?: { gold: number; essence: number };
  items?: { castleKeys: number; elixirParts: number; elixirs: number };
  /** Unopened boxes. */
  boxes?: Record<BoxType, number>;
  cosmetics?: string[];
  /** Phase 11: worn outfit, aura, signature emote and title (null or absent = default). */
  equipped?: Equipped;
  /** Phase 12: last rename (once a week). */
  nameChangedAt?: number;
  titles?: string[];
  /** Elixir protections waiting to be used up by the daily reset. */
  shields?: { streak: number; penalty: number };
  overachieve?: { log: number[]; sinceBlessed: number; streak: number; lastDate: string | null };
  counters?: HiddenCounters;
  hiddenCleared?: Record<string, { title: string; at: number }>;
  bestStreak?: number;
  lastCompletedDate?: string | null;
  /** Bosses fought to the end (extracted or lost), and beaten ones awaiting Arise. */
  bosses?: { finished: string[]; defeated: Record<string, { attemptsLeft: number }> };
  /** Demon Castle: unlocked by a key; `floor` is the highest cleared. */
  castle?: { unlocked: boolean; floor: number };
  challenge?: ChallengeState | null;
  emergency?: (EmergencyQuest & { status: "open" | "done" }) | null;
  activeRaids?: number;

  // --- Rankings (docs/PLAN.md → §6) ---
  /** ISO 3166 alpha-2, for the country board. */
  country?: string | null;
  /** Verified-only XP that ranks: lifetime, today (for the cap) and this week. */
  ranked?: RankState;
  /** Total power of the shadow army. */
  shadowPower?: number;
  /** Last getMyRank result, cached for an hour. */
  myRank?: MyRank | null;

  // --- Nearby and parties (docs/PLAN.md → §4e) ---
  nearbyEnabled?: boolean;
  /** Hunters this one blocked; checked both ways. */
  blocked?: string[];
  partyId?: string | null;
  /** Preset messages sent today, for the daily and per-pair limits. */
  messageLog?: { date: string; count: number; lastTo: Record<string, number> };
}

export type ChallengeKind = "boss" | "castle" | "emergency";

/** One timed, camera-verified set in progress. */
export interface ChallengeState {
  kind: ChallengeKind;
  /** Boss id, castle floor number or the emergency's start time. */
  ref: string;
  exercise: ChallengeExercise;
  reps: number;
  startedAt: number;
  endsAt: number;
}

/** `hunters/{uid}/shadows/{id}`. */
export interface ShadowDoc {
  name: string;
  grade: Grade;
  level: number;
  power: number;
  /** Boss id or "castle-<floor>". */
  source: string;
  createdAt: number;
  raidId: string | null;
}

/** `hunters/{uid}/raids/{id}`: times are server-set; claiming early is refused. */
export interface RaidDoc {
  dungeonId: string;
  shadowIds: string[];
  power: number;
  startedAt: number;
  endsAt: number;
  status: "active" | "claimed";
  reward: { gold: number; essence: number } | null;
}

export interface QuestTaskState extends QuestTask, Partial<Omit<TrainingTask, keyof QuestTask>> {
  done: number;
  /** The part of `done` that came from camera, sensor or GPS reports. */
  verifiedDone?: number;
  completedAt: number | null;
  /** "manual" until verified reports cover the target. */
  verification: Verification;
  /** Cardio sessions logged with GPS, for the dungeon map. */
  runs?: RunRecord[];
  /** Sets logged on an equipment exercise, with the load used. */
  setsLogged?: { amount: number; kg: number | null; at: number }[];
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
  /** Set once the Overachievement box for this day has been given. */
  overachieved?: boolean;
  xpEarned: number;
  createdAt: number;
  completedAt: number | null;
}
