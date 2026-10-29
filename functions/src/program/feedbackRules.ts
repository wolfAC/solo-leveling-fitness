import feedbackCatalog from "../catalog/feedback.json" with { type: "json" };
import gearCatalog from "../catalog/gear.json" with { type: "json" };
import type { BmiBand } from "./bmi.js";
import type { AdjustCategory, QuestAdjustments } from "./progression.js";

/**
 * Daily Status Check rules (docs/PLAN.md → §4b): turns the chips a hunter
 * ticked into tomorrow's quest changes, recovery tips and gear cards, or a
 * safety stop. Pure; `submitFeedback` stores what it returns.
 */

export type Severity = "mild" | "moderate" | "sharp";

export interface Answer {
  chipId: string;
  severity: Severity;
}

export interface SafetyStop {
  reason: "red-flag" | "repeated-pain";
  chipIds: string[];
}

export interface FeedbackOutcome {
  adjustments: QuestAdjustments | null;
  tips: string[];
  gear: string[];
  stop: SafetyStop | null;
  /** Pain chips from today, kept for the repeated-pain check. */
  painChips: string[];
}

export interface FeedbackContext {
  bmiBand: BmiBand;
  phase: number;
  /** Pain chips from the previous days' checks, newest first. */
  recentPain: { date: string; chips: string[] }[];
  today: string;
}

interface ChipRule {
  /** [mild, moderate] multipliers per category. */
  scale?: Partial<Record<AdjustCategory | "all", [number, number]>>;
  forceWalk?: boolean;
  swap?: { taskId: string; label: string };
  tips?: string[];
}

const RULES: Record<string, ChipRule> = {
  "legs-sore": { scale: { cardio: [0.9, 0.8] }, tips: ["foam-roll"] },
  "calves-tight": { scale: { cardio: [0.95, 0.85] }, tips: ["calf-stretch"] },
  "shin-pain": { scale: { cardio: [0.85, 0.7] }, forceWalk: true, tips: ["shin-care"] },
  "knee-pain": { scale: { cardio: [0.85, 0.7], lower: [0.9, 0.7] }, forceWalk: true, tips: ["knee-care"] },
  "foot-arch-pain": { scale: { cardio: [0.9, 0.8] }, tips: ["foot-roll"] },
  blisters: { scale: { cardio: [1, 0.9] } },
  "side-stitch": { tips: ["breathing"] },
  "out-of-breath": { scale: { cardio: [0.95, 0.9] }, tips: ["breathing"] },
  "quads-glutes-sore": { scale: { lower: [0.9, 0.8] }, tips: ["foam-roll"] },
  "knee-discomfort": { scale: { lower: [0.85, 0.7] }, tips: ["knee-care"] },
  "hip-tight": { tips: ["hip-opener"] },
  "lower-back-tight": { scale: { lower: [0.95, 0.85] }, tips: ["back-mobility"] },
  "chest-arms-sore": { scale: { upper: [0.9, 0.8] }, tips: ["foam-roll"] },
  "shoulder-pain": { scale: { upper: [0.8, 0.6] }, tips: ["shoulder-care"] },
  "wrist-pain": { scale: { upper: [0.9, 0.8] }, swap: { taskId: "pushups", label: "Knuckle push-ups" }, tips: ["wrist-care"] },
  "elbow-pain": { scale: { upper: [0.85, 0.7] } },
  "abs-sore": { scale: { core: [0.9, 0.8] } },
  "lower-back-pain": { scale: { core: [0.8, 0.6], lower: [0.9, 0.8] }, tips: ["back-mobility"] },
  "neck-strain": { scale: { core: [0.9, 0.8] }, tips: ["neck-care"] },
  "hands-raw": { tips: ["grip-care"] },
  "forearms-tight": { tips: ["foam-roll"] },
  "shoulder-pinch": { tips: ["shoulder-care"] },
  "wrist-strain": { tips: ["wrist-care"] },
  "grip-slipping": { tips: ["grip-care"] },
  "back-after-lifts": { tips: ["back-mobility"] },
  tired: { scale: { all: [0.9, 0.85] }, tips: ["sleep-first"] },
  "slept-badly": { scale: { all: [0.9, 0.85] }, tips: ["sleep-first"] },
};

