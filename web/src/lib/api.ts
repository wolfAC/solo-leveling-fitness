"use client";

import { httpsCallable } from "firebase/functions";

import type { Appearance, Build } from "@/lib/avatar";
import type { Equipped, Slot, Tier } from "@/lib/cosmetics";
import { firebase } from "@/lib/firebase";
import type {
  Activity,
  BmiBand,
  Challenge,
  ChallengeKind,
  Grade,
  PaceClass,
  PenaltyState,
  Rank,
  Rarity,
  StatName,
  Verification,
} from "@/lib/game";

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
  /** Phase 10: the avatar step; the server uses defaults when it is left out. */
  appearance?: Appearance;
}

export interface AwakeningInputWithCountry extends AwakeningInput {
  /** ISO 3166 alpha-2 from the device locale, for the country board. */
  country?: string;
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
  bonusObjective: boolean;
  box: BoxType | null;
  hidden: ClearedHidden[];
  partyGoal: { total: number; target: number; completed: boolean } | null;
}

export type BoxType = "random" | "blessed";

export interface ClearedHidden {
  id: string;
  title: string;
  box: BoxType;
}

export interface Loot {
  gold: number;
  essence: number;
  statPoints: number;
  castleKeys: number;
  elixirParts: number;
  cosmetic: string | null;
}

export interface ChallengeResult {
  kind: ChallengeKind;
  cleared: boolean;
  reason: "time" | "reps" | null;
  counted: number;
  reps: number;
  xpGained: number;
  levelsGained: number;
  gold: number;
  box: BoxType | null;
  shadow: { id: string; name: string; grade: Grade } | null;
  hidden: ClearedHidden[];
}

export interface AriseResult {
  success: boolean;
  attemptsLeft: number;
  shadow: { id: string; name: string; grade: Grade } | null;
  hidden: ClearedHidden[];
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
  hidden: ClearedHidden[];
}

export const completeAwakening = call<AwakeningInputWithCountry, AwakeningResult>("completeAwakening");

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

export interface BodyCheckResult {
  heightCm: number;
  weightKg: number;
  bmi: number;
  bmiBand: BmiBand;
  build: Build;
  previous: { heightCm: number; weightKg: number; bmi: number; build: Build };
}
/** Phase 10: the monthly height and weight check. */
export const logBodyCheck = call<{ heightCm: number; weightKg: number }, BodyCheckResult>("logBodyCheck");
export const updateAppearance = call<Appearance, Appearance>("updateAppearance");
export const setShowBuild = call<{ show: boolean }, { show: boolean }>("setShowBuild");
export const setDisplayName = call<{ name: string }, { name: string; nextChangeAt: number }>("setDisplayName");
export const setLowImpact = call<{ on: boolean; cleared?: boolean }, { lowImpact: boolean }>("setLowImpact");
export const exportMyData = call<Record<string, never>, Record<string, unknown>>("exportMyData");
export const buyCosmetic = call<{ id: string }, { id: string; gold: number }>("buyCosmetic");
export const equipCosmetic = call<{ slot: Slot; id: string | null }, Equipped>("equipCosmetic");

export const openBox = call<{ type: BoxType }, Loot>("openBox");
export const craftElixir = call<Record<string, never>, { elixirs: number }>("craftElixir");
export const drinkElixir = call<{ kind: "streak" | "penalty" }, { applied: "streak-shield" | "penalty-lifted" | "penalty-shield" }>(
  "useElixir",
);
export const startChallenge = call<{ kind: ChallengeKind; ref: string }, Challenge>("startChallenge");
export const submitChallenge = call<{ verification: "camera" | "sensor"; repTimes: number[] }, ChallengeResult>(
  "submitChallenge",
);
export const arise = call<{ bossId: string }, AriseResult>("arise");
export const upgradeShadow = call<{ shadowId: string }, { level: number; power: number }>("upgradeShadow");
export const startRaid = call<{ dungeonId: string; shadowIds: string[] }, { raidId: string; endsAt: number }>("startRaid");
export const claimRaid = call<{ raidId: string }, { gold: number; essence: number }>("claimRaid");

