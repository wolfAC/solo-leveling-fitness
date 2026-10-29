// Puts the MediaPipe pose files in web/public/mediapipe/ so they are served
// with the site, cached long, and never fetched from a third-party CDN at
// runtime (docs/PLAN.md → §7b, rep counting). Runs before `dev` and `build`;
// the folder is git-ignored.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const web = new URL("../web/", import.meta.url).pathname;
const out = join(web, "public", "mediapipe");
const wasmSrc = join(web, "node_modules", "@mediapipe", "tasks-vision", "wasm");
// The lite model (~5.5 MB), pinned to version 1.
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

mkdirSync(join(out, "wasm"), { recursive: true });
// The SIMD build plus the fallback for older WebViews.
for (const name of [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
]) {
  copyFileSync(join(wasmSrc, name), join(out, "wasm", name));
}

const model = join(out, "pose_landmarker_lite.task");
if (!existsSync(model)) {
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Could not download the pose model: ${res.status}`);
  writeFileSync(model, Buffer.from(await res.arrayBuffer()));
  console.log("Downloaded the pose model.");
}
