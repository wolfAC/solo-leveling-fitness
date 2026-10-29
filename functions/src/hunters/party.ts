import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, partyRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { localDateKey } from "../lib/time.js";
import {
  GOAL_EXERCISES,
  GOAL_HOURS,
  PARTY_RUN_BONUS,
  PARTY_SIZE,
  ranTogether,
  thin,
  type PartyDoc,
  type PartyGoal,
} from "../program/party.js";
import type { TrackPoint } from "../program/gps.js";
import { taskXp } from "../program/rewards.js";
import { awakeningDayFor } from "../program/progression.js";
import { submitCardio, type CardioResult } from "./cardio.js";
import type { HunterDoc } from "./model.js";
import { assertNearby, inboxCol } from "./nearby.js";
import { countersOf, grantXp, settleHidden, type ClearedHidden } from "./rewards.js";

/**
 * Parties of 2–4 hunters (docs/PLAN.md → §4e): invites to nearby hunters,
 * a shared 48-hour goal, and party runs checked by GPS overlap.
 */

const runRef = (db: Firestore, partyId: string, date: string) => db.collection("partyRuns").doc(`${partyId}_${date}`);

const uidSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["toUid"],
  properties: { toUid: { type: "string", maxLength: 128 } },
};

/** Invites a nearby hunter, forming a party with the inviter as leader if needed. */
export async function sendPartyInvite(db: Firestore, uid: string, data: unknown, now: number): Promise<{ partyId: string }> {
  const { toUid } = validate<{ toUid: string }>(data, uidSchema);
  const meSnap = await hunterRef(db, uid).get();
  if (!meSnap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
  const me = meSnap.data() as HunterDoc;
  await assertNearby(db, uid, me, toUid, now);

  const partyId = await db.runTransaction(async (tx) => {
    const h = (await tx.get(hunterRef(db, uid))).data() as HunterDoc;
    let id = h.partyId ?? null;
    let party: PartyDoc | undefined = id ? ((await tx.get(partyRef(db, id))).data() as PartyDoc | undefined) : undefined;
    if (!party || !id) {
      id = db.collection("parties").doc().id;
      party = { leader: uid, members: [uid], names: { [uid]: h.displayName }, ranks: { [uid]: h.rank }, invites: [], createdAt: now, goal: null };
      tx.update(hunterRef(db, uid), { partyId: id });
    }
    if (party.members.includes(toUid)) throw new HttpsError("already-exists", "Already in your party.");
    if (party.members.length + party.invites.length >= PARTY_SIZE) throw new HttpsError("failed-precondition", `A party holds ${PARTY_SIZE}.`);
    tx.set(partyRef(db, id), { ...party, invites: [...new Set([...party.invites, toUid])] });
    return id;
  });
  await inboxCol(db, toUid).add({ kind: "invite", fromUid: uid, fromName: me.displayName, partyId, at: now });
  return { partyId };
}

const respondSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["partyId", "accept"],
  properties: { partyId: { type: "string", maxLength: 64 }, accept: { type: "boolean" } },
};

export async function respondInvite(db: Firestore, uid: string, data: unknown): Promise<{ joined: boolean }> {
  const { partyId, accept } = validate<{ partyId: string; accept: boolean }>(data, respondSchema);
  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const h = (await tx.get(hRef)).data() as HunterDoc | undefined;
    const party = (await tx.get(partyRef(db, partyId))).data() as PartyDoc | undefined;
    if (!h || !party || !party.invites.includes(uid)) throw new HttpsError("not-found", "That invite has expired.");
    const invites = party.invites.filter((x) => x !== uid);
    if (!accept) {
      tx.update(partyRef(db, partyId), { invites });
      return { joined: false };
    }
    if (h.partyId) throw new HttpsError("failed-precondition", "Leave your current party first.");
    if (party.members.length >= PARTY_SIZE) throw new HttpsError("failed-precondition", "That party is full.");
    tx.update(partyRef(db, partyId), {
      invites,
      members: [...party.members, uid],
      [`names.${uid}`]: h.displayName,
      [`ranks.${uid}`]: h.rank,
    });
    tx.update(hRef, { partyId });
    return { joined: true };
  });
}

export async function leaveParty(db: Firestore, uid: string): Promise<{ left: boolean }> {
  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const h = (await tx.get(hRef)).data() as HunterDoc | undefined;
    if (!h?.partyId) return { left: false };
    const pRef = partyRef(db, h.partyId);
    const party = (await tx.get(pRef)).data() as PartyDoc | undefined;
    tx.update(hRef, { partyId: null });
    if (!party) return { left: true };
    const members = party.members.filter((m) => m !== uid);
    if (members.length === 0) {
      tx.delete(pRef);
    } else {
      const names = { ...party.names };
      delete names[uid];
      tx.update(pRef, { members, names, leader: party.leader === uid ? members[0] : party.leader });
    }
    return { left: true };
  });
}

const goalSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["exercise", "target"],
  properties: {
    exercise: { enum: [...GOAL_EXERCISES] },
    target: { type: "integer", minimum: 100, maximum: 2000 },
  },
};

