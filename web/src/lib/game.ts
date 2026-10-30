// Client view of the documents Cloud Functions write. The server is the
// source of truth (functions/src/hunters/model.ts); keep the two in step.

import equipmentCatalog from "@/data/equipment.json";
import exerciseCatalog from "@/data/exercises.json";
import questsCatalog from "@/data/quests.json";
import shadowCatalog from "@/data/shadows.json";
import type { Appearance } from "@/lib/avatar";
import type { Equipped } from "@/lib/cosmetics";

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
  ownedEquipment: string[];
  unlockedEquipment?: Record<string, number>;
  loads?: Record<string, { kg: number; successStreak: number; failStreak: number }>;
  lastWeighInDate?: string | null;
  /** Phase 10: the 3D avatar's look, the last monthly body check, and whether others see the real build. */
  appearance?: Appearance;
  lastBodyCheckAt?: number;
  showBuild?: boolean;

  wallet?: { gold: number; essence: number };
  items?: { castleKeys: number; elixirParts: number; elixirs: number };
  boxes?: { random: number; blessed: number };
  cosmetics?: string[];
  /** Phase 11: worn outfit, aura, signature emote and title. */
  equipped?: Equipped;
  /** Phase 12: last rename (once a week). */
  nameChangedAt?: number;
  titles?: string[];
  shields?: { streak: number; penalty: number };
  hiddenCleared?: Record<string, { title: string; at: number }>;
  bestStreak?: number;
  bosses?: { finished: string[]; defeated: Record<string, { attemptsLeft: number }> };
  castle?: { unlocked: boolean; floor: number };
  challenge?: Challenge | null;
  emergency?: { exercise: ChallengeExercise; reps: number; startsAt: number; expiresAt: number; status: "open" | "done" } | null;
  activeRaids?: number;
  recentPain?: { date: string; chips: string[] }[];
  country?: string | null;
  nearbyEnabled?: boolean;
  blocked?: string[];
  partyId?: string | null;
  ranked?: { xp: number; day: { date: string; xp: number }; week: { id: string; xp: number } };
  shadowPower?: number;
  overachieve?: { log: number[]; sinceBlessed: number; streak: number; lastDate: string | null };
}

const CORE_TASKS = new Set(["cardio", "pushups", "situps", "squats"]);
export const isCoreTask = (id: string) => CORE_TASKS.has(id);

/**
 * Whether today's Overachievement can still pay out: mirrors
 * functions/src/program/loot.ts → overachieveBlock, for showing the bonus
 * objective. The server decides.
 */
export function overachieveOpen(h: Hunter, quest: Quest, now: number): boolean {
  if (quest.overachieved || quest.awakeningDay !== null || h.program.lowImpact) return false;
  const pain = (h.recentPain ?? []).some(
    (p) => p.chips.length > 0 && (Date.parse(quest.date) - Date.parse(p.date)) / 86_400_000 <= 2,
  );
  if (pain) return false;
  return (h.overachieve?.log ?? []).filter((t) => now - t < 7 * 86_400_000).length < 2;
}

export type ChallengeExercise = "pushups" | "squats" | "situps";
export type ChallengeKind = "boss" | "castle" | "emergency";

export interface Challenge {
  kind: ChallengeKind;
  ref: string;
  exercise: ChallengeExercise;
  reps: number;
  startedAt: number;
  endsAt: number;
}

export type Grade = keyof typeof shadowCatalog.grades;

export interface Shadow {
  id: string;
  name: string;
  grade: Grade;
  level: number;
  power: number;
  source: string;
  raidId: string | null;
}

export interface Raid {
  id: string;
  dungeonId: string;
  shadowIds: string[];
  power: number;
  startedAt: number;
  endsAt: number;
  status: "active" | "claimed";
}

/** Bosses, grades and gates, from the shared catalog (functions/src/catalog/shadows.json). */
export const BOSSES = shadowCatalog.bosses;
export const DUNGEONS = shadowCatalog.dungeons;
export const GRADES = shadowCatalog.grades;
export const HIDDEN_QUEST_COUNT = questsCatalog.hiddenQuestCount;
export const SHADOW_MAX_LEVEL = 10;

const RANK_ORDER: Rank[] = ["E", "D", "C", "B", "A", "S"];

/** Bosses on offer: mirrors functions/src/program/challenges.ts → availableBosses. */
export function availableBosses(h: Hunter) {
  const finished = h.bosses?.finished ?? [];
  return BOSSES.filter((b) => {
    if (finished.includes(b.id)) return false;
    const t = b.trigger as { rank?: Rank; streak?: number };
    if (t.rank) return RANK_ORDER.indexOf(h.rank) >= RANK_ORDER.indexOf(t.rank);
    return (h.bestStreak ?? 0) >= (t.streak ?? Infinity);
  });
}

