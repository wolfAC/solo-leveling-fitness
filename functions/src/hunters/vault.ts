import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { ELIXIR_PARTS, rollBox, type BoxType, type Loot } from "../program/loot.js";
import type { HunterDoc } from "./model.js";
import { boxesOf, itemsOf, shieldsOf, walletOf } from "./rewards.js";

const boxSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["type"],
  properties: { type: { enum: ["random", "blessed"] } },
};

async function inTx<T>(db: Firestore, uid: string, work: (h: HunterDoc, update: (u: Record<string, unknown>) => void) => T) {
  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    return work(snap.data() as HunterDoc, (u) => tx.update(ref, u));
  });
}

/** Opens one box; the roll happens here, on the server (docs/PLAN.md → §4c). */
export async function openBox(db: Firestore, uid: string, data: unknown): Promise<Loot> {
  const { type } = validate<{ type: BoxType }>(data, boxSchema);
  return inTx(db, uid, (h, update) => {
    const boxes = boxesOf(h);
    if (boxes[type] < 1) throw new HttpsError("failed-precondition", "No box of that kind to open.");
    boxes[type] -= 1;
    const loot = rollBox(type);
    const wallet = walletOf(h);
    const items = itemsOf(h);
    update({
      boxes,
      wallet: { gold: wallet.gold + loot.gold, essence: wallet.essence + loot.essence },
      items: { ...items, castleKeys: items.castleKeys + loot.castleKeys, elixirParts: items.elixirParts + loot.elixirParts },
      freePoints: h.freePoints + loot.statPoints,
      ...(loot.cosmetic ? { cosmetics: [...new Set([...(h.cosmetics ?? []), loot.cosmetic])] } : {}),
    });
    return loot;
  });
}

/** Three ingredients make one Elixir of Life. */
export async function craftElixir(db: Firestore, uid: string): Promise<{ elixirs: number }> {
  return inTx(db, uid, (h, update) => {
    const items = itemsOf(h);
    if (items.elixirParts < ELIXIR_PARTS) throw new HttpsError("failed-precondition", `It takes ${ELIXIR_PARTS} ingredients.`);
    const next = { ...items, elixirParts: items.elixirParts - ELIXIR_PARTS, elixirs: items.elixirs + 1 };
    update({ items: next });
    return { elixirs: next.elixirs };
  });
}

const useSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["kind"],
  properties: { kind: { enum: ["streak", "penalty"] } },
};

/**
 * Drinks an Elixir (§4c): "streak" keeps the streak through the next miss;
 * "penalty" lifts a Penalty Zone now, or the next one if there is none.
 */
export async function useElixir(db: Firestore, uid: string, data: unknown): Promise<{ applied: "streak-shield" | "penalty-lifted" | "penalty-shield" }> {
  const { kind } = validate<{ kind: "streak" | "penalty" }>(data, useSchema);
  return inTx(db, uid, (h, update) => {
    const items = itemsOf(h);
    if (items.elixirs < 1) throw new HttpsError("failed-precondition", "You have no Elixir of Life.");
    const shields = shieldsOf(h);
    const base = { items: { ...items, elixirs: items.elixirs - 1 } };
    if (kind === "streak") {
      update({ ...base, shields: { ...shields, streak: shields.streak + 1 } });
      return { applied: "streak-shield" as const };
    }
    if (h.penalty) {
      update({ ...base, penalty: null, penaltyEndsAt: null });
      return { applied: "penalty-lifted" as const };
    }
    update({ ...base, shields: { ...shields, penalty: shields.penalty + 1 } });
    return { applied: "penalty-shield" as const };
  });
}
