import type { TrackPoint } from "../../src/program/gps.js";

/**
 * Generated GPS tracks for the §3a checks. They follow a straight line east
 * from a park in Bengaluru with a little seeded noise, sampled like the
 * shell's tracker. Replace or extend with recorded tracks from real phones.
 */
const START = { lat: 12.9716, lng: 77.5946 };
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((START.lat * Math.PI) / 180);

function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;
    return s / 2 ** 31 - 0.5;
  };
}

interface Leg {
  /** Metres per second. */
  speed: number;
  seconds: number;
}

/** A track made of legs at given speeds, one fix every `every` seconds. */
export function track(legs: Leg[], { every = 5, acc = 8, seed = 1, t0 = Date.UTC(2026, 9, 29, 0, 30) } = {}): TrackPoint[] {
  const rand = noise(seed);
  const points: TrackPoint[] = [];
  let east = 0;
  let t = t0;
  const push = () =>
    points.push({
      lat: START.lat + (rand() * 3) / M_PER_DEG_LAT,
      lng: START.lng + (east + rand() * 3) / M_PER_DEG_LNG,
      t,
      acc,
    });
  push();
  for (const leg of legs) {
    for (let s = 0; s < leg.seconds; s += every) {
      east += leg.speed * every;
      t += every * 1000;
      push();
    }
  }
  return points;
}

/** ~1 km brisk-ish walk: 1.4 m/s for 12 minutes. */
export const walk1k = () => track([{ speed: 1.4, seconds: 720 }]);
/** A drive: 14 m/s (50 km/h) for 4 minutes. */
export const drive = () => track([{ speed: 14, seconds: 240 }]);
/** A normal walk with one fix 2 km away in between. */
export function teleport(): TrackPoint[] {
  const pts = walk1k();
  const mid = Math.floor(pts.length / 2);
  pts[mid] = { ...pts[mid], lng: pts[mid].lng + 2000 / M_PER_DEG_LNG };
  return pts;
}
