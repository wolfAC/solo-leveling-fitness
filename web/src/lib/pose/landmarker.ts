"use client";

import type { PoseLandmarker } from "@mediapipe/tasks-vision";

let loading: Promise<PoseLandmarker> | null = null;

/**
 * The MediaPipe pose model, loaded once on first use from this site's own
 * /mediapipe/ folder (scripts/pose-assets.mjs). The library is imported
 * dynamically so it stays out of every other page's bundle.
 */
export function poseLandmarker(): Promise<PoseLandmarker> {
  loading ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
    const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: "/mediapipe/pose_landmarker_lite.task", delegate: "GPU" },
      runningMode: "VIDEO",
      numPoses: 1,
    });
  })();
  loading.catch(() => {
    loading = null; // Let the next attempt retry.
  });
  return loading;
}
