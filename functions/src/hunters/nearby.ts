import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { distanceBand, geohash, searchCells, type DistanceBand } from "../program/geo.js";
import { PRESET_MESSAGES } from "../program/party.js";
import type { HunterDoc } from "./model.js";

/**
 * Nearby hunters (docs/PLAN.md → §4e). Opt-in and adults only. A fix comes
 * in, is turned into a ~5 km cell, and is dropped: `presence/{uid}` holds the
 * cell and nothing finer. Clients can't read presence; they get distance bands.
 */

export const presenceRef = (db: Firestore, uid: string) => db.collection("presence").doc(uid);
export const inboxCol = (db: Firestore, uid: string) => hunterRef(db, uid).collection("inbox");

export const ADULT_AGE = 18;
/** Presence is forgotten 30 minutes after the app was last open. */
export const PRESENCE_TTL_MS = 30 * 60_000;
const MESSAGES_PER_DAY = 10;
const SAME_PAIR_GAP_MS = 60 * 60_000;

/** `presence/{uid}`: no coordinates, only the cell (expiresAt drives a Firestore TTL policy). */
export interface PresenceDoc {
  uid: string;
  geohash5: string;
  displayName: string;
  rank: string;
  level: number;
  title: string | null;
  phase: number;
  /** Copied so both directions of a block can be checked without extra reads. */
  blocked: string[];
  lastSeen: number;
  expiresAt: Timestamp;
}

async function loadHunter(db: Firestore, uid: string): Promise<HunterDoc> {
  const snap = await hunterRef(db, uid).get();
  if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
  return snap.data() as HunterDoc;
}

const enableSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["enabled"],
  properties: { enabled: { type: "boolean" } },
};

/** Turns Nearby on or off. Under-18s can't turn it on; off removes presence at once. */
export async function setNearby(db: Firestore, uid: string, data: unknown): Promise<{ enabled: boolean }> {
  const { enabled } = validate<{ enabled: boolean }>(data, enableSchema);
  const h = await loadHunter(db, uid);
  if (enabled && h.profile.age < ADULT_AGE) throw new HttpsError("permission-denied", "Nearby is for hunters aged 18 and over.");
  await hunterRef(db, uid).update({ nearbyEnabled: enabled });
  if (!enabled) await presenceRef(db, uid).delete();
  return { enabled };
}

const presenceSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["lat", "lng"],
  properties: {
    lat: { type: "number", minimum: -90, maximum: 90 },
    lng: { type: "number", minimum: -180, maximum: 180 },
    acc: { type: "number", minimum: 0 },
  },
};

/** Records which ~5 km cell the hunter is in. The fix itself is never stored. */
export async function updatePresence(db: Firestore, uid: string, data: unknown, now: number): Promise<{ ok: true }> {
  const fix = validate<{ lat: number; lng: number }>(data, presenceSchema);
  const h = await loadHunter(db, uid);
  if (!h.nearbyEnabled || h.profile.age < ADULT_AGE) throw new HttpsError("failed-precondition", "Turn on Nearby first.");
  const doc: PresenceDoc = {
    uid,
    geohash5: geohash(fix.lat, fix.lng),
    displayName: h.displayName,
    rank: h.rank,
    level: h.level,
    title: h.titles?.length ? h.titles[h.titles.length - 1] : null,
    phase: h.program.phase,
    blocked: h.blocked ?? [],
    lastSeen: now,
    expiresAt: Timestamp.fromMillis(now + PRESENCE_TTL_MS),
  };
  await presenceRef(db, uid).set(doc);
  return { ok: true };
}

export interface NearbyHunter {
  uid: string;
  displayName: string;
  rank: string;
  level: number;
  title: string | null;
  phase: number;
  band: DistanceBand;
}

