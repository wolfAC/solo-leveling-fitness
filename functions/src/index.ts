import { getAuth } from "firebase-admin/auth";
import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { deleteAccount as removeAccount } from "./hunters/account.js";
import { claimRaid as claim, startRaid as raid, upgradeShadow as upgrade } from "./hunters/army.js";
import { completeAwakening as awaken } from "./hunters/awakening.js";
import {
  logBodyCheck as bodyCheck,
  logWeighIn as weighIn,
  setShowBuild as showBuild,
  updateAppearance as setAppearance,
  updateOwnedEquipment as setOwned,
} from "./hunters/body.js";
import { submitCardio as logCardio } from "./hunters/cardio.js";
import { arise as extract, startChallenge as challenge, submitChallenge as finishChallenge } from "./hunters/challenge.js";
import { submitFeedback as checkStatus, trackGearClick as logGearClick } from "./hunters/feedback.js";
import { enterPenaltyZone as enterZone, expirePenalties, submitPenaltyProgress as logPenalty } from "./hunters/penalty.js";
import { submitQuestProgress as logProgress } from "./hunters/progress.js";
import {
  blockHunter as block,
  getNearbyHunters as nearby,
  reportHunter as report,
  sendPresetMessage as message,
  setNearby as optIn,
  updatePresence as presence,
} from "./hunters/nearby.js";
import {
  leaveParty as leave,
  respondInvite as respond,
  sendPartyInvite as invite,
  setPartyGoal as goal,
  submitPartyRun as partyRun,
} from "./hunters/party.js";
import { closeWeek, getMyRank as myRank, refreshLeaderboard, setCountry as chooseCountry } from "./hunters/ranking.js";
import { resetHunter, runDailyReset } from "./hunters/reset.js";
import { allocateStats as allocate } from "./hunters/stats.js";
import { buyCosmetic as buy, equipCosmetic as equip } from "./hunters/cosmetics.js";
import { exportMyData as exportData, setDisplayName as rename, setLowImpact as lowImpact } from "./hunters/settings.js";
import { submitTrial as attemptTrial } from "./hunters/trial.js";
import { craftElixir as craft, openBox as open, useElixir as drink } from "./hunters/vault.js";
import { adminDb } from "./lib/admin.js";
import { signedInCall } from "./lib/callable.js";
import { advanceClock, isEmulator, serverNow } from "./lib/clock.js";

// docs/COSTS.md → functions settings: one region near users, small instances,
// many requests per instance, no warm instances. Per-callable abuse limits
// live in lib/callable.ts.
setGlobalOptions({
  region: "asia-south1",
  memory: "256MiB",
  concurrency: 80,
  minInstances: 0,
});

export const completeAwakening = signedInCall("completeAwakening", async (uid, request) => {
  const db = adminDb();
  return awaken(db, uid, request.data, await serverNow(db));
});

export const submitQuestProgress = signedInCall("submitQuestProgress", async (uid, request) => {
  const db = adminDb();
  return logProgress(db, uid, request.data, await serverNow(db));
});

export const submitCardio = signedInCall("submitCardio", async (uid, request) => {
  const db = adminDb();
  return logCardio(db, uid, request.data, await serverNow(db));
});

export const submitTrial = signedInCall("submitTrial", async (uid, request) => {
  const db = adminDb();
  return attemptTrial(db, uid, request.data, await serverNow(db));
});

export const updateOwnedEquipment = signedInCall("updateOwnedEquipment", async (uid, request) =>
  setOwned(adminDb(), uid, request.data),
);

export const logWeighIn = signedInCall("logWeighIn", async (uid, request) => {
  const db = adminDb();
  return weighIn(db, uid, request.data, await serverNow(db));
});

// --- Rewards and the shadow army (docs/PLAN.md → §4c, §4d, §6) ---

export const openBox = signedInCall("openBox", async (uid, request) => open(adminDb(), uid, request.data));

export const craftElixir = signedInCall("craftElixir", async (uid) => craft(adminDb(), uid));

export const useElixir = signedInCall("useElixir", async (uid, request) => drink(adminDb(), uid, request.data));

export const startChallenge = signedInCall("startChallenge", async (uid, request) => {
  const db = adminDb();
  return challenge(db, uid, request.data, await serverNow(db));
});

export const submitChallenge = signedInCall("submitChallenge", async (uid, request) => {
  const db = adminDb();
  return finishChallenge(db, uid, request.data, await serverNow(db));
});

export const arise = signedInCall("arise", async (uid, request) => {
  const db = adminDb();
  return extract(db, uid, request.data, await serverNow(db));
});

export const upgradeShadow = signedInCall("upgradeShadow", async (uid, request) => upgrade(adminDb(), uid, request.data));

export const startRaid = signedInCall("startRaid", async (uid, request) => {
  const db = adminDb();
  return raid(db, uid, request.data, await serverNow(db));
});

export const claimRaid = signedInCall("claimRaid", async (uid, request) => {
  const db = adminDb();
  return claim(db, uid, request.data, await serverNow(db));
});

// --- Rankings (docs/PLAN.md → §6) ---

export const getMyRank = signedInCall("getMyRank", async (uid) => {
  const db = adminDb();
  return myRank(db, uid, await serverNow(db));
});

