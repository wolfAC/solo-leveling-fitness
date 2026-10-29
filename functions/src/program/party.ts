import { haversineM, type TrackPoint } from "./gps.js";

/**
 * Party runs (docs/PLAN.md → §4e): two members ran together if they started
 * within 10 minutes of each other, their tracks share at least 70% of the
 * time, and the median gap over that shared time is under 50 m.
 */

export const START_WINDOW_MS = 10 * 60_000;
export const MIN_OVERLAP = 0.7;
export const MAX_MEDIAN_GAP_M = 50;
/** Tracks are compared on this many seconds' grid. */
const STEP_MS = 10_000;
export const PARTY_SIZE = 4;
export const PARTY_RUN_BONUS = 0.5;

/** Where the runner was at time `t`, between the two nearest fixes. */
function positionAt(track: TrackPoint[], t: number): { lat: number; lng: number } | null {
  if (t < track[0].t || t > track[track.length - 1].t) return null;
  let i = 1;
  while (i < track.length && track[i].t < t) i++;
  const a = track[i - 1];
  const b = track[Math.min(i, track.length - 1)];
  const f = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

export interface Togetherness {
  together: boolean;
  startGapMs: number;
  overlap: number;
  medianGapM: number | null;
}

export function ranTogether(a: TrackPoint[], b: TrackPoint[]): Togetherness {
  const sa = [...a].sort((x, y) => x.t - y.t);
  const sb = [...b].sort((x, y) => x.t - y.t);
  const startGapMs = Math.abs(sa[0].t - sb[0].t);
  const from = Math.max(sa[0].t, sb[0].t);
  const to = Math.min(sa[sa.length - 1].t, sb[sb.length - 1].t);
  const longer = Math.max(sa[sa.length - 1].t - sa[0].t, sb[sb.length - 1].t - sb[0].t);
  const overlap = longer > 0 ? Math.max(0, to - from) / longer : 0;

  const gaps: number[] = [];
  for (let t = from; t <= to; t += STEP_MS) {
    const pa = positionAt(sa, t);
    const pb = positionAt(sb, t);
    if (pa && pb) gaps.push(haversineM(pa, pb));
  }
  gaps.sort((x, y) => x - y);
  const medianGapM = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
  const together =
    startGapMs <= START_WINDOW_MS && overlap >= MIN_OVERLAP && medianGapM !== null && medianGapM < MAX_MEDIAN_GAP_M;
  return { together, startGapMs, overlap: Math.round(overlap * 100) / 100, medianGapM: medianGapM === null ? null : Math.round(medianGapM) };
}

/** Keeps at most `max` evenly spaced fixes: enough to compare, little to store. */
export function thin(track: TrackPoint[], max = 300): TrackPoint[] {
  if (track.length <= max) return track;
  const step = (track.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => track[Math.round(i * step)]);
}

/** Preset messages: no free text, so there is nothing to moderate (§4e). */
export const PRESET_MESSAGES: Record<string, string> = {
  "run-tomorrow": "Run together tomorrow, 6 am?",
  "leg-day": "Gym-free leg day?",
  "good-work": "Good work, Hunter.",
  "party-up": "Want to form a party?",
  "goal-push": "Let's finish the party goal.",
};

/** Party goals: a shared total over 48 hours. */
export const GOAL_HOURS = 48;
export const GOAL_EXERCISES = ["pushups", "squats", "situps"] as const;

export interface PartyGoal {
  exercise: (typeof GOAL_EXERCISES)[number];
  target: number;
  progress: Record<string, number>;
  total: number;
  expiresAt: number;
  done: boolean;
}

/** `parties/{id}`: readable by its members. */
export interface PartyDoc {
  leader: string;
  members: string[];
  names: Record<string, string>;
  ranks: Record<string, string>;
  invites: string[];
  createdAt: number;
  goal: PartyGoal | null;
}

/**
 * Adds a member's logged reps to the party goal inside their progress
 * transaction. Returns the party writes to make, including a Random Box for
 * every member when the goal completes. `party` must have been read in the
 * same transaction.
 */
export function goalContribution(
  party: PartyDoc | undefined,
  uid: string,
  exercise: string,
  amount: number,
  now: number,
): { goal: PartyGoal; completed: boolean } | null {
  const goal = party?.goal;
  if (!goal || goal.done || goal.exercise !== exercise || goal.expiresAt < now || amount <= 0) return null;
  const total = goal.total + amount;
  const completed = total >= goal.target;
  return {
    completed,
    goal: { ...goal, progress: { ...goal.progress, [uid]: (goal.progress[uid] ?? 0) + amount }, total, done: completed },
  };
}
