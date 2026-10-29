import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { judgeTrial, trialBlock, TRIALS, type TrialFail } from "../program/trials.js";
import { measureTrack, trackSchemaProps, type TrackInput } from "./cardio.js";
import type { HunterDoc } from "./model.js";
import { assertNoPenalty } from "./penalty.js";
import { countersOf, settleHidden, type ClearedHidden } from "./rewards.js";

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["source", "points", "steps", "mockedCount"],
  properties: trackSchemaProps,
};

const BLOCK_TEXT = {
  "max-phase": "There is no higher phase.",
  "low-impact": "Low-impact mode stays on the walking phases.",
  level: "Your level is too low for the next phase.",
  days: "Train more days in this phase first.",
  "attempted-today": "One attempt per day. Try again tomorrow.",
} as const;

export interface TrialResult {
  passed: boolean;
  reason: TrialFail | null;
  phase: number;
  distanceKm: number;
  totalSeconds: number;
  hidden: ClearedHidden[];
}

/**
 * A Rank-up Trial (docs/PLAN.md → §4): a GPS-checked run that, if it meets
 * the phase's test, moves the hunter to the next cardio phase.
 */
export async function submitTrial(db: Firestore, uid: string, data: unknown, now: number): Promise<TrialResult> {
  const input = validate<TrackInput>(data, schema);
  if (input.source !== "shell") throw new HttpsError("failed-precondition", "Trials need the app's GPS tracking.");
  const run = measureTrack(input, now);

  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const hunter = snap.data() as HunterDoc;
    assertNoPenalty(hunter);

    const today = hunter.currentQuestDate;
    const block = trialBlock({
      phase: hunter.program.phase,
      lowImpact: hunter.program.lowImpact,
      level: hunter.level,
      trainedDaysInPhase: hunter.trainedDaysInPhase,
      lastTrialDate: hunter.lastTrialDate ?? null,
      today,
    });
    if (block) throw new HttpsError("failed-precondition", BLOCK_TEXT[block]);

    const phase = hunter.program.phase;
    const verdict = judgeTrial(TRIALS[phase], run);
    const reason = verdict.passed ? null : verdict.reason;
    const update: Record<string, unknown> = {
      lastTrialDate: today,
      lastTrial: { phase, passed: verdict.passed, reason, at: now },
    };
    if (verdict.passed) {
      update["program.phase"] = phase + 1;
      update.trainedDaysInPhase = 0;
    }
    const counters = countersOf(hunter);
    if (verdict.passed) counters.trialsPassed += 1;
    const hidden = settleHidden(hunter, counters, {}, now, update);
    tx.update(ref, update);

    return {
      passed: verdict.passed,
      reason,
      phase: verdict.passed ? phase + 1 : phase,
      distanceKm: run.distanceKm,
      totalSeconds: run.totalSeconds,
      hidden,
    };
  });
}