/** Any of these, at any severity, stops the next quest (§4b → Safety). */
const RED_FLAGS = new Set(["chest-pain", "dizzy"]);
const MAX_GEAR = 3;
const REPEAT_DAYS = 3;

const CHIPS = new Map(feedbackCatalog.chips.map((c) => [c.id, c]));
const CATEGORIES: AdjustCategory[] = ["cardio", "lower", "upper", "core"];

export function isKnownChip(id: string): boolean {
  return CHIPS.has(id);
}

export function evaluateFeedback(answers: Answer[], ctx: FeedbackContext): FeedbackOutcome {
  const chipIds = [...new Set(answers.map((a) => a.chipId))];
  const painChips = chipIds.filter((id) => CHIPS.get(id)?.pain);

  const redFlags = answers.filter((a) => RED_FLAGS.has(a.chipId) || a.severity === "sharp").map((a) => a.chipId);
  if (redFlags.length > 0) {
    return { adjustments: null, tips: [], gear: [], stop: { reason: "red-flag", chipIds: [...new Set(redFlags)] }, painChips };
  }

  const repeated = painChips.filter((id) => painOnConsecutiveDays(id, ctx));
  if (repeated.length > 0) {
    return { adjustments: null, tips: [], gear: [], stop: { reason: "repeated-pain", chipIds: repeated }, painChips };
  }

  const factors: Record<AdjustCategory, number> = { cardio: 1, lower: 1, upper: 1, core: 1 };
  let forceWalk = false;
  const swaps: Record<string, string> = {};
  const tips: string[] = [];

  for (const { chipId, severity } of answers) {
    const rule = RULES[chipId];
    if (!rule) continue;
    const pick = severity === "mild" ? 0 : 1;
    for (const [category, pair] of Object.entries(rule.scale ?? {})) {
      const targets = category === "all" ? CATEGORIES : [category as AdjustCategory];
      // Several chips on one category: the strongest reduction wins.
      for (const c of targets) factors[c] = Math.min(factors[c], pair[pick]);
    }
    if (rule.forceWalk && severity === "moderate") forceWalk = true;
    if (rule.swap) swaps[rule.swap.taskId] = rule.swap.label;
    for (const tip of rule.tips ?? []) if (!tips.includes(tip)) tips.push(tip);
  }

  const changed = forceWalk || Object.keys(swaps).length > 0 || CATEGORIES.some((c) => factors[c] < 1);
  return {
    adjustments: changed ? { factors, forceWalk, swaps } : null,
    tips,
    gear: matchGear(chipIds, ctx),
    stop: null,
    painChips,
  };
}

/** The same pain today and on each of the previous two days in a row. */
function painOnConsecutiveDays(chipId: string, ctx: FeedbackContext): boolean {
  for (let back = 1; back < REPEAT_DAYS; back++) {
    const date = shiftDate(ctx.today, -back);
    const day = ctx.recentPain.find((p) => p.date === date);
    if (!day?.chips.includes(chipId)) return false;
  }
  return true;
}

/** Gear whose chips match, or whose BMI band matches when cardio chips were ticked. */
function matchGear(chipIds: string[], ctx: FeedbackContext): string[] {
  const cardioChips = chipIds.some((id) => CHIPS.get(id)?.category === "cardio");
  return gearCatalog.items
    .filter((item) => item.triggers.minPhase === null || ctx.phase >= item.triggers.minPhase)
    .filter(
      (item) =>
        item.triggers.chips.some((c) => chipIds.includes(c)) ||
        (cardioChips && (item.triggers.bmiBands as string[]).includes(ctx.bmiBand)),
    )
    .slice(0, MAX_GEAR)
    .map((item) => item.id);
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}
