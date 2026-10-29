import { expect } from "chai";

import { bmi, bmiBand } from "../src/program/bmi.js";
import { addXp, rankForLevel, xpToNext } from "../src/program/leveling.js";
import {
  awakeningDayFor,
  dailyQuest,
  startingProgram,
  type ProgramState,
  type QuestTask,
} from "../src/program/progression.js";
import { questCompleteXp, taskXp } from "../src/program/rewards.js";
import { localDateKey, nextLocalMidnight } from "../src/lib/time.js";

const target = (tasks: QuestTask[], id: string) => tasks.find((t) => t.id === id)!.target;

const basic: ProgramState = startingProgram({ bmiBand: "normal", lowImpact: false, activity: "light", walked1k: true, baselinePushups: 20 });

describe("bmi", () => {
  it("computes to one decimal", () => {
    expect(bmi(175, 70)).to.equal(22.9);
  });

  it("puts band edges on the WHO boundaries", () => {
    expect(bmiBand(18.4)).to.equal("under");
    expect(bmiBand(18.5)).to.equal("normal");
    expect(bmiBand(24.9)).to.equal("normal");
    expect(bmiBand(25)).to.equal("over");
    expect(bmiBand(29.9)).to.equal("over");
    expect(bmiBand(30)).to.equal("obese");
  });
});

describe("startingProgram", () => {
  it("starts a normal-BMI beginner at phase 1 with 55% of their baseline push-ups", () => {
    expect(basic.phase).to.equal(1);
    expect(basic.slowStart).to.equal(false);
    expect(basic.baseReps).to.deep.equal({ pushups: 11, situps: 13, squats: 17 });
  });

  it("slow-starts obese, low-impact and failed-walk hunters", () => {
    for (const input of [
      { bmiBand: "obese" as const, lowImpact: false },
      { bmiBand: "normal" as const, lowImpact: true },
      { bmiBand: "normal" as const, lowImpact: false, walked1k: false },
    ]) {
      const p = startingProgram({ activity: "very-active", ...input });
      expect(p.slowStart, JSON.stringify(input)).to.equal(true);
      expect(p.phase).to.equal(1);
    }
  });

  it("lets already-active hunters start later, but never past walking when low-impact", () => {
    expect(startingProgram({ bmiBand: "normal", lowImpact: false, activity: "active" }).phase).to.equal(2);
    expect(startingProgram({ bmiBand: "normal", lowImpact: false, activity: "very-active" }).phase).to.equal(3);
  });

  it("uses BMI-based reps when the baseline test is skipped", () => {
    expect(startingProgram({ bmiBand: "over", lowImpact: false, activity: "none" }).baseReps.pushups).to.equal(6);
  });
});

