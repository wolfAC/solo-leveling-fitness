import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { deleteAccount } from "../../src/hunters/account.js";
import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import { trackGearClick } from "../../src/hunters/feedback.js";
import type { HunterDoc } from "../../src/hunters/model.js";
import { inboxCol, presenceRef, reportHunter, sendPresetMessage, setNearby, updatePresence } from "../../src/hunters/nearby.js";
import { respondInvite, sendPartyInvite } from "../../src/hunters/party.js";
import { rankingRef, refreshLeaderboard, setCountry } from "../../src/hunters/ranking.js";
import { submitQuestProgress } from "../../src/hunters/progress.js";
import { adminDb, hunterRef, partyRef } from "../../src/lib/admin.js";
import type { PartyDoc } from "../../src/program/party.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
const START = Date.UTC(2026, 10, 2, 3, 0);
const CUBBON = { lat: 12.9763, lng: 77.5929, acc: 8 };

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

async function nearbyHunter(name: string) {
  const uid = `account-${Date.now()}-${n++}`;
  await completeAwakening(db, uid, { ...awakening, displayName: name }, START);
  await setNearby(db, uid, { enabled: true });
  await updatePresence(db, uid, CUBBON, START);
  return uid;
}

describe("account deletion (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });

  it("needs the typed confirmation", async () => {
    const uid = await nearbyHunter("Careful");
    let error: unknown;
    try {
      await deleteAccount(db, uid, { confirm: "delete" }, async () => {});
    } catch (e) {
      error = e;
    }
    expect(String(error)).to.contain("confirm");
    expect((await hunterRef(db, uid).get()).exists).to.equal(true);
  });

  it("removes everything stored about the hunter, and leaves others intact", async () => {
    const leaving = await nearbyHunter("Leaving");
    const friend = await nearbyHunter("Friend");
    const third = await nearbyHunter("Third");

    // Data spread across the collections a hunter touches.
    await submitQuestProgress(db, leaving, { date: "2026-11-02", taskId: "pushups", amount: 5 }, START);
    await setCountry(db, leaving, { country: "IN" }, START);
    await sendPresetMessage(db, leaving, { toUid: friend, messageId: "good-work" }, START);
    await sendPresetMessage(db, third, { toUid: friend, messageId: "good-work" }, START);
    const { partyId } = await sendPartyInvite(db, friend, { toUid: leaving }, START);
    await respondInvite(db, leaving, { partyId, accept: true });
    await sendPartyInvite(db, friend, { toUid: third }, START);
    await respondInvite(db, third, { partyId, accept: true });
    await reportHunter(db, leaving, { uid: third, reason: "spam" }, START);
    await trackGearClick(db, leaving, { gearId: "wrist-wraps", source: "status-check" }, START);
    await refreshLeaderboard(db, START);
    const onBoard = (await db.collection("leaderboard").doc("global").get()).data()!.entries.map((e: { uid: string }) => e.uid);
    expect(onBoard).to.include(leaving);

    const deletedUsers: string[] = [];
    const result = await deleteAccount(db, leaving, { confirm: "DELETE" }, async (uid) => {
      deletedUsers.push(uid);
    });
    expect(result).to.deep.equal({ deleted: true });
    expect(deletedUsers).to.deep.equal([leaving]);

    expect((await hunterRef(db, leaving).get()).exists).to.equal(false);
    expect((await hunterRef(db, leaving).collection("dailyQuests").get()).empty).to.equal(true);
    expect((await rankingRef(db, leaving).get()).exists).to.equal(false);
    expect((await presenceRef(db, leaving).get()).exists).to.equal(false);
    for (const board of ["global", "weekly", "country_IN"]) {
      const entries = ((await db.collection("leaderboard").doc(board).get()).data()?.entries ?? []) as { uid: string }[];
      expect(entries.map((e) => e.uid), board).to.not.include(leaving);
    }
    const friendInbox = (await inboxCol(db, friend).get()).docs.map((d) => d.data().fromUid);
    expect(friendInbox).to.not.include(leaving);
    expect(friendInbox).to.include(third);
    expect((await db.collection("reports").where("reporter", "==", leaving).get()).empty).to.equal(true);
    expect((await db.collection("gearClicks").where("uid", "==", leaving).get()).empty).to.equal(true);

    const party = (await partyRef(db, partyId).get()).data() as PartyDoc;
    expect(party.members).to.have.members([friend, third]);
    expect(party.names).to.not.have.property(leaving);
    expect(((await hunterRef(db, friend).get()).data() as HunterDoc).partyId).to.equal(partyId);
  });

  it("can be retried after the sign-in was already removed", async () => {
    const uid = await nearbyHunter("Retry");
    const gone = Object.assign(new Error("no user"), { code: "auth/user-not-found" });
    await deleteAccount(db, uid, { confirm: "DELETE" }, async () => {
      throw gone;
    });
    expect((await hunterRef(db, uid).get()).exists).to.equal(false);
  });
});
