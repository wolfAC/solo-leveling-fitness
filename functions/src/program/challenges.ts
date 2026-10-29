import shadowCatalog from "../catalog/shadows.json" with { type: "json" };
import type { Rank } from "./leveling.js";
import { secureRng, type Rng } from "./loot.js";

/**
 * Timed challenges and the shadow army (docs/PLAN.md → §4c, §4d, §6): boss
 * fights, Demon Castle floors and Emergency quests are all one camera-verified
 * set with a server-side deadline. Pure.
 */

export type ChallengeExercise = "pushups" | "squats" | "situps";
export type Grade = keyof typeof shadowCatalog.grades;

export interface Boss {
  id: string;
  name: string;
  trigger: { streak?: number; rank?: Rank };
  exercise: ChallengeExercise;
  reps: number;
  seconds: number;
  shadow: { name: string; grade: Grade };
}

export interface Dungeon {
  id: string;
  label: string;
  minPower: number;
  hours: number;
  gold: [number, number];
  essence: [number, number];
}

export const BOSSES = shadowCatalog.bosses as Boss[];
export const DUNGEONS = shadowCatalog.dungeons as Dungeon[];
export const GRADES = shadowCatalog.grades;

const RANK_ORDER: Rank[] = ["E", "D", "C", "B", "A", "S"];

/** Bosses whose milestone the hunter has reached and hasn't fought to the end yet. */
export function availableBosses(h: { rank: Rank; bestStreak: number; finished: string[] }): Boss[] {
  return BOSSES.filter((b) => {
    if (h.finished.includes(b.id)) return false;
    if (b.trigger.rank) return RANK_ORDER.indexOf(h.rank) >= RANK_ORDER.indexOf(b.trigger.rank);
    return h.bestStreak >= (b.trigger.streak ?? Infinity);
  });
}

/** Demon Castle (§4c): 100 floors, a set workout each, a boss every tenth floor. */
export const CASTLE_FLOORS = 100;
const CASTLE_EXERCISES: ChallengeExercise[] = ["pushups", "squats", "situps"];
const CASTLE_BOSS_GRADES: Grade[] = ["elite", "elite", "knight", "knight", "elite-knight", "elite-knight", "commander", "commander", "commander", "marshal"];

export interface CastleFloor {
  floor: number;
  exercise: ChallengeExercise;
  reps: number;
  seconds: number;
  boss: { name: string; grade: Grade } | null;
}

export function castleFloor(floor: number): CastleFloor {
  const isBoss = floor % 10 === 0;
  return {
    floor,
    exercise: CASTLE_EXERCISES[floor % 3],
    reps: Math.min(150, 10 + 2 * floor + (isBoss ? 10 : 0)),
    seconds: Math.min(300, 120 + 2 * floor),
    boss: isBoss
      ? {
          name: floor === CASTLE_FLOORS ? "Baran, the Demon King" : `Demon Noble of Floor ${floor}`,
          grade: CASTLE_BOSS_GRADES[floor / 10 - 1],
        }
      : null,
  };
}

/** Emergency quests (§4d): at most one a day, half of days, 10:00–20:00 local, 15 minutes to answer. */
export const EMERGENCY_CHANCE = 0.5;
export const EMERGENCY_WINDOW_MS = 15 * 60_000;

export interface EmergencyQuest {
  exercise: ChallengeExercise;
  reps: number;
  startsAt: number;
  expiresAt: number;
}

/** Plans tomorrow's Emergency quest, or none. `dayStart` is the UTC ms of local midnight. */
export function planEmergency(dayStart: number, phase: number, lowImpact: boolean, rng: Rng = secureRng): EmergencyQuest | null {
  if (rng() >= EMERGENCY_CHANCE) return null;
  const startsAt = dayStart + 10 * 3_600_000 + Math.floor(rng() * 10 * 60) * 60_000;
  const exercise = CASTLE_EXERCISES[Math.floor(rng() * 3)];
  const reps = (lowImpact ? 10 : 20) + 5 * Math.min(phase, 6);
  return { exercise, reps, startsAt, expiresAt: startsAt + EMERGENCY_WINDOW_MS };
}

/** Arise (the manhwa's extraction): three tries, odds rising with Intelligence. */
export const ARISE_ATTEMPTS = 3;
export function ariseChance(intelligence: number): number {
  return Math.min(0.9, 0.5 + intelligence / 200);
}

export const SHADOW_MAX_LEVEL = 10;
export function shadowPower(grade: Grade, level: number): number {
  return Math.round(GRADES[grade].power * (1 + 0.1 * (level - 1)));
}
/** Essence needed to raise a shadow from `level` to the next. */
export const upgradeCost = (level: number) => level;

export const MAX_ACTIVE_RAIDS = 3;

export function raidReward(d: Dungeon, rng: Rng = secureRng): { gold: number; essence: number } {
  const pick = ([lo, hi]: [number, number]) => lo + Math.floor(rng() * (hi - lo + 1));
  return { gold: pick(d.gold), essence: pick(d.essence) };
}
