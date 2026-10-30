// Camera rep counting off the main thread (docs/PLAN.md → §3a). The page
// sends video frames as ImageBitmaps; this worker runs MediaPipe pose
// detection and the rep counter, and posts back only the counts. One frame
// is in flight at a time, so a slow phone skips frames instead of queueing.

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

import { createCounter, type RepCounter } from "./counters";
import type { PoseIn, PoseOut } from "./detector";

let landmarker: PoseLandmarker | null = null;
let counter: RepCounter | null = null;
let start = 0;

const post = (msg: PoseOut) => (self as unknown as Worker).postMessage(msg);

async function load(origin: string): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(`${origin}/mediapipe/wasm`);
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: `${origin}/mediapipe/pose_landmarker_lite.task`, delegate },
    runningMode: "VIDEO" as const,
    numPoses: 1,
  });
  // The GPU delegate needs WebGL on an OffscreenCanvas; older WebViews only have the CPU.
  try {
    return await PoseLandmarker.createFromOptions(vision, options("GPU"));
  } catch {
    return PoseLandmarker.createFromOptions(vision, options("CPU"));
  }
}

self.onmessage = async (e: MessageEvent<PoseIn>) => {
  const msg = e.data;
  if (msg.type === "init") {
    try {
      landmarker ??= await load(msg.origin);
      counter = createCounter(msg.exercise);
      start = msg.t;
      post({ type: "ready" });
    } catch (err) {
      post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  if (msg.type === "frame") {
    const { bitmap, t } = msg;
    try {
      if (!landmarker || !counter) return;
      const pose = landmarker.detectForVideo(bitmap, t).landmarks[0];
      const u = pose ? counter.update(pose, Math.round(t - start)) : { rep: false, form: null };
      post({ type: "result", rep: u.rep, form: u.form, reps: [...counter.reps] });
    } catch (err) {
      post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      bitmap.close();
    }
  }
};
