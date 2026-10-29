import type { Firestore, Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, raidsCol, shadowsCol } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import {
  DUNGEONS,
  MAX_ACTIVE_RAIDS,
  raidReward,
  SHADOW_MAX_LEVEL,
  shadowPower,
  upgradeCost,
} from "../program/challenges.js";
import { secureRng, type Rng } from "../program/loot.js";
import type { HunterDoc, RaidDoc, ShadowDoc } from "./model.js";
import { writeRanking } from "./ranking.js";
import { walletOf } from "./rewards.js";

/**
 * The shadow army (docs/PLAN.md → §6): upgrades with essence, and idle raids
 * whose start and end times come from the server clock only, so a raid can't
 * be claimed early by changing the device's clock.
 */

const idSchema = (field: string): Schema => ({
  type: "object",
  additionalProperties: false,
  required: [field],
  properties: { [field]: { type: "string", maxLength: 64 } },
});

async function hunterIn(tx: Transaction, db: Firestore, uid: string): Promise<HunterDoc> {
  const snap = await tx.get(hunterRef(db, uid));
  if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
  return snap.data() as HunterDoc;
}

export async function upgradeShadow(db: Firestore, uid: string, data: unknown): Promise<{ level: number; power: number }> {
  const { shadowId } = validate<{ shadowId: string }>(data, idSchema("shadowId"));
  return db.runTransaction(async (tx) => {
    const h = await hunterIn(tx, db, uid);
    const sRef = shadowsCol(db, uid).doc(shadowId);
    const shadow = (await tx.get(sRef)).data() as ShadowDoc | undefined;
    if (!shadow) throw new HttpsError("not-found", "No such shadow.");
    if (shadow.raidId) throw new HttpsError("failed-precondition", "That shadow is out on a raid.");
    if (shadow.level >= SHADOW_MAX_LEVEL) throw new HttpsError("failed-precondition", "Already at the highest level.");
    const cost = upgradeCost(shadow.level);
    const wallet = walletOf(h);
    if (wallet.essence < cost) throw new HttpsError("failed-precondition", `Needs ${cost} essence.`);

    const level = shadow.level + 1;
    const power = shadowPower(shadow.grade, level);
    tx.update(sRef, { level, power });
    const update = { wallet: { ...wallet, essence: wallet.essence - cost }, shadowPower: (h.shadowPower ?? 0) + power - shadow.power };
    tx.update(hunterRef(db, uid), update);
    writeRanking(tx, db, uid, { ...h, ...update }, Date.now());
    return { level, power };
  });
}

const raidSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["dungeonId", "shadowIds"],
  properties: {
    dungeonId: { enum: DUNGEONS.map((d) => d.id) },
    shadowIds: { type: "array", minItems: 1, maxItems: 10, uniqueItems: true, items: { type: "string", maxLength: 64 } },
  },
};

export async function startRaid(db: Firestore, uid: string, data: unknown, now: number): Promise<{ raidId: string; endsAt: number }> {
  const input = validate<{ dungeonId: string; shadowIds: string[] }>(data, raidSchema);
  const dungeon = DUNGEONS.find((d) => d.id === input.dungeonId)!;
  return db.runTransaction(async (tx) => {
    const h = await hunterIn(tx, db, uid);
    if ((h.activeRaids ?? 0) >= MAX_ACTIVE_RAIDS) throw new HttpsError("failed-precondition", `At most ${MAX_ACTIVE_RAIDS} raids at once.`);
    const refs = input.shadowIds.map((id) => shadowsCol(db, uid).doc(id));
    const shadows = await Promise.all(refs.map(async (r) => (await tx.get(r)).data() as ShadowDoc | undefined));
    if (shadows.some((s) => !s)) throw new HttpsError("not-found", "No such shadow.");
    if (shadows.some((s) => s!.raidId)) throw new HttpsError("failed-precondition", "A shadow is already on a raid.");
    const power = shadows.reduce((sum, s) => sum + s!.power, 0);
    if (power < dungeon.minPower) throw new HttpsError("failed-precondition", `This gate needs ${dungeon.minPower} power.`);

    const raidRef = raidsCol(db, uid).doc();
    const endsAt = now + dungeon.hours * 3_600_000;
    const raid: RaidDoc = { dungeonId: dungeon.id, shadowIds: input.shadowIds, power, startedAt: now, endsAt, status: "active", reward: null };
    tx.set(raidRef, raid);
    for (const r of refs) tx.update(r, { raidId: raidRef.id });
    tx.update(hunterRef(db, uid), { activeRaids: (h.activeRaids ?? 0) + 1 });
    return { raidId: raidRef.id, endsAt };
  });
}

export async function claimRaid(db: Firestore, uid: string, data: unknown, now: number, rng: Rng = secureRng): Promise<{ gold: number; essence: number }> {
  const { raidId } = validate<{ raidId: string }>(data, idSchema("raidId"));
  return db.runTransaction(async (tx) => {
    const h = await hunterIn(tx, db, uid);
    const rRef = raidsCol(db, uid).doc(raidId);
    const raid = (await tx.get(rRef)).data() as RaidDoc | undefined;
    if (!raid || raid.status !== "active") throw new HttpsError("not-found", "No raid to claim.");
    if (now < raid.endsAt) throw new HttpsError("failed-precondition", "The raid is still in progress.");

    const dungeon = DUNGEONS.find((d) => d.id === raid.dungeonId)!;
    const reward = raidReward(dungeon, rng);
    const wallet = walletOf(h);
    tx.update(rRef, { status: "claimed", reward });
    for (const id of raid.shadowIds) tx.update(shadowsCol(db, uid).doc(id), { raidId: null });
    tx.update(hunterRef(db, uid), {
      wallet: { gold: wallet.gold + reward.gold, essence: wallet.essence + reward.essence },
      activeRaids: Math.max(0, (h.activeRaids ?? 1) - 1),
    });
    return reward;
  });
}
