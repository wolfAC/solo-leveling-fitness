import { expect } from "chai";

import feedbackCatalog from "../src/catalog/feedback.json" with { type: "json" };
import gearCatalog from "../src/catalog/gear.json" with { type: "json" };
import { evaluateFeedback, type Answer, type FeedbackContext } from "../src/program/feedbackRules.js";
import { penaltyTask, penaltyXpLoss } from "../src/program/penalty.js";
import { dailyQuest, startingProgram, TASK_CATEGORY } from "../src/program/progression.js";

const ctx: FeedbackContext = { bmiBand: "normal", phase: 1, recentPain: [], today: "2026-11-10" };
const mild = (chipId: string): Answer => ({ chipId, severity: "mild" });
const moderate = (chipId: string): Answer => ({ chipId, severity: "moderate" });

describe("feedbackRules", () => {
  it("leaves the plan alone when nothing is ticked or only 'felt great'", () => {
    expect(evaluateFeedback([], ctx)).to.deep.include({ adjustments: null, stop: null, gear: [] });
    expect(evaluateFeedback([mild("felt-great")], ctx).adjustments).to.equal(null);
  });

  it("cuts cardio for shin pain, and switches to walking when moderate", () => {
    const m = evaluateFeedback([mild("shin-pain")], ctx);
    expect(m.adjustments!.factors.cardio).to.equal(0.85);
    expect(m.adjustments!.forceWalk).to.equal(false);
    expect(m.tips).to.include("shin-care");

    const mod = evaluateFeedback([moderate("shin-pain")], ctx);
    expect(mod.adjustments!.factors.cardio).to.equal(0.7);
    expect(mod.adjustments!.forceWalk).to.equal(true);
  });

  it("swaps to knuckle push-ups for wrist pain and suggests wrist wraps", () => {
    const out = evaluateFeedback([mild("wrist-pain")], ctx);
    expect(out.adjustments!.swaps).to.deep.equal({ pushups: "Knuckle push-ups" });
    expect(out.gear).to.include("wrist-wraps");
  });

  it("keeps the strongest reduction when chips overlap", () => {
    const out = evaluateFeedback([mild("tired"), moderate("shoulder-pain")], ctx);
    expect(out.adjustments!.factors).to.deep.equal({ cardio: 0.9, lower: 0.9, upper: 0.6, core: 0.9 });
  });

  it("stops the next quest on red flags and any sharp pain, with no gear", () => {
    for (const answers of [[mild("chest-pain")], [mild("dizzy")], [{ chipId: "knee-pain", severity: "sharp" as const }]]) {
      const out = evaluateFeedback(answers, ctx);
      expect(out.stop?.reason, JSON.stringify(answers)).to.equal("red-flag");
      expect(out.gear).to.deep.equal([]);
      expect(out.tips).to.deep.equal([]);
    }
  });

  it("raises the alert for the same pain three days running", () => {
    const recentPain = [
      { date: "2026-11-09", chips: ["knee-pain"] },
      { date: "2026-11-08", chips: ["knee-pain", "shin-pain"] },
    ];
    const out = evaluateFeedback([mild("knee-pain")], { ...ctx, recentPain });
    expect(out.stop).to.deep.equal({ reason: "repeated-pain", chipIds: ["knee-pain"] });

    // A gap day breaks the chain.
    const gap = [{ date: "2026-11-09", chips: ["knee-pain"] }, { date: "2026-11-07", chips: ["knee-pain"] }];
    expect(evaluateFeedback([mild("knee-pain")], { ...ctx, recentPain: gap }).stop).to.equal(null);
    // Soreness isn't pain, so it never triggers the alert.
    const sore = [{ date: "2026-11-09", chips: [] }, { date: "2026-11-08", chips: [] }];
    expect(evaluateFeedback([mild("legs-sore")], { ...ctx, recentPain: sore }).painChips).to.deep.equal([]);
  });

  it("matches gear by chip, BMI band and phase", () => {
    expect(evaluateFeedback([mild("blisters")], ctx).gear).to.have.members(["recovery-insoles", "wicking-socks"]);
    // Obese hunters reporting any cardio chip get the max-cushion shoe.
    expect(evaluateFeedback([mild("side-stitch")], { ...ctx, bmiBand: "obese" }).gear).to.include("shoe-max-cushion");
    expect(evaluateFeedback([mild("side-stitch")], ctx).gear).to.deep.equal([]);
    // The tempo shoe waits for phase 5 runners.
    expect(evaluateFeedback([mild("cardio-easy")], ctx).gear).to.not.include("shoe-tempo");
    expect(evaluateFeedback([mild("cardio-easy")], { ...ctx, phase: 5 }).gear).to.include("shoe-tempo");
  });

  it("shows at most three gear cards", () => {
    const out = evaluateFeedback([mild("knee-pain"), mild("legs-sore"), mild("blisters"), mild("foot-arch-pain")], ctx);
    expect(out.gear).to.have.length(3);
  });
});

