import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";

// Runs against the Firestore emulator: `pnpm test:integration`.
let env: RulesTestEnvironment;

describe("firestore.rules (emulator)", function () {
  this.timeout(30_000);

  before(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(":");
    env = await initializeTestEnvironment({
      projectId: "demo-solo-leveling-rules",
      firestore: { rules: readFileSync(new URL("../../../firestore.rules", import.meta.url), "utf8"), host, port: Number(port) },
    });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, "hunters/alice"), { level: 1, xp: 0 });
      await setDoc(doc(db, "hunters/alice/dailyQuests/2026-11-02"), { status: "active" });
      await setDoc(doc(db, "dev/clock"), { offsetMs: 0 });
      await setDoc(doc(db, "leaderboard/global"), { entries: [] });
      await setDoc(doc(db, "rankings/alice"), { power: 1 });
      await setDoc(doc(db, "rankingSnapshots/2026-W44"), { global: {} });
      await setDoc(doc(db, "parties/p1"), { leader: "alice", members: ["alice", "bob"] });
      await setDoc(doc(db, "presence/bob"), { geohash5: "tdr1v" });
      await setDoc(doc(db, "partyRuns/p1_2026-11-02"), { tracks: {} });
      await setDoc(doc(db, "reports/r1"), { reporter: "alice" });
      await setDoc(doc(db, "hunters/alice/inbox/m1"), { fromUid: "bob" });
    });
  });

  after(() => env.cleanup());

  it("lets a hunter read their own documents", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(getDoc(doc(db, "hunters/alice")));
    await assertSucceeds(getDoc(doc(db, "hunters/alice/dailyQuests/2026-11-02")));
  });

  it("hides other hunters and everything from signed-out users", async () => {
    await assertFails(getDoc(doc(env.authenticatedContext("bob").firestore(), "hunters/alice")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "hunters/alice")));
  });

  it("denies every client write, even to the hunter's own XP", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertFails(updateDoc(doc(db, "hunters/alice"), { xp: 999_999 }));
    await assertFails(setDoc(doc(db, "hunters/alice/dailyQuests/2026-11-03"), { status: "completed" }));
    await assertFails(setDoc(doc(db, "hunters/bob"), { level: 99 }));
  });

  it("keeps the dev clock away from clients", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertFails(getDoc(doc(db, "dev/clock")));
    await assertFails(setDoc(doc(db, "dev/clock"), { offsetMs: 1 }));
  });

  it("serves the saved boards to signed-in hunters and nothing else of the rankings", async () => {
    const db = env.authenticatedContext("alice").firestore();
    await assertSucceeds(getDoc(doc(db, "leaderboard/global")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "leaderboard/global")));
    await assertFails(getDoc(doc(db, "rankings/alice")));
    await assertFails(getDoc(doc(db, "rankingSnapshots/2026-W44")));
    await assertFails(setDoc(doc(db, "leaderboard/global"), { entries: [] }));
    await assertFails(setDoc(doc(db, "rankings/alice"), { power: 999_999 }));
  });

  it("shows a party to its members only, and keeps presence, tracks and reports server-side", async () => {
    const alice = env.authenticatedContext("alice").firestore();
    await assertSucceeds(getDoc(doc(alice, "parties/p1")));
    await assertSucceeds(getDoc(doc(alice, "hunters/alice/inbox/m1")));
    await assertFails(getDoc(doc(env.authenticatedContext("carol").firestore(), "parties/p1")));
    await assertFails(getDoc(doc(alice, "presence/bob")));
    await assertFails(getDoc(doc(alice, "partyRuns/p1_2026-11-02")));
    await assertFails(getDoc(doc(alice, "reports/r1")));
    await assertFails(setDoc(doc(alice, "parties/p1"), { leader: "alice", members: ["alice"] }));
    await assertFails(setDoc(doc(alice, "presence/alice"), { geohash5: "tdr1v" }));
  });
});
