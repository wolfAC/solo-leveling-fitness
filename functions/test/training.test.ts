import { expect } from "chai";

import {
  checkLoad,
  exerciseById,
  newlyUnlocked,
  nextLoad,
  startKg,
  trainedAreas,
  trainingTasks,
  unlockedEquipment,
  type TrainingInputs,
} from "../src/program/training.js";

const base: TrainingInputs = {
  level: 1,
  ownedEquipment: [],
  lowImpact: false,
  dayIndex: 10,
  awakening: false,
  bodyKg: 70,
  loads: {},
};
const DUMBBELL_EXERCISES = ["goblet-squat", "db-floor-press", "db-row", "db-rdl", "db-curls"];

describe("equipment unlocks", () => {
  it("unlocks by level", () => {
    expect(unlockedEquipment(1)).to.deep.equal(["bodyweight"]);
    expect(unlockedEquipment(12)).to.include.members(["jump-rope", "resistance-bands", "pull-up-bar", "dumbbells"]);
    expect(unlockedEquipment(12)).to.not.include("kettlebell");
  });

  it("reports items granted by a level-up, including several at once", () => {
    expect(newlyUnlocked(11, 12).map((e) => e.id)).to.deep.equal(["dumbbells"]);
    expect(newlyUnlocked(2, 8).map((e) => e.id)).to.deep.equal(["jump-rope", "resistance-bands", "pull-up-bar"]);
    expect(newlyUnlocked(12, 12)).to.deep.equal([]);
  });
});

describe("choosing the day's equipment exercises", () => {
  it("gives a beginner bodyweight extras, one light one in Awakening Week", () => {
    const week1 = trainingTasks({ ...base, awakening: true });
    expect(week1).to.have.length(1);
    expect(week1[0].sets).to.equal(2);
    expect(["lunges", "plank"]).to.include(week1[0].exerciseId);
    expect(trainingTasks(base)).to.have.length(2);
  });

  it("swaps the dumbbell exercises in at Lv 12 across 30 days", () => {
    const seen = new Set<string>();
    for (let day = 0; day < 30; day++) {
      const tasks = trainingTasks({ ...base, level: 12, ownedEquipment: ["dumbbells"], dayIndex: day });
      const [first, second] = tasks;
      expect(DUMBBELL_EXERCISES, `day ${day}`).to.include(first.exerciseId);
      expect(first.standInFor).to.equal(null);
      expect(first.load?.kg).to.be.greaterThan(0);
      expect(second.category).to.not.equal(first.category);
      seen.add(first.exerciseId);
    }
    expect([...seen].sort()).to.deep.equal([...DUMBBELL_EXERCISES].sort());
  });

  it("uses the bodyweight alternative when dumbbells are unlocked but not owned", () => {
    for (let day = 0; day < 10; day++) {
      const [first] = trainingTasks({ ...base, level: 12, dayIndex: day });
      expect(DUMBBELL_EXERCISES).to.include(first.exerciseId);
      expect(first.standInFor).to.equal(first.exerciseId);
      expect(first.load).to.equal(null);
      expect(first.id).to.not.contain("db-");
    }
  });

  it("needs every item for a combined exercise", () => {
    const days = Array.from({ length: 30 }, (_, d) =>
      trainingTasks({ ...base, level: 25, ownedEquipment: ["adjustable-bench"], dayIndex: d })[0],
    );
    const benchPress = days.find((t) => t.exerciseId === "bench-db-press")!;
    expect(benchPress.label).to.equal("Push-ups");
    expect(days.find((t) => t.exerciseId === "step-ups")!.standInFor).to.equal(null);
  });

  it("keeps jump rope out of low-impact quests", () => {
    for (let day = 0; day < 10; day++) {
      const ids = trainingTasks({ ...base, level: 4, lowImpact: true, ownedEquipment: ["jump-rope"], dayIndex: day }).map(
        (t) => t.exerciseId,
      );
      expect(ids).to.not.include("rope-skips");
    }
  });

  it("uses the saved load and Status Check factors", () => {
    const [first] = trainingTasks({
      ...base,
      level: 12,
      ownedEquipment: ["dumbbells"],
      dayIndex: 0,
      loads: { "goblet-squat": { kg: 14, successStreak: 1, failStreak: 0 } },
      factors: { lower: 0.5 },
    });
    expect(first.exerciseId).to.equal("goblet-squat");
    expect(first.load?.kg).to.equal(14);
    expect(first.perSet).to.equal(5);
    expect(first.target).to.equal(15);
  });
});

describe("loads", () => {
  const rule = exerciseById("goblet-squat")!.load!;

  it("starts light, rounded down to the step", () => {
    expect(startKg(rule, 70)).to.equal(8); // 8.4 → 8
    expect(startKg(rule, 30)).to.equal(2); // never below one step
  });

  it("goes up after two successful sessions and down after two failures", () => {
    let s = { kg: 10, successStreak: 0, failStreak: 0 };
    s = nextLoad(s, true, 2);
    expect(s.kg).to.equal(10);
    s = nextLoad(s, true, 2);
    expect(s).to.deep.equal({ kg: 12, successStreak: 0, failStreak: 0 });
    s = nextLoad(s, false, 2);
    s = nextLoad(s, false, 2);
    expect(s.kg).to.equal(10);
  });

  it("restarts the count when success and failure alternate, and never drops below one step", () => {
    let s = { kg: 2, successStreak: 0, failStreak: 0 };
    for (const ok of [true, false, true, false]) s = nextLoad(s, ok, 2);
    expect(s.kg).to.equal(2);
    s = nextLoad(nextLoad(s, false, 2), false, 2);
    expect(s.kg).to.equal(2);
  });

  it("refuses impossible loads and marks big jumps", () => {
    const target = { kg: 10, stepKg: 2, perHand: false };
    expect(checkLoad(10, target, rule, 70, 12)).to.deep.equal({ ok: true, suspicious: false });
    expect(checkLoad(16, target, rule, 70, 12)).to.deep.equal({ ok: true, suspicious: true });
    expect(checkLoad(60, target, rule, 70, 12)).to.deep.equal({ ok: false });
  });
});

describe("Status Check areas", () => {
  it("adds weights after loaded work and grip after the pull-up bar", () => {
    const areas = trainedAreas([
      { id: "pushups", kind: "strength", label: "Push-ups", category: "upper", target: 10, unit: "reps" },
      {
        id: "x-goblet-squat",
        kind: "strength",
        label: "Goblet squat",
        category: "lower",
        target: 30,
        unit: "reps",
        exerciseId: "goblet-squat",
        load: { kg: 8, stepKg: 2, perHand: false },
        standInFor: null,
      },
      {
        id: "x-dead-hang",
        kind: "strength",
        label: "Dead hang",
        category: "upper",
        target: 60,
        unit: "sec",
        exerciseId: "dead-hang",
        load: null,
        standInFor: null,
      },
    ]);
    expect(areas.sort()).to.deep.equal(["general", "grip", "lower", "upper", "weights"]);
  });
});
