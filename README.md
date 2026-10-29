# Solo Leveling fitness

A Solo Leveling-style fitness RPG: a Next.js static web app wrapped in a Flutter
shell, with Firebase for auth, data and Cloud Functions. See `docs/PLAN.md` for
the design and development phases, and `docs/COSTS.md` for running costs.

## Layout

- `web/` — Next.js app (static export), System-window UI in `src/components/system/`
- `functions/` — Cloud Functions (TypeScript); every game-state write goes through here
- `shell/` — Flutter app (generated from `shell.json` by `../flutter-web-shell/create-shell.sh`) that hosts the web app and adds sign-in, App Check, haptics and notifications over the bridge
- `docs/` — plan and cost notes
- `reference/` — local-only manhwa chapters and UI crops (git-ignored, never shipped)

## Run locally

```sh
pnpm install
cp web/.env.example web/.env.local   # demo- project values work with the emulators
pnpm dev                             # http://localhost:3000
```

- `pnpm build` — build the functions and the static web export
- `pnpm lint` / `pnpm typecheck` / `pnpm test` — lint the web app, typecheck both packages (tests included), run the functions unit tests
- `pnpm sync:catalog` — copy the game catalogs from `functions/src/catalog/` to `web/src/data/` after editing them
- `pnpm test:integration` — game-loop and security-rules tests against the Firestore emulator (needs Java)
- `pnpm emulators` — serve auth, Firestore and functions locally; with `pnpm dev`, use "Dev: sign in" and "Dev: next day" to play through days
- `/system-gallery/` — dev-only page showing every System window in both styles

## Cloud

Firebase projects: `sl-arise-dev` and `sl-arise-prod` (aliases `dev` / `prod` in `.firebaserc`; plain commands stay on the emulator project). The web config for each lives in `web/.env.dev` / `web/.env.prod` (git-ignored).

- `pnpm deploy:web dev|prod` — build the static site for that project and upload it to Vercel
- `pnpm deploy:functions dev|prod` — deploy functions, Firestore rules and Storage rules
- Shell: `cd shell && flutter run --flavor dev -t lib/main_dev.dart`. Debug builds use App Check debug providers; register the debug token printed in the log under App Check → Manage debug tokens.