export interface BoardEntry {
  uid: string;
  displayName: string;
  title: string | null;
  rank: Rank;
  level: number;
  power: number;
  weeklyXp: number;
  shadowCount: number;
  country: string | null;
  stats: Record<StatName, number>;
  /** Phase 10: the avatar's look; the build only when the hunter opted in. */
  appearance?: Appearance;
  build?: Build | null;
  /** Phase 11: the title's tier; absent on older entries. */
  titleTier?: Tier | null;
  /** Phase 11: worn outfit, aura and signature emote; absent on older entries. */
  look?: { outfit: string | null; aura: string | null; emote: string | null };
  /** Places moved since last week: positive is up, null is new. */
  change: number | null;
}

export interface MyRank {
  global: number | null;
  country: number | null;
  weekly: number | null;
  previous: number | null;
  flagged: boolean;
  at: number;
}

export const getMyRank = call<Record<string, never>, MyRank>("getMyRank");
export const setCountry = call<{ country: string }, { country: string }>("setCountry");
export const devRefreshBoards = call<Record<string, never>, { boards: string[] }>("devRefreshBoards");

export type DistanceBand = "< 5 km" | "< 10 km" | "< 15 km";

export interface NearbyHunter {
  uid: string;
  displayName: string;
  rank: Rank;
  level: number;
  title: string | null;
  phase: number;
  band: DistanceBand;
}

export interface PartyRunResult extends CardioResult {
  partners: { uid: string; name: string }[];
  bonusXp: number;
  partyHidden: ClearedHidden[];
}

export const setNearby = call<{ enabled: boolean }, { enabled: boolean }>("setNearby");
export const updatePresence = call<{ lat: number; lng: number; acc?: number }, { ok: true }>("updatePresence");
export const getNearbyHunters = call<Record<string, never>, NearbyHunter[]>("getNearbyHunters");
export const sendPresetMessage = call<{ toUid: string; messageId: string }, { ok: true }>("sendPresetMessage");
export const blockHunter = call<{ uid: string }, { blocked: string[] }>("blockHunter");
export const reportHunter = call<{ uid: string; reason: string }, { ok: true }>("reportHunter");
export const sendPartyInvite = call<{ toUid: string }, { partyId: string }>("sendPartyInvite");
export const respondInvite = call<{ partyId: string; accept: boolean }, { joined: boolean }>("respondInvite");
export const leaveParty = call<Record<string, never>, { left: boolean }>("leaveParty");
export const setPartyGoal = call<{ exercise: "pushups" | "squats" | "situps"; target: number }, unknown>("setPartyGoal");
export const submitPartyRun = call<TrackInput & { date: string; taskId: string }, PartyRunResult>("submitPartyRun");

export const allocateStats = call<{ stat: StatName; points: number }, Record<StatName, number>>("allocateStats");

export const enterPenaltyZone = call<Record<string, never>, PenaltyState>("enterPenaltyZone");

export type PenaltyResult =
  | { outcome: "progress"; done: number; target: number }
  | { outcome: "cleared"; hidden: ClearedHidden[] }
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
  hidden: ClearedHidden[];
}

export const submitFeedback = call<{ date: string; answers: { chipId: string; severity: Severity }[] }, FeedbackResult>(
  "submitFeedback",
);

export const trackGearClick = call<{ gearId: string; source: "status-check" | "gear-page" }, { ok: true }>(
  "trackGearClick",
);

/** Emulator only: moves the server clock forward a day and runs the reset. */
export const devAdvanceDay = call<Record<string, never>, { now: number }>("devAdvanceDay");

/** Deletes the account and all its data (Settings). `confirm` must be "DELETE". */
export const deleteAccount = call<{ confirm: "DELETE" }, { deleted: true }>("deleteAccount");
