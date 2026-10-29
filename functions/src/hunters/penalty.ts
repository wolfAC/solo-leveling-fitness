import type { DocumentReference, Firestore, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { PENALTY_DURATION_MS, penaltyXpLoss } from "../program/penalty.js";
import type { HunterDoc, PenaltyState } from "./model.js";
import { countersOf, settleHidden, type ClearedHidden } from "./rewards.js";

/** Thrown by XP-earning callables while a penalty is outstanding. */
export function assertNoPenalty(hunter: HunterDoc): void {
  if (hunter.penalty) throw new HttpsError("failed-precondition", "Survive the Penalty Zone first.");
}

/** Starts the 4-hour SURVIVAL clock the first time the hunter opens the zone. */
export async function enterPenaltyZone(db: Firestore, uid: string, now: number): Promise<PenaltyState> {
  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const hunter = (await tx.get(ref)).data() as HunterDoc | undefined;
    if (!hunter?.penalty) throw new HttpsError("failed-precondition", "There is no penalty to enter.");
    if (hunter.penalty.status === "active") return hunter.penalty;

    const penalty: PenaltyState = { ...hunter.penalty, status: "active", startedAt: now, endsAt: now + PENALTY_DURATION_MS };
    tx.update(ref, { penalty, penaltyEndsAt: penalty.endsAt });
    return penalty;
  });
}

interface PenaltyProgressInput {
  amount: number;
}

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["amount"],
  properties: { amount: { type: "number", exclusiveMinimum: 0, maximum: 200 } },
};

export type PenaltyResult =
  | { outcome: "progress"; done: number; target: number }
  | { outcome: "cleared"; hidden: ClearedHidden[] }
  | { outcome: "failed"; xpLost: number };

/** Logs survival-task progress; clears the penalty or fails it if time ran out. */
export async function submitPenaltyProgress(db: Firestore, uid: string, data: unknown, now: number): Promise<PenaltyResult> {
  const { amount } = validate<PenaltyProgressInput>(data, schema);

  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const hunter = (await tx.get(ref)).data() as HunterDoc | undefined;
    const penalty = hunter?.penalty;
    if (!hunter || !penalty || penalty.status !== "active" || penalty.endsAt === null) {
      throw new HttpsError("failed-precondition", "Enter the Penalty Zone first.");
    }
    if (now > penalty.endsAt) return { outcome: "failed", xpLost: failPenalty(tx, ref, hunter, now) };

    const done = Math.round((penalty.task.done + amount) * 10) / 10;
    if (done >= penalty.task.target) {
      const update: Record<string, unknown> = {
        penalty: null,
        penaltyEndsAt: null,
        lastPenalty: { result: "cleared", xpLost: 0, at: now },
      };
      const startedAt = penalty.startedAt ?? now;
      const fraction = (now - startedAt) / (penalty.endsAt - startedAt);
      const hidden = settleHidden(hunter, countersOf(hunter), { penaltyFraction: fraction }, now, update);
      tx.update(ref, update);
      return { outcome: "cleared", hidden };
    }
    tx.update(ref, { penalty: { ...penalty, task: { ...penalty.task, done } } });
    return { outcome: "progress", done, target: penalty.task.target };
  });
}

/** Hourly: fails every penalty whose clock has run out. */
export async function expirePenalties(db: Firestore, now: number): Promise<number> {
  const due = await db.collection("hunters").where("penaltyEndsAt", "<=", now).get();
  for (const doc of due.docs) {
    await db.runTransaction(async (tx) => {
      const hunter = (await tx.get(doc.ref)).data() as HunterDoc | undefined;
      if (hunter?.penalty?.status === "active" && hunter.penalty.endsAt !== null && hunter.penalty.endsAt <= now) {
        failPenalty(tx, doc.ref, hunter, now);
      }
    });
  }
  return due.size;
}

/** Soft failure: a quarter of current-level XP, never a lost level (§6 completePenalty). */
function failPenalty(tx: Transaction, ref: DocumentReference, hunter: HunterDoc, now: number): number {
  const xpLost = penaltyXpLoss(hunter.xp);
  tx.update(ref, {
    xp: hunter.xp - xpLost,
    streak: 0,
    penalty: null,
    penaltyEndsAt: null,
    lastPenalty: { result: "failed", xpLost, at: now },
  });
  return xpLost;
}