/** Fresh presence in the 9 cells around me, minus blocks either way. */
async function nearbyPresence(db: Firestore, uid: string, me: HunterDoc, now: number): Promise<{ mine: PresenceDoc; others: PresenceDoc[] }> {
  if (!me.nearbyEnabled) throw new HttpsError("failed-precondition", "Turn on Nearby first.");
  const mine = (await presenceRef(db, uid).get()).data() as PresenceDoc | undefined;
  if (!mine || now - mine.lastSeen > PRESENCE_TTL_MS) throw new HttpsError("failed-precondition", "Share your area first.");
  const snap = await db.collection("presence").where("geohash5", "in", searchCells(mine.geohash5)).get();
  const blocked = new Set(me.blocked ?? []);
  const others = snap.docs
    .map((d) => d.data() as PresenceDoc)
    .filter((p) => p.uid !== uid && now - p.lastSeen <= PRESENCE_TTL_MS && !blocked.has(p.uid) && !p.blocked.includes(uid));
  return { mine, others };
}

export async function getNearbyHunters(db: Firestore, uid: string, now: number): Promise<NearbyHunter[]> {
  const me = await loadHunter(db, uid);
  const { mine, others } = await nearbyPresence(db, uid, me, now);
  return others.slice(0, 50).map((p) => ({
    uid: p.uid,
    displayName: p.displayName,
    rank: p.rank,
    level: p.level,
    title: p.title,
    phase: p.phase,
    band: distanceBand(mine.geohash5, p.geohash5),
  }));
}

/** Only hunters who are currently near each other, with no block between them, may interact. */
export async function assertNearby(db: Firestore, uid: string, me: HunterDoc, toUid: string, now: number): Promise<PresenceDoc> {
  const { others } = await nearbyPresence(db, uid, me, now);
  const them = others.find((p) => p.uid === toUid);
  if (!them) throw new HttpsError("failed-precondition", "That hunter isn't nearby.");
  return them;
}

const messageSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["toUid", "messageId"],
  properties: { toUid: { type: "string", maxLength: 128 }, messageId: { enum: Object.keys(PRESET_MESSAGES) } },
};

/** Sends one of the preset messages: no free text (§4e). Rate-limited per day and per pair. */
export async function sendPresetMessage(db: Firestore, uid: string, data: unknown, now: number): Promise<{ ok: true }> {
  const { toUid, messageId } = validate<{ toUid: string; messageId: string }>(data, messageSchema);
  const me = await loadHunter(db, uid);
  await assertNearby(db, uid, me, toUid, now);

  const today = me.currentQuestDate;
  const log = me.messageLog?.date === today ? me.messageLog : { date: today, count: 0, lastTo: {} as Record<string, number> };
  if (log.count >= MESSAGES_PER_DAY) throw new HttpsError("resource-exhausted", "You've sent today's messages.");
  if (now - (log.lastTo[toUid] ?? 0) < SAME_PAIR_GAP_MS) throw new HttpsError("resource-exhausted", "Give them an hour to reply.");

  await inboxCol(db, toUid).add({ kind: "message", fromUid: uid, fromName: me.displayName, messageId, at: now });
  await hunterRef(db, uid).update({ messageLog: { date: today, count: log.count + 1, lastTo: { ...log.lastTo, [toUid]: now } } });
  return { ok: true };
}

const uidSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["uid"],
  properties: { uid: { type: "string", maxLength: 128 } },
};

/** Blocks a hunter both ways: neither sees nor messages the other. */
export async function blockHunter(db: Firestore, uid: string, data: unknown): Promise<{ blocked: string[] }> {
  const { uid: other } = validate<{ uid: string }>(data, uidSchema);
  if (other === uid) throw new HttpsError("invalid-argument", "You can't block yourself.");
  await hunterRef(db, uid).update({ blocked: FieldValue.arrayUnion(other) });
  const presence = presenceRef(db, uid);
  if ((await presence.get()).exists) await presence.update({ blocked: FieldValue.arrayUnion(other) });
  const h = await loadHunter(db, uid);
  return { blocked: h.blocked ?? [] };
}

const reportSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["uid", "reason"],
  properties: {
    uid: { type: "string", maxLength: 128 },
    reason: { enum: ["harassment", "inappropriate-name", "spam", "unsafe-meetup", "other"] },
  },
};

/** Reports a hunter for review and blocks them. */
export async function reportHunter(db: Firestore, uid: string, data: unknown, now: number): Promise<{ ok: true }> {
  const input = validate<{ uid: string; reason: string }>(data, reportSchema);
  await db.collection("reports").add({ reporter: uid, reported: input.uid, reason: input.reason, at: now, status: "open" });
  await blockHunter(db, uid, { uid: input.uid });
  return { ok: true };
}
