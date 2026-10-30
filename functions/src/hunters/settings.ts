import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, partyRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import type { HunterDoc } from "./model.js";
import { rankingRef, writeRanking } from "./ranking.js";

/** A hunter can rename once a week, so names on the boards stay recognisable. */
export const RENAME_COOLDOWN_MS = 7 * 86_400_000;

const nameSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["name"],
  properties: { name: { type: "string", minLength: 1, maxLength: 40 } },
};

/** Letters (any script), digits, spaces and . _ - ; 2–24 characters after trimming. */
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,22}[\p{L}\p{N}]$/u;

/** Renames the hunter (Settings, Phase 12); updates the public ranking and the party roster. */
export async function setDisplayName(db: Firestore, uid: string, data: unknown, now: number): Promise<{ name: string; nextChangeAt: number }> {
  const raw = validate<{ name: string }>(data, nameSchema).name;
  const name = raw.trim().replace(/\s+/g, " ");
  if (!NAME.test(name)) {
    throw new HttpsError("invalid-argument", "Use 2–24 letters, numbers, spaces, dots, dashes or underscores.");
  }
  return db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    if (name === h.displayName) return { name, nextChangeAt: (h.nameChangedAt ?? 0) + RENAME_COOLDOWN_MS };
    const next = (h.nameChangedAt ?? 0) + RENAME_COOLDOWN_MS;
    if (now < next) {
      const days = Math.ceil((next - now) / 86_400_000);
      throw new HttpsError("failed-precondition", `You can rename again in ${days} day${days === 1 ? "" : "s"}.`);
    }
    const party = h.partyId ? partyRef(db, h.partyId) : null;
    const partySnap = party ? await tx.get(party) : null;
    tx.update(ref, { displayName: name, nameChangedAt: now });
    if (party && partySnap?.exists) tx.update(party, { [`names.${uid}`]: name });
    writeRanking(tx, db, uid, { ...h, displayName: name }, now);
    return { name, nextChangeAt: now + RENAME_COOLDOWN_MS };
  });
}

const lowImpactSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["on"],
  properties: { on: { type: "boolean" }, cleared: { type: "boolean" } },
};

/**
 * Turns low-impact mode on or off (docs/PLAN.md → §4: "The user can turn
 * low-impact mode off later in settings"). Turning it off needs the hunter
 * to confirm none of the safety-check conditions apply, or that a doctor
 * cleared them. Takes effect from the next daily quest.
 */
export async function setLowImpact(db: Firestore, uid: string, data: unknown): Promise<{ lowImpact: boolean }> {
  const { on, cleared } = validate<{ on: boolean; cleared?: boolean }>(data, lowImpactSchema);
  if (!on && cleared !== true) {
    throw new HttpsError("failed-precondition", "Confirm that none of the safety conditions apply, or that a doctor cleared you.");
  }
  await db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    tx.update(ref, { "profile.lowImpact": on, "program.lowImpact": on });
  });
  return { lowImpact: on };
}

/** Firestore values made JSON-friendly: Timestamps become ISO strings. */
function plain(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(plain);
  const v = value as { toDate?: () => Date };
  if (typeof v.toDate === "function") return v.toDate().toISOString();
  return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, plain(x)]));
}

async function dump(ref: DocumentReference): Promise<Record<string, unknown>> {
  const snap = await ref.get();
  const out: Record<string, unknown> = { id: ref.id, data: plain(snap.data() ?? null) };
  const subs = await ref.listCollections();
  for (const col of subs) {
    const docs = await col.get();
    out[col.id] = await Promise.all(docs.docs.map((d) => dump(d.ref)));
  }
  return out;
}

/**
 * A copy of everything stored about the hunter (privacy policy → "Your
 * rights"): the hunter document with every subcollection, and the public
 * ranking copy. Returned to the app, which saves it as a JSON file.
 */
export async function exportMyData(db: Firestore, uid: string, now: number): Promise<Record<string, unknown>> {
  const snap = await hunterRef(db, uid).get();
  if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
  const ranking = await rankingRef(db, uid).get();
  return {
    exportedAt: new Date(now).toISOString(),
    uid,
    hunter: await dump(hunterRef(db, uid)),
    ranking: plain(ranking.data() ?? null),
  };
}
