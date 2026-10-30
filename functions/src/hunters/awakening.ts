import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, questRef, weighInRef } from "../lib/admin.js";
import { DEFAULT_APPEARANCE, type Appearance } from "../program/avatar.js";
import { isValidTimeZone, localDateKey, nextLocalMidnight } from "../lib/time.js";
import { validate } from "../lib/validate.js";
import { bmi, bmiBand } from "../program/bmi.js";
import { rankForLevel, xpToNext } from "../program/leveling.js";
import { startingProgram, type Activity } from "../program/progression.js";
import { emptyRankState } from "../program/ranking.js";
import { OWNABLE_EQUIPMENT_IDS, unlockedEquipment } from "../program/training.js";
import type { HunterDoc, QuestDoc } from "./model.js";
import { buildQuest } from "./quests.js";
import { appearanceSchema, bodyCheckRef } from "./body.js";
import { writeRanking } from "./ranking.js";

export interface AwakeningInput {
  displayName: string;
  timezone: string;
  heightCm: number;
  weightKg: number;
  age: number;
  sex: "male" | "female" | null;
  activity: Activity;
  /** PAR-Q style answers; any `true` switches on low-impact mode. */
  safety: { heart: boolean; chestPain: boolean; dizziness: boolean; jointInjury: boolean; pregnant: boolean };
  baseline: { pushups: number | null; walked1k: boolean | null };
  ownedEquipment: string[];
  /** ISO 3166 alpha-2 from the device's locale; optional. */
  country?: string;
  /** The avatar step; defaults are used when it is skipped. */
  appearance?: Appearance;
}

const EQUIPMENT_IDS = OWNABLE_EQUIPMENT_IDS;

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["displayName", "timezone", "heightCm", "weightKg", "age", "sex", "activity", "safety", "baseline", "ownedEquipment"],
  properties: {
    displayName: { type: "string", minLength: 1, maxLength: 24 },
    timezone: { type: "string", minLength: 1, maxLength: 64 },
    heightCm: { type: "number", minimum: 120, maximum: 230 },
    weightKg: { type: "number", minimum: 30, maximum: 300 },
    age: { type: "integer", minimum: 13, maximum: 100 },
    sex: { enum: ["male", "female", null] },
    activity: { enum: ["none", "light", "active", "very-active"] },
    safety: {
      type: "object",
      additionalProperties: false,
      required: ["heart", "chestPain", "dizziness", "jointInjury", "pregnant"],
      properties: {
        heart: { type: "boolean" },
        chestPain: { type: "boolean" },
        dizziness: { type: "boolean" },
        jointInjury: { type: "boolean" },
        pregnant: { type: "boolean" },
      },
    },
    baseline: {
      type: "object",
      additionalProperties: false,
      required: ["pushups", "walked1k"],
      properties: {
        pushups: { type: ["integer", "null"], minimum: 0, maximum: 150 },
        walked1k: { type: ["boolean", "null"] },
      },
    },
    ownedEquipment: { type: "array", maxItems: EQUIPMENT_IDS.length, uniqueItems: true, items: { enum: EQUIPMENT_IDS } },
    country: { type: "string", pattern: "^[A-Z]{2}$" },
    appearance: appearanceSchema,
  },
};

const ACTIVITY_BONUS: Record<Activity, number> = { none: 0, light: 1, active: 2, "very-active": 3 };

export interface AwakeningResult {
  bmi: number;
  bmiBand: HunterDoc["profile"]["bmiBand"];
  lowImpact: boolean;
  phase: number;
}

/** Onboarding: works out BMI and the plan on the server and creates the first quest. */
export async function completeAwakening(db: Firestore, uid: string, data: unknown, now: number): Promise<AwakeningResult> {
  const input = validate<AwakeningInput>(data, schema);
  if (!isValidTimeZone(input.timezone)) throw new HttpsError("invalid-argument", "Unknown timezone.");

  const value = bmi(input.heightCm, input.weightKg);
  const band = bmiBand(value);
  const lowImpact = Object.values(input.safety).some(Boolean);
  const program = startingProgram({
    bmiBand: band,
    lowImpact,
    activity: input.activity,
    baselinePushups: input.baseline.pushups ?? undefined,
    walked1k: input.baseline.walked1k ?? undefined,
  });
  const today = localDateKey(input.timezone, now);
  const activityBonus = ACTIVITY_BONUS[input.activity];

  const hunter: HunterDoc = {
    displayName: input.displayName.trim(),
    onboarded: true,
    createdAt: now,
    timezone: input.timezone,
    level: 1,
    xp: 0,
    nextLevelXp: xpToNext(1, true),
    rank: rankForLevel(1),
    freePoints: 0,
    stats: {
      strength: 10 + Math.floor((input.baseline.pushups ?? 0) / 10),
      agility: 10 + activityBonus,
      sense: 10,
      vitality: 10 + activityBonus,
      intelligence: 10,
    },
    streak: 0,
    missedStreak: 0,
    trainedDaysInPhase: 0,
    awakeningStartedOn: today,
    currentQuestDate: today,
    nextResetAt: nextLocalMidnight(input.timezone, now),
    firstTime: { firstQuest: false, first1km: false, streak3: false },
    awakeningMissForgiven: false,
    penalty: null,
    penaltyEndsAt: null,
    lastPenalty: null,
    nextAdjustments: null,
    safetyStop: null,
    recentPain: [],
    suggestedGear: [],
    profile: {
      heightCm: input.heightCm,
      weightKg: input.weightKg,
      age: input.age,
      sex: input.sex,
      activity: input.activity,
      bmi: value,
      bmiBand: band,
      lowImpact,
      baseline: input.baseline,
    },
    program,
    ownedEquipment: input.ownedEquipment,
    unlockedEquipment: Object.fromEntries(unlockedEquipment(1).map((id) => [id, now])),
    loads: {},
    loadFlags: 0,
    flagged: false,
    lastWeighInDate: today,
    appearance: input.appearance ?? DEFAULT_APPEARANCE,
    lastBodyCheckAt: now,
    showBuild: false,
    country: input.country ?? null,
    ranked: emptyRankState(),
    shadowPower: 0,
  };
  const quest: QuestDoc = buildQuest(hunter, today, now);

  await db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    if ((await tx.get(ref)).exists) throw new HttpsError("already-exists", "This hunter has already awakened.");
    tx.set(ref, hunter);
    tx.set(questRef(db, uid, today), quest);
    // The starting weight is the first point of the BMI history.
    tx.set(weighInRef(db, uid, today), { date: today, weightKg: input.weightKg, bmi: value, bmiBand: band, at: now });
    tx.set(bodyCheckRef(db, uid, today.slice(0, 7)), { heightCm: input.heightCm, weightKg: input.weightKg, bmi: value, at: now });
    writeRanking(tx, db, uid, hunter, now);
    if (input.country) tx.set(db.collection("meta").doc("countries"), { codes: FieldValue.arrayUnion(input.country) }, { merge: true });
  });

  return { bmi: value, bmiBand: band, lowImpact, phase: program.phase };
}
