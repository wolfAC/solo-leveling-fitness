/**
 * GPS track checks for walks, jogs and runs (docs/PLAN.md → §3a). Pure: the
 * shell records the track, `submitCardio` sends it here, and the distance
 * the server counts is the one it measures itself.
 */

export interface TrackPoint {
  lat: number;
  lng: number;
  /** Epoch ms. */
  t: number;
  /** Horizontal accuracy in metres. */
  acc: number;
}

export type PaceClass = "walk" | "brisk-walk" | "jog" | "run";

export type TrackRejection = "mocked" | "too-short" | "vehicle" | "teleport" | "no-steps";

export interface TrackSummary {
  ok: true;
  distanceKm: number;
  movingSeconds: number;
  totalSeconds: number;
  /** Seconds per km over moving time. */
  paceSecPerKm: number;
  paceClass: PaceClass;
  /** Longest stretch standing still, for "without stopping" trials. */
  longestStopSeconds: number;
  /** Simplified route as a Google encoded polyline, for the dungeon map. */
  route: string;
}

export type TrackResult = TrackSummary | { ok: false; reason: TrackRejection };

/** Fixes worse than this are dropped before measuring. */
export const MAX_ACCURACY_M = 30;
/** Faster than this is a bike or a vehicle (20 km/h). */
export const MAX_SPEED_MS = 20 / 3.6;
/** A jump this long and this fast is a teleport, not a vehicle. */
const TELEPORT_M = 200;
const TELEPORT_S = 10;
/** Fast segments shorter than this are GPS jitter, not travel. */
const FAST_SEGMENT_MIN_M = 50;
/** Slower than this counts as standing still. */
const MOVING_MS = 0.5;
/** Shorter steps than this are GPS jitter while standing (the shell samples every 5 m or so). */
const JITTER_M = 5;
/** Below this many steps per km the phone wasn't carried on foot. */
export const MIN_STEPS_PER_KM = 400;
const MIN_DISTANCE_KM = 0.05;
const MAX_ROUTE_POINTS = 300;

/** Pace bands in seconds per km (§3a: pace decides walk, jog or run). */
const PACE_BANDS: [number, PaceClass][] = [
  [6 * 60, "run"],
  [8.5 * 60, "jog"],
  [11 * 60, "brisk-walk"],
];

export function analyzeTrack(input: { points: TrackPoint[]; steps: number | null; mockedCount: number }): TrackResult {
  if (input.mockedCount > 0) return { ok: false, reason: "mocked" };

  const points = input.points.filter((p) => p.acc <= MAX_ACCURACY_M).sort((a, b) => a.t - b.t);
  if (points.length < 2) return { ok: false, reason: "too-short" };

  let distanceM = 0;
  let movingSeconds = 0;
  let stop = 0;
  let longestStop = 0;

  for (let i = 1; i < points.length; i++) {
    const d = haversineM(points[i - 1], points[i]);
    const dt = (points[i].t - points[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const speed = d / dt;

    if (speed > MAX_SPEED_MS && d > FAST_SEGMENT_MIN_M) {
      return { ok: false, reason: d > TELEPORT_M && dt < TELEPORT_S ? "teleport" : "vehicle" };
    }
    if (speed < MOVING_MS || d < JITTER_M) {
      stop += dt;
      longestStop = Math.max(longestStop, stop);
      continue;
    }
    stop = 0;
    distanceM += d;
    movingSeconds += dt;
  }

  const distanceKm = distanceM / 1000;
  if (distanceKm < MIN_DISTANCE_KM || movingSeconds === 0) return { ok: false, reason: "too-short" };
  if (input.steps !== null && input.steps / distanceKm < MIN_STEPS_PER_KM) return { ok: false, reason: "no-steps" };

  const paceSecPerKm = movingSeconds / distanceKm;
  return {
    ok: true,
    distanceKm: Math.round(distanceKm * 100) / 100,
    movingSeconds: Math.round(movingSeconds),
    totalSeconds: Math.round((points[points.length - 1].t - points[0].t) / 1000),
    paceSecPerKm: Math.round(paceSecPerKm),
    paceClass: paceClass(paceSecPerKm),
    longestStopSeconds: Math.round(longestStop),
    route: encodePolyline(decimate(points, MAX_ROUTE_POINTS)),
  };
}

export function paceClass(secPerKm: number): PaceClass {
  for (const [limit, cls] of PACE_BANDS) if (secPerKm <= limit) return cls;
  return "walk";
}

const EARTH_RADIUS_M = 6_371_000;

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Keeps at most `max` points, evenly spaced, always including both ends. */
function decimate<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/** Google encoded polyline, 5-decimal precision. */
export function encodePolyline(points: { lat: number; lng: number }[]): string {
  let out = "";
  let prevLat = 0;
  let prevLng = 0;
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    out += encodeSigned(lat - prevLat) + encodeSigned(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

function encodeSigned(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
}
