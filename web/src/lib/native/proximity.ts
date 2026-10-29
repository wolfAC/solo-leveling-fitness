"use client";

import { on, send } from "@/lib/native/bridge";

// Proximity push-up counting in the shell (docs/PLAN.md → §3a): the phone
// lies under the chest and the shell reports each time the sensor is covered.

export function startProximityCount(): void {
  send("PROXIMITY_COUNT_START");
}

export function stopProximityCount(): void {
  send("PROXIMITY_COUNT_STOP");
}

/** Fires once per covered-then-uncovered cycle. */
export function onProximityRep(fn: () => void): () => void {
  return on("PROXIMITY_REP", () => fn());
}
