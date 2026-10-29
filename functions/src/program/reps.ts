/**
 * Timing checks for camera- and sensor-counted reps (docs/PLAN.md → §3a).
 * The counter sends the time of each rep; the server decides how many count.
 */

/** Faster than this between reps isn't a full rep. */
export const MIN_REP_INTERVAL_MS = 600;
/** Timing this even (coefficient of variation) is a script, not a person. */
const MIN_HUMAN_VARIATION = 0.03;
/** Variation is only judged over enough reps to be meaningful. */
const MIN_REPS_FOR_VARIATION = 8;

export type RepCheck = { ok: true; counted: number } | { ok: false; reason: "robotic" | "unordered" };

/**
 * `times` are ms offsets of each completed rep. Reps that come too soon
 * after the last counted one are dropped; perfectly regular timing rejects
 * the whole set.
 */
export function checkRepTiming(times: number[]): RepCheck {
  for (let i = 1; i < times.length; i++) if (times[i] < times[i - 1]) return { ok: false, reason: "unordered" };

  const intervals = times.slice(1).map((t, i) => t - times[i]);
  if (intervals.length >= MIN_REPS_FOR_VARIATION - 1) {
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const sd = Math.sqrt(intervals.reduce((a, b) => a + (b - mean) ** 2, 0) / intervals.length);
    if (mean > 0 && sd / mean < MIN_HUMAN_VARIATION) return { ok: false, reason: "robotic" };
  }

  let counted = times.length > 0 ? 1 : 0;
  let last = times[0];
  for (let i = 1; i < times.length; i++) {
    if (times[i] - last >= MIN_REP_INTERVAL_MS) {
      counted += 1;
      last = times[i];
    }
  }
  return { ok: true, counted };
}
