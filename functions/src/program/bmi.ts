export type BmiBand = "under" | "normal" | "over" | "obese";

/** Body-mass index, rounded to one decimal. */
export function bmi(heightCm: number, weightKg: number): number {
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** WHO adult categories (docs/PLAN.md → §4 onboarding step 3). */
export function bmiBand(value: number): BmiBand {
  if (value < 18.5) return "under";
  if (value < 25) return "normal";
  if (value < 30) return "over";
  return "obese";
}
