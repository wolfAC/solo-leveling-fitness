import { setGlobalOptions } from "firebase-functions/v2";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { completeAwakening as awaken } from "./hunters/awakening.js";
import { submitFeedback as checkStatus, trackGearClick as logGearClick } from "./hunters/feedback.js";
import { enterPenaltyZone as enterZone, expirePenalties, submitPenaltyProgress as logPenalty } from "./hunters/penalty.js";
import { submitQuestProgress as logProgress } from "./hunters/progress.js";
import { resetHunter, runDailyReset } from "./hunters/reset.js";
import { allocateStats as allocate } from "./hunters/stats.js";
import { adminDb } from "./lib/admin.js";
import { advanceClock, isEmulator, serverNow } from "./lib/clock.js";

// docs/COSTS.md → functions settings: one region near users, small instances,
// many requests per instance, no warm instances.
setGlobalOptions({
  region: "asia-south1",
  memory: "256MiB",
  concurrency: 80,
  minInstances: 0,
});

function requireUid(request: CallableRequest): string {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  return request.auth.uid;
}

export const completeAwakening = onCall(async (request) => {
  const db = adminDb();
  return awaken(db, requireUid(request), request.data, await serverNow(db));
});

export const submitQuestProgress = onCall(async (request) => {
  const db = adminDb();
  return logProgress(db, requireUid(request), request.data, await serverNow(db));
});

export const allocateStats = onCall(async (request) => {
  return allocate(adminDb(), requireUid(request), request.data);
});

export const enterPenaltyZone = onCall(async (request) => {
  const db = adminDb();
  return enterZone(db, requireUid(request), await serverNow(db));
});

export const submitPenaltyProgress = onCall(async (request) => {
  const db = adminDb();
  return logPenalty(db, requireUid(request), request.data, await serverNow(db));
});

export const submitFeedback = onCall(async (request) => {
  const db = adminDb();
  return checkStatus(db, requireUid(request), request.data, await serverNow(db));
});

export const trackGearClick = onCall(async (request) => {
  const db = adminDb();
  await logGearClick(db, requireUid(request), request.data, await serverNow(db));
  return { ok: true };
});

/** Hourly: fail expired penalties, then roll over hunters whose local midnight has passed. */
export const dailyReset = onSchedule({ schedule: "every 60 minutes", timeoutSeconds: 540 }, async () => {
  const db = adminDb();
  const now = Date.now();
  await expirePenalties(db, now);
  await runDailyReset(db, now);
});

/**
 * Emulator only: jump the server clock forward one day and run the caller's
 * reset, so a week of play can be checked in an afternoon.
 */
export const devAdvanceDay = onCall(async (request) => {
  if (!isEmulator) throw new HttpsError("permission-denied", "Only available in the emulator.");
  const db = adminDb();
  const now = await advanceClock(db, 86_400_000);
  await expirePenalties(db, now);
  await resetHunter(db, requireUid(request), now);
  return { now };
});
