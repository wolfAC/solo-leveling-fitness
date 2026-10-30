import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { buyBlocker, cosmeticById, owns, ownedTitleNames, type Equipped, type Slot } from "../program/cosmetics.js";
import type { HunterDoc } from "./model.js";
import { walletOf } from "./rewards.js";
import { writeRanking } from "./ranking.js";

const buySchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", maxLength: 64 } },
};

/** Buys a store cosmetic with gold (docs/PLAN.md → Phase 11). */
export async function buyCosmetic(db: Firestore, uid: string, data: unknown): Promise<{ id: string; gold: number }> {
  const { id } = validate<{ id: string }>(data, buySchema);
  const item = cosmeticById(id);
  if (!item) throw new HttpsError("not-found", "No such item.");

  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    const wallet = walletOf(h);
    const blocked = buyBlocker({ ...h, wallet }, item);
    if (blocked) throw new HttpsError("failed-precondition", blocked);
    const gold = wallet.gold - (item.unlock as { gold: number }).gold;
    tx.update(ref, { wallet: { ...wallet, gold }, cosmetics: [...new Set([...(h.cosmetics ?? []), id])] });
    return { id, gold };
  });
}

const equipSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["slot", "id"],
  properties: {
    slot: { enum: ["outfit", "aura", "emote", "title"] },
    // An item id, or for titles the title's name; null puts the default back.
    id: { type: ["string", "null"], maxLength: 80 },
  },
};

/** Wears an owned item. The look, signature emote and title are public on the rankings. */
export async function equipCosmetic(db: Firestore, uid: string, data: unknown, now: number): Promise<Equipped> {
  const { slot, id } = validate<{ slot: Slot; id: string | null }>(data, equipSchema);

  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    if (id !== null) {
      if (slot === "title") {
        if (!ownedTitleNames(h).includes(id)) throw new HttpsError("failed-precondition", "You haven't earned that title.");
      } else {
        const item = cosmeticById(id);
        if (!item || item.slot !== slot) throw new HttpsError("not-found", "No such item.");
        if (!owns(h, item)) throw new HttpsError("failed-precondition", "You don't own that yet.");
      }
    }
    const equipped: Equipped = { ...(h.equipped ?? {}), [slot]: id };
    tx.update(ref, { equipped });
    writeRanking(tx, db, uid, { ...h, equipped }, now);
    return equipped;
  });
}
