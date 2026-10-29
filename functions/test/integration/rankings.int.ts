import { expect } from "chai";
import type { Firestore } from "firebase-admin/firestore";

import { completeAwakening, type AwakeningInput } from "../../src/hunters/awakening.js";
import type { HunterDoc, QuestDoc } from "../../src/hunters/model.js";
import { applyProgress, submitQuestProgress } from "../../src/hunters/progress.js";
import { closeWeek, getMyRank, rankingRef, refreshLeaderboard, setCountry, type RankingDoc } from "../../src/hunters/ranking.js";
import { resetHunter } from "../../src/hunters/reset.js";
import { adminDb, hunterRef, questRef } from "../../src/lib/admin.js";
import { NATIONAL_LEVEL_TITLE, RANKED_XP_DAILY_CAP, weekIdFor, type BoardEntry } from "../../src/program/ranking.js";

// Runs against the Firestore emulator: `pnpm test:integration`.
// 08:30 in Kolkata on Wed 4 Nov 2026 (week 2026-W45).
const START = Date.UTC(2026, 10, 4, 3, 0);
const WEEK = weekIdFor(START);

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
  country: "IN",
};

let db: Firestore;
let n = 0;
const newUid = () => `ranked-${Date.now()}-${n++}`;
const hunter = async (uid: string) => (await hunterRef(db, uid).get()).data() as HunterDoc;
const ranking = async (uid: string) => (await rankingRef(db, uid).get()).data() as RankingDoc;
async function quest(uid: string): Promise<QuestDoc> {
  const h = await hunter(uid);
  return (await questRef(db, uid, h.currentQuestDate).get()).data() as QuestDoc;
}
const board = async (id: string) => (await db.collection("leaderboard").doc(id).get()).data() as { entries: BoardEntry[]; weekId: string };

/** A hunter whose public ranking has the given power and weekly XP. */
async function seeded(name: string, power: number, weeklyXp: number, extra: Partial<RankingDoc> = {}) {
  const uid = newUid();
  await completeAwakening(db, uid, { ...awakening, displayName: name, country: extra.country ?? "IN" }, START);
  await rankingRef(db, uid).set({ power, weeklyXp, weekId: WEEK, ...extra }, { merge: true });
  return uid;
}

async function clearRankings() {
  for (const col of ["rankings", "leaderboard", "rankingSnapshots", "meta"]) {
    const docs = await db.collection(col).listDocuments();
    await Promise.all(docs.map((d) => d.delete()));
  }
}

