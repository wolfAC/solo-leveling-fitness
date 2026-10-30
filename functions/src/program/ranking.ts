/**
 * Hunter rankings (docs/PLAN.md → §5 rankings, §6). Pure.
 *
 * Only verified effort ranks: "ranked XP" comes from camera-, sensor- and
 * GPS-checked work, without the Awakening Week multiplier, and is capped per
 * day. Power is ranked XP plus the shadow army, so manual entries can never
 * lift anyone up the boards.
 */

import type { Appearance, Build } from "./avatar.js";

/** Ranked XP a hunter can add in one local day (§6 anti-cheat: daily caps). */
export const RANKED_XP_DAILY_CAP = 600;
/** A week this far above a full-cap week can't be real: flag for review. */
export const WEEKLY_FLAG_XP = RANKED_XP_DAILY_CAP * 7;

export interface RankState {
  /** Lifetime ranked XP. */
  xp: number;
  /** Today's ranked XP, for the cap. */
  day: { date: string; xp: number };
  /** This week's ranked XP. */
  week: { id: string; xp: number };
}

export const emptyRankState = (): RankState => ({ xp: 0, day: { date: "", xp: 0 }, week: { id: "", xp: 0 } });

/** ISO-8601 week id in UTC, e.g. "2026-W44". Weeks close Monday 00:00 UTC. */
export function weekIdFor(at: number): string {
  const d = new Date(at);
  const day = d.getUTCDay() || 7; // Monday 1 … Sunday 7
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - day);
  const year = new Date(thursday).getUTCFullYear();
  const week = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** The week before `weekId`'s week, from an instant inside it. */
export const previousWeekId = (at: number) => weekIdFor(at - 7 * 86_400_000);

/** Adds verified XP, trimmed to the daily cap; returns the new state and what counted. */
export function addRankedXp(state: RankState, amount: number, today: string, now: number): { state: RankState; counted: number } {
  const day = state.day.date === today ? state.day : { date: today, xp: 0 };
  const weekId = weekIdFor(now);
  const week = state.week.id === weekId ? state.week : { id: weekId, xp: 0 };
  const counted = Math.max(0, Math.min(amount, RANKED_XP_DAILY_CAP - day.xp));
  return {
    counted,
    state: { xp: state.xp + counted, day: { date: today, xp: day.xp + counted }, week: { id: weekId, xp: week.xp + counted } },
  };
}

export function power(rankedXp: number, shadowPower: number): number {
  return Math.floor(rankedXp / 10) + shadowPower;
}

/** One row of a saved board. */
export interface BoardEntry {
  uid: string;
  displayName: string;
  title: string | null;
  /** Phase 11: the title's tier, for its colour (hidden titles aren't named in the public catalog). */
  titleTier: string | null;
  rank: string;
  level: number;
  power: number;
  weeklyXp: number;
  shadowCount: number;
  country: string | null;
  stats: Record<string, number>;
  /** Phase 10: the avatar's look, and its build only when the hunter opted in. */
  appearance: Appearance;
  build: Build | null;
  /** Phase 11: the worn outfit, aura and signature emote (ids; null = default). */
  look: { outfit: string | null; aura: string | null; emote: string | null };
  /** Places moved since last week's snapshot: positive is up, null is new. */
  change: number | null;
}

/** Ranks rows already sorted best first, with movement against last week's positions. */
export function buildBoard<T extends Omit<BoardEntry, "change">>(rows: T[], lastWeek: Record<string, number>): (T & { change: number | null })[] {
  return rows.map((row, i) => {
    const before = lastWeek[row.uid];
    return { ...row, change: before === undefined ? null : before - (i + 1) };
  });
}

/** Weekly titles (§6 weeklyRankingClose). */
export const NATIONAL_LEVEL_TITLE = "National Level Hunter";
export const NATIONAL_LEVEL_TOP = 10;
export const countryTitle = (country: string) => `Top Hunter of ${country}`;
