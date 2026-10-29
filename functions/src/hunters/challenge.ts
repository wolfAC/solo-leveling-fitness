import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef, shadowsCol } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import {
  ARISE_ATTEMPTS,
  ariseChance,
  availableBosses,
  BOSSES,
  CASTLE_FLOORS,
  castleFloor,
  shadowPower,
  type Grade,
} from "../program/challenges.js";
import { secureRng, type BoxType, type Rng } from "../program/loot.js";
import { addRankedXp, emptyRankState } from "../program/ranking.js";
import { checkRepTiming } from "../program/reps.js";
import type { ChallengeKind, ChallengeState, HunterDoc, ShadowDoc } from "./model.js";
import { assertNoPenalty } from "./penalty.js";
import { writeRanking } from "./ranking.js";
import { boxesOf, countersOf, grantXp, itemsOf, settleHidden, walletOf, type ClearedHidden } from "./rewards.js";

/**
 * Boss fights, Demon Castle floors and Emergency quests (docs/PLAN.md →
 * §4c, §4d, §6): one timed set, counted on the phone and checked here. The
 * deadline is set and checked with the server clock, never the device's.
 */

/** Allowance for the round trip between the set ending and the report arriving. */
const GRACE_MS = 15_000;

const startSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "ref"],
  properties: { kind: { enum: ["boss", "castle", "emergency"] }, ref: { type: "string", maxLength: 40 } },
};

export async function startChallenge(db: Firestore, uid: string, data: unknown, now: number): Promise<ChallengeState> {
  const { kind, ref } = validate<{ kind: ChallengeKind; ref: string }>(data, startSchema);
  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const snap = await tx.get(hRef);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    assertNoPenalty(h);
    // Starting a new challenge abandons any unfinished one. Retries are free
    // anyway, and an Emergency quest's deadline stays fixed, so this can't
    // buy extra time.

    const update: Record<string, unknown> = {};
    let challenge: ChallengeState;
    if (kind === "boss") {
      const bosses = h.bosses ?? { finished: [], defeated: {} };
      const boss = availableBosses({ rank: h.rank, bestStreak: h.bestStreak ?? 0, finished: bosses.finished }).find((b) => b.id === ref);
      if (!boss) throw new HttpsError("failed-precondition", "That boss hasn't appeared.");
      if (ref in bosses.defeated) throw new HttpsError("failed-precondition", "Already defeated: extract its shadow.");
      challenge = { kind, ref, exercise: boss.exercise, reps: boss.reps, startedAt: now, endsAt: now + boss.seconds * 1000 };
    } else if (kind === "castle") {
      const castle = h.castle ?? { unlocked: false, floor: 0 };
      const floor = Number(ref);
      if (floor !== castle.floor + 1 || floor > CASTLE_FLOORS) throw new HttpsError("failed-precondition", "Clear the floors in order.");
      if (!castle.unlocked) {
        // The first entry uses up a Demon Castle Key.
        const items = itemsOf(h);
        if (items.castleKeys < 1) throw new HttpsError("failed-precondition", "The Demon Castle needs a key.");
        update.items = { ...items, castleKeys: items.castleKeys - 1 };
        update.castle = { ...castle, unlocked: true };
      }
      const f = castleFloor(floor);
      challenge = { kind, ref, exercise: f.exercise, reps: f.reps, startedAt: now, endsAt: now + f.seconds * 1000 };
    } else {
      const e = h.emergency;
      if (!e || e.status !== "open" || String(e.startsAt) !== ref) throw new HttpsError("failed-precondition", "No Emergency quest is open.");
      if (now < e.startsAt || now > e.expiresAt) throw new HttpsError("failed-precondition", "The Emergency quest window is closed.");
      challenge = { kind, ref, exercise: e.exercise, reps: e.reps, startedAt: now, endsAt: e.expiresAt };
    }

    tx.update(hRef, { ...update, challenge });
    return challenge;
  });
}

const submitSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["verification", "repTimes"],
  properties: {
    verification: { enum: ["camera", "sensor"] },
    repTimes: { type: "array", minItems: 1, maxItems: 300, items: { type: "number", minimum: 0 } },
  },
};

export interface ChallengeResult {
  kind: ChallengeKind;
  cleared: boolean;
  reason: "time" | "reps" | null;
  counted: number;
  reps: number;
  xpGained: number;
  levelsGained: number;
  gold: number;
  box: BoxType | null;
  /** A castle boss floor drops its shadow straight away. */
  shadow: { id: string; name: string; grade: Grade } | null;
  hidden: ClearedHidden[];
}

const BOSS_REWARD = { xp: 150, gold: 200 };
const EMERGENCY_REWARD = { xp: 60, boxChance: 0.3 };

