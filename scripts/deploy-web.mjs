// Builds the static site for one Firebase project and uploads it to Vercel
// (docs/PLAN.md → Decision 6). Usage: pnpm deploy:web dev|prod
//
// The site is built here with web/.env.<target> and uploaded as plain files,
// so the Vercel projects need no build step or environment variables. Each
// target gets a staging folder under .vercel-deploy/ that keeps its own
// `vercel link`, so dev and prod never share a project by accident.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const target = process.argv[2];
const PROJECTS = { dev: "sl-arise-dev", prod: "sl-arise-prod" };
if (!(target in PROJECTS)) {
  console.error("Usage: pnpm deploy:web dev|prod");
  process.exit(1);
}

const root = new URL("..", import.meta.url).pathname;
const envFile = join(root, "web", `.env.${target}`);
if (!existsSync(envFile)) {
  console.error(`Missing ${envFile}. It holds the Firebase web config for ${PROJECTS[target]}.`);
  process.exit(1);
}

// Process env wins over web/.env.local, so the emulator settings there are ignored.
const env = { ...process.env };
for (const line of readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2];
}
if (env.NEXT_PUBLIC_USE_EMULATORS === "true") {
  console.error(`${envFile} points at the emulators; refusing to deploy it.`);
  process.exit(1);
}
if (!env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) {
  console.warn("No NEXT_PUBLIC_RECAPTCHA_SITE_KEY: browser calls will be rejected by App Check (the app still works).");
}

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: root, env, ...opts });

run("pnpm", ["--filter", "web", "build"]);

const stage = join(root, ".vercel-deploy", target);
if (existsSync(stage)) {
  for (const name of readdirSync(stage)) if (name !== ".vercel") rmSync(join(stage, name), { recursive: true });
}
cpSync(join(root, "web", "out"), stage, { recursive: true });
writeFileSync(
  join(stage, "vercel.json"),
  JSON.stringify(
    {
      trailingSlash: true,
      headers: [
        {
          source: "/_next/static/(.*)",
          headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
        },
      ],
    },
    null,
    2,
  ),
);

const vercel = (args) => run("pnpm", ["exec", "vercel", ...args, "--cwd", stage]);
if (!existsSync(join(stage, ".vercel", "project.json"))) {
  vercel(["link", "--yes", "--project", PROJECTS[target]]);
}
vercel(["deploy", "--prod", "--yes"]);
