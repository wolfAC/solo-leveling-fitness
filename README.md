# Solo Leveling fitness

A Solo Leveling-style fitness RPG: a Next.js static web app wrapped in a Flutter
shell, with Firebase for auth, data and Cloud Functions. See `docs/PLAN.md` for
the design and development phases, and `docs/COSTS.md` for running costs.

## Layout

- `web/` — Next.js app (static export), System-window UI in `src/components/system/`
- `functions/` — Cloud Functions (TypeScript); every game-state write goes through here
- `docs/` — plan and cost notes
- `reference/` — local-only manhwa chapters and UI crops (git-ignored, never shipped)

## Run locally

```sh
pnpm install
cp web/.env.example web/.env.local   # demo- project values work with the emulators
pnpm dev                             # http://localhost:3000
```

- `pnpm build` — build the functions and the static web export
- `pnpm lint` / `pnpm test` — lint the web app, run the functions tests
- `pnpm emulators` — start the Firebase emulators (needs Java)
- `/system-gallery/` — dev-only page showing every System window in both styles
