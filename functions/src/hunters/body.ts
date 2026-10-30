import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, weighInRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { bmi, bmiBand, type BmiBand } from "../program/bmi.js";
import { APPEARANCE_CATALOG, buildFromBmi, type Appearance, type Build } from "../program/avatar.js";
import { OWNABLE_EQUIPMENT_IDS } from "../program/training.js";
import type { HunterDoc } from "./model.js";
import { writeRanking } from "./ranking.js";

const ownedSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["owned"],
  properties: {
    owned: {
      type: "array",
      maxItems: OWNABLE_EQUIPMENT_IDS.length,
      uniqueItems: true,
      items: { enum: OWNABLE_EQUIPMENT_IDS },
    },
  },
};

/**
 * The inventory's owned / not-owned toggles (docs/PLAN.md → §4 Ownership).
 * Takes effect from the next quest; today's stays as it was built.
 */
export async function updateOwnedEquipment(db: Firestore, uid: string, data: unknown): Promise<{ owned: string[] }> {
  const { owned } = validate<{ owned: string[] }>(data, ownedSchema);
  const ref = hunterRef(db, uid);
  if (!(await ref.get()).exists) throw new HttpsError("failed-precondition", "Awaken first.");
  await ref.update({ ownedEquipment: owned });
  return { owned };
}

const weighSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["weightKg"],
  properties: { weightKg: { type: "number", minimum: 25, maximum: 300 } },
};

/** A weight change bigger than this since the last weigh-in is refused as a typo. */
const MAX_CHANGE_KG = 15;

export interface WeighInResult {
  weightKg: number;
  bmi: number;
  bmiBand: BmiBand;
  previous: { weightKg: number; bmi: number };
}

/**
 * A weigh-in between monthly body checks (§4): saves it for the BMI history
 * and updates the profile the quests are built from.
 */
export async function logWeighIn(db: Firestore, uid: string, data: unknown, now: number): Promise<WeighInResult> {
  const { weightKg } = validate<{ weightKg: number }>(data, weighSchema);
  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const hunter = snap.data() as HunterDoc;
    const { profile } = hunter;
    if (Math.abs(weightKg - profile.weightKg) > MAX_CHANGE_KG) {
      throw new HttpsError("invalid-argument", `That is more than ${MAX_CHANGE_KG} kg from your last weigh-in. Check the number.`);
    }

    const value = bmi(profile.heightCm, weightKg);
    const band = bmiBand(value);
    const date = hunter.currentQuestDate;
    tx.set(weighInRef(db, uid, date), { date, weightKg, bmi: value, bmiBand: band, at: now });
    tx.update(ref, {
      "profile.weightKg": weightKg,
      "profile.bmi": value,
      "profile.bmiBand": band,
      lastWeighInDate: date,
    });
    return { weightKg, bmi: value, bmiBand: band, previous: { weightKg: profile.weightKg, bmi: profile.bmi } };
  });
}

/** `hunters/{uid}/bodyChecks/{YYYY-MM}`: the monthly height and weight (phase 10). */
export const bodyCheckRef = (db: Firestore, uid: string, month: string) => hunterRef(db, uid).collection("bodyChecks").doc(month);

/** The monthly check is due this long after the last one. */
export const BODY_CHECK_DAYS = 30;
/** Height can't drift more than this per check as a typo guard; teenagers may still grow. */
const HEIGHT_LIMITS = { adult: { down: 3, up: 3 }, teen: { down: 2, up: 6 } };

const HEX = "^#[0-9a-f]{6}$";
const ids = (list: { id: string }[]) => list.map((x) => x.id);

export const appearanceSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["base", "hairStyle", "hairColor", "facialHair", "eyeColor", "skinTone"],
  properties: {
    base: { enum: ids(APPEARANCE_CATALOG.bases) },
    hairStyle: { enum: ids(APPEARANCE_CATALOG.hairStyles) },
    facialHair: { enum: ids(APPEARANCE_CATALOG.facialHair) },
    hairColor: { type: "string", pattern: HEX },
    eyeColor: { type: "string", pattern: HEX },
    skinTone: { type: "string", pattern: HEX },
  },
};

