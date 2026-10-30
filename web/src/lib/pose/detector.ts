"use client";

import { createCounter, type Exercise } from "./counters";
import { poseLandmarker } from "./landmarker";

export type PoseIn =
  | { type: "init"; exercise: Exercise; origin: string; t: number }
  | { type: "frame"; bitmap: ImageBitmap; t: number };
export type PoseOut =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "result"; rep: boolean; form: string | null; reps: number[] };

export interface RepUpdate {
  rep: boolean;
  form: string | null;
  reps: number[];
}

export interface RepDetector {
  /** Where detection runs, for diagnostics. */
  readonly where: "worker" | "main";
  /** Offer the current video frame; skipped while the last one is still being read. */
  frame(video: HTMLVideoElement, now: number): void;
  close(): void;
}

function workerSupported(): boolean {
  return typeof Worker !== "undefined" && typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined";
}

/**
 * Starts camera rep detection for one set. Pose detection and the counter
 * run in a Web Worker when the browser can hand it video frames; otherwise
 * (or if the worker fails to load) they run on the page as before.
 */
export async function startRepDetector(exercise: Exercise, onUpdate: (u: RepUpdate) => void): Promise<RepDetector> {
  if (workerSupported()) {
    try {
      return await startWorker(exercise, onUpdate);
    } catch {
      // Fall through to the page.
    }
  }
  return startMain(exercise, onUpdate);
}

function startWorker(exercise: Exercise, onUpdate: (u: RepUpdate) => void): Promise<RepDetector> {
  const worker = new Worker(new URL("./pose.worker.ts", import.meta.url), { type: "module" });
  let busy = false;
  let closed = false;

  return new Promise((resolve, reject) => {
    const detector: RepDetector = {
      where: "worker",
      frame(video, now) {
        if (busy || closed || video.readyState < 2) return;
        busy = true;
        createImageBitmap(video).then(
          (bitmap) => {
            if (closed) return bitmap.close();
            worker.postMessage({ type: "frame", bitmap, t: now } satisfies PoseIn, [bitmap]);
          },
          () => (busy = false),
        );
      },
      close() {
        closed = true;
        worker.terminate();
      },
    };
    let ready = false;
    worker.onmessage = (e: MessageEvent<PoseOut>) => {
      const msg = e.data;
      if (msg.type === "ready") {
        ready = true;
        resolve(detector);
      } else if (msg.type === "error") {
        busy = false;
        if (!ready) {
          worker.terminate();
          reject(new Error(msg.message));
        }
      } else {
        busy = false;
        onUpdate(msg);
      }
    };
    worker.onerror = (e) => {
      if (ready) return;
      worker.terminate();
      reject(new Error(e.message));
    };
    worker.postMessage({ type: "init", exercise, origin: location.origin, t: performance.now() } satisfies PoseIn);
  });
}

async function startMain(exercise: Exercise, onUpdate: (u: RepUpdate) => void): Promise<RepDetector> {
  const landmarker = await poseLandmarker();
  const counter = createCounter(exercise);
  const start = performance.now();
  let lastVideoTime = -1;
  return {
    where: "main",
    frame(video, now) {
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const pose = landmarker.detectForVideo(video, now).landmarks[0];
      if (!pose) return;
      const u = counter.update(pose, Math.round(now - start));
      onUpdate({ rep: u.rep, form: u.form, reps: [...counter.reps] });
    },
    close() {},
  };
}
