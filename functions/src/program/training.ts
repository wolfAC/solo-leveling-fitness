import equipmentCatalog from "../catalog/equipment.json" with { type: "json" };
import exerciseCatalog from "../catalog/exercises.json" with { type: "json" };
import { TASK_CATEGORY, type AdjustCategory, type QuestTask } from "./progression.js";

/**
 * Home-gym training (docs/PLAN.md → §4 Home-gym equipment unlocks, Load
 * progression). Pure: levels unlock equipment, quests use what is both
 * unlocked and owned, and loads move by the overload and deload rules.
 */

export type Rarity = "base" | "common" | "uncommon" | "rare" | "epic" | "legendary";

export interface Equipment {
  id: string;
  label: string;
  unlockLevel: number;
  rarity: Rarity;
  ownedByDefault?: boolean;
}

export interface LoadRule {
  startRatio: number;
  stepKg: number;
  maxRatio: number;
  perHand: boolean;
}

interface ExerciseBase {
  id: string;
  label: string;
  category: AdjustCategory;
  unit: "reps" | "sec";
  /** Reps (or seconds) per set before adjustments. */
  reps: number;
}

export interface Exercise extends ExerciseBase {
  equipment: string[];
  lowImpactOk: boolean;
  alt?: string;
  load?: LoadRule;
}

export const EQUIPMENT = equipmentCatalog.equipment as Equipment[];
export const EXERCISES = exerciseCatalog.exercises as Exercise[];
const ALTERNATIVES = new Map((exerciseCatalog.alternatives as ExerciseBase[]).map((a) => [a.id, a]));
const EQUIPMENT_BY_ID = new Map(EQUIPMENT.map((e) => [e.id, e]));

/** Ids the hunter can mark as owned (bodyweight is always there). */
export const OWNABLE_EQUIPMENT_IDS = EQUIPMENT.filter((e) => !e.ownedByDefault).map((e) => e.id);

export function unlockedEquipment(level: number): string[] {
  return EQUIPMENT.filter((e) => e.unlockLevel <= level).map((e) => e.id);
}

/** Items granted by going from `from` to `to` (the "Item acquired" notices). */
export function newlyUnlocked(from: number, to: number): Equipment[] {
  return EQUIPMENT.filter((e) => e.unlockLevel > from && e.unlockLevel <= to);
}

/** The level that unlocks an exercise: the latest of its equipment. */
function tier(ex: Exercise): number {
  return Math.max(...ex.equipment.map((id) => EQUIPMENT_BY_ID.get(id)?.unlockLevel ?? Infinity));
}

/** One working set's target load and how it moves. */
export interface TaskLoad {
  kg: number;
  stepKg: number;
  perHand: boolean;
}

/** Equipment exercise in the daily quest. */
export interface TrainingTask extends QuestTask {
  exerciseId: string;
  sets: number;
  perSet: number;
  load: TaskLoad | null;
  /** Set when this is the bodyweight stand-in for an unowned item. */
  standInFor: string | null;
}

export interface LoadState {
  kg: number;
  successStreak: number;
  failStreak: number;
}

export interface TrainingInputs {
  level: number;
  ownedEquipment: string[];
  lowImpact: boolean;
  /** Days since awakening; rotates the exercises. */
  dayIndex: number;
  awakening: boolean;
  bodyKg: number;
  loads: Record<string, LoadState>;
  factors?: Partial<Record<AdjustCategory, number>>;
}

const SETS = 3;
const AWAKENING_SETS = 2;

/**
 * The day's equipment exercises: one from the newest unlocked equipment (so
 * a new item shows up straight away) and, after Awakening Week, one more from
 * a different body area. An item that is unlocked but not owned gives its
 * bodyweight alternative instead.
 */