/** Ends the challenge in progress with the rep times the phone counted. */
export async function submitChallenge(db: Firestore, uid: string, data: unknown, now: number, rng: Rng = secureRng): Promise<ChallengeResult> {
  const input = validate<{ verification: "camera" | "sensor"; repTimes: number[] }>(data, submitSchema);
  const timing = checkRepTiming(input.repTimes);
  if (!timing.ok) throw new HttpsError("invalid-argument", "Those reps could not be verified.");

  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const snap = await tx.get(hRef);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    const c = h.challenge;
    if (!c) throw new HttpsError("failed-precondition", "No challenge in progress.");

    // The set can't be longer than the time allowed, whatever the phone says.
    const allowedMs = c.endsAt - c.startedAt;
    const span = input.repTimes[input.repTimes.length - 1] - input.repTimes[0];
    const late = now > c.endsAt + GRACE_MS || span > allowedMs;
    const cleared = !late && timing.counted >= c.reps;
    const reason = cleared ? null : late ? "time" : "reps";

    const update: Record<string, unknown> = { challenge: null };
    const counters = countersOf(h);
    let xp = 0;
    let gold = 0;
    let box: BoxType | null = null;
    let shadow: ChallengeResult["shadow"] = null;

    if (cleared && c.kind === "boss") {
      const bosses = h.bosses ?? { finished: [], defeated: {} };
      update.bosses = { ...bosses, defeated: { ...bosses.defeated, [c.ref]: { attemptsLeft: ARISE_ATTEMPTS } } };
      xp = BOSS_REWARD.xp;
      gold = BOSS_REWARD.gold;
    }
    if (cleared && c.kind === "castle") {
      const floor = Number(c.ref);
      const f = castleFloor(floor);
      update.castle = { unlocked: true, floor };
      counters.castleFloor = Math.max(counters.castleFloor, floor);
      xp = 30 + floor;
      gold = 50 + 10 * floor;
      if (f.boss) {
        const ref = shadowsCol(db, uid).doc();
        const doc: ShadowDoc = {
          name: f.boss.name,
          grade: f.boss.grade,
          level: 1,
          power: shadowPower(f.boss.grade, 1),
          source: `castle-${floor}`,
          createdAt: now,
          raidId: null,
        };
        tx.set(ref, doc);
        counters.shadows += 1;
        update.shadowPower = (h.shadowPower ?? 0) + doc.power;
        shadow = { id: ref.id, name: doc.name, grade: doc.grade };
      }
    }
    if (cleared && c.kind === "emergency") {
      update.emergency = { ...h.emergency, status: "done" };
      counters.emergencies += 1;
      xp = EMERGENCY_REWARD.xp;
      if (rng() < EMERGENCY_REWARD.boxChance) {
        box = "random";
        const boxes = boxesOf(h);
        boxes.random += 1;
        update.boxes = boxes;
      }
    }

    let levelsGained = 0;
    if (xp > 0) {
      const granted = grantXp(h, xp, now);
      Object.assign(update, granted.update);
      levelsGained = granted.levelsGained;
    }
    if (gold > 0) {
      const wallet = walletOf(h);
      update.wallet = { ...wallet, gold: wallet.gold + gold };
    }
    // Challenge sets are camera- or sensor-verified, so their XP ranks (§6).
    if (xp > 0) update.ranked = addRankedXp(h.ranked ?? emptyRankState(), xp, h.currentQuestDate, now).state;
    const hidden = settleHidden(h, counters, {}, now, update);
    tx.update(hRef, update);
    if (cleared) writeRanking(tx, db, uid, { ...h, ...update } as HunterDoc, now);

    return { kind: c.kind, cleared, reason, counted: timing.counted, reps: c.reps, xpGained: xp, levelsGained, gold, box, shadow, hidden };
  });
}

const ariseSchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["bossId"],
  properties: { bossId: { type: "string", maxLength: 40 } },
};

export interface AriseResult {
  success: boolean;
  attemptsLeft: number;
  shadow: { id: string; name: string; grade: Grade } | null;
  hidden: ClearedHidden[];
}

/**
 * "Arise": extracts a beaten boss's shadow (§6). Up to three tries, with odds
 * rising with Intelligence; after the third failure the shadow is gone.
 */
export async function arise(db: Firestore, uid: string, data: unknown, now: number, rng: Rng = secureRng): Promise<AriseResult> {
  const { bossId } = validate<{ bossId: string }>(data, ariseSchema);
  return db.runTransaction(async (tx) => {
    const hRef = hunterRef(db, uid);
    const snap = await tx.get(hRef);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    const bosses = h.bosses ?? { finished: [], defeated: {} };
    const pending = bosses.defeated[bossId];
    const boss = BOSSES.find((b) => b.id === bossId);
    if (!pending || !boss) throw new HttpsError("failed-precondition", "There is no shadow here to extract.");

    const success = rng() < ariseChance(h.stats.intelligence);
    const attemptsLeft = success ? 0 : pending.attemptsLeft - 1;
    const defeated = { ...bosses.defeated };
    const finished = [...bosses.finished];
    if (success || attemptsLeft === 0) {
      delete defeated[bossId];
      finished.push(bossId);
    } else {
      defeated[bossId] = { attemptsLeft };
    }

    const update: Record<string, unknown> = { bosses: { finished, defeated } };
    const counters = countersOf(h);
    let shadow: AriseResult["shadow"] = null;
    if (success) {
      const ref = shadowsCol(db, uid).doc();
      const doc: ShadowDoc = {
        name: boss.shadow.name,
        grade: boss.shadow.grade,
        level: 1,
        power: shadowPower(boss.shadow.grade, 1),
        source: bossId,
        createdAt: now,
        raidId: null,
      };
      tx.set(ref, doc);
      counters.shadows += 1;
      update.shadowPower = (h.shadowPower ?? 0) + doc.power;
      shadow = { id: ref.id, name: doc.name, grade: doc.grade };
    }
    const hidden = settleHidden(h, counters, {}, now, update);
    tx.update(hRef, update);
    if (success) writeRanking(tx, db, uid, { ...h, ...update } as HunterDoc, now);
    return { success, attemptsLeft, shadow, hidden };
  });
}
