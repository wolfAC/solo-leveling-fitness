import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { buyCosmetic, equipCosmetic } from "../../src/hunters/cosmetics.js";
import type { HunterDoc } from "../../src/hunters/model.js";
import { rankingRef } from "../../src/hunters/ranking.js";
import { adminDb, hunterRef } from "../../src/lib/admin.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
const START = Date.UTC(2026, 10, 2, 3, 0);
const DAY = 86_400_000;

const awakening: AwakeningInput = {
  displayName: "Hunter",
  timezone: "Asia/Kolkata",
  heightCm: 175,
  weightKg: 70,
  age: 24,
  sex: null,
  activity: "light",
  safety: { heart: false, chestPain: false, dizziness: false, jointInjury: false, pregnant: false },
  baseline: { pushups: 20, walked1k: true },
  ownedEquipment: [],
};

let db: Firestore;
let n = 0;
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
async function awaken(extra: Partial<AwakeningInput> = {}) {
  const uid = `cosmetics-${Date.now()}-${n++}`;
  await completeAwakening(db, uid, { ...awakening, ...extra }, START);
  return uid;
}
async function expectError(p: Promise<unknown>, text: string) {
  let error: unknown;
  try {
    await p;
  } catch (e) {
    error = e;
  }
  expect(String(error)).to.contain(text);
}

describe("cosmetics store (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("buys with gold once, and refuses what is level-locked, unaffordable or not sold", async () => {
    const uid = await awaken();
    await hunterRef(db, uid).update({ wallet: { gold: 1000, essence: 0 }, level: 9 });
    expect(await buyCosmetic(db, uid, { id: "crimson-runner" })).to.deep.equal({ id: "crimson-runner", gold: 350 });
    const h = await hunter(uid);
    expect(h.wallet?.gold).to.equal(350);
    expect(h.cosmetics).to.include("crimson-runner");
    await expectError(buyCosmetic(db, uid, { id: "crimson-runner" }), "already own");
    await expectError(buyCosmetic(db, uid, { id: "black-coat" }), "level 20");
    await expectError(buyCosmetic(db, uid, { id: "verdant-aura" }), "Not enough gold");
    await expectError(buyCosmetic(db, uid, { id: "salute" }), "isn't sold");
    await expectError(buyCosmetic(db, uid, { id: "nope" }), "No such item");
    expect((await hunter(uid)).wallet?.gold).to.equal(350);
  });

  it("equips owned items only and puts the look, emote and title on the public ranking", async () => {
    const uid = await awaken();
    await expectError(equipCosmetic(db, uid, { slot: "outfit", id: "black-coat" }, START), "don't own");
    await expectError(equipCosmetic(db, uid, { slot: "aura", id: "wave" }, START), "No such item");
    await expectError(equipCosmetic(db, uid, { slot: "title", id: "Gate Breaker" }, START), "haven't earned");

    await hunterRef(db, uid).update({
      level: 10,
      cosmetics: ["frost-aura"],
      hiddenCleared: { "early-riser": { title: "Early Riser", at: START } },
      titles: ["Early Riser"],
    });
    await equipCosmetic(db, uid, { slot: "outfit", id: "training-gear" }, START);
    await equipCosmetic(db, uid, { slot: "aura", id: "frost-aura" }, START);
    await equipCosmetic(db, uid, { slot: "emote", id: "wave" }, START);
    const eq = await equipCosmetic(db, uid, { slot: "title", id: "Novice Hunter" }, START);
    expect(eq).to.deep.equal({ outfit: "training-gear", aura: "frost-aura", emote: "wave", title: "Novice Hunter" });

    const pub = (await rankingRef(db, uid).get()).data()!;
    expect(pub.look).to.deep.equal({ outfit: "training-gear", aura: "frost-aura", emote: "wave" });
    expect(pub.title).to.equal("Novice Hunter");

    // Taking the title off falls back to the latest earned one.
    await equipCosmetic(db, uid, { slot: "title", id: null }, START);
    expect((await rankingRef(db, uid).get()).data()!.title).to.equal("Early Riser");
  });
});
