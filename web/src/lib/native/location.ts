"use client";

import { isNative, request } from "@/lib/native/bridge";

/**
 * One location fix for Nearby (docs/PLAN.md → §4e). It goes straight to the
 * server, which keeps only the ~5 km cell; the app never stores it.
 */
export async function locationOnce(): Promise<{ lat: number; lng: number; acc: number }> {
  if (isNative()) {
    const r = await request("LOCATION_ONCE");
    if (typeof r.lat !== "number" || typeof r.lng !== "number") throw new Error("No location available.");
    return { lat: r.lat, lng: r.lng, acc: typeof r.acc === "number" ? r.acc : 0 };
  }
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      () => reject(new Error("Location access was denied.")),
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 20_000 },
    ),
  );
}
