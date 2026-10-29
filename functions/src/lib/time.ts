/**
 * Local-day helpers for a hunter's IANA timezone. Daily quests are keyed by
 * the hunter's local date, and the reset runs at their local midnight.
 */

function localParts(timeZone: string, at: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute"), s: get("second") };
}

/** "YYYY-MM-DD" in the hunter's timezone. */
export function localDateKey(timeZone: string, at: number): string {
  const { y, m, d } = localParts(timeZone, at);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Hour of the day (0–23) in the hunter's timezone. */
export function localHour(timeZone: string, at: number): number {
  return localParts(timeZone, at).h;
}

/** How far the zone's wall clock is ahead of UTC at instant `at`. */
function offsetAt(timeZone: string, at: number): number {
  const p = localParts(timeZone, at);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(at / 1000) * 1000;
}

/** UTC milliseconds of the next local midnight after `at`. */
export function nextLocalMidnight(timeZone: string, at: number): number {
  const p = localParts(timeZone, at);
  const wallMidnight = Date.UTC(p.y, p.m - 1, p.d + 1);
  // Two passes settle the offset when a DST change falls before midnight.
  let utc = wallMidnight - offsetAt(timeZone, at);
  utc = wallMidnight - offsetAt(timeZone, utc);
  return utc;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