/** Demon Castle floor, mirrored from challenges.ts → castleFloor for display. */
export function castleFloor(floor: number) {
  const isBoss = floor % 10 === 0;
  return {
    floor,
    exercise: (["pushups", "squats", "situps"] as const)[floor % 3],
    reps: Math.min(150, 10 + 2 * floor + (isBoss ? 10 : 0)),
    seconds: Math.min(300, 120 + 2 * floor),
    boss: isBoss ? (floor === 100 ? "Baran, the Demon King" : `Demon Noble of Floor ${floor}`) : null,
  };
}

export const EXERCISE_NAME: Record<ChallengeExercise, string> = { pushups: "Push-ups", squats: "Squats", situps: "Sit-ups" };

export interface WeighIn {
  date: string;
  weightKg: number;
  bmi: number;
  bmiBand: BmiBand;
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
export const PHASE_MIN_LEVEL: Record<number, number> = { 2: 6, 3: 11, 4: 21, 5: 36, 6: 51, 7: 71 };
export const TRIAL_MIN_DAYS = 10;

/** Days between monthly body checks (height and weight); mirrors functions BODY_CHECK_DAYS. */
export const BODY_CHECK_DAYS = 30;

/**
 * Whether the monthly body check is due (phase 10). Hunters from before it
 * count from their last weigh-in, or from awakening.
 */
export function bodyCheckDue(h: Hunter, now: number): boolean {
  const last = h.lastBodyCheckAt ?? Date.parse(h.lastWeighInDate ?? h.awakeningStartedOn);
  return now - last >= BODY_CHECK_DAYS * 86_400_000;
}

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
  category?: string;
  target: number;
  unit: "reps" | "km" | "sec";
  done: number;
  verifiedDone?: number;
  verification: Verification;
  runs?: RunRecord[];
  completedAt: number | null;
  /** Equipment exercises only. */
  exerciseId?: string;
  sets?: number;
  perSet?: number;
  load?: { kg: number; stepKg: number; perHand: boolean } | null;
  standInFor?: string | null;
  setsLogged?: { amount: number; kg: number | null; at: number }[];
}

export interface Quest {
  date: string;
  phase: number;
  awakeningDay: number | null;
  tasks: QuestTask[];
  status: "active" | "completed" | "failed" | "rest";
  feedbackSubmitted: boolean;
  overachieved?: boolean;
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

export type Rarity = "base" | "common" | "uncommon" | "rare" | "epic" | "legendary";

export interface EquipmentItem {
  id: string;
  label: string;
  unlockLevel: number;
  rarity: Rarity;
  ownedByDefault?: boolean;
}

export interface ExerciseInfo {
  id: string;
  label: string;
  equipment: string[];
  category: string;
  unit: "reps" | "sec";
  reps: number;
  alt?: string;
  load?: { perHand: boolean };
}

/** Home-gym items, from the shared catalog (functions/src/catalog/equipment.json). */
export const ALL_EQUIPMENT = equipmentCatalog.equipment as EquipmentItem[];
/** Items a hunter can mark as owned; bodyweight is always there. */
export const EQUIPMENT = ALL_EQUIPMENT.filter((e) => !e.ownedByDefault);
export const EXERCISES = exerciseCatalog.exercises as ExerciseInfo[];
export const EXERCISE_LABEL = new Map(
  [...exerciseCatalog.exercises, ...exerciseCatalog.alternatives].map((e) => [e.id, e.label]),
);

/**
 * Status Check areas for the day's tasks, mirrored from
 * functions/src/program/training.ts → trainedAreas.
 */
export function trainedAreas(tasks: QuestTask[]): Set<string> {
  const areas = new Set<string>(["general"]);
  for (const t of tasks) {
    const category = t.category ?? TASK_CATEGORY[t.id];
    if (category) areas.add(category);
    if (t.load) areas.add("weights");
    const ex = t.exerciseId && !t.standInFor ? EXERCISES.find((e) => e.id === t.exerciseId) : undefined;
    if (ex?.equipment.includes("pull-up-bar")) areas.add("grip");
  }
  return areas;
}

/** The device's region ("en-IN" → "IN"), as a default for the country board. */
export function localeCountry(): string | undefined {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && /^[A-Z]{2}$/.test(region) ? region : undefined;
  } catch {
    return undefined;
  }
}

/** "India" for "IN", in the device's language. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames([navigator.language], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Preset messages, mirrored from functions/src/program/party.ts (§4e: no free text). */
export const PRESET_MESSAGES: Record<string, string> = {
  "run-tomorrow": "Run together tomorrow, 6 am?",
  "leg-day": "Gym-free leg day?",
  "good-work": "Good work, Hunter.",
  "party-up": "Want to form a party?",
  "goal-push": "Let's finish the party goal.",
};

export interface Party {
  leader: string;
  members: string[];
  names: Record<string, string>;
  ranks: Record<string, Rank>;
  invites: string[];
  goal: { exercise: ChallengeExercise; target: number; progress: Record<string, number>; total: number; expiresAt: number; done: boolean } | null;
}

export interface InboxItem {
  id: string;
  kind: "message" | "invite";
  fromUid: string;
  fromName: string;
  messageId?: string;
  partyId?: string;
  at: number;
}