export const setCountry = signedInCall("setCountry", async (uid, request) => {
  const db = adminDb();
  return chooseCountry(db, uid, request.data, await serverNow(db));
});

/** Every 10 minutes: one saved document per board, so each view costs 1 read. */
export const refreshLeaderboards = onSchedule({ schedule: "every 10 minutes", maxInstances: 1 }, async () => {
  await refreshLeaderboard(adminDb(), Date.now());
});

/** Monday 00:00 UTC: freeze last week's positions and give the weekly titles. */
export const weeklyRankingClose = onSchedule({ schedule: "0 0 * * 1", timeZone: "Etc/UTC", maxInstances: 1 }, async () => {
  await closeWeek(adminDb(), Date.now());
});

// --- Nearby hunters and parties (docs/PLAN.md → §4e) ---

const withNow =
  <T>(fn: (db: ReturnType<typeof adminDb>, uid: string, data: unknown, now: number) => Promise<T>) =>
  async (uid: string, request: { data: unknown }) => {
    const db = adminDb();
    return fn(db, uid, request.data, await serverNow(db));
  };

export const setNearby = signedInCall("setNearby", async (uid, request) => optIn(adminDb(), uid, request.data));
export const logBodyCheck = signedInCall("logBodyCheck", withNow(bodyCheck));
export const updateAppearance = signedInCall("updateAppearance", withNow(setAppearance));
export const setShowBuild = signedInCall("setShowBuild", withNow(showBuild));
export const updatePresence = signedInCall("updatePresence", withNow(presence));
export const getNearbyHunters = signedInCall("getNearbyHunters", async (uid) => {
  const db = adminDb();
  return nearby(db, uid, await serverNow(db));
});
export const sendPresetMessage = signedInCall("sendPresetMessage", withNow(message));
export const blockHunter = signedInCall("blockHunter", async (uid, request) => block(adminDb(), uid, request.data));
export const reportHunter = signedInCall("reportHunter", withNow(report));
export const sendPartyInvite = signedInCall("sendPartyInvite", withNow(invite));
export const respondInvite = signedInCall("respondInvite", async (uid, request) => respond(adminDb(), uid, request.data));
export const leaveParty = signedInCall("leaveParty", async (uid) => leave(adminDb(), uid));
export const setPartyGoal = signedInCall("setPartyGoal", withNow(goal));
export const submitPartyRun = signedInCall("submitPartyRun", withNow(partyRun));

export const allocateStats = signedInCall("allocateStats", async (uid, request) => allocate(adminDb(), uid, request.data));

// --- Cosmetics store (docs/PLAN.md → Phase 11) ---
export const buyCosmetic = signedInCall("buyCosmetic", async (uid, request) => buy(adminDb(), uid, request.data));
export const equipCosmetic = signedInCall("equipCosmetic", withNow(equip));

// --- Settings (docs/PLAN.md → Phase 12) ---
export const setDisplayName = signedInCall("setDisplayName", withNow(rename));
export const setLowImpact = signedInCall("setLowImpact", async (uid, request) => lowImpact(adminDb(), uid, request.data));
export const exportMyData = signedInCall("exportMyData", async (uid) => {
  const db = adminDb();
  return exportData(db, uid, await serverNow(db));
});

export const enterPenaltyZone = signedInCall("enterPenaltyZone", async (uid) => {
  const db = adminDb();
  return enterZone(db, uid, await serverNow(db));
});

export const submitPenaltyProgress = signedInCall("submitPenaltyProgress", async (uid, request) => {
  const db = adminDb();
  return logPenalty(db, uid, request.data, await serverNow(db));
});

export const submitFeedback = signedInCall("submitFeedback", async (uid, request) => {
  const db = adminDb();
  return checkStatus(db, uid, request.data, await serverNow(db));
});

export const deleteAccount = signedInCall("deleteAccount", async (uid, request) =>
  removeAccount(adminDb(), uid, request.data, async (id) => {
    await getAuth().deleteUser(id);
  }),
);

export const trackGearClick = signedInCall("trackGearClick", async (uid, request) => {
  const db = adminDb();
  await logGearClick(db, uid, request.data, await serverNow(db));
  return { ok: true };
});

/** Hourly: fail expired penalties, then roll over hunters whose local midnight has passed. */
export const dailyReset = onSchedule({ schedule: "every 60 minutes", timeoutSeconds: 540, maxInstances: 1 }, async () => {
  const db = adminDb();
  const now = Date.now();
  await expirePenalties(db, now);
  await runDailyReset(db, now);
});

/** Emulator only: schedules don't run there, so boards are refreshed on request. */
export const devRefreshBoards = signedInCall("devRefreshBoards", async () => {
  if (!isEmulator) throw new HttpsError("permission-denied", "Only available in the emulator.");
  const db = adminDb();
  return { boards: await refreshLeaderboard(db, await serverNow(db)) };
});

/**
 * Emulator only: jump the server clock forward one day and run the caller's
 * reset, so a week of play can be checked in an afternoon.
 */
export const devAdvanceDay = signedInCall("devAdvanceDay", async (uid) => {
  if (!isEmulator) throw new HttpsError("permission-denied", "Only available in the emulator.");
  const db = adminDb();
  const now = await advanceClock(db, 86_400_000);
  await expirePenalties(db, now);
  await resetHunter(db, uid, now);
  return { now };
});
