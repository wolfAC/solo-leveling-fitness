import catalog from "@/data/appearance.json";
import type { Hunter } from "@/lib/game";

/**
 * The 3D avatar's look and build (docs/PLAN.md → Phase 10). Mirrors
 * functions/src/program/avatar.ts; the catalogue is synced from functions.
 */
export interface Appearance {
  base: string;
  hairStyle: string;
  hairColor: string;
  facialHair: string;
  eyeColor: string;
  skinTone: string;
}

export type Build = "lean" | "fit" | "heavier" | "heaviest";

export const APPEARANCE_CATALOG = catalog;
export const DEFAULT_APPEARANCE: Appearance = catalog.defaults;

export const BUILD_LABEL: Record<Build, string> = {
  lean: "Lean build",
  fit: "Fit build",
  heavier: "Heavier build",
  heaviest: "Heaviest build",
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** WHO bands, blended: `lean` 0 at BMI 18.5 → 1 at 15; `heavy` 0 at 25 → 0.5 at 30 → 1 at 40. */
export function buildFromBmi(bmi: number): { build: Build; lean: number; heavy: number } {
  const lean = clamp01((18.5 - bmi) / 3.5);
  const heavy = bmi < 30 ? clamp01((bmi - 25) / 10) : clamp01(0.5 + (bmi - 30) / 20);
  const build: Build = bmi < 18.5 ? "lean" : bmi < 25 ? "fit" : bmi < 30 ? "heavier" : "heaviest";
  return { build, lean: Math.round(lean * 100) / 100, heavy: Math.round(heavy * 100) / 100 };
}

/** Model scale against a 175 cm reference, clamped to the onboarding range. */
export function heightScale(heightCm: number): number {
  return Math.min(230, Math.max(120, heightCm)) / 175;
}

const RANKS = ["E", "D", "C", "B", "A", "S"];

/** Muscle definition 0–1: grows with strength, vitality and rank as the hunter trains. */
export function muscleFor(h: Pick<Hunter, "rank" | "stats">): number {
  const s = h.stats as Record<string, number>;
  const trained = clamp01(((s.strength ?? 10) + (s.vitality ?? 10) - 20) / 160);
  const rank = Math.max(0, RANKS.indexOf(h.rank)) / (RANKS.length - 1);
  return Math.round(clamp01(trained * 0.6 + rank * 0.4) * 100) / 100;
}

/** What the avatar shows publicly: the real build only when the player opts in. */
export function publicBody(showBuild: boolean, heightCm: number, bmi: number) {
  return showBuild ? { heightCm, bmi } : { heightCm: 175, bmi: 22 };
}
