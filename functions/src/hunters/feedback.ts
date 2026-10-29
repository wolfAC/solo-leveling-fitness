import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import feedbackCatalog from "../catalog/feedback.json" with { type: "json" };
import gearCatalog from "../catalog/gear.json" with { type: "json" };
import { hunterRef, questRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { evaluateFeedback, type Answer, type FeedbackOutcome } from "../program/feedbackRules.js";
import { trainedAreas } from "../program/training.js";
import type { HunterDoc, QuestDoc } from "./model.js";
import { countersOf, settleHidden, type ClearedHidden } from "./rewards.js";

interface FeedbackInput {
  date: string;
  answers: Answer[];
}

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["date", "answers"],
  properties: {
    date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    answers: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["chipId", "severity"],
        properties: {
          chipId: { type: "string", maxLength: 40 },
          severity: { enum: ["mild", "moderate", "sharp"] },
        },
      },
    },
  },
};

const CHIP_CATEGORY = new Map(feedbackCatalog.chips.map((c) => [c.id, c.category]));
const GEAR_IDS = new Set(gearCatalog.items.map((g) => g.id));
const MAX_SUGGESTED = 12;
const PAIN_DAYS = 3;

export type FeedbackResult = Pick<FeedbackOutcome, "adjustments" | "tips" | "gear" | "stop"> & { hidden: ClearedHidden[] };

/**
 * The daily Status Check (§4b). Once per completed quest; an empty answer
 * list is a skip and keeps the plan unchanged.
 */
export async function submitFeedback(db: Firestore, uid: string, data: unknown, now: number): Promise<FeedbackResult> {
  const input = validate<FeedbackInput>(data, schema);

  const result = await db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const qRef = questRef(db, uid, input.date);
    const [hSnap, qSnap] = await Promise.all([tx.get(hRef), tx.get(qRef)]);
    const hunter = hSnap.data() as HunterDoc | undefined;
    const quest = qSnap.data() as QuestDoc | undefined;
    if (!hunter) throw new HttpsError("failed-precondition", "Awaken first.");
    if (!quest || input.date !== hunter.currentQuestDate || quest.status !== "completed") {
      throw new HttpsError("failed-precondition", "Finish today's quest before the Status Check.");
    }
    if (quest.feedbackSubmitted) throw new HttpsError("already-exists", "Today's Status Check is done.");

    // Chips must belong to an area trained today, or to General.
    const trained = new Set(trainedAreas(quest.tasks));
    for (const a of input.answers) {
      const category = CHIP_CATEGORY.get(a.chipId);
      if (!category) throw new HttpsError("invalid-argument", `Unknown chip ${a.chipId}.`);
      if (!trained.has(category)) throw new HttpsError("invalid-argument", `${a.chipId} wasn't trained today.`);
    }

    const recentPain = hunter.recentPain ?? [];
    const outcome = evaluateFeedback(input.answers, {
      bmiBand: hunter.profile.bmiBand,
      phase: hunter.program.phase,
      recentPain,
      today: input.date,
    });

    tx.set(hRef.collection("feedback").doc(input.date), {
      answers: input.answers,
      adjustments: outcome.adjustments,
      stop: outcome.stop,
      tips: outcome.tips,
      gearShown: outcome.gear,
      createdAt: now,
    });
    tx.update(qRef, { feedbackSubmitted: true });
    const counters = countersOf(hunter);
    counters.statusChecks += 1;
    const rewards: Record<string, unknown> = {};
    const hidden = settleHidden(hunter, counters, {}, now, rewards);
    tx.update(hRef, {
      ...rewards,
      nextAdjustments: outcome.adjustments,
      safetyStop: outcome.stop ? { ...outcome.stop, date: input.date } : null,
      recentPain: [{ date: input.date, chips: outcome.painChips }, ...recentPain].slice(0, PAIN_DAYS),
      suggestedGear: [...new Set([...outcome.gear, ...(hunter.suggestedGear ?? [])])].slice(0, MAX_SUGGESTED),
      // A safety stop suspends any outstanding Penalty Zone (§4b → Safety).
      ...(outcome.stop ? { penalty: null, penaltyEndsAt: null } : {}),
    });
    return { ...outcome, hidden };
  });

  // Impressions are analytics, not game state; log them outside the transaction.
  if (result.gear.length > 0) {
    const batch = db.batch();
    for (const gearId of result.gear) {
      batch.set(db.collection("gearImpressions").doc(), { uid, gearId, source: "status-check", ts: now });
    }
    await batch.commit();
  }

  return { adjustments: result.adjustments, tips: result.tips, gear: result.gear, stop: result.stop, hidden: result.hidden };
}

interface GearClickInput {
  gearId: string;
  source: "status-check" | "gear-page";
}

const clickSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["gearId", "source"],
  properties: {
    gearId: { type: "string", maxLength: 40 },
    source: { enum: ["status-check", "gear-page"] },
  },
};

/** Logs a gear-card click for future sponsor reporting (§4b). */
export async function trackGearClick(db: Firestore, uid: string, data: unknown, now: number): Promise<void> {
  const input = validate<GearClickInput>(data, clickSchema);
  if (!GEAR_IDS.has(input.gearId)) throw new HttpsError("invalid-argument", "Unknown gear.");
  await db.collection("gearClicks").add({ uid, gearId: input.gearId, source: input.source, ts: now });
  await db.collection("gearStats").doc(input.gearId).set({ clicks: FieldValue.increment(1) }, { merge: true });
}
