import { haversineM } from "./gps.js";

/**
 * Coarse location for Nearby (docs/PLAN.md → §4e). The server turns a fix
 * into a geohash-5 cell (about 4.9 × 4.9 km) and forgets the fix; only cells
 * are stored, so distances are bands between cell centres, never exact.
 */

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";
export const PRESENCE_PRECISION = 5;

export function geohash(lat: number, lng: number, precision = PRESENCE_PRECISION): string {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let out = "";
  let bit = 0;
  let ch = 0;
  let even = true;
  while (out.length < precision) {
    if (even) {
      const mid = (lngLo + lngHi) / 2;
      if (lng >= mid) {
        ch = (ch << 1) | 1;
        lngLo = mid;
      } else {
        ch <<= 1;
        lngHi = mid;
      }
    } else {
      const mid = (latLo + latHi) / 2;
      if (lat >= mid) {
        ch = (ch << 1) | 1;
        latLo = mid;
      } else {
        ch <<= 1;
        latHi = mid;
      }
    }
    even = !even;
    if (++bit === 5) {
      out += BASE32[ch];
      bit = 0;
      ch = 0;
    }
  }
  return out;
}

export interface Cell {
  lat: number;
  lng: number;
  latErr: number;
  lngErr: number;
}

/** Centre and half-size of a cell. */
export function cellOf(hash: string): Cell {
  let latLo = -90;
  let latHi = 90;
  let lngLo = -180;
  let lngHi = 180;
  let even = true;
  for (const c of hash) {
    const v = BASE32.indexOf(c);
    for (let b = 4; b >= 0; b--) {
      const on = (v >> b) & 1;
      if (even) {
        const mid = (lngLo + lngHi) / 2;
        if (on) lngLo = mid;
        else lngHi = mid;
      } else {
        const mid = (latLo + latHi) / 2;
        if (on) latLo = mid;
        else latHi = mid;
      }
      even = !even;
    }
  }
  return { lat: (latLo + latHi) / 2, lng: (lngLo + lngHi) / 2, latErr: (latHi - latLo) / 2, lngErr: (lngHi - lngLo) / 2 };
}

/** The cell and its eight neighbours: the Nearby search area (about 15 km across). */
export function searchCells(hash: string): string[] {
  const c = cellOf(hash);
  const cells = new Set<string>();
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      const lat = Math.max(-89.99, Math.min(89.99, c.lat + dy * 2 * c.latErr));
      let lng = c.lng + dx * 2 * c.lngErr;
      if (lng > 180) lng -= 360;
      if (lng < -180) lng += 360;
      cells.add(geohash(lat, lng, hash.length));
    }
  }
  return [...cells];
}

export type DistanceBand = "< 5 km" | "< 10 km" | "< 15 km";

/** How far apart two cells are, as a band from centre to centre. */
export function distanceBand(a: string, b: string): DistanceBand {
  const d = haversineM(cellOf(a), cellOf(b));
  if (d < 5_000) return "< 5 km";
  if (d < 10_000) return "< 10 km";
  return "< 15 km";
}
