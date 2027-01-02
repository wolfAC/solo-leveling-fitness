// Builds the static site that the Tauri shell bundles (frontendDist: ../web/out).
// Usage: SL_ENV=dev|emulator node scripts/build-tauri.mjs   (default: dev)
// `emulator` reads web/.env.emulator and is the only target allowed to use the
// emulators (a phone reaches them through `adb reverse`, see docs/TAURI.md).
//
// Runs as Tauri's beforeBuildCommand, so it takes no arguments. It reads
// web/.env.<target> the same way scripts/deploy-web.mjs does, and refuses to
// build when the app would boot into a broken Firebase config or the emulators:
// a bundled app cannot be fixed by redeploying a website.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const target = process.env.SL_ENV ?? "dev";
if (target !== "dev" && target !== "emulator") {
  console.error(`SL_ENV must be dev or emulator, got "${target}".`);
  process.exit(1);
}

const root = new URL("..", import.meta.url).pathname;
const envFile = join(root, "web", `.env.${target}`);

// In CI the file is written from a secret; locally it is the one deploy:web uses.
if (!existsSync(envFile)) {
  console.error(`Missing ${envFile}. It holds the Firebase web config for the ${target} project.`);
  process.exit(1);
}

// Process env wins over web/.env.local, so the emulator settings there are ignored.
const env = { ...process.env };
for (const line of readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

if (target !== "emulator" && env.NEXT_PUBLIC_USE_EMULATORS === "true") {
  console.error(`${envFile} points at the emulators; refusing to bundle it.`);
  process.exit(1);
}

const REQUIRED = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
];
const missing = REQUIRED.filter((k) => !env[k]);
if (missing.length > 0) {
  console.error(`${envFile} is missing ${missing.join(", ")}. The app would not sign in.`);
  process.exit(1);
}

if (!env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID) {
  console.warn(
    `${envFile} has no NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID: Google sign-in will say it is not configured. ` +
      "It is the OAuth web client ID from Firebase Authentication -> Sign-in method -> Google.",
  );
}

console.log(`Bundling web/out for the ${target} project (${env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}).`);
execFileSync("pnpm", ["--filter", "web", "build"], { stdio: "inherit", cwd: root, env });
