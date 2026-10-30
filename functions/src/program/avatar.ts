import catalog from "../catalog/appearance.json" with { type: "json" };

/**
 * The 3D avatar's look and build (docs/PLAN.md → Phase 10). The look is the
 * player's choice; the build comes from their BMI so the avatar matches them.
 * Mirrored in web/src/lib/avatar.ts.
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

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * WHO bands, blended so the body changes a little with each check: `lean`
 * rises from 0 at BMI 18.5 to 1 at 15; `heavy` from 0 at 25 to 0.5 at 30 and
 * 1 at 40.
 */
export function buildFromBmi(bmi: number): { build: Build; lean: number; heavy: number } {
  const lean = clamp01((18.5 - bmi) / 3.5);
  const heavy = bmi < 30 ? clamp01((bmi - 25) / 10) : clamp01(0.5 + (bmi - 30) / 20);
  const build: Build = bmi < 18.5 ? "lean" : bmi < 25 ? "fit" : bmi < 30 ? "heavier" : "heaviest";
  return { build, lean: Math.round(lean * 100) / 100, heavy: Math.round(heavy * 100) / 100 };
}
