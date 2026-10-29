import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import type { HunterDoc, QuestDoc } from "../../src/hunters/model.js";
import {
  blockHunter,
  getNearbyHunters,
  inboxCol,
  presenceRef,
  reportHunter,
  sendPresetMessage,
  setNearby,
  updatePresence,
} from "../../src/hunters/nearby.js";
import { leaveParty, respondInvite, sendPartyInvite, setPartyGoal, submitPartyRun } from "../../src/hunters/party.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { adminDb, hunterRef, partyRef, questRef } from "../../src/lib/admin.js";
import type { PartyDoc } from "../../src/program/party.js";
import { track } from "../fixtures/tracks.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
// 08:30 in Kolkata on Mon 2 Nov 2026.
const START = Date.UTC(2026, 10, 2, 3, 0);
// Bengaluru: two parks ~2 km apart, and Chennai ~290 km away.
const CUBBON = { lat: 12.9763, lng: 77.5929 };
const LALBAGH = { lat: 12.9507, lng: 77.5848 };
const CHENNAI = { lat: 13.0827, lng: 80.2707 };

const awakening: AwakeningInput = {
  displayName: "Hunter",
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
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
async function expectError(p: Promise<unknown>, text: string) {
  let error: unknown;
  try {
    await p;
  } catch (e) {
    error = e;
  }
  expect(String(error)).to.contain(text);
}

/** An awakened adult with Nearby on at `where`. */
async function nearbyHunter(name: string, where: { lat: number; lng: number }, extra: Partial<AwakeningInput> = {}) {
  const uid = `nearby-${Date.now()}-${n++}`;
  await completeAwakening(db, uid, { ...awakening, displayName: name, ...extra }, START);
  await setNearby(db, uid, { enabled: true });
  await updatePresence(db, uid, { ...where, acc: 8 }, START);
  return uid;
}

describe("nearby hunters and parties (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("is adults-only and opt-in; opting out removes presence", async () => {
    const teen = `nearby-teen-${Date.now()}`;
    await completeAwakening(db, teen, { ...awakening, age: 16 }, START);
    await expectError(setNearby(db, teen, { enabled: true }), "18 and over");
    await expectError(updatePresence(db, teen, CUBBON, START), "Turn on Nearby");

    const adult = await nearbyHunter("Adult", CUBBON);
    expect((await presenceRef(db, adult).get()).exists).to.equal(true);
    await setNearby(db, adult, { enabled: false });
    expect((await presenceRef(db, adult).get()).exists).to.equal(false);
  });

  it("never stores exact coordinates", async () => {
    const uid = await nearbyHunter("Private", CUBBON);
    const doc = (await presenceRef(db, uid).get()).data()!;
    expect(Object.keys(doc).sort()).to.deep.equal(
      ["blocked", "displayName", "expiresAt", "geohash5", "lastSeen", "level", "phase", "rank", "title", "uid"].sort(),
    );
    expect(doc.geohash5).to.have.length(5);
    const json = JSON.stringify({ ...doc, expiresAt: null });
    expect(json).to.not.contain("12.97");
    expect(json).to.not.contain("77.59");
    const h = JSON.stringify(await hunter(uid));
    expect(h).to.not.contain("12.9763");
  });

  it("lists nearby hunters with distance bands, never far ones, blocked ones or stale ones", async () => {
    const me = await nearbyHunter("Me", CUBBON);
    const near = await nearbyHunter("Near", LALBAGH);
    const far = await nearbyHunter("Far", CHENNAI);
    const stale = await nearbyHunter("Stale", CUBBON);
    await presenceRef(db, stale).update({ lastSeen: START - 31 * 60_000 });

    const list = await getNearbyHunters(db, me, START);
    const ids = list.map((h) => h.uid);
    expect(ids).to.include(near);
    expect(ids).to.not.include.members([far, stale, me]);
    expect(list.find((h) => h.uid === near)!.band).to.be.oneOf(["< 5 km", "< 10 km"]);

    await blockHunter(db, near, { uid: me });
    expect((await getNearbyHunters(db, me, START)).map((h) => h.uid)).to.not.include(near);
    expect((await getNearbyHunters(db, near, START)).map((h) => h.uid)).to.not.include(me);
  });

  it("sends preset messages to nearby hunters only, within limits", async () => {
    const a = await nearbyHunter("A", CUBBON);
    const b = await nearbyHunter("B", CUBBON);
    const far = await nearbyHunter("Far", CHENNAI);

    await sendPresetMessage(db, a, { toUid: b, messageId: "run-tomorrow" }, START);
    const inbox = (await inboxCol(db, b).get()).docs.map((d) => d.data());
    expect(inbox).to.have.length(1);
    expect(inbox[0]).to.include({ kind: "message", fromUid: a, messageId: "run-tomorrow" });

    await expectError(sendPresetMessage(db, a, { toUid: b, messageId: "good-work" }, START + 60_000), "an hour");
    await expectError(sendPresetMessage(db, a, { toUid: far, messageId: "good-work" }, START), "isn't nearby");
    // Free text is refused by the schema: only preset ids exist.
    await expectError(sendPresetMessage(db, a, { toUid: b, messageId: "free text!" }, START), "messageId");
  });

  it("files a report and blocks the reported hunter", async () => {
    const a = await nearbyHunter("A", CUBBON);
    const b = await nearbyHunter("B", CUBBON);
    await reportHunter(db, a, { uid: b, reason: "harassment" }, START);
    expect((await hunter(a)).blocked).to.include(b);
    const reports = await db.collection("reports").where("reporter", "==", a).get();
    expect(reports.docs[0].data()).to.include({ reported: b, reason: "harassment", status: "open" });
  });

  it("forms a party by invite, caps it at four, and hands over the lead on leaving", async () => {
    const lead = await nearbyHunter("Lead", CUBBON);
    const others = [];
    for (let i = 0; i < 4; i++) others.push(await nearbyHunter(`M${i}`, CUBBON));

    const { partyId } = await sendPartyInvite(db, lead, { toUid: others[0] }, START);
    await sendPartyInvite(db, lead, { toUid: others[1] }, START);
    await sendPartyInvite(db, lead, { toUid: others[2] }, START);
    await expectError(sendPartyInvite(db, lead, { toUid: others[3] }, START), "holds 4");

    expect(await respondInvite(db, others[0], { partyId, accept: true })).to.deep.equal({ joined: true });
    expect(await respondInvite(db, others[1], { partyId, accept: false })).to.deep.equal({ joined: false });
    let party = (await partyRef(db, partyId).get()).data() as PartyDoc;
    expect(party.members).to.deep.equal([lead, others[0]]);
    expect(party.invites).to.deep.equal([others[2]]);

    await leaveParty(db, lead);
    party = (await partyRef(db, partyId).get()).data() as PartyDoc;
    expect(party.leader).to.equal(others[0]);
    expect((await hunter(lead)).partyId).to.equal(null);
  });

  it("completes a party goal from members' logged reps and boxes everyone", async () => {
    const a = await nearbyHunter("A", CUBBON);
    const b = await nearbyHunter("B", CUBBON);
    const { partyId } = await sendPartyInvite(db, a, { toUid: b }, START);
    await respondInvite(db, b, { partyId, accept: true });
    await expectError(setPartyGoal(db, b, { exercise: "pushups", target: 100 }, START), "Only the leader");
    await setPartyGoal(db, a, { exercise: "pushups", target: 100 }, START);

    const date = (await hunter(a)).currentQuestDate;
    const target = ((await questRef(db, a, date).get()).data() as QuestDoc).tasks.find((t) => t.id === "pushups")!.target;
    const r1 = await submitQuestProgress(db, a, { date, taskId: "pushups", amount: 60 }, START);
    // Only reps the quest actually stored count, and it stores up to 2× the target.
    expect(r1.partyGoal).to.deep.equal({ total: 2 * target, target: 100, completed: false });
    await submitQuestProgress(db, a, { date, taskId: "squats", amount: 50 }, START); // other exercises don't count
    // Lift both caps so the shared total can reach 100.
    for (const uid of [a, b]) {
      const q = (await questRef(db, uid, date).get()).data() as QuestDoc;
      q.tasks.find((t) => t.id === "pushups")!.target = 50;
      await questRef(db, uid, date).set(q);
    }
    await submitQuestProgress(db, a, { date, taskId: "pushups", amount: 40 }, START);
    const done = await submitQuestProgress(db, b, { date, taskId: "pushups", amount: 50 }, START);
    expect(done.partyGoal).to.include({ completed: true });
    expect((await hunter(a)).boxes!.random).to.equal(1);
    expect((await hunter(b)).boxes!.random).to.equal(1);
  });

  it("checks a party run by GPS overlap and gives both runners the bonus once", async () => {
    const a = await nearbyHunter("A", CUBBON, { displayName: "A" });
    const b = await nearbyHunter("B", CUBBON);
    const solo = await nearbyHunter("Solo", CUBBON);
    const { partyId } = await sendPartyInvite(db, a, { toUid: b }, START);
    await respondInvite(db, b, { partyId, accept: true });
    await sendPartyInvite(db, a, { toUid: solo }, START);
    await respondInvite(db, solo, { partyId, accept: true });

    const date = (await hunter(a)).currentQuestDate;
    const legs = [{ speed: 2.5, seconds: 900 }];
    const t0 = START - 20 * 60_000;
    const run = (seed: number, shift = 0, latShift = 0) =>
      track(legs, { seed, t0: t0 + shift }).map((p) => ({ ...p, lat: p.lat + latShift }));
    const body = (points: ReturnType<typeof run>) => ({ date, taskId: "cardio", source: "shell", points, steps: 2800, mockedCount: 0 });

    const first = await submitPartyRun(db, a, body(run(1)), START);
    expect(first.partners).to.deep.equal([]); // nobody to compare with yet
    const xpBefore = (await hunter(a)).xp;

    const second = await submitPartyRun(db, b, body(run(2, 4_000)), START);
    expect(second.partners.map((p) => p.uid)).to.deep.equal([a]);
    expect(second.bonusXp).to.equal(60); // half of the cardio task's 40 XP, ×3 in Awakening Week
    expect((await hunter(a)).xp).to.not.equal(xpBefore); // the earlier runner got the bonus too

    // Same day, a different route: no bonus; and the pair isn't paid twice.
    const third = await submitPartyRun(db, solo, body(run(3, 0, 0.01)), START);
    expect(third.partners).to.deep.equal([]);

    const stored = (await db.collection("partyRuns").doc(`${partyId}_${date}`).get()).data()!;
    expect(stored.credited).to.deep.equal([[a, b].sort().join("|")]);
    expect(stored.expiresAt.toMillis()).to.equal(START + 24 * 3_600_000);
  });
});