export function trainingTasks(input: TrainingInputs): TrainingTask[] {
  const unlocked = new Set(unlockedEquipment(input.level));
  const pool = EXERCISES.filter((ex) => ex.equipment.every((id) => unlocked.has(id)) && (!input.lowImpact || ex.lowImpactOk));
  if (pool.length === 0) return [];

  const newestTier = Math.max(...pool.map(tier));
  const newest = pool.filter((ex) => tier(ex) === newestTier);
  const first = newest[input.dayIndex % newest.length];
  const picks = [first];

  if (!input.awakening) {
    const others = pool.filter((ex) => ex !== first && ex.category !== first.category);
    if (others.length > 0) picks.push(others[input.dayIndex % others.length]);
  }

  const owned = new Set(["bodyweight", ...input.ownedEquipment]);
  const sets = input.awakening ? AWAKENING_SETS : SETS;
  return picks.map((ex) => {
    const has = ex.equipment.every((id) => owned.has(id));
    const alt = ex.alt ? ALTERNATIVES.get(ex.alt) : undefined;
    const shown: ExerciseBase = has || !alt ? ex : alt;
    const factor = input.factors?.[shown.category] ?? 1;
    const perSet = Math.max(1, Math.round(shown.reps * factor));
    const load =
      has && ex.load
        ? { kg: input.loads[ex.id]?.kg ?? startKg(ex.load, input.bodyKg), stepKg: ex.load.stepKg, perHand: ex.load.perHand }
        : null;
    return {
      id: `x-${shown.id}`,
      kind: "strength",
      label: shown.label,
      category: shown.category,
      target: sets * perSet,
      unit: shown.unit,
      exerciseId: ex.id,
      sets,
      perSet,
      load,
      standInFor: has ? null : ex.id,
    };
  });
}

/** A light first load: a share of body weight, rounded down to the step. */
export function startKg(rule: LoadRule, bodyKg: number): number {
  return Math.max(rule.stepKg, Math.floor((bodyKg * rule.startRatio) / rule.stepKg) * rule.stepKg);
}

/** The heaviest believable load for this hunter: grows with level up to the exercise's ratio. */
export function maxKg(rule: LoadRule, bodyKg: number, level: number): number {
  return bodyKg * rule.maxRatio * Math.min(1, 0.5 + level / 100);
}

export const SESSIONS_TO_PROGRESS = 2;

/**
 * Overload and deload (§4 Load progression): two successful sessions in a
 * row add one step; two failed ones take one off.
 */
export function nextLoad(state: LoadState, success: boolean, stepKg: number): LoadState {
  if (success) {
    const streak = state.successStreak + 1;
    if (streak >= SESSIONS_TO_PROGRESS) return { kg: round2(state.kg + stepKg), successStreak: 0, failStreak: 0 };
    return { ...state, successStreak: streak, failStreak: 0 };
  }
  const streak = state.failStreak + 1;
  if (streak >= SESSIONS_TO_PROGRESS) {
    return { kg: Math.max(stepKg, round2(state.kg - stepKg)), successStreak: 0, failStreak: 0 };
  }
  return { ...state, failStreak: streak, successStreak: 0 };
}

export type LoadCheck = { ok: true; suspicious: boolean } | { ok: false };

/**
 * Weight can't be truly verified (§3a), so it is bounded: anything over the
 * level-scaled body-weight limit is refused, and a jump of more than two
 * steps over the target is marked suspicious.
 */
export function checkLoad(kg: number, target: TaskLoad, rule: LoadRule, bodyKg: number, level: number): LoadCheck {
  if (kg > maxKg(rule, bodyKg, level)) return { ok: false };
  return { ok: true, suspicious: kg > target.kg + 2 * target.stepKg };
}

export function exerciseById(id: string): Exercise | undefined {
  return EXERCISES.find((e) => e.id === id);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Status Check areas for the day's tasks (§4b): each task's body area, plus
 * "weights" after a loaded exercise and "grip" after work on the pull-up bar.
 */
export function trainedAreas(tasks: (QuestTask & Partial<TrainingTask>)[]): string[] {
  const areas = new Set<string>(["general"]);
  for (const t of tasks) {
    const category = t.category ?? TASK_CATEGORY[t.id];
    if (category) areas.add(category);
    if (t.load) areas.add("weights");
    const ex = t.exerciseId && !t.standInFor ? exerciseById(t.exerciseId) : undefined;
    if (ex?.equipment.includes("pull-up-bar")) areas.add("grip");
  }
  return [...areas];
}
