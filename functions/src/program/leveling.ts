export type Rank = "E" | "D" | "C" | "B" | "A" | "S";

export const STAT_POINTS_PER_LEVEL = 3;

/**
 * XP needed to go from `level` to `level + 1`. Awakening Week uses a gentle
 * linear curve so a new hunter reaches about Lv 6–8 in week 1; from day 8
 * the steeper 100·level^1.6 curve slows levels down (§4 Awakening Week).
 */
export function xpToNext(level: number, awakening: boolean): number {
  return Math.round(awakening ? 100 * level : 100 * level ** 1.6);
}

export interface LevelResult {
  level: number;
  xp: number;
  levelsGained: number;
  freePointsGained: number;
}

/** Adds XP to a hunter, carrying the remainder across as many levels as it covers. */
export function addXp(level: number, xp: number, gained: number, awakening: boolean): LevelResult {
  let lv = level;
  let rest = xp + gained;
  while (rest >= xpToNext(lv, awakening)) {
    rest -= xpToNext(lv, awakening);
    lv += 1;
  }
  const levelsGained = lv - level;
  return { level: lv, xp: rest, levelsGained, freePointsGained: levelsGained * STAT_POINTS_PER_LEVEL };
}

/** Hunter rank by level, matching the cardio-phase table in §4. */
export function rankForLevel(level: number): Rank {
  if (level <= 10) return "E";
  if (level <= 20) return "D";
  if (level <= 35) return "C";
  if (level <= 50) return "B";
  if (level <= 70) return "A";
  return "S";
}
