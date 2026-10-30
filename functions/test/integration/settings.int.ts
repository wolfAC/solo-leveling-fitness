import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { exportMyData, RENAME_COOLDOWN_MS, setDisplayName, setLowImpact } from "../../src/hunters/settings.js";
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
  const uid = `settings-${Date.now()}-${n++}`;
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

describe("settings (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("renames once a week, rejects bad names, and updates the public ranking", async () => {
    const uid = await awaken();
    await expectError(setDisplayName(db, uid, { name: "x" }, START), "2–24");
    await expectError(setDisplayName(db, uid, { name: "<script>" }, START), "2–24");
    const r = await setDisplayName(db, uid, { name: "  Sung   Jinwoo " }, START);
    expect(r).to.deep.equal({ name: "Sung Jinwoo", nextChangeAt: START + RENAME_COOLDOWN_MS });
    expect((await hunter(uid)).displayName).to.equal("Sung Jinwoo");
    expect((await rankingRef(db, uid).get()).data()!.displayName).to.equal("Sung Jinwoo");
    await expectError(setDisplayName(db, uid, { name: "Shadow" }, START + DAY), "in 6 days");
    await setDisplayName(db, uid, { name: "Shadow" }, START + RENAME_COOLDOWN_MS);
    expect((await hunter(uid)).displayName).to.equal("Shadow");
  });

  it("turns low-impact mode on freely, and off only once cleared", async () => {
    const uid = await awaken();
    await setLowImpact(db, uid, { on: true });
    let h = await hunter(uid);
    expect([h.profile.lowImpact, h.program.lowImpact]).to.deep.equal([true, true]);
    await expectError(setLowImpact(db, uid, { on: false }), "Confirm");
    await setLowImpact(db, uid, { on: false, cleared: true });
    h = await hunter(uid);
    expect([h.profile.lowImpact, h.program.lowImpact]).to.deep.equal([false, false]);
  });

  it("exports the hunter with its subcollections and the ranking copy", async () => {
    const uid = await awaken();
    const out = (await exportMyData(db, uid, START)) as { uid: string; hunter: Record<string, unknown>; ranking: unknown };
    expect(out.uid).to.equal(uid);
    expect((out.hunter.data as HunterDoc).displayName).to.equal("Hunter");
    // Awakening writes the first daily quest and the first weigh-in.
    expect(out.hunter).to.have.property("dailyQuests").that.is.an("array").with.length.greaterThan(0);
    expect(out.hunter).to.have.property("weighIns");
    expect(JSON.parse(JSON.stringify(out))).to.deep.equal(out);
  });
});
