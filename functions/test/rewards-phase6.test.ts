import { expect } from "chai";
import { existsSync, readdirSync } from "node:fs";

import {
  ariseChance,
  availableBosses,
  castleFloor,
  planEmergency,
  raidReward,
  shadowPower,
  DUNGEONS,
} from "../src/program/challenges.js";
import questsCatalog from "../src/catalog/quests.json" with { type: "json" };
import { emptyCounters, HIDDEN_QUESTS, newlyCleared, noteEarly } from "../src/program/hidden.js";
import {
  bonusObjectiveOpen,
  isOverachieved,
  overachieveBlock,
  overachievementBox,
  rollBox,
  type Rng,
} from "../src/program/loot.js";

/** Deterministic rng for repeatable odds checks. */
function seeded(seed = 7): Rng {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe("loot boxes", () => {
  it("Random Box odds over 10,000 rolls: always gold, essence ~60%, stat point ~40%", () => {
    const rng = seeded();
    let essence = 0;
    let points = 0;
    for (let i = 0; i < 10_000; i++) {
      const l = rollBox("random", rng);
      expect(l.gold).to.be.within(100, 300);
      expect(l.castleKeys + l.elixirParts).to.equal(0);
      if (l.essence) essence++;
      if (l.statPoints) points++;
    }
    expect(essence / 10_000).to.be.closeTo(0.6, 0.02);
    expect(points / 10_000).to.be.closeTo(0.4, 0.02);
  });

  it("Blessed Box odds over 10,000 rolls: key ~40%, elixir part ~45%, cosmetic ~15%", () => {
    const rng = seeded(11);
    const n = { key: 0, part: 0, cosmetic: 0 };
    for (let i = 0; i < 10_000; i++) {
      const l = rollBox("blessed", rng);
      expect(l.gold).to.be.within(500, 1000);
      if (l.castleKeys) n.key++;
      if (l.elixirParts) n.part++;
      if (l.cosmetic) n.cosmetic++;
    }
    expect(n.key / 10_000).to.be.closeTo(0.4, 0.02);
    expect(n.part / 10_000).to.be.closeTo(0.45, 0.02);
    expect(n.cosmetic / 10_000).to.be.closeTo(0.15, 0.02);
  });

  it("guarantees a Blessed box on the 5th Overachievement without one", () => {
    const never: Rng = () => 0.99;
    let since = 0;
    const boxes = [];
    for (let i = 0; i < 10; i++) {
      const r = overachievementBox(since, never);
      boxes.push(r.box);
      since = r.sinceBlessed;
    }
    expect(boxes).to.deep.equal(["random", "random", "random", "random", "blessed", "random", "random", "random", "random", "blessed"]);
  });

  it("gives a Blessed box about 10% of the time before the guarantee", () => {
    const rng = seeded(3);
    let blessed = 0;
    for (let i = 0; i < 10_000; i++) if (overachievementBox(0, rng).box === "blessed") blessed++;
    expect(blessed / 10_000).to.be.closeTo(0.1, 0.01);
  });
});

describe("Overachievement", () => {
  const core = (done: number, verified: number) =>
    ["cardio", "pushups", "situps", "squats"].map((id) => ({ id, target: 10, done, verifiedDone: verified }));

  it("needs 2× every core task, all verified, and equipment work finished", () => {
    expect(isOverachieved(core(20, 20))).to.equal(true);
    expect(isOverachieved(core(20, 19))).to.equal(false); // one manual rep too many
    expect(isOverachieved([...core(20, 20), { id: "x-lunges", target: 20, done: 10 }])).to.equal(false);
    expect(isOverachieved([...core(20, 20), { id: "x-lunges", target: 20, done: 20 }])).to.equal(true);
  });

  it("opens the bonus objective at 1×", () => {
    expect(bonusObjectiveOpen(core(10, 0))).to.equal(true);
    expect(bonusObjectiveOpen(core(9, 0))).to.equal(false);
  });

  it("applies the safety limits", () => {
    const now = Date.UTC(2026, 10, 20);
    const ok = { awakening: false, lowImpact: false, recentPain: [], today: "2026-11-20", log: [], now };
    expect(overachieveBlock(ok)).to.equal(null);
    expect(overachieveBlock({ ...ok, awakening: true })).to.equal("awakening");
    expect(overachieveBlock({ ...ok, lowImpact: true })).to.equal("low-impact");
    expect(overachieveBlock({ ...ok, recentPain: [{ date: "2026-11-19", chips: ["shin-pain"] }] })).to.equal("recent-pain");
    expect(overachieveBlock({ ...ok, recentPain: [{ date: "2026-11-15", chips: ["shin-pain"] }] })).to.equal(null);
    expect(overachieveBlock({ ...ok, log: [now - 86_400_000, now - 3 * 86_400_000] })).to.equal("weekly-limit");
    expect(overachieveBlock({ ...ok, log: [now - 86_400_000, now - 8 * 86_400_000] })).to.equal(null);
  });
});

describe("hidden quests", () => {
  it("keeps the conditions out of the web app", () => {
    const web = new URL("../../web/src/data/", import.meta.url);
    expect(readdirSync(web)).to.not.include("hiddenQuests.json");
    expect(existsSync(new URL("../src/catalog/hiddenQuests.json", import.meta.url))).to.equal(false);
  });

  it("publishes only the count, and the count is right", () => {
    expect(questsCatalog.hiddenQuestCount).to.equal(HIDDEN_QUESTS.length);
  });

  it("fires each condition exactly once", () => {
    const counters = {
      ...emptyCounters(),
      lifetime: { pushups: 1000, situps: 1000, squats: 1000, km: 100 },
      earlyDates: ["a", "b", "c", "d", "e"],
      streak: 60,
      overachieveStreak: 3,
      statusChecks: 14,
      emergencies: 5,
      shadows: 10,
      castleFloor: 10,
      trialsPassed: 1,
      partyRuns: 5,
    };
    const event = { localHour: 22, runKm: 3.2, penaltyFraction: 0.3, daysSinceLastQuest: 8, partyWithHigherRank: true };
    const first = newlyCleared(counters, event, {});
    expect(first.map((q) => q.id).sort()).to.deep.equal(HIDDEN_QUESTS.map((q) => q.id).sort());
    const cleared = Object.fromEntries(first.map((q) => [q.id, 1]));
    expect(newlyCleared(counters, event, cleared)).to.deep.equal([]);
  });

  it("does not fire below each threshold", () => {
    expect(newlyCleared(emptyCounters(), { localHour: 20, runKm: 5, penaltyFraction: 0.6, daysSinceLastQuest: 6 }, {})).to.deep.equal([]);
  });

  it("counts early training once per day, before 6 am only", () => {
    let d = noteEarly([], "2026-11-01", 5);
    d = noteEarly(d, "2026-11-01", 5);
    d = noteEarly(d, "2026-11-02", 6);
    expect(d).to.deep.equal(["2026-11-01"]);
  });
});

describe("bosses, castle, emergencies and raids", () => {
  it("unlocks bosses by rank and streak, once each", () => {
    const ids = (h: Parameters<typeof availableBosses>[0]) => availableBosses(h).map((b) => b.id);
    expect(ids({ rank: "E", bestStreak: 0, finished: [] })).to.deep.equal([]);
    expect(ids({ rank: "E", bestStreak: 7, finished: [] })).to.deep.equal(["kasaka"]);
    expect(ids({ rank: "C", bestStreak: 7, finished: ["kasaka"] })).to.deep.equal(["igris", "iron"]);
  });

  it("builds castle floors with a boss every tenth", () => {
    expect(castleFloor(1)).to.include({ exercise: "squats", reps: 12, boss: null });
    expect(castleFloor(10).boss).to.deep.equal({ name: "Demon Noble of Floor 10", grade: "elite" });
    expect(castleFloor(100).boss!.name).to.equal("Baran, the Demon King");
    expect(castleFloor(100).reps).to.be.at.most(150);
  });

  it("plans at most one Emergency quest a day, between 10:00 and 20:00", () => {
    const day = Date.UTC(2026, 10, 2);
    expect(planEmergency(day, 2, false, () => 0.9)).to.equal(null);
    const rolls = [0.1, 0.5, 0.2];
    const q = planEmergency(day, 2, false, () => rolls.shift()!)!;
    expect(q.startsAt - day).to.be.within(10 * 3_600_000, 20 * 3_600_000);
    expect(q.expiresAt - q.startsAt).to.equal(15 * 60_000);
    expect(q.reps).to.equal(30);
  });

  it("scales Arise odds, shadow power and raid rewards", () => {
    expect(ariseChance(10)).to.equal(0.55);
    expect(ariseChance(200)).to.equal(0.9);
    expect(shadowPower("knight", 1)).to.equal(45);
    expect(shadowPower("knight", 10)).to.equal(86);
    const gate = DUNGEONS[0];
    const r = raidReward(gate, () => 0.999);
    expect(r).to.deep.equal({ gold: gate.gold[1], essence: gate.essence[1] });
  });
});
