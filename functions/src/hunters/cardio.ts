import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { Schema } from "jsonschema";

import { validate } from "../lib/validate.js";
import { analyzeTrack, type TrackPoint, type TrackRejection, type TrackSummary } from "../program/gps.js";
import { applyProgress, type ProgressResult } from "./progress.js";

/** A recorded session as the shell (or a browser) sends it. */
export interface TrackInput {
  /** The shell tracks in the background; a browser only while the screen is on (§3a). */
  source: "shell" | "browser";
  points: TrackPoint[];
  /** Steps from HealthKit / Health Connect over the session, or null without access. */
  steps: number | null;
  /** Fixes the OS flagged as mocked or simulated. */
  mockedCount: number;
}

/** About 14 hours at one fix every 5 seconds. */
const MAX_POINTS = 10_000;

export const trackSchemaProps: Schema["properties"] = {
  source: { enum: ["shell", "browser"] },
  points: {
    type: "array",
    minItems: 2,
    maxItems: MAX_POINTS,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["lat", "lng", "t", "acc"],
      properties: {
        lat: { type: "number", minimum: -90, maximum: 90 },
        lng: { type: "number", minimum: -180, maximum: 180 },
        t: { type: "number" },
        acc: { type: "number", minimum: 0 },
      },
    },
  },
  steps: { type: ["number", "null"], minimum: 0 },
  mockedCount: { type: "integer", minimum: 0 },
};

const schema: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["date", "taskId", "source", "points", "steps", "mockedCount"],
  properties: {
    date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    taskId: { type: "string", maxLength: 32 },
    ...trackSchemaProps,
  },
};

const REJECTION_TEXT: Record<TrackRejection, string> = {
  mocked: "The location was simulated, so this run can't be counted.",
  "too-short": "Not enough of a route was recorded to count.",
  vehicle: "Part of this route was faster than 20 km/h. Runs on a bike or in a vehicle don't count.",
  teleport: "The location jumped too far to be real.",
  "no-steps": "The distance doesn't match the steps your phone counted.",
};

/** Measures a track on the server or throws with a reason the hunter can read. */
export function measureTrack(input: TrackInput, now: number): TrackSummary {
  // Points from the future would let a client stretch time.
  if (input.points.some((p) => p.t > now + 60_000)) throw new HttpsError("invalid-argument", "The route has times in the future.");
  const result = analyzeTrack(input);
  if (!result.ok) throw new HttpsError("invalid-argument", REJECTION_TEXT[result.reason]);
  return result;
}

export interface CardioResult extends ProgressResult {
  distanceKm: number;
  paceSecPerKm: number;
  paceClass: TrackSummary["paceClass"];
}

/** A GPS-tracked walk, jog or run toward today's cardio task. */
export async function submitCardio(db: Firestore, uid: string, data: unknown, now: number): Promise<CardioResult> {
  const input = validate<TrackInput & { date: string; taskId: string }>(data, schema);
  const run = measureTrack(input, now);
  const progress = await applyProgress(
    db,
    uid,
    {
      date: input.date,
      taskId: input.taskId,
      amount: run.distanceKm,
      // Browser GPS stops when the screen locks, so it counts as manual (§3a).
      verification: input.source === "shell" ? "gps" : "manual",
      kind: "cardio",
      run: {
        distanceKm: run.distanceKm,
        movingSeconds: run.movingSeconds,
        paceSecPerKm: run.paceSecPerKm,
        paceClass: run.paceClass,
        route: run.route,
        at: now,
      },
    },
    now,
  );
  return { ...progress, distanceKm: run.distanceKm, paceSecPerKm: run.paceSecPerKm, paceClass: run.paceClass };
}
