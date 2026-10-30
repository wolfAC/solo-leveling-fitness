import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { deleteAccount } from "../../src/hunters/account.js";
import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { bodyCheckRef, logBodyCheck, setShowBuild, updateAppearance } from "../../src/hunters/body.js";
import type { HunterDoc } from "../../src/hunters/model.js";
import { rankingRef } from "../../src/hunters/ranking.js";
import { adminDb, hunterRef } from "../../src/lib/admin.js";
import { DEFAULT_APPEARANCE } from "../../src/program/avatar.js";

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
  const uid = `avatar-${Date.now()}-${n++}`;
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

describe("3D avatar and monthly body check (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("awakens with the chosen look, or the defaults, and records the first body check", async () => {
    const look = { ...DEFAULT_APPEARANCE, hairStyle: "spiky", hairColor: "#2f5fb3" };
    const chosen = await awaken({ appearance: look });
    expect((await hunter(chosen)).appearance).to.deep.equal(look);
    const skipped = await awaken();
    const h = await hunter(skipped);
    expect(h.appearance).to.deep.equal(DEFAULT_APPEARANCE);
    expect(h.lastBodyCheckAt).to.equal(START);
    expect(h.showBuild).to.equal(false);
    expect((await bodyCheckRef(db, skipped, "2026-11").get()).data()).to.include({ heightCm: 175, weightKg: 70 });
  });

  it("saves appearance changes and shows them on the public copy", async () => {
    const uid = await awaken();
    const look = { ...DEFAULT_APPEARANCE, facialHair: "goatee", eyeColor: "#26d6fb" };
    await updateAppearance(db, uid, look, START);
    expect((await hunter(uid)).appearance).to.deep.equal(look);
    expect((await rankingRef(db, uid).get()).data()!.appearance).to.deep.equal(look);
    await expectError(updateAppearance(db, uid, { ...look, hairStyle: "mohawk" }, START), "hairStyle");
  });

  it("a body check updates height, weight, BMI and build, and keeps the weight history", async () => {
    const uid = await awaken();
    // A month on: the daily reset has moved the hunter into December.
    await hunterRef(db, uid).update({ currentQuestDate: "2026-12-03" });
    const r = await logBodyCheck(db, uid, { heightCm: 176, weightKg: 84 }, START + 31 * DAY);
    expect(r).to.include({ heightCm: 176, weightKg: 84, build: "heavier" });
    expect(r.previous).to.include({ heightCm: 175, weightKg: 70, build: "fit" });
    const h = await hunter(uid);
    expect(h.profile).to.include({ heightCm: 176, weightKg: 84, bmiBand: "over" });
    expect(h.lastBodyCheckAt).to.equal(START + 31 * DAY);
    const checks = await hunterRef(db, uid).collection("bodyChecks").get();
    expect(checks.docs.map((d) => d.id).sort()).to.deep.equal(["2026-11", "2026-12"]);
    expect((await hunterRef(db, uid).collection("weighIns").get()).size).to.be.at.least(1);
  });

  it("refuses height typos, but lets teenagers grow", async () => {
    const adult = await awaken();
    await expectError(logBodyCheck(db, adult, { heightCm: 180, weightKg: 70 }, START), "too far");
    await expectError(logBodyCheck(db, adult, { heightCm: 171, weightKg: 70 }, START), "too far");
    await expectError(logBodyCheck(db, adult, { heightCm: 175, weightKg: 90 }, START), "15 kg");
    await logBodyCheck(db, adult, { heightCm: 177, weightKg: 70 }, START);

    const teen = await awaken({ age: 15, heightCm: 160, weightKg: 50 });
    await logBodyCheck(db, teen, { heightCm: 165, weightKg: 52 }, START);
    expect((await hunter(teen)).profile.heightCm).to.equal(165);
    await expectError(logBodyCheck(db, teen, { heightCm: 162, weightKg: 52 }, START), "too far");
  });

  it("keeps height and weight off the public copy, and the build too unless opted in", async () => {
    const uid = await awaken({ weightKg: 100 });
    const pub = async () => (await rankingRef(db, uid).get()).data()!;
    const noBody = (doc: Record<string, unknown>) => {
      const json = JSON.stringify(doc);
      expect(json).to.not.contain("heightCm");
      expect(json).to.not.contain("weightKg");
      expect(json).to.not.contain('"bmi');
    };
    noBody(await pub());
    expect((await pub()).build).to.equal(null);

    await setShowBuild(db, uid, { show: true }, START);
    expect((await pub()).build).to.equal("heaviest");
    // BMI 29.4, then 24.8: the public build follows each check.
    await logBodyCheck(db, uid, { heightCm: 175, weightKg: 90 }, START);
    expect((await pub()).build).to.equal("heavier");
    await logBodyCheck(db, uid, { heightCm: 175, weightKg: 76 }, START);
    expect((await pub()).build).to.equal("fit");
    noBody(await pub());

    await setShowBuild(db, uid, { show: false }, START);
    expect((await pub()).build).to.equal(null);
  });

  it("account deletion removes the body checks", async () => {
    const uid = await awaken();
    await deleteAccount(db, uid, { confirm: "DELETE" }, async () => {});
    expect((await hunterRef(db, uid).collection("bodyChecks").get()).empty).to.equal(true);
  });
});
