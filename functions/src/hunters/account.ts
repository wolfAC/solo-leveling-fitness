import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import type { BoardEntry } from "../program/ranking.js";
import type { HunterDoc } from "./model.js";
import { presenceRef } from "./nearby.js";
import { leaveParty } from "./party.js";

const deleteSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["confirm"],
  properties: { confirm: { const: "DELETE" } },
};

/** Deletes in pages of 400 so one batch never passes Firestore's 500-write cap. */
async function deleteWhere(db: Firestore, collection: string, field: string, uid: string, group = false): Promise<number> {
  const base = group ? db.collectionGroup(collection) : db.collection(collection);
  let removed = 0;
  for (;;) {
    const page = await base.where(field, "==", uid).limit(400).get();
    if (page.empty) return removed;
    const batch = db.batch();
    page.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    removed += page.size;
  }
}

/** Takes the hunter off every cached board now, not at the next 10-minute refresh. */
async function removeFromBoards(db: Firestore, uid: string, country: string | null | undefined): Promise<void> {
  const ids = ["global", "weekly", ...(country ? [`country_${country}`] : [])];
  await db.runTransaction(async (tx) => {
    const refs = ids.map((id) => db.collection("leaderboard").doc(id));
    const docs = await Promise.all(refs.map((r) => tx.get(r)));
    docs.forEach((doc, i) => {
      const entries = (doc.data()?.entries as BoardEntry[] | undefined) ?? [];
      if (entries.some((e) => e.uid === uid)) tx.update(refs[i], { entries: entries.filter((e) => e.uid !== uid) });
    });
  });
}

/**
 * Deletes the account and everything stored about it (App Store guideline
 * 5.1.1(v), Google Play's account deletion policy): the hunter document and
 * all its subcollections, the public ranking copy and board entries, Nearby
 * presence, messages sent to others, party membership, reports and gear
 * logs, then the sign-in itself. Party runs expire on their own within 24 h.
 */
export async function deleteAccount(
  db: Firestore,
  uid: string,
  data: unknown,
  deleteUser: (uid: string) => Promise<void>,
): Promise<{ deleted: true }> {
  validate(data, deleteSchema);
  const h = (await hunterRef(db, uid).get()).data() as HunterDoc | undefined;

  if (h?.partyId) await leaveParty(db, uid);
  await removeFromBoards(db, uid, h?.country);
  await db.collection("rankings").doc(uid).delete();
  await presenceRef(db, uid).delete();
  await deleteWhere(db, "inbox", "fromUid", uid, true);
  await deleteWhere(db, "reports", "reporter", uid);
  await deleteWhere(db, "reports", "reported", uid);
  await deleteWhere(db, "gearImpressions", "uid", uid);
  await deleteWhere(db, "gearClicks", "uid", uid);
  await db.recursiveDelete(hunterRef(db, uid));

  try {
    await deleteUser(uid);
  } catch (e) {
    // Already gone (e.g. a retry after a timeout) is fine; anything else is not.
    if ((e as { code?: string }).code !== "auth/user-not-found") {
      throw new HttpsError("internal", "Your data was deleted, but sign-in removal failed. Try again.");
    }
  }
  return { deleted: true };
}
