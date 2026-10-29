"use client";

import { useEffect, useRef, useState } from "react";

import { SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import type { TrackInput } from "@/lib/api";
import { formatDuration, formatPace } from "@/lib/geo/route";
import { isNative } from "@/lib/native/bridge";
import { haptic } from "@/lib/native/capabilities";
import { startTracking, type Tracker, type TrackTick } from "@/lib/native/tracking";

/**
 * Full-screen HUD for a GPS walk, jog or run (docs/PLAN.md → §3a). It only
 * records; `onFinish` sends the track to the server, which measures it.
 */
export function CardioSession({
  title,
  goal,
  onFinish,
  onClose,
}: {
  title: string;
  /** e.g. "Walk 1.2 km" */
  goal: string;
  onFinish: (track: TrackInput) => Promise<void>;
  onClose: () => void;
}) {
  const [tick, setTick] = useState<TrackTick>({ distanceM: 0, elapsedSec: 0, paceSecPerKm: null });
  const [state, setState] = useState<"running" | "sending" | "error">("running");
  const [error, setError] = useState<string | null>(null);
  const tracker = useRef<Tracker | null>(null);

  useEffect(() => {
    let lastKm = 0;
    tracker.current = startTracking((t) => {
      setTick(t);
      const km = Math.floor(t.distanceM / 1000);
      if (km > lastKm) {
        lastKm = km;
        haptic("success");
      }
    });
    return () => tracker.current?.cancel();
  }, []);

  const finish = async () => {
    const t = tracker.current;
    if (!t || state === "sending") return;
    setState("sending");
    try {
      const track = await t.stop();
      tracker.current = null;
      await onFinish(track);
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "The run could not be logged.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-void">
      <main className="flex min-h-full flex-col justify-center px-4 py-10">
        <SystemWindow title={title} icon="none">
          <p className="text-[0.85em]">-{goal}</p>
          <dl className="my-6 grid grid-cols-3 gap-2 text-center">
            <Stat label="Distance" value={(tick.distanceM / 1000).toFixed(2)} unit="km" />
            <Stat label="Time" value={formatDuration(tick.elapsedSec)} />
            <Stat label="Pace" value={formatPace(tick.paceSecPerKm)} unit="/km" />
          </dl>
          {!isNative() && (
            <p className="mb-4 text-[0.75em] normal-case opacity-80">
              In a browser the screen must stay on, and the run counts as a manual entry (half XP). The app tracks with the
              screen locked.
            </p>
          )}
          {error && (
            <p role="alert" className="mb-4 text-[0.85em] text-penalty normal-case">
              {error}
            </p>
          )}
          <div className="flex justify-center gap-3">
            <SystemButton onClick={onClose}>{state === "error" ? "Close" : "Cancel"}</SystemButton>
            {state !== "error" && (
              <SystemButton primary onClick={finish}>
                {state === "sending" ? "Checking…" : "End"}
              </SystemButton>
            )}
          </div>
        </SystemWindow>
      </main>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div>
      <dt className="text-[0.7em] tracking-widest uppercase opacity-70">{label}</dt>
      <dd className="mt-1 font-mono text-2xl tabular-nums">
        {value}
        {unit && <span className="ml-0.5 text-[0.5em] opacity-70">{unit}</span>}
      </dd>
    </div>
  );
}
