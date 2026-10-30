import { expect } from "chai";

import { COSMETICS as LOOT_COSMETICS } from "../src/program/loot.js";
import {
  BOX_COSMETICS,
  buyBlocker,
  COSMETICS,
  COSMETICS_CATALOG,
  cosmeticById,
  ownedTitleNames,
  owns,
  questKey,
  shownTitle,
  type Owner,
} from "../src/program/cosmetics.js";
import shadows from "../src/catalog/shadows.json" with { type: "json" };
import hidden from "../src/secret/hiddenQuests.json" with { type: "json" };

const base: Owner = { level: 1, rank: "E" };
const item = (id: string) => cosmeticById(id)!;

describe("cosmetics (Phase 11)", () => {
  it("has unique ids, a known tier on every item, and names except hidden titles", () => {
    const ids = COSMETICS.map((c) => c.id);
    expect(new Set(ids).size).to.equal(ids.length);
    for (const c of COSMETICS) {
      expect(COSMETICS_CATALOG.tiers).to.have.property(c.tier);
      if (!(c.slot === "title" && c.unlock.type === "hidden")) expect(c.name, c.id).to.be.a("string");
    }
  });

  it("points only at real hidden quests and bosses", () => {
    const quests = new Set(hidden.quests.map((q) => q.id));
    const bosses = new Set(shadows.bosses.map((b) => b.id));
    for (const c of COSMETICS) {
      if (c.unlock.type === "hidden") expect([...quests].some((q) => questKey(q) === c.unlock.quest), c.id).to.equal(true);
      if (c.unlock.type === "boss" && c.unlock.boss !== "any") expect(bosses.has(c.unlock.boss), c.id).to.equal(true);
    }
    // Every hidden quest's title has a tier.
    for (const q of quests) expect(cosmeticById(`hq-${questKey(q)}`), q).to.not.equal(null);
    // The public catalog never names a hidden quest.
    const text = JSON.stringify(COSMETICS_CATALOG);
    for (const q of quests) expect(text, q).to.not.include(`"${q}"`);
  });

  it("box items are exactly what Blessed Boxes drop", () => {
    expect([...BOX_COSMETICS].sort()).to.deep.equal([...LOOT_COSMETICS].sort());
  });

  it("keys hidden quests like the sync script did (FNV-1a)", () => {
    expect(questKey("road-runner")).to.equal("9a8819cc");
  });

  it("unlocks by level, rank, boss, hidden quest, purchase and weekly title", () => {
    expect(owns(base, item("wave"))).to.equal(true);
    expect(owns(base, item("salute"))).to.equal(false);
    expect(owns({ ...base, level: 3 }, item("salute"))).to.equal(true);
    expect(owns({ ...base, rank: "B" }, item("tactical-jacket"))).to.equal(true);
    expect(owns({ ...base, rank: "D" }, item("tactical-jacket"))).to.equal(false);
    expect(owns({ ...base, bosses: { finished: [], defeated: { igris: {} } } }, item("crimson-knight"))).to.equal(true);
    expect(owns({ ...base, bosses: { finished: ["kasaka"], defeated: {} } }, item("arise"))).to.equal(true);
    expect(owns(base, item("arise"))).to.equal(false);
    expect(owns({ ...base, hiddenCleared: { unbroken: { title: "Unbroken", at: 1 } } }, item("golden-aura"))).to.equal(true);
    expect(owns({ ...base, cosmetics: ["street-casual"] }, item("street-casual"))).to.equal(true);
    expect(owns({ ...base, titles: ["National Level Hunter"] }, item("national-level"))).to.equal(true);
  });

  it("blocks buying what isn't sold, is owned, is level-locked or unaffordable", () => {
    expect(buyBlocker({ ...base, wallet: { gold: 9999 } }, item("salute"))).to.match(/isn't sold/);
    expect(buyBlocker({ ...base, cosmetics: ["shrug"], wallet: { gold: 9999 } }, item("shrug"))).to.match(/already own/);
    expect(buyBlocker({ ...base, wallet: { gold: 9999 } }, item("black-coat"))).to.match(/level 20/);
    expect(buyBlocker({ ...base, level: 20, wallet: { gold: 100 } }, item("black-coat"))).to.match(/gold/);
    expect(buyBlocker({ ...base, level: 20, wallet: { gold: 2500 } }, item("black-coat"))).to.equal(null);
  });

  it("titles: names from hidden quests and earned extras; the chosen one shows if still held", () => {
    const h = { ...base, level: 10, titles: ["Thousand Push", "Top Hunter of IN"], hiddenCleared: { "thousand-push": { title: "Thousand Push", at: 1 } } };
    const names = ownedTitleNames(h);
    expect(names).to.include.members(["Awakened", "Novice Hunter", "Thousand Push", "Top Hunter of IN"]);
    expect(names).to.not.include("Gate Breaker");
    expect(shownTitle({ ...h, equipped: { title: "Novice Hunter" } })).to.equal("Novice Hunter");
    expect(shownTitle({ ...h, equipped: { title: "Gate Breaker" } })).to.equal("Top Hunter of IN");
    expect(shownTitle(base)).to.equal(null);
  });
});
