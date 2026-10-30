import { FieldValue, type Firestore, type Query, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { hunterRef } from "../lib/admin.js";
import { validate } from "../lib/validate.js";
import { buildFromBmi, DEFAULT_APPEARANCE } from "../program/avatar.js";
import { shownTitle, titleTierOf } from "../program/cosmetics.js";
import {
  buildBoard,
  countryTitle,
  emptyRankState,
  NATIONAL_LEVEL_TITLE,
  NATIONAL_LEVEL_TOP,
  power,
  previousWeekId,
  weekIdFor,
  type BoardEntry,
} from "../program/ranking.js";
import type { HunterDoc } from "./model.js";

/**
 * Hunter rankings (docs/PLAN.md → §5, §6). `rankings/{uid}` is the public
 * copy of each hunter, written by functions in the same transactions that
 * change it (no trigger, so no extra invocation per write). Boards are
 * saved as one document each, so a view costs one read.
 */

export const rankingRef = (db: Firestore, uid: string) => db.collection("rankings").doc(uid);
const boardRef = (db: Firestore, id: string) => db.collection("leaderboard").doc(id);
const snapshotRef = (db: Firestore, weekId: string) => db.collection("rankingSnapshots").doc(weekId);
const countriesRef = (db: Firestore) => db.collection("meta").doc("countries");

export const BOARD_SIZE = 100;

/** `rankings/{uid}`. */
export interface RankingDoc extends Omit<BoardEntry, "change" | "weeklyXp"> {
  weeklyXp: number;
  weekId: string;
  flagged: boolean;
  updatedAt: number;
}

export function rankingDoc(uid: string, h: HunterDoc, now: number): RankingDoc {
  const ranked = h.ranked ?? emptyRankState();
  return {
    uid,
    displayName: h.displayName,
    title: shownTitle(h),
    titleTier: (() => {
      const t = shownTitle(h);
      return t ? titleTierOf(h, t) : null;
    })(),
    rank: h.rank,
    level: h.level,
    power: power(ranked.xp, h.shadowPower ?? 0),
    weeklyXp: ranked.week.xp,
    weekId: ranked.week.id,
    shadowCount: h.counters?.shadows ?? 0,
    country: h.country ?? null,
    stats: h.stats,
    flagged: h.flagged ?? false,
    // Phase 10: the look is public; the build (from BMI) only when opted in, and never height or weight.
    appearance: h.appearance ?? DEFAULT_APPEARANCE,
    build: h.showBuild ? buildFromBmi(h.profile.bmi).build : null,
    look: { outfit: h.equipped?.outfit ?? null, aura: h.equipped?.aura ?? null, emote: h.equipped?.emote ?? null },
    updatedAt: now,
  };
}

/** Writes the public copy from the hunter's state after this transaction's update. */
export function writeRanking(tx: Transaction, db: Firestore, uid: string, after: HunterDoc, now: number): void {
  tx.set(rankingRef(db, uid), rankingDoc(uid, after, now));
}

const toEntry = (d: RankingDoc): Omit<BoardEntry, "change"> => ({
  uid: d.uid,
  displayName: d.displayName,
  title: d.title,
  titleTier: d.titleTier ?? null,
  rank: d.rank,
  level: d.level,
  power: d.power,
  weeklyXp: d.weeklyXp,
  shadowCount: d.shadowCount,
  country: d.country,
  stats: d.stats,
  // Docs written before phase 10 have neither field.
  appearance: d.appearance ?? DEFAULT_APPEARANCE,
  build: d.build ?? null,
  look: d.look ?? { outfit: null, aura: null, emote: null },
});

interface Snapshot {
  global: Record<string, number>;
  country: Record<string, Record<string, number>>;
  weekly: string[];
}

/** Flagged hunters never reach a board (§6 anti-cheat). */
const eligible = (db: Firestore) => db.collection("rankings").where("flagged", "==", false);

async function top(q: Query): Promise<RankingDoc[]> {
  return (await q.limit(BOARD_SIZE).get()).docs.map((d) => d.data() as RankingDoc);
}

/** Rewrites every board document (scheduled every 10 minutes). Returns the board ids. */
export async function refreshLeaderboard(db: Firestore, now: number): Promise<string[]> {
  const weekId = weekIdFor(now);
  const last = ((await snapshotRef(db, previousWeekId(now)).get()).data() as Snapshot | undefined) ?? {
    global: {},
    country: {},
    weekly: [],
  };
  const countries = ((await countriesRef(db).get()).data()?.codes as string[] | undefined) ?? [];

  const boards: Record<string, BoardEntry[]> = {
    global: buildBoard((await top(eligible(db).orderBy("power", "desc"))).map(toEntry), last.global),
    weekly: (await top(eligible(db).where("weekId", "==", weekId).orderBy("weeklyXp", "desc")))
      .map(toEntry)
      .map((e) => ({ ...e, change: null })),
  };
  for (const cc of countries) {
    const rows = await top(eligible(db).where("country", "==", cc).orderBy("power", "desc"));
    boards[`country_${cc}`] = buildBoard(rows.map(toEntry), last.country[cc] ?? {});
  }

  const batch = db.batch();
  for (const [id, entries] of Object.entries(boards)) {
    batch.set(boardRef(db, id), { board: id, weekId, entries, updatedAt: now });
  }
  await batch.commit();
  return Object.keys(boards);
}

export interface MyRank {
  global: number | null;
  country: number | null;
  weekly: number | null;
  /** The global position at the last check, for "your ranking has risen". */
  previous: number | null;
  flagged: boolean;
  at: number;
}

/** Cached for an hour: `count()` is billed per 1,000 entries matched (§7b). */
const MY_RANK_TTL_MS = 3_600_000;

/** Your positions, from count() aggregations rather than reading the boards. */
export async function getMyRank(db: Firestore, uid: string, now: number): Promise<MyRank> {
  const hSnap = await hunterRef(db, uid).get();
  if (!hSnap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
  const h = hSnap.data() as HunterDoc;
  const cached = h.myRank;
  if (cached && now - cached.at < MY_RANK_TTL_MS) return cached;

  // The public copy, so your position matches what the boards show.
  const mine = ((await rankingRef(db, uid).get()).data() as RankingDoc | undefined) ?? rankingDoc(uid, h, now);
  const previous = cached?.global ?? null;
  let result: MyRank;
  if (mine.flagged || h.flagged) {
    result = { global: null, country: null, weekly: null, previous, flagged: true, at: now };
  } else {
    const above = async (q: Query) => (await q.count().get()).data().count + 1;
    const weekId = weekIdFor(now);
    const weeklyXp = mine.weekId === weekId ? mine.weeklyXp : 0;
    result = {
      global: await above(eligible(db).where("power", ">", mine.power)),
      country: mine.country ? await above(eligible(db).where("country", "==", mine.country).where("power", ">", mine.power)) : null,
      weekly: await above(eligible(db).where("weekId", "==", weekId).where("weeklyXp", ">", weeklyXp)),
      previous,
      flagged: false,
      at: now,
    };
  }
  await hunterRef(db, uid).update({ myRank: result });
  return result;
}

/**
 * Monday 00:00 UTC (§6 weeklyRankingClose): freezes last week's positions for
 * the ↑/↓ marks, gives "National Level Hunter" to the weekly top 10 and a
 * country title to each country's #1, then rebuilds the boards. Weekly XP
 * starts again by itself, since it is kept per week id.
 */
export async function closeWeek(db: Firestore, now: number): Promise<{ weekId: string; titled: number }> {
  const closing = weekIdFor(now - 1);
  const global = await top(eligible(db).orderBy("power", "desc"));
  const weekly = await top(eligible(db).where("weekId", "==", closing).orderBy("weeklyXp", "desc"));
  const countries = ((await countriesRef(db).get()).data()?.codes as string[] | undefined) ?? [];

  const snapshot: Snapshot = {
    global: Object.fromEntries(global.map((r, i) => [r.uid, i + 1])),
    country: {},
    weekly: weekly.map((r) => r.uid),
  };
  const titles: [string, string][] = weekly
    .filter((r) => r.weeklyXp > 0)
    .slice(0, NATIONAL_LEVEL_TOP)
    .map((r) => [r.uid, NATIONAL_LEVEL_TITLE]);
  for (const cc of countries) {
    const rows = await top(eligible(db).where("country", "==", cc).orderBy("power", "desc"));
    snapshot.country[cc] = Object.fromEntries(rows.map((r, i) => [r.uid, i + 1]));
    if (rows[0] && rows[0].power > 0) titles.push([rows[0].uid, countryTitle(cc)]);
  }

  const batch = db.batch();
  batch.set(snapshotRef(db, closing), { ...snapshot, closedAt: now });
  for (const [uid, title] of titles) batch.update(hunterRef(db, uid), { titles: FieldValue.arrayUnion(title) });
  await batch.commit();
  await refreshLeaderboard(db, now);
  return { weekId: closing, titled: titles.length };
}

const countrySchema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["country"],
  properties: { country: { type: "string", pattern: "^[A-Z]{2}$" } },
};

/** Sets the hunter's country for the country board (ISO 3166 alpha-2). */
export async function setCountry(db: Firestore, uid: string, data: unknown, now: number): Promise<{ country: string }> {
  const { country } = validate<{ country: string }>(data, countrySchema);
  await db.runTransaction(async (tx) => {
    const ref = hunterRef(db, uid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("failed-precondition", "Awaken first.");
    const h = snap.data() as HunterDoc;
    tx.update(ref, { country, myRank: null });
    writeRanking(tx, db, uid, { ...h, country }, now);
    tx.set(countriesRef(db), { codes: FieldValue.arrayUnion(country) }, { merge: true });
  });
  return { country };
}