describe("catalogs", () => {
  it("only reference chips, recovery tips and categories that exist", () => {
    const chipIds = new Set(feedbackCatalog.chips.map((c) => c.id));
    const categoryIds = new Set(feedbackCatalog.categories.map((c) => c.id));
    const tipIds = new Set(feedbackCatalog.recovery.map((r) => r.id));
    for (const chip of feedbackCatalog.chips) expect(categoryIds, chip.id).to.include(chip.category);
    for (const item of gearCatalog.items) for (const c of item.triggers.chips) expect(chipIds, item.id).to.include(c);
    for (const chip of feedbackCatalog.chips) {
      for (const tip of evaluateFeedback([mild(chip.id)], ctx).tips) expect(tipIds, chip.id).to.include(tip);
    }
  });

  it("covers every quest task with a Status Check category", () => {
    const quest = dailyQuest({ program: startingProgram({ bmiBand: "normal", lowImpact: false, activity: "light" }), trainedDaysInPhase: 0, awakeningDay: null, missedStreak: 0 });
    for (const task of quest) expect(TASK_CATEGORY[task.id], task.id).to.be.a("string");
  });
});

describe("dailyQuest with Status Check adjustments", () => {
  const program = startingProgram({ bmiBand: "normal", lowImpact: false, activity: "active", baselinePushups: 20 });
  const base = { program, trainedDaysInPhase: 0, awakeningDay: null, missedStreak: 0 };

  it("applies factors, the walk override and swaps for one day", () => {
    const tasks = dailyQuest({
      ...base,
      adjustments: { factors: { cardio: 0.7, lower: 1, upper: 0.8, core: 1 }, forceWalk: true, swaps: { pushups: "Knuckle push-ups" } },
    });
    // Moderate pain drops even a brisk walk to a normal walk.
    expect(tasks[0]).to.include({ label: "Walk", target: 2.1 });
    expect(tasks[1]).to.include({ label: "Knuckle push-ups", target: 9 });
    expect(tasks[3].target).to.equal(17);
  });

  it("relabels jog or run phases as a walk", () => {
    const jogger = { ...program, phase: 4 };
    const tasks = dailyQuest({ ...base, program: jogger, adjustments: { factors: { cardio: 1, lower: 1, upper: 1, core: 1 }, forceWalk: true, swaps: {} } });
    expect(tasks[0].label).to.equal("Walk");
  });
});

describe("penalty rules", () => {
  it("sets escape squats from the hunter's squat base, between 20 and 50", () => {
    const p = startingProgram({ bmiBand: "normal", lowImpact: false, activity: "light", baselinePushups: 20 });
    expect(penaltyTask(p)).to.deep.equal({ label: "Escape squats", target: 34, unit: "reps" });
    expect(penaltyTask({ ...p, baseReps: { ...p.baseReps, squats: 5 } }).target).to.equal(20);
    expect(penaltyTask({ ...p, baseReps: { ...p.baseReps, squats: 90 } }).target).to.equal(50);
  });

  it("gives low-impact hunters a walk instead", () => {
    const p = startingProgram({ bmiBand: "normal", lowImpact: true, activity: "light" });
    expect(penaltyTask(p)).to.deep.equal({ label: "Walk", target: 0.5, unit: "km" });
  });

  it("takes a quarter of current XP on failure", () => {
    expect(penaltyXpLoss(401)).to.equal(100);
    expect(penaltyXpLoss(0)).to.equal(0);
  });
});
