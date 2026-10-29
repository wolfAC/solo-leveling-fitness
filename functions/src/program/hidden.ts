import hiddenCatalog from "../secret/hiddenQuests.json" with { type: "json" };
import type { BoxType } from "./loot.js";

/**
 * Hidden quests (docs/PLAN.md → §4d). The list lives in src/secret/, which
 * is never copied to the web app, so a hunter only learns a quest exists when
 * it clears. Pure: callers pass the hunter's counters and what just happened.
 */

type Condition =
  | { type: "earlyDays"; days: number; beforeHour: number }
  | { type: "nightRun"; minKm: number; afterHour: number }
  | { type: "penaltyFast"; fraction: number }
  | { type: "lifetime"; stat: keyof Lifetime; gte: number }
  | { type: "overachieveStreak"; n: number }
  | { type: "returnAfter"; days: number }
  | { type: "streak"; gte: number }
  | { type: "trialPassed" }
  | { type: "statusChecks"; gte: number }
  | { type: "emergencies"; gte: number }
  | { type: "shadows"; gte: number }
  | { type: "castleFloor"; gte: number }
  | { type: "partyRuns"; gte: number }
  | { type: "partyWithHigherRank" };

export interface HiddenQuest {
  id: string;
  title: string;
  condition: Condition;
  reward: { box: BoxType };
}

export const HIDDEN_QUESTS = hiddenCatalog.quests as HiddenQuest[];

export interface Lifetime {
  pushups: number;
  situps: number;
  squats: number;
  km: number;
}

/** Counters kept on the hunter document for these checks. */
export interface HiddenCounters {
  lifetime: Lifetime;
  /** Distinct local dates with training logged before the early hour (last 10). */
  earlyDates: string[];
  streak: number;
  overachieveStreak: number;
  statusChecks: number;
  emergencies: number;
  shadows: number;
  castleFloor: number;
  trialsPassed: number;
  partyRuns: number;
}

/** What just happened, from the callable that is checking. */
export interface HiddenEvent {
  /** Local hour (0–23) of the event. */
  localHour?: number;
  /** A GPS run just logged. */
  runKm?: number;
  /** A Penalty Zone just cleared: share of its time used. */
  penaltyFraction?: number;
  /** A quest just completed this many days after the last completed one. */
  daysSinceLastQuest?: number;
  /** A party run just matched with a higher-ranked member. */
  partyWithHigherRank?: boolean;
}

export const emptyCounters = (): HiddenCounters => ({
  lifetime: { pushups: 0, situps: 0, squats: 0, km: 0 },
  earlyDates: [],
  streak: 0,
  overachieveStreak: 0,
  statusChecks: 0,
  emergencies: 0,
  shadows: 0,
  castleFloor: 0,
  trialsPassed: 0,
  partyRuns: 0,
});

function met(c: Condition, s: HiddenCounters, e: HiddenEvent): boolean {
  switch (c.type) {
    case "earlyDays":
      return s.earlyDates.length >= c.days;
    case "nightRun":
      return (e.runKm ?? 0) >= c.minKm && (e.localHour ?? -1) >= c.afterHour;
    case "penaltyFast":
      return e.penaltyFraction !== undefined && e.penaltyFraction < c.fraction;
    case "lifetime":
      return s.lifetime[c.stat] >= c.gte;
    case "overachieveStreak":
      return s.overachieveStreak >= c.n;
    case "returnAfter":
      return (e.daysSinceLastQuest ?? 0) >= c.days;
    case "streak":
      return s.streak >= c.gte;
    case "trialPassed":
      return s.trialsPassed > 0;
    case "statusChecks":
      return s.statusChecks >= c.gte;
    case "emergencies":
      return s.emergencies >= c.gte;
    case "shadows":
      return s.shadows >= c.gte;
    case "castleFloor":
      return s.castleFloor >= c.gte;
    case "partyRuns":
      return s.partyRuns >= c.gte;
    case "partyWithHigherRank":
      return e.partyWithHigherRank === true;
  }
}

/** Quests that clear now and haven't cleared before. Each clears exactly once. */
export function newlyCleared(counters: HiddenCounters, event: HiddenEvent, cleared: Record<string, unknown>): HiddenQuest[] {
  return HIDDEN_QUESTS.filter((q) => !(q.id in cleared) && met(q.condition, counters, event));
}

/** Adds today to the early-training dates if this happened before the cut-off hour. */
export function noteEarly(dates: string[], today: string, localHour: number): string[] {
  const early = HIDDEN_QUESTS.find((q) => q.condition.type === "earlyDays")?.condition as { beforeHour: number } | undefined;
  if (!early || localHour >= early.beforeHour || dates.includes(today)) return dates;
  return [today, ...dates].slice(0, 10);
}
