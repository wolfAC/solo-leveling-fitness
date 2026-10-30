"use client";

import { useEffect, useRef, useState } from "react";

import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { isNative } from "@/lib/native/bridge";
import { haptic } from "@/lib/native/capabilities";
import { onProximityRep, startProximityCount, stopProximityCount } from "@/lib/native/proximity";
import { formatDuration } from "@/lib/geo/route";
import type { Exercise } from "@/lib/pose/counters";
import { startRepDetector, type RepDetector } from "@/lib/pose/detector";
import { useNow } from "@/lib/useNow";

export type RepMode = "camera" | "proximity";

/**
 * Counts one set of reps on the phone (docs/PLAN.md → §3a). The camera mode
 * runs MediaPipe pose detection locally; no video leaves the device. The
 * proximity mode (push-ups in the app) counts each time the chest covers the
 * phone. Either way only the rep times are sent.
 */
export function RepSession({
  exercise,
  label,
  mode,
  title,
  deadline,
  busy = false,
  onSubmit,
  onClose,
}: {
  exercise: Exercise;
  label: string;
  mode: RepMode;
  /** Window title; defaults to the counting method. */
  title?: string;
  /** Server-time end of a timed challenge, shown as a countdown. */
  deadline?: number;
  busy?: boolean;
  onSubmit: (repTimes: number[], verification: "camera" | "sensor") => void;
  onClose: () => void;
}) {
  const now = useNow(1000);
  const [reps, setReps] = useState<number[]>([]);
  const [cue, setCue] = useState<string | null>(null);
  // The proximity sensor is ready at once; the camera has to load the model.
  const [status, setStatus] = useState<"starting" | "ready" | "error">(mode === "camera" ? "starting" : "ready");
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (mode !== "camera") return;
    let stream: MediaStream | null = null;
    let detector: RepDetector | null = null;
    let frame = 0;
    let stopped = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        const video = videoRef.current;
        if (!video || stopped) return;
        video.srcObject = stream;
        await video.play();
        // Pose detection runs in a worker where the browser allows it.
        detector = await startRepDetector(exercise, (u) => {
          if (stopped) return;
          if (u.rep) {
            haptic("light");
            setReps(u.reps);
            setCue(null);
          } else if (u.form) {
            setCue(u.form);
          }
        });
        if (stopped) return detector.close();
        setStatus("ready");

        const tick = () => {
          if (stopped) return;
          detector?.frame(video, performance.now());
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch (e) {
        if (stopped) return;
        setStatus("error");
        setError(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera access was denied. Allow it in settings, or log the set by hand."
            : "The camera could not start on this device.",
        );
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      detector?.close();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [exercise, mode]);

  useEffect(() => {
    if (mode !== "proximity") return;
    const start = performance.now();
    const times: number[] = [];
    const off = onProximityRep(() => {
      times.push(Math.round(performance.now() - start));
      haptic("light");
      setReps([...times]);
    });
    startProximityCount();
    return () => {
      off();
      stopProximityCount();
    };
  }, [mode]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-void">
      {mode === "camera" && (
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-60"
        />
      )}
      <main className="relative mt-auto px-4 pb-8">
        <SystemWindow title={title ?? (mode === "camera" ? "Form check" : "Proximity count")} icon="none">
          <p className="text-[0.85em]">-{label}</p>
          {deadline !== undefined && (
            <p className={`mt-1 font-mono text-sm ${deadline - now < 30_000 ? "text-penalty" : ""}`} aria-live="off">
              Time left {formatDuration(Math.max(0, (deadline - now) / 1000))}
            </p>
          )}
          <p className="my-4 font-mono text-5xl tabular-nums" aria-live="polite">
            {reps.length}
          </p>
          {status === "starting" && <p className="text-[0.8em] opacity-80">[Preparing the System…]</p>}
          {status === "ready" && !cue && (
            <p className="text-[0.8em] opacity-80">
              {mode === "camera"
                ? "[Set the phone so your whole body is in view.]"
                : "[Lay the phone under your chest. Each touch counts.]"}
            </p>
          )}
          {cue && (
            <p className="text-[0.85em]" role="status">
              [<Hl tone="red">{cue}</Hl>]
            </p>
          )}
          {error && (
            <p role="alert" className="text-[0.85em] text-penalty normal-case">
              {error}
            </p>
          )}
          <div className="mt-6 flex justify-center gap-3">
            <SystemButton onClick={onClose}>Cancel</SystemButton>
            <SystemButton
              primary
              onClick={() => !busy && reps.length > 0 && onSubmit(reps, mode === "camera" ? "camera" : "sensor")}
            >
              {busy ? "Checking…" : `Log ${reps.length}`}
            </SystemButton>
          </div>
        </SystemWindow>
      </main>
    </div>
  );
}

/** Which counters this exercise and device offer. */
export function repModes(exercise: string): RepMode[] {
  if (!["pushups", "squats", "situps"].includes(exercise)) return [];
  return exercise === "pushups" && isNative() ? ["camera", "proximity"] : ["camera"];
}