describe("hunter rankings (emulator)", function () {
  this.timeout(60_000);

  before(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run with the Firestore emulator (pnpm test:integration).");
    db = adminDb();
  });
  beforeEach(clearRankings);

  it("ranks verified work only: manual entries add XP but no power", async () => {
    const manual = newUid();
    const camera = newUid();
    for (const uid of [manual, camera]) {
      await completeAwakening(db, uid, awakening, START);
      await hunterRef(db, uid).update({ awakeningStartedOn: "2026-10-01", nextResetAt: START });
      await resetHunter(db, uid, START);
    }
    const { date } = await quest(manual);
    const times = (count: number) => Array.from({ length: count }, (_, i) => i * 1800 + (i % 3) * 170);
    const target = (await quest(manual)).tasks.find((t) => t.id === "pushups")!.target;

    await submitQuestProgress(db, manual, { date, taskId: "pushups", amount: target }, START);
    await submitQuestProgress(db, camera, { date, taskId: "pushups", amount: target, verification: "camera", repTimes: times(target) }, START);

    expect((await hunter(manual)).xp).to.be.greaterThan(0);
    expect((await hunter(manual)).ranked!.xp).to.equal(0);
    expect((await hunter(camera)).ranked!.xp).to.equal(20); // strength task at base rate
    expect((await ranking(camera)).weeklyXp).to.equal(20);
  });

  it("caps ranked XP per day", async () => {
    const uid = newUid();
    await completeAwakening(db, uid, awakening, START);
    await hunterRef(db, uid).update({ awakeningStartedOn: "2026-10-01", ranked: { xp: 0, day: { date: "2026-11-04", xp: RANKED_XP_DAILY_CAP - 5 }, week: { id: WEEK, xp: 0 } } });
    await hunterRef(db, uid).update({ nextResetAt: START });
    await resetHunter(db, uid, START);
    const q = await quest(uid);
    await applyProgress(db, uid, { date: q.date, taskId: "squats", amount: 300, verification: "camera" }, START);
    expect((await hunter(uid)).ranked!.day.xp).to.equal(RANKED_XP_DAILY_CAP);
  });

  it("saves each board as one document, best first, without flagged hunters", async () => {
    const a = await seeded("Cha Hae-In", 900, 300);
    const b = await seeded("Baek Yoonho", 700, 500);
    const cheat = await seeded("Cheater", 99_999, 99_999, { flagged: true });
    const jp = await seeded("Goto Ryuji", 800, 100, { country: "JP" });

    const ids = await refreshLeaderboard(db, START);
    expect(ids.sort()).to.deep.equal(["country_IN", "country_JP", "global", "weekly"]);

    const global = await board("global");
    expect(global.entries.map((e) => e.uid)).to.deep.equal([a, jp, b]);
    expect(global.entries.some((e) => e.uid === cheat)).to.equal(false);
    expect((await board("weekly")).entries.map((e) => e.uid)).to.deep.equal([b, a, jp]);
    expect((await board("country_IN")).entries.map((e) => e.uid)).to.deep.equal([a, b]);
    expect((await board("country_JP")).entries.map((e) => e.uid)).to.deep.equal([jp]);
    expect(global.entries[0]).to.include({ displayName: "Cha Hae-In", power: 900, change: null });
  });

  it("moves a hunter between country boards", async () => {
    const uid = await seeded("Mover", 10, 0);
    await setCountry(db, uid, { country: "KR" }, START);
    await refreshLeaderboard(db, START);
    expect((await board("country_KR")).entries.map((e) => e.uid)).to.deep.equal([uid]);
    expect((await board("country_IN")).entries).to.deep.equal([]);
  });

  it("finds your position with count queries, caches it, and hides flagged hunters", async () => {
    const top = await seeded("Top", 900, 50);
    const mid = await seeded("Mid", 500, 900);
    const cheat = await seeded("Cheater", 99_999, 99_999, { flagged: true });
    await hunterRef(db, cheat).update({ flagged: true });
    void top;

    const r = await getMyRank(db, mid, START);
    expect(r).to.include({ global: 2, country: 2, weekly: 1, previous: null, flagged: false });
    // Cached for an hour, even after power changes.
    await rankingRef(db, mid).update({ power: 2000 });
    expect((await getMyRank(db, mid, START + 60_000)).global).to.equal(2);
    const later = await getMyRank(db, mid, START + 3_600_000);
    expect(later).to.include({ global: 1, previous: 2 });

    expect(await getMyRank(db, cheat, START)).to.include({ global: null, flagged: true });
  });

  it("closes the week: titles for the top, and ↑/↓ against the frozen positions", async () => {
    const a = await seeded("A", 900, 100);
    const b = await seeded("B", 800, 600);
    const idle = await seeded("Idle", 700, 0);

    const monday = Date.UTC(2026, 10, 9, 0, 0); // closes 2026-W45
    const closed = await closeWeek(db, monday);
    expect(closed.weekId).to.equal("2026-W45");
    const titlesOf = async (uid: string) => (await hunter(uid)).titles ?? [];
    expect(await titlesOf(b)).to.include(NATIONAL_LEVEL_TITLE);
    expect(await titlesOf(a)).to.include.members([NATIONAL_LEVEL_TITLE, "Top Hunter of IN"]);
    expect(await titlesOf(idle)).to.deep.equal([]); // no weekly XP, no title

    // Next week B overtakes A: the board shows the movement.
    await rankingRef(db, b).update({ power: 1000 });
    await refreshLeaderboard(db, monday + 3_600_000);
    const global = await board("global");
    expect(global.entries.map((e) => [e.uid, e.change])).to.deep.equal([
      [b, 1],
      [a, -1],
      [idle, 0],
    ]);
    // Weekly XP starts again: nobody has XP in the new week yet.
    expect((await board("weekly")).entries).to.deep.equal([]);
  });
});
