"use client";

import type { TrackInput, TrackPoint } from "@/lib/api";
import { haversineM } from "@/lib/geo/route";
import { isNative, on, request, send } from "@/lib/native/bridge";

export interface TrackTick {
  distanceM: number;
  elapsedSec: number;
  /** Over the last stretch, null until there is enough of one. */
  paceSecPerKm: number | null;
}

export interface Tracker {
  /** Ends the session and returns everything the server needs to check it. */
  stop(): Promise<TrackInput>;
  /** Abandons the session without a result. */
  cancel(): void;
}

/**
 * Starts recording a walk, jog or run (docs/PLAN.md → §3a). In the app the
 * shell tracks in the background with the screen locked and adds step counts;
 * in a browser the page tracks only while the screen is on, so the server
 * counts it as manual.
 */
export function startTracking(onTick: (tick: TrackTick) => void): Tracker {
  return isNative() ? nativeTracker(onTick) : browserTracker(onTick);
}

function nativeTracker(onTick: (tick: TrackTick) => void): Tracker {
  const off = on("RUN_TRACK_TICK", (p) =>
    onTick({
      distanceM: Number(p.distanceM) || 0,
      elapsedSec: Number(p.elapsedSec) || 0,
      paceSecPerKm: typeof p.paceSecPerKm === "number" ? p.paceSecPerKm : null,
    }),
  );
  send("RUN_TRACK_START");
  return {
    async stop() {
      off();
      const r = await request("RUN_TRACK_STOP");
      return {
        // The Tauri shell says "browser" while it cannot vouch for the fixes (no
        // mock-location check yet); the Flutter shell sends no source and is trusted.
        source: r.source === "browser" ? "browser" : "shell",
        points: (r.points as TrackPoint[]) ?? [],
        steps: typeof r.steps === "number" ? r.steps : null,
        mockedCount: Number(r.mockedCount) || 0,
      };
    },
    cancel() {
      off();
      void request("RUN_TRACK_STOP").catch(() => {});
    },
  };
}

/** Pace is shown over the last 200 m so it reacts to changes. */
const PACE_WINDOW_M = 200;
const MAX_ACCURACY_M = 30;

function browserTracker(onTick: (tick: TrackTick) => void): Tracker {
  const points: TrackPoint[] = [];
  const start = Date.now();
  let distanceM = 0;
  let wakeLock: WakeLockSentinel | null = null;

  // Keep the screen on: browser GPS stops when it locks.
  void navigator.wakeLock?.request("screen").then((l) => (wakeLock = l)).catch(() => {});

  const watch = navigator.geolocation.watchPosition(
    (pos) => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, t: pos.timestamp, acc: pos.coords.accuracy };
      if (p.acc > MAX_ACCURACY_M) return;
      const prev = points[points.length - 1];
      if (prev) distanceM += haversineM(prev, p);
      points.push(p);
      onTick({ distanceM, elapsedSec: (Date.now() - start) / 1000, paceSecPerKm: recentPace(points) });
    },
    () => {},
    { enableHighAccuracy: true, maximumAge: 0 },
  );
  const tick = setInterval(
    () => onTick({ distanceM, elapsedSec: (Date.now() - start) / 1000, paceSecPerKm: recentPace(points) }),
    1000,
  );

  const end = () => {
    navigator.geolocation.clearWatch(watch);
    clearInterval(tick);
    void wakeLock?.release();
  };
  return {
    async stop() {
      end();
      return { source: "browser", points, steps: null, mockedCount: 0 };
    },
    cancel: end,
  };
}

function recentPace(points: TrackPoint[]): number | null {
  let d = 0;
  for (let i = points.length - 1; i > 0; i--) {
    d += haversineM(points[i - 1], points[i]);
    if (d >= PACE_WINDOW_M) {
      const sec = (points[points.length - 1].t - points[i - 1].t) / 1000;
      return sec / (d / 1000);
    }
  }
  return null;
}
