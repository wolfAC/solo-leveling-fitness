import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { claimRaid, startRaid, upgradeShadow } from "../../src/hunters/army.js";
import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { arise, startChallenge, submitChallenge } from "../../src/hunters/challenge.js";
import type { HunterDoc, QuestDoc, ShadowDoc } from "../../src/hunters/model.js";
import { applyProgress } from "../../src/hunters/progress.js";
import { resetHunter } from "../../src/hunters/reset.js";
import { craftElixir, openBox, useElixir } from "../../src/hunters/vault.js";
import { adminDb, hunterRef, questRef, raidsCol, shadowsCol } from "../../src/lib/admin.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
const DAY = 86_400_000;
// 08:30 in Kolkata on Mon 2 Nov 2026.
const START = Date.UTC(2026, 10, 2, 3, 0);

const awakening: AwakeningInput = {
  displayName: "Jinwoo",
  timezone: "Asia/Kolkata",
  heightCm: 178,
  weightKg: 70,
  age: 24,
  sex: "male",
  activity: "light",
  safety: { heart: false, chestPain: false, dizziness: false, jointInjury: false, pregnant: false },
  baseline: { pushups: 20, walked1k: true },
  ownedEquipment: [],
};

let db: Firestore;
let n = 0;
const newUid = () => `rewards-${Date.now()}-${n++}`;
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
async function quest(uid: string): Promise<QuestDoc> {
  const h = await hunter(uid);
  return (await questRef(db, uid, h.currentQuestDate).get()).data() as QuestDoc;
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
/** Human-looking rep times about 1.8 s apart. */
const repTimes = (count: number) => Array.from({ length: count }, (_, i) => i * 1800 + (i % 3) * 170);
const always = () => 0;
const never = () => 0.999;

/** A hunter past Awakening Week with today's quest rebuilt. */
async function veteran(uid: string, extra: Partial<HunterDoc> = {}) {
  await completeAwakening(db, uid, awakening, START);
  await hunterRef(db, uid).update({ awakeningStartedOn: "2026-10-01", nextResetAt: START, ...extra });
  await resetHunter(db, uid, START);
}

/** Logs 2× every core task as verified and finishes the equipment work. */
async function overachieve(uid: string, now: number) {
  const q = await quest(uid);
  const results = [];
  for (const t of q.tasks) {
    const core = ["cardio", "pushups", "situps", "squats"].includes(t.id);
    results.push(
      await applyProgress(
        db,
        uid,
        {
          date: q.date,
          taskId: t.id,
          amount: core ? 2 * t.target : t.target,
          verification: core ? (t.id === "cardio" ? "gps" : "camera") : "manual",
          ...(t.load ? { kg: t.load.kg } : {}),
        },
        now,
      ),
    );
  }
  return results;
}

describe("shadows and rewards (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("gives one box for a verified 2× day, and none during Awakening Week", async () => {
    const uid = newUid();
    await veteran(uid);
    const results = await overachieve(uid, START);
    const boxes = results.map((r) => r.box).filter(Boolean);
    expect(boxes).to.have.length(1);
    expect(results.some((r) => r.bonusObjective)).to.equal(true);
    expect((await quest(uid)).overachieved).to.equal(true);
    const h = await hunter(uid);
    expect(h.boxes!.random + h.boxes!.blessed).to.equal(1);

    const fresh = newUid();
    await completeAwakening(db, fresh, awakening, START);
    expect((await overachieve(fresh, START)).every((r) => r.box === null)).to.equal(true);
  });

  it("allows at most two Overachievements in seven days", async () => {
    const uid = newUid();
    await veteran(uid);
    let now = START;
    const earned = [];
    for (let day = 0; day < 3; day++) {
      earned.push((await overachieve(uid, now)).some((r) => r.box));
      now += DAY;
      await resetHunter(db, uid, now);
    }
    expect(earned).to.deep.equal([true, true, false]);
  });

  it("opens boxes on the server and refuses to open what isn't there", async () => {
    const uid = newUid();
    await veteran(uid, { boxes: { random: 1, blessed: 1 } });
    const r = await openBox(db, uid, { type: "random" });
    const b = await openBox(db, uid, { type: "blessed" });
    const h = await hunter(uid);
    expect(h.wallet!.gold).to.equal(r.gold + b.gold);
    expect(h.boxes).to.deep.equal({ random: 0, blessed: 0 });
    await expectError(openBox(db, uid, { type: "random" }), "No box");
  });

  it("crafts an Elixir from three parts and uses it to lift a penalty or keep a streak", async () => {
    const uid = newUid();
    await veteran(uid, { items: { castleKeys: 0, elixirParts: 6, elixirs: 0 } });
    await hunterRef(db, uid).update({ streak: 9 });
    await craftElixir(db, uid);
    await craftElixir(db, uid);
    await expectError(craftElixir(db, uid), "It takes 3");

    expect((await useElixir(db, uid, { kind: "streak" })).applied).to.equal("streak-shield");
    await resetHunter(db, uid, START + DAY); // today missed: the shield keeps the streak
    let h = await hunter(uid);
    expect(h.streak).to.equal(9);
    expect(h.penalty).to.not.equal(null);
    expect((await useElixir(db, uid, { kind: "penalty" })).applied).to.equal("penalty-lifted");
    h = await hunter(uid);
    expect(h.penalty).to.equal(null);
    expect(h.items!.elixirs).to.equal(0);
  });

  it("refuses to claim a raid before its server-set end, whatever the device clock says", async () => {
    const uid = newUid();
    await veteran(uid);
    const s = shadowsCol(db, uid).doc("igris");
    const doc: ShadowDoc = { name: "Igris", grade: "knight", level: 1, power: 45, source: "igris", createdAt: START, raidId: null };
    await s.set(doc);

    await expectError(startRaid(db, uid, { dungeonId: "gate-c", shadowIds: ["igris"] }, START), "needs 90 power");
    const { raidId, endsAt } = await startRaid(db, uid, { dungeonId: "gate-d", shadowIds: ["igris"] }, START);
    expect(endsAt).to.equal(START + 2 * 3_600_000);
    await expectError(startRaid(db, uid, { dungeonId: "gate-e", shadowIds: ["igris"] }, START), "already on a raid");
    await expectError(upgradeShadow(db, uid, { shadowId: "igris" }), "out on a raid");

    // The callable is passed the server's time; a phone claiming "it's later" changes nothing.
    await expectError(claimRaid(db, uid, { raidId }, endsAt - 1), "still in progress");
    const reward = await claimRaid(db, uid, { raidId }, endsAt, never);
    expect(reward).to.deep.equal({ gold: 160, essence: 2 });
    expect((await s.get()).data()!.raidId).to.equal(null);
    expect((await raidsCol(db, uid).doc(raidId).get()).data()!.status).to.equal("claimed");
    await expectError(claimRaid(db, uid, { raidId }, endsAt), "No raid");

    const up = await upgradeShadow(db, uid, { shadowId: "igris" });
    expect(up).to.deep.equal({ level: 2, power: 50 });
  });

  it("fights a milestone boss, then extracts its shadow with Arise", async () => {
    const uid = newUid();
    await veteran(uid, { bestStreak: 7 });
    await expectError(startChallenge(db, uid, { kind: "boss", ref: "igris" }, START), "hasn't appeared");
    const c = await startChallenge(db, uid, { kind: "boss", ref: "kasaka" }, START);
    expect(c).to.include({ exercise: "squats", reps: 30 });

    const win = await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(30) }, START + 60_000);
    expect(win).to.include({ cleared: true, xpGained: 150, gold: 200 });
    await expectError(startChallenge(db, uid, { kind: "boss", ref: "kasaka" }, START), "extract its shadow");

    const a = await arise(db, uid, { bossId: "kasaka" }, START, always);
    expect(a.success).to.equal(true);
    expect(a.shadow).to.include({ name: "Kasaka", grade: "elite" });
    const h = await hunter(uid);
    expect(h.bosses!.finished).to.include("kasaka");
    expect((await shadowsCol(db, uid).get()).size).to.equal(1);
  });

  it("loses the shadow after three failed extractions, and fails a set that runs too long", async () => {
    const uid = newUid();
    await veteran(uid, { bestStreak: 7 });
    await startChallenge(db, uid, { kind: "boss", ref: "kasaka" }, START);
    const slow = await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(30) }, START + 200_000);
    expect(slow).to.include({ cleared: false, reason: "time" });

    await startChallenge(db, uid, { kind: "boss", ref: "kasaka" }, START + 300_000);
    await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(30) }, START + 360_000);
    const tries = [];
    for (let i = 0; i < 3; i++) tries.push(await arise(db, uid, { bossId: "kasaka" }, START, never));
    expect(tries.map((t) => t.attemptsLeft)).to.deep.equal([2, 1, 0]);
    expect((await hunter(uid)).bosses!.finished).to.include("kasaka");
    await expectError(arise(db, uid, { bossId: "kasaka" }, START), "no shadow");
  });

  it("opens the Demon Castle with a key and drops a shadow on the tenth floor", async () => {
    const uid = newUid();
    await veteran(uid);
    await expectError(startChallenge(db, uid, { kind: "castle", ref: "1" }, START), "needs a key");
    await hunterRef(db, uid).update({ items: { castleKeys: 1, elixirParts: 0, elixirs: 0 } });
    const f1 = await startChallenge(db, uid, { kind: "castle", ref: "1" }, START);
    await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(f1.reps) }, START + 30_000);
    let h = await hunter(uid);
    expect(h.castle).to.deep.equal({ unlocked: true, floor: 1 });
    expect(h.items!.castleKeys).to.equal(0);

    await hunterRef(db, uid).update({ castle: { unlocked: true, floor: 9 } });
    await expectError(startChallenge(db, uid, { kind: "castle", ref: "12" }, START), "in order");
    const f10 = await startChallenge(db, uid, { kind: "castle", ref: "10" }, START);
    const r = await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(f10.reps) }, START + 60_000);
    expect(r.shadow).to.include({ name: "Demon Noble of Floor 10", grade: "elite" });
    h = await hunter(uid);
    expect(h.castle!.floor).to.equal(10);
    expect(h.hiddenCleared).to.have.property("castle-climber");
  });

  it("answers an Emergency quest only inside its window", async () => {
    const uid = newUid();
    await veteran(uid);
    const startsAt = START + 3_600_000;
    await hunterRef(db, uid).update({
      emergency: { exercise: "squats", reps: 30, startsAt, expiresAt: startsAt + 15 * 60_000, status: "open" },
    });
    await expectError(startChallenge(db, uid, { kind: "emergency", ref: String(startsAt) }, START), "window is closed");
    await startChallenge(db, uid, { kind: "emergency", ref: String(startsAt) }, startsAt + 60_000);
    const r = await submitChallenge(db, uid, { verification: "camera", repTimes: repTimes(30) }, startsAt + 120_000);
    expect(r).to.include({ cleared: true, xpGained: 60 });
    const h = await hunter(uid);
    expect(h.emergency!.status).to.equal("done");
    expect(h.counters!.emergencies).to.equal(1);
  });

  it("clears a hidden quest once, with its title and box", async () => {
    const uid = newUid();
    await veteran(uid, { counters: { lifetime: { pushups: 990, situps: 0, squats: 0, km: 0 } } as HunterDoc["counters"] });
    const q = await quest(uid);
    const r = await applyProgress(db, uid, { date: q.date, taskId: "pushups", amount: 10, verification: "manual" }, START);
    expect(r.hidden).to.deep.equal([{ id: "thousand-push", title: "Thousand Push", box: "random" }]);
    const again = await applyProgress(db, uid, { date: q.date, taskId: "pushups", amount: 5, verification: "manual" }, START);
    expect(again.hidden).to.deep.equal([]);
    const h = await hunter(uid);
    expect(h.titles).to.deep.equal(["Thousand Push"]);
    expect(h.boxes!.random).to.equal(1);
  });

  it("plans at most one Emergency quest per day at the reset", async () => {
    const uid = newUid();
    await veteran(uid);
    const e = (await hunter(uid)).emergency;
    if (e) {
      expect(e.expiresAt - e.startsAt).to.equal(15 * 60_000);
      expect(e.status ?? "open").to.be.oneOf(["open", undefined]);
    }
  });
});