/** Saves the avatar's look and refreshes the public copy so boards show it. */
export async function updateAppearance(db: Firestore, uid: string, data: unknown, now: number): Promise<Appearance> {
  const appearance = validate<Appearance>(data, appearanceSchema);
  await db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    tx.update(ref, { appearance });
    writeRanking(tx, db, uid, { ...(snap.data() as HunterDoc), appearance }, now);
  });
  return appearance;
}

const showBuildSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["show"],
  properties: { show: { type: "boolean" } },
};

/** Whether other hunters see the real build (from BMI). Off by default: it is health data. */
export async function setShowBuild(db: Firestore, uid: string, data: unknown, now: number): Promise<{ show: boolean }> {
  const { show } = validate<{ show: boolean }>(data, showBuildSchema);
  await db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    tx.update(ref, { showBuild: show });
    writeRanking(tx, db, uid, { ...(snap.data() as HunterDoc), showBuild: show }, now);
  });
  return { show };
}

const bodyCheckSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["heightCm", "weightKg"],
  properties: {
    heightCm: { type: "number", minimum: 120, maximum: 230 },
    weightKg: { type: "number", minimum: 25, maximum: 300 },
  },
};

export interface BodyCheckResult {
  heightCm: number;
  weightKg: number;
  bmi: number;
  bmiBand: BmiBand;
  build: Build;
  previous: { heightCm: number; weightKg: number; bmi: number; build: Build };
}

/**
 * The monthly body check (phase 10, replacing the fortnightly re-weigh): new
 * height and weight update the BMI the quests are built from and the 3D
 * avatar's height and build. Also adds a point to the weight history.
 */
export async function logBodyCheck(db: Firestore, uid: string, data: unknown, now: number): Promise<BodyCheckResult> {
  const { heightCm, weightKg } = validate<{ heightCm: number; weightKg: number }>(data, bodyCheckSchema);
  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const hunter = snap.data() as HunterDoc;
    const { profile } = hunter;
    if (Math.abs(weightKg - profile.weightKg) > MAX_CHANGE_KG) {
      throw new HttpsError("invalid-argument", `That is more than ${MAX_CHANGE_KG} kg from your last weight. Check the number.`);
    }
    const limit = profile.age < 18 ? HEIGHT_LIMITS.teen : HEIGHT_LIMITS.adult;
    const change = heightCm - profile.heightCm;
    if (change > limit.up || -change > limit.down) {
      throw new HttpsError("invalid-argument", `That height is too far from your last check (${profile.heightCm} cm). Check the number.`);
    }

    const value = bmi(heightCm, weightKg);
    const band = bmiBand(value);
    const date = hunter.currentQuestDate;
    tx.set(bodyCheckRef(db, uid, date.slice(0, 7)), { heightCm, weightKg, bmi: value, at: now });
    tx.set(weighInRef(db, uid, date), { date, weightKg, bmi: value, bmiBand: band, at: now });
    const update = {
      "profile.heightCm": heightCm,
      "profile.weightKg": weightKg,
      "profile.bmi": value,
      "profile.bmiBand": band,
      lastWeighInDate: date,
      lastBodyCheckAt: now,
    };
    tx.update(ref, update);
    const after: HunterDoc = { ...hunter, profile: { ...profile, heightCm, weightKg, bmi: value, bmiBand: band }, lastBodyCheckAt: now };
    if (hunter.showBuild) writeRanking(tx, db, uid, after, now);
    return {
      heightCm,
      weightKg,
      bmi: value,
      bmiBand: band,
      build: buildFromBmi(value).build,
      previous: { heightCm: profile.heightCm, weightKg: profile.weightKg, bmi: profile.bmi, build: buildFromBmi(profile.bmi).build },
    };
  });
}