/** The leader sets a 48-hour shared target; members' logged reps count toward it. */
export async function setPartyGoal(db: Firestore, uid: string, data: unknown, now: number): Promise<PartyGoal> {
  const input = validate<{ exercise: PartyGoal["exercise"]; target: number }>(data, goalSchema);
  return db.runTransaction(async (tx) => {
    const h = (await tx.get(hunterRef(db, uid))).data() as HunterDoc | undefined;
    if (!h?.partyId) throw new HttpsError("failed-precondition", "You're not in a party.");
    const pRef = partyRef(db, h.partyId);
    const party = (await tx.get(pRef)).data() as PartyDoc;
    if (party.leader !== uid) throw new HttpsError("permission-denied", "Only the leader sets the goal.");
    if (party.members.length < 2) throw new HttpsError("failed-precondition", "A goal needs at least two members.");
    if (party.goal && !party.goal.done && party.goal.expiresAt > now) throw new HttpsError("failed-precondition", "A goal is already running.");
    const goal: PartyGoal = { ...input, progress: {}, total: 0, expiresAt: now + GOAL_HOURS * 3_600_000, done: false };
    tx.update(pRef, { goal });
    return goal;
  });
}

export interface PartyRunResult extends CardioResult {
  partners: { uid: string; name: string }[];
  bonusXp: number;
  partyHidden: ClearedHidden[];
}

/** Party-run tracks are compared and then forgotten: a TTL removes them after a day. */
const RUN_TTL_MS = 24 * 3_600_000;

/**
 * A GPS run logged as a party run: counted like any cardio, then checked
 * against the other members' runs that day. Each pair that ran together gets
 * +50% of the cardio task's XP, once.
 */
export async function submitPartyRun(db: Firestore, uid: string, data: unknown, now: number): Promise<PartyRunResult> {
  const cardio = await submitCardio(db, uid, data, now);
  const input = data as { source: string; points: TrackPoint[] };
  if (input.source !== "shell") return { ...cardio, partners: [], bonusXp: 0, partyHidden: [] };

  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const me = (await tx.get(hRef)).data() as HunterDoc;
    if (!me.partyId) return { ...cardio, partners: [], bonusXp: 0, partyHidden: [] };
    const party = (await tx.get(partyRef(db, me.partyId))).data() as PartyDoc | undefined;
    if (!party) return { ...cardio, partners: [], bonusXp: 0, partyHidden: [] };

    const date = localDateKey(me.timezone, now);
    const rRef = runRef(db, me.partyId, date);
    const run = ((await tx.get(rRef)).data() as { tracks: Record<string, TrackPoint[]>; credited: string[] } | undefined) ?? {
      tracks: {},
      credited: [],
    };
    const mine = thin(input.points);
    const partnersIds = party.members.filter((m) => m !== uid && run.tracks[m] && !run.credited.includes([uid, m].sort().join("|")));
    const together = partnersIds.filter((m) => ranTogether(mine, run.tracks[m]).together);
    // Reads before writes: the partners' hunter documents.
    const partnerDocs = new Map<string, HunterDoc>();
    for (const m of together) partnerDocs.set(m, (await tx.get(hunterRef(db, m))).data() as HunterDoc);

    const bonusFor = (h: HunterDoc) => {
      const awakening = awakeningDayFor(h.awakeningStartedOn, h.currentQuestDate) !== null;
      return Math.round(taskXp("cardio", "gps", awakening) * PARTY_RUN_BONUS);
    };
    const rankOrder = ["E", "D", "C", "B", "A", "S"];
    const update: Record<string, unknown> = {};
    let bonusXp = 0;
    let withHigher = false;
    for (const m of together) {
      const partner = partnerDocs.get(m)!;
      if (rankOrder.indexOf(partner.rank) > rankOrder.indexOf(me.rank)) withHigher = true;
      const pBonus = bonusFor(partner);
      const pGrant = grantXp(partner, pBonus, now);
      const pUpdate: Record<string, unknown> = { ...pGrant.update };
      const pCounters = countersOf(partner);
      pCounters.partyRuns += 1;
      settleHidden(partner, pCounters, { partyWithHigherRank: rankOrder.indexOf(me.rank) > rankOrder.indexOf(partner.rank) }, now, pUpdate);
      tx.update(hunterRef(db, m), pUpdate);
      bonusXp += bonusFor(me);
    }
    const counters = countersOf(me);
    let partyHidden: ClearedHidden[] = [];
    if (together.length > 0) {
      Object.assign(update, grantXp(me, bonusXp, now).update);
      counters.partyRuns += 1;
      partyHidden = settleHidden(me, counters, { partyWithHigherRank: withHigher }, now, update);
      tx.update(hRef, update);
    }

    tx.set(rRef, {
      tracks: { ...run.tracks, [uid]: mine },
      credited: [...run.credited, ...together.map((m) => [uid, m].sort().join("|"))],
      expiresAt: Timestamp.fromMillis(now + RUN_TTL_MS),
    });
    return {
      ...cardio,
      partners: together.map((m) => ({ uid: m, name: party.names[m] ?? "Hunter" })),
      bonusXp,
      partyHidden,
    };
  });
}