describe("dailyQuest", () => {
  const day = (overrides: Partial<Parameters<typeof dailyQuest>[0]> = {}) =>
    dailyQuest({ program: basic, trainedDaysInPhase: 0, awakeningDay: null, missedStreak: 0, ...overrides });

  it("gives a 1 km walk plus knee push-ups, sit-ups and squats in phase 1", () => {
    const tasks = day();
    expect(tasks.map((t) => t.id)).to.deep.equal(["cardio", "pushups", "situps", "squats"]);
    expect(target(tasks, "cardio")).to.equal(1);
    expect(tasks[1].label).to.equal("Knee push-ups");
  });

  it("sets Awakening Week targets to 60%", () => {
    const tasks = day({ awakeningDay: 3 });
    expect(target(tasks, "cardio")).to.equal(0.6);
    expect(target(tasks, "pushups")).to.equal(Math.round(11 * 0.6));
  });

  it("ramps with trained days, not with level", () => {
    expect(target(day({ trainedDaysInPhase: 10 }), "cardio")).to.equal(1.5);
    expect(target(day({ trainedDaysInPhase: 40 }), "cardio")).to.equal(2);
    expect(target(day({ trainedDaysInPhase: 6 }), "pushups")).to.equal(12);
  });

  it("starts slow-start hunters at 0.5 km", () => {
    const slow = startingProgram({ bmiBand: "obese", lowImpact: false, activity: "none" });
    expect(target(dailyQuest({ program: slow, trainedDaysInPhase: 0, awakeningDay: null, missedStreak: 0 }), "cardio")).to.equal(0.5);
  });

  it("steps targets back after two missed days in a row", () => {
    expect(target(day({ missedStreak: 1, trainedDaysInPhase: 20 }), "cardio")).to.equal(2);
    expect(target(day({ missedStreak: 2, trainedDaysInPhase: 20 }), "cardio")).to.equal(1.8);
  });

  it("never gives low-impact hunters jogging or running", () => {
    const p = startingProgram({ bmiBand: "normal", lowImpact: true, activity: "very-active" });
    expect(dailyQuest({ program: p, trainedDaysInPhase: 50, awakeningDay: null, missedStreak: 0 })[0].label).to.match(/walk/i);
  });

  it("caps reps at 100", () => {
    const strong = { ...basic, phase: 7, baseReps: { pushups: 90, situps: 90, squats: 90 } };
    expect(target(dailyQuest({ program: strong, trainedDaysInPhase: 60, awakeningDay: null, missedStreak: 0 }), "pushups")).to.equal(100);
  });
});

describe("awakeningDayFor", () => {
  it("counts days 1–7 and then ends", () => {
    expect(awakeningDayFor("2026-11-01", "2026-11-01")).to.equal(1);
    expect(awakeningDayFor("2026-11-01", "2026-11-07")).to.equal(7);
    expect(awakeningDayFor("2026-11-01", "2026-11-08")).to.equal(null);
  });
});

describe("leveling", () => {
  it("uses a linear curve in Awakening Week and 100·level^1.6 after", () => {
    expect(xpToNext(5, true)).to.equal(500);
    expect(xpToNext(5, false)).to.equal(Math.round(100 * 5 ** 1.6));
  });

  it("carries XP across several levels and grants 3 points each", () => {
    expect(addXp(1, 50, 300, true)).to.deep.equal({ level: 3, xp: 50, levelsGained: 2, freePointsGained: 6 });
  });

  it("maps levels to ranks", () => {
    expect([1, 10, 11, 21, 36, 51, 71].map(rankForLevel)).to.deep.equal(["E", "E", "D", "C", "B", "A", "S"]);
  });

  it("puts a new hunter at about Lv 6–8 after a full Awakening Week of manual quests", () => {
    const perDay = taskXp("cardio", "manual", true) + 3 * taskXp("strength", "manual", true) + questCompleteXp("manual", true);
    const bonuses = 100 + 100 + 150;
    const { level } = addXp(1, 0, perDay * 7 + bonuses, true);
    expect(level).to.be.within(6, 8);
  });
});

describe("time", () => {
  it("keys quests by the hunter's local date", () => {
    const at = Date.UTC(2026, 9, 28, 20, 0); // 01:30 on the 29th in Kolkata
    expect(localDateKey("Asia/Kolkata", at)).to.equal("2026-10-29");
    expect(localDateKey("America/New_York", at)).to.equal("2026-10-28");
  });

  it("finds the next local midnight", () => {
    const at = Date.UTC(2026, 9, 28, 20, 0);
    expect(new Date(nextLocalMidnight("Asia/Kolkata", at)).toISOString()).to.equal("2026-10-29T18:30:00.000Z");
  });

  it("handles a DST change before midnight", () => {
    // US clocks fall back at 02:00 on 2026-11-01; next midnight is EST (UTC-5).
    const at = Date.UTC(2026, 10, 1, 4, 30); // 00:30 EDT on Nov 1
    expect(new Date(nextLocalMidnight("America/New_York", at)).toISOString()).to.equal("2026-11-02T05:00:00.000Z");
  });
});
