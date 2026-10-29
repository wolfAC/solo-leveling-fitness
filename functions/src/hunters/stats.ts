import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { STAT_NAMES, type HunterDoc, type StatName } from "./model.js";
import { assertNoPenalty } from "./penalty.js";

interface AllocateInput {
  stat: StatName;
  points: number;
}

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["stat", "points"],
  properties: {
    stat: { enum: STAT_NAMES },
    points: { type: "integer", minimum: 1, maximum: 99 },
  },
};

/** Spends free ability points on one stat. */
export async function allocateStats(db: Firestore, uid: string, data: unknown): Promise<HunterDoc["stats"]> {
  const input = validate<AllocateInput>(data, schema);

  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const hunter = snap.data() as HunterDoc;
    assertNoPenalty(hunter);
    if (input.points > hunter.freePoints) {
      throw new HttpsError("failed-precondition", "Not enough ability points.");
    }
    const stats = { ...hunter.stats, [input.stat]: hunter.stats[input.stat] + input.points };
    tx.update(ref, { stats, freePoints: hunter.freePoints - input.points });
    return stats;
  });
}
