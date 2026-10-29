import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, weighInRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { bmi, bmiBand, type BmiBand } from "../program/bmi.js";
import { OWNABLE_EQUIPMENT_IDS } from "../program/training.js";
import type { HunterDoc } from "./model.js";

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
 * The fortnightly re-weigh (§4): saves the weigh-in for the BMI history and
 * updates the profile the quests are built from.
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
