import { randomInt } from "node:crypto";

import type { QuestTask } from "./progression.js";

/**
 * Overachievement rewards and loot boxes (docs/PLAN.md → §4c). The tables
 * live only here, on the server; clients see what a box gave, never the odds.
 * Boxes are never sold for money.
 */

export type BoxType = "random" | "blessed";
/** Uniform in [0, 1). */
export type Rng = () => number;

/** Crypto-backed rng for production rolls. */
export const secureRng: Rng = () => randomInt(0, 1_000_000) / 1_000_000;

export interface Loot {
  gold: number;
  /** Shadow upgrade material. */
  essence: number;
  statPoints: number;
  castleKeys: number;
  elixirParts: number;
  cosmetic: string | null;
}

export const COSMETICS = ["crimson-aura", "frost-aura", "gold-trim", "shadow-cloak"] as const;

const between = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const empty = (): Loot => ({ gold: 0, essence: 0, statPoints: 0, castleKeys: 0, elixirParts: 0, cosmetic: null });

/** Random Box: gold, plus essence (60%) or a stat point (40%). */
function rollRandom(rng: Rng): Loot {
  const loot = { ...empty(), gold: between(rng, 100, 300) };
  if (rng() < 0.6) loot.essence = between(rng, 1, 3);
  else loot.statPoints = 1;
  return loot;
}

/** Blessed Random Box: more gold, plus a castle key (40%), an Elixir ingredient (45%) or a cosmetic (15%). */
function rollBlessed(rng: Rng): Loot {
  const loot = { ...empty(), gold: between(rng, 500, 1000) };
  const r = rng();
  if (r < 0.4) loot.castleKeys = 1;
  else if (r < 0.85) loot.elixirParts = 1;
  else loot.cosmetic = COSMETICS[Math.floor(rng() * COSMETICS.length)];
  return loot;
}

export function rollBox(type: BoxType, rng: Rng = secureRng): Loot {
  return type === "blessed" ? rollBlessed(rng) : rollRandom(rng);
}

export const BLESSED_CHANCE = 0.1;
/** Every 5th Overachievement without a Blessed box guarantees one. */
export const BLESSED_GUARANTEE = 5;

/**
 * Which box an Overachievement earns. `sinceBlessed` counts earlier
 * Overachievements since the last Blessed box.
 */
export function overachievementBox(sinceBlessed: number, rng: Rng = secureRng): { box: BoxType; sinceBlessed: number } {
  const blessed = sinceBlessed + 1 >= BLESSED_GUARANTEE || rng() < BLESSED_CHANCE;
  return blessed ? { box: "blessed", sinceBlessed: 0 } : { box: "random", sinceBlessed: sinceBlessed + 1 };
}

/** The manhwa's daily quest: these count double for an Overachievement. */
const CORE_TASKS = new Set(["cardio", "pushups", "situps", "squats"]);

type TaskProgress = Pick<QuestTask, "id" | "target"> & { done: number; verifiedDone?: number };

/**
 * 2× the target on every core task, all of it verified (camera reps and GPS
 * distance); equipment exercises only need finishing.
 */
export function isOverachieved(tasks: TaskProgress[]): boolean {
  return tasks.every((t) =>
    CORE_TASKS.has(t.id) ? (t.verifiedDone ?? 0) >= 2 * t.target - 1e-9 : t.done >= t.target,
  );
}

/** True once every core task reaches 1×: the "Bonus objective available" moment. */
export function bonusObjectiveOpen(tasks: TaskProgress[]): boolean {
  return tasks.filter((t) => CORE_TASKS.has(t.id)).every((t) => t.done >= t.target);
}

export const OVERACHIEVE_WEEK_LIMIT = 2;
const WEEK_MS = 7 * 86_400_000;
const PAIN_WINDOW_DAYS = 2;

export type OverachieveBlock = "awakening" | "low-impact" | "recent-pain" | "weekly-limit";

/** The §4c safety limits on pushing for double. */
export function overachieveBlock(h: {
  awakening: boolean;
  lowImpact: boolean;
  /** Status Check pain, newest first. Any pain blocks; severity isn't kept. */
  recentPain: { date: string; chips: string[] }[];
  today: string;
  /** Times of earlier Overachievements. */
  log: number[];
  now: number;
}): OverachieveBlock | null {
  if (h.awakening) return "awakening";
  if (h.lowImpact) return "low-impact";
  const painful = h.recentPain.some(
    (p) => p.chips.length > 0 && (Date.parse(h.today) - Date.parse(p.date)) / 86_400_000 <= PAIN_WINDOW_DAYS,
  );
  if (painful) return "recent-pain";
  if (h.log.filter((t) => h.now - t < WEEK_MS).length >= OVERACHIEVE_WEEK_LIMIT) return "weekly-limit";
  return null;
}

/** Elixir of Life: three ingredients make one. */
export const ELIXIR_PARTS = 3;
