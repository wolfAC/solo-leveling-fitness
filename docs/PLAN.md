# Solo Leveling fitness app: Flutter web shell + Firebase

## Context
A new project: a Solo Leveling-themed fitness RPG. It should be more immersive than the existing apps (Arise, Solo Hunter, SoloX, SoloDeath), which are mostly workout logs with a theme on top. The user picked:
- **Stack:** the existing Flutter web shell for the native wrapper (not React Native), with Firebase
- **Lore:** direct Solo Leveling names. This carries a takedown risk if the app is published on the stores; the user accepted it.
- **MVP:** core loop, shadow army with idle raids, Penalty Zone, avatar evolution, and global hunter rankings like the anime's
- **Onboarding:** an "Awakening" flow. It calculates BMI and sets a starting plan. The program starts with 1 km walking and moves on to jogging and then running, and difficulty rises as the hunter levels up.

## Decisions (2026-10-28)
1. **Sign-in: Google OAuth only.** No SMS, no email/password and no Apple sign-in.
   - **Google blocks its sign-in page inside embedded WebViews** (`disallowed_useragent`), so in the app the **shell signs in natively** with the `google_sign_in` package and passes the ID token over the bridge. The web app then calls `signInWithCredential(GoogleAuthProvider.credential(idToken))`.
   - In a normal browser, the web app uses `signInWithPopup`.
   - New bridge events: `AUTH_GOOGLE_REQUEST` → `AUTH_GOOGLE_RESULT {idToken}` / `AUTH_SIGN_OUT`.
   - **Update (phase 9):** Sign in with Apple is built but off (`NEXT_PUBLIC_APPLE_SIGNIN`), ready for App Store guideline 4.8. It uses `AUTH_APPLE_REQUEST {nonce}` → `AUTH_APPLE_RESULT {idToken}` in the iOS shell and the popup in browsers.
2. **iOS is a paid app; Android is free.** The Apple Developer fee ($99/yr) is covered by iOS buyers.
   - Suggested price: **$1.99**. Apple's Small Business Program takes 15%, leaving about $1.69 per sale, so about **59 iOS sales a year cover the fee**.
   - It is a one-off purchase with no subscription and no in-app purchases. The loot boxes stay free.
   - **Risk:** App Store guideline 4.8 can require an extra privacy-focused sign-in option when Google sign-in is used. If review rejects the app for this, add Sign in with Apple. It costs nothing beyond the developer account already paid for.
3. **Rep counting runs only on the phone** (MediaPipe, §3a). There is no server-side AI.
4. **Route maps are drawn as a styled SVG "dungeon map"** from the encoded GPS track. No map tiles and no Google Maps.
5. **Leaderboard:** every view reads **one saved top-100 document**, rewritten every 10 minutes by `refreshLeaderboard`.
6. **Hosting on Vercel; abuse limits from App Check and function caps** (changed 2026-10-29: Vercel replaces Cloudflare, no custom domain yet).
   - **The static export (`web/out`) is uploaded to Vercel** as two projects, `sl-arise-dev` and `sl-arise-prod`, served at `*.vercel.app` until a domain is bought. Vercel only serves files; every game call still goes straight to Cloud Functions.
   - The site is built locally with the matching `web/.env.dev` / `web/.env.prod` and uploaded as-is (`pnpm deploy:web dev|prod`), so Vercel needs no environment variables or build step.
   - **Vercel's Hobby plan is for non-commercial use only.** It is fine while the app is in development; before launch (sponsored gear, paid iOS app) move to Pro ($20/month) or to Cloudflare Pages, which stays free.
   - **There is no API proxy.** Without the Cloudflare Worker, floods are held back inside Firebase instead:
     - **App Check** on every callable (`enforceAppCheck: true`; off in the emulator only). A request without a valid token is rejected before the function body runs.
       - **In the app,** the shell gets App Check tokens natively (`firebase_app_check`: Play Integrity / App Attest) and gives them to the web app through a **custom App Check provider** in the bridge: `APP_CHECK_TOKEN_REQUEST` → `APP_CHECK_TOKEN_RESULT {token, expireTimeMillis}`.
       - **In a browser,** the provider is reCAPTCHA v3.
     - **`maxInstances` on every function** (10 for callables), so even a flood that gets through has a hard ceiling on cost.
     - **A per-uid rate limit** in each function instance (30 calls a minute, `submit*` calls 10 a minute). It costs nothing because it keeps no database state; together with the instance cap it bounds what one account can do.
   - **Budget alerts** at $10, $50 and $200.
7. **Firebase now appears in the shell, in a minimal form:** `firebase_core`, `firebase_app_check` and `google_sign_in` only. All game data still goes through the web app.

**What the shell already provides.** The template at `Projects/flutter-web-shell/` is a generator (`create-shell.sh --config x.json --out dir`). It wraps a remote **HTTPS** site in a locked-down `flutter_inappwebview` and offers dev, UAT and prod flavors. It also has a secure messaging channel to the web page in `template/lib/core/bridge/bridge_service.dart`, with a handshake, a session token, acknowledgements and retries.

**What it lacks.** It has no Firebase code and no web-side code. It also has **no native capabilities**: `BridgeService.inboundEvents` has no listener, so nothing acts on messages from the web page. This project has to add the capabilities it needs to the shell.

## Architecture
```
Projects/solo-leveling-fitness/        (single git repo, branch main)
  web/     Next.js 16 (App Router, static export to out/), React 19, Tailwind 4, TanStack Query v5, Firebase Web SDK
  functions/   Cloud Functions v2 (ESM): all game-state writes, checked with jsonschema
  shell/   Flutter app created by flutter-web-shell/create-shell.sh
  firebase.json, firestore.rules, .firebaserc (dev and prod projects)
```
- **Web app:** the whole game UI, written in Next.js as client components. It uses `output: "export"`, the same setup as `cravio-app/next.config.*`.
  - All game logic runs in Cloud Functions, so a Next server isn't needed. A static export also uploads simply to **Vercel** (dev and prod projects at `*.vercel.app` for now); the shell's `webUrl` must be HTTPS.
  - Because of the static export, pages need fixed routes (`/`, `/awakening`, `/quests`, `/army`, `/penalty`, `/hunter`, `/rankings`, `/inventory`, `/gear`, `/castle`, `/nearby`, `/party`). Documents are loaded on the client with TanStack Query, not through dynamic route segments.
- **Shell:** adds only what the web app can't do itself: native Google sign-in, App Check tokens, haptics (the iOS WebView ignores `navigator.vibrate`), step data from HealthKit / Health Connect, local notifications, and app lifecycle events.
- **Cheating:** the server is the only source of XP, gold, ranks and raid timers. Clients send actions, and Cloud Functions validate them and use the server clock. Firestore rules stop clients writing those fields directly.

## Development phases
The app is built one phase at a time. **Each phase ends with something that runs and is tested**, and the next phase doesn't start until its exit checks pass.
- The numbered sections under "Steps" below are the detailed design. Each phase lists the sections it builds.
- Phases 1–2 run entirely in the browser against the Firebase emulators. Native work starts in phase 3, once the game loop is proven.
- A phase is finished when:
  - its tests from §8 pass
  - `pnpm build`, `pnpm lint` and `pnpm test` pass from the project root
  - the phase's exit checks below are done by hand
  - the user has reviewed it (and asked for a commit, if they want one)

| Phase | Name | Status |
|---|---|---|
| 0 | Foundation | **Done** (Firebase projects `sl-arise-dev` / `sl-arise-prod` created 2026-10-29) |
| 1 | Awakening and the daily loop | **Done** (2026-10-29) |
| 2 | Penalty Zone and Status Check | **Done** (2026-10-29) |
| 3 | Native shell and the cloud | **Built** (2026-10-29); deploy and on-phone checks wait on the Blaze plan |
| 4 | Verified activity | **Built** (2026-10-29); on-phone checks wait on phase 3's deploy |
| 5 | Training depth | **Done** (2026-10-29) |
| 6 | Shadows and rewards | **Done** (2026-10-29) |
| 7 | Hunter rankings | **Done** (2026-10-29) |
| 8 | Nearby hunters and parties | **Built** (2026-10-29); the two-phone party run waits on the phase 3 deploy |
| 9 | Launch | **Built** (2026-10-29); store submissions and the prod deploy wait on the user's accounts (docs/LAUNCH.md) |
| 10 | 3D avatar and monthly body check | **Built** (2026-10-30); a VRoid/VRM model and the low-end Android check are still to do |
| 11 | Emotes, outfits, store and titles | **Built** (2026-10-30) |
| 12 | Settings | **Built** (2026-10-30) |

### Phase 0: Foundation (done)
- **Built:**
  - The repo and pnpm workspace (`web`, `functions`) with one lockfile and the build-script approvals.
  - The Next.js static-export app with Firebase (started only in the browser) and TanStack Query.
  - The functions package (TypeScript, mocha), `firebase.json` with the emulators, and rules that deny every client write.
  - The local `.env.local` pointing at the emulators.
  - The chapter survey: 43 crops and `reference/ui-index.md`.
  - The System-window components in both styles (awakened for E–C, monarch for B+), with `eraForRank()` and the `/system-gallery` dev page.
- **Done later (2026-10-29):** the Firebase projects `sl-arise-dev` and `sl-arise-prod`, with Firestore in asia-south1. No custom domain yet; the site is on `*.vercel.app` (Decision 6).

### Phase 1: Awakening and the daily loop (done)
**Goal:** a new player signs in, onboards, and plays their first week of daily quests.
- **Builds:**
  - Google sign-in through the browser popup.
  - The `/awakening` onboarding (§4, §7): body details, safety check, BMI, optional baseline test and owned equipment.
  - `progression.ts`: phases, starting point, strength reps, Awakening Week, adaptive difficulty, and the rule that trained days limit difficulty.
  - The daily quest window and logging. Every entry is marked `manual` for now; verification comes in phase 4.
  - XP and levels (`xpToNext`), stat allocation, ranks, and the window style switching by rank.
  - Functions: `onHunterCreate`, `completeAwakening`, `submitQuestProgress`, `allocateStats`, and `dailyReset` (indexed `nextResetAt`).
  - Firestore data from §5 for `hunters`, `profile`, `dailyQuests` and `state/loads`, with rules tests.
- **Exit checks:**
  - All the `progression.ts` tests pass.
  - In the emulators, play 8 days in the browser with a time-shifted reset: 60% targets and ×3 XP in Awakening Week, then full targets from day 8.
- **Result:**
  - All exit checks passed.
  - **Tests:** 22 unit tests, plus 14 tests against the Firestore emulator (10 game-loop, 4 security-rules).
  - **Browser playthrough on a phone-sized screen:** sign-in, Awakening and 7 days cleared reach Lv 6. Day 8 has full targets and the steeper XP curve, and spending a stat point works.
- **Changes from the design above:**
  - **No `onHunterCreate`:** `completeAwakening` creates the hunter document. A signed-in user with no document is sent to `/awakening`. This is one function fewer and no empty profiles.
  - **Reps grow with trained days:** +10% every 6 trained days, not every 3 levels. This keeps difficulty tied to training, as Awakening Week requires.
  - **`nextLevelXp` is stored on the hunter document**, so the client never duplicates the XP curve.
  - **`state/loads` is not created yet.** Loads only matter once there's equipment (phase 5).
  - **Emulator-only tools:** `devAdvanceDay` (moves the server clock forward a day and runs the reset) and a "Dev: sign in" button. They're refused outside the emulator.
  - **Pages:** `/` (sign-in notice or dashboard), `/awakening`, `/status`. Pages for later phases are added as their phases arrive.
  - **Commands:** `pnpm test:integration` runs the emulator tests, and `pnpm emulators` serves the full stack locally.

### Phase 2: Penalty Zone and Status Check (done)
**Goal:** missing a day has consequences, and the plan reacts to how the body feels.
- **Builds:**
  - The Penalty Zone takeover (§7) with the glitch effect and sound, and `completePenalty`. It is soft: no full wipe.
  - The Status Check sheet (§4b), `feedbackRules.ts` and `submitFeedback`, so tomorrow's quest changes based on today's answers.
  - The safety stops: red-flag answers, or the same pain on 3 days, stop the next quest and suspend the Penalty Zone.
  - The gear catalogue as static JSON, with the `/gear` screen and impression and click logging. Sponsor fields stay empty.
- **Exit checks:**
  - The `feedbackRules.ts` tests pass.
  - Missing a day opens the Penalty Zone, and clearing it restores the app.
  - A chest-pain answer stops the next quest and shows no gear.
- **Result:**
  - All exit checks passed.
  - **Tests:** 38 unit tests (including every `feedbackRules.ts` rule and a catalogue-drift check), plus 22 tests against the Firestore emulator, 8 of them new for the penalty and Status Check flows.
  - **Browser playthrough on a phone-sized screen, no errors:**
    - The Status Check turns moderate shin pain and mild wrist pain into a walk −30% and knuckle push-ups the next day.
    - The first missed day in Awakening Week is forgiven, and the second opens the Penalty Zone.
    - Entering starts a 4-hour countdown, and clearing it restores the app.
    - Chest pain leads to a rest day with no gear shown.
- **Changes from the design above:**
  - **The 4-hour clock starts when the hunter enters the zone, not at midnight**, so a penalty can't expire while they sleep. Until then it is "pending".
    - A pending or active penalty blocks XP and stat points, and the dashboard renders only the Penalty Zone.
    - `completePenalty` became `enterPenaltyZone` plus `submitPenaltyProgress`.
    - The hourly `dailyReset` also fails expired penalties (`expirePenalties`, indexed on `penaltyEndsAt`).
  - **Penalty rules:**
    - The survival task is escape squats (2× squat base, between 20 and 50), or a 0.5 km walk for low-impact hunters.
    - Failing costs 25% of the current level's XP, never a level, and resets the streak.
    - One penalty at a time; further misses don't stack.
    - The first miss in Awakening Week is forgiven.
  - **Status Check chips are limited to areas trained that day plus General**, and it runs once per completed quest. Skipping (no chips) keeps the plan unchanged. Adjustments and safety stops apply to the next day only.
  - **Severity:** any "sharp" chip is a red flag, alongside chest pain and dizziness. Repeated-pain alerts count only chips marked as pain, not soreness.
  - **Gear matching:** a BMI-band trigger (e.g. the Tank shoe for obese hunters) needs at least one cardio chip, so it isn't shown every day. At most 3 cards per check.
  - **Catalogues:** feedback chips, recovery tips and gear live in `functions/src/catalog/*.json`. `pnpm sync:catalog` copies them to `web/src/data/`, and a test fails if they drift.
  - **Click counts:** `gearStats/{gearId}` keeps a running click total next to the raw `gearClicks` log.
  - **Sound and haptics:** the drone is Web Audio, so no sound files ship. It starts on the "Enter" tap and can be muted. Haptics use `navigator.vibrate` until the shell adds native ones in phase 3.
  - **Emulator-only:** "Dev: next day" also stores the dev clock offset so countdowns stay right.

### Phase 3: Native shell and the cloud
**Goal:** the same game runs on a real phone, served from Vercel and protected by App Check.
- **Needs:** the Firebase projects (done), the Blaze plan on both (Storage and Functions), Google sign-in switched on, a Vercel login, and a reCAPTCHA v3 key for the browser.
- **Builds:**
  - Generate `shell/` with `create-shell.sh`.
  - The bridge (§2, §3):
    - native Google sign-in through `AUTH_GOOGLE_*`
    - the App Check token provider
    - haptics, local notifications and lifecycle events
  - Vercel deploy of the static site, `enforceAppCheck`, `maxInstances` and the per-uid rate limit on every callable, and budget alerts.
  - Deploy the dev functions and rules.
- **Exit checks:**
  - On a phone: sign in, finish a quest, feel the haptics, and get the scheduled Penalty notification.
  - A call without App Check is rejected.
- **Progress (2026-10-29):**
  - **Done, tested locally:**
    - Functions: every callable goes through `signedInCall` (`functions/src/lib/callable.ts`): App Check enforced outside the emulator, `maxInstances: 10`, and a per-uid limit of 30 calls a minute (10 for `submit*`). The hourly reset has `maxInstances: 1`.
    - Web: the bridge client (`web/src/lib/native/`) with the handshake, request/reply by `requestId`, native Google sign-in, the App Check custom provider (reCAPTCHA v3 in browsers), shell haptics, and notifications: a quest warning 3 hours before the reset and a penalty warning 30 minutes before it ends.
    - Vercel: `pnpm deploy:web dev|prod` builds with `web/.env.<target>` and uploads `web/out`.
    - Shell (`shell/`, from `shell.json`, applicationId `dev.wolf.solo_leveling_fitness.app`): Firebase options per flavor, App Check (debug providers in debug builds; Play Integrity / App Attest in release), `NativeCapabilityHandler`, the lifecycle handler wired in, and the `SoloLevelingShell` user-agent marker. Notifications are inexact, so no exact-alarm permission is needed. The dev APK builds, and 82 Flutter tests pass.
    - Firebase: Android and iOS apps registered in both projects; the debug SHA-1 is on the dev Android app.
  - **Waiting on the user:** the Blaze plan (Storage and Functions), Google sign-in enabled (this creates the OAuth client IDs that go into `shell/lib/core/config/firebase_values.dart`), a Vercel login, and a reCAPTCHA v3 key registered in App Check.
  - **Still to build after that:** the iOS setup (reversed client ID URL scheme, App Attest entitlement; needs the Apple developer account), deploying the dev functions and rules, the first Vercel deploy, and the on-phone exit checks.

### Phase 4: Verified activity
**Goal:** reps and distance are proven, not typed in.
- **Builds:**
  - GPS run tracking in the shell and `submitCardio` checks.
  - Reading activity from HealthKit / Health Connect.
  - Camera rep counting with MediaPipe, served with the site.
  - The proximity push-up fallback.
  - The cardio session and route "dungeon map" (SVG).
  - Rank-up trials through `submitTrial`.
  - XP rules for verified vs `manual` entries.
- **Exit checks:**
  - The GPS fixture and pose-replay tests pass (§8).
  - A real 1 km walk with the screen locked, and 20 camera-counted push-ups.
- **Progress (2026-10-29):**
  - **Server:** `program/gps.ts` measures every track itself. It drops fixes worse than 30 m and treats steps under 5 m as standing still. It rejects stretches over 20 km/h (vehicle), 200 m jumps (teleport), mocked fixes and fewer than 400 steps per km. It classes pace as walk (> 11 min/km), brisk walk, jog (≤ 8:30) or run (≤ 6:00). `program/reps.ts` drops reps under 0.6 s apart and rejects timing that is too regular. `program/trials.ts` holds the trial table and gates (level band and 10 trained days, one attempt a day). Callables: `submitCardio`, `submitTrial`, and `submitQuestProgress` with `verification` + `repTimes`. A task counts as verified once verified reports cover its target, and the quest bonus is full only when every task is verified.
  - **Design change:** the route is stored as a simplified encoded polyline (≤ 300 points, a few KB) on the day's quest task, not in Cloud Storage. It costs no extra write, and it doesn't need Blaze.
  - **Web:** MediaPipe pose counting (`lib/pose/`) with form cues; the push-up body line is judged shoulder–hip–knee so knee push-ups count. The proximity counter runs in the app. GPS sessions use the shell's background tracking in the app, or screen-on browser GPS, which counts as manual. Also the SVG dungeon map and the Rank-up Trial window. The pose model and wasm are served from `/mediapipe/`, copied or downloaded by `scripts/pose-assets.mjs`.
  - **Shell:** `ActivityHandler`: geolocator with a foreground service (Android) or background location (iOS), Health Connect / HealthKit steps, and proximity reps. The WebView grants the camera to the app's own origin only.
  - **Tests:** GPS checks with generated tracks (walk, drive, teleport, mocked, no steps, stops), rep timing, trials, pose replays for all three exercises, and emulator tests for the callables. A browser playthrough covers the camera counter on a fake camera and a simulated GPS jog. Recorded tracks and pose clips from real phones should be added to the fixtures.
  - **Waiting:** the on-phone checks (a 1 km walk with the screen locked, 20 camera push-ups), which need phase 3's deploy. The iOS HealthKit capability and App Attest need the Apple developer account.

### Phase 5: Training depth
**Goal:** the home-gym progression that keeps training going for months.
- **Builds:**
  - Equipment unlocks with the inventory screen and the "Item acquired" notice.
  - Choosing exercises from what is both unlocked and owned, with bodyweight alternatives.
  - The strength logger, with load overload and deload rules and the sanity limits.
  - Weigh-ins (`logWeighIn`) and the BMI history.
  - The avatar: 5 stages plus the aura.
- **Exit checks:** the equipment and load tests pass, and a simulated 30 days at Lv 12 swaps the dumbbell exercises in correctly.
- **Result (2026-10-29):**
  - **Catalogs:** `functions/src/catalog/equipment.json` (11 items, unlock level, rarity) and `exercises.json` (32 exercises, each with its equipment, body area, reps or seconds, a bodyweight alternative, and for loaded ones the start, step and maximum as shares of body weight). Both are copied to the web app by `pnpm sync:catalog`.
  - **Quests:** the four core tasks stay as in the manhwa. Each day adds equipment exercises (`program/training.ts → trainingTasks`). One comes from the newest unlocked equipment, so a new item shows up straight away. After Awakening Week a second comes from a different body area. Sets are 3, or 2 in Awakening Week. Low-impact hunters never get jump rope or swings. An item that is unlocked but not owned gives its bodyweight alternative, as does any combined exercise missing one of its items.
  - **Loads:** sets are logged with the weight. Weights over the level-scaled body-weight limit are refused, and a jump of more than two steps over the target is marked suspicious; three marks set `flagged`. Two sessions at target add a step, and two unfinished ones (counted at the daily reset) take one off.
  - **Design change:** loads and the unlocked inventory are maps on the hunter document rather than a `state/loads` document and an `inventory` subcollection. The transaction already reads the hunter, so they cost nothing extra.
  - **Weigh-ins:** `logWeighIn` saves `weighIns/{date}` and updates the profile. Changes over 15 kg are refused as typos, and awakening records the first point. The app prompts after 14 days.
  - **Screens:** set logger with a weight field, "Item acquired" notices on level-up, `/inventory` (rarity tiles, silhouettes with unlock level, owned toggle, exercises and current loads), and `/hunter` (avatar, phase ladder, trial progress, weigh-in and weight history with a table view). The avatar has 5 stages by rank, and its aura grows with total stats.
  - **Status Check:** chips now follow each task's body area, plus "weights" after loaded work and "grip" after the pull-up bar.
  - **Checks:** unit tests cover unlocks, the 30-day Lv 12 dumbbell rotation, stand-ins, combined equipment, low impact, loads and limits. Emulator tests replay 30 days at Lv 12 with overloads, the switch from stand-ins to owned dumbbells, deload, weight limits and flagging, the unlock notice and weigh-ins. The browser playthrough covered an equipment set, the Lv 12 dumbbell unlock, the inventory toggle, a 5 kg set the next day and a weigh-in, with no errors.

### Phase 6: Shadows and rewards
**Goal:** the manhwa's reward systems.
- **Builds:**
  - Milestone bosses, `arise` and the shadow army.
  - Idle raids (`startRaid` / `claimRaid`).
  - Overachievement detection, Random and Blessed boxes (`openBox`, with the guarantee on the 5th), and the Elixir.
  - Hidden quests and Emergency quests.
  - The Demon Castle floors.
- **Exit checks:**
  - The loot and hidden-quest tests pass (§8).
  - A raid can't be claimed early by changing the device clock.
- **Result (2026-10-29):**
  - **Overachievement (§4c):** the box is awarded inside `applyProgress` once every core task is at 2× and all of it is verified; equipment exercises only need finishing. A completed quest now stays open for logging up to 2×, so the bonus can be chased after the quest clears. The safety limits apply: not in Awakening Week, not in low-impact mode, not within 48 hours of a reported pain, and at most 2 in 7 days. **Design change:** Status Checks store pain chips without severity, so *any* pain in the last 48 hours blocks the bonus, not only moderate or sharp pain.
  - **Boxes:** 10% Blessed, guaranteed on the 5th; the tables are only in `program/loot.ts` and rolls use `crypto.randomInt`. Random: gold, plus essence (60%) or a stat point (40%). Blessed: more gold, plus a castle key (40%), an Elixir ingredient (45%) or a cosmetic (15%). Three ingredients craft an Elixir, which either protects the streak through one miss or lifts (or wards off) a Penalty Zone; the Penalty Zone offers it directly.
  - **Timed challenges:** boss fights, Demon Castle floors and Emergency quests share one mechanism (`hunters/challenge.ts`): a camera- or sensor-verified set with a server deadline. Starting a new challenge abandons any unfinished one.
  - **Bosses and Arise:** seven milestone bosses from the manhwa (Kasaka at a 7-day streak, Igris at D, Iron at C, Tank at a 30-day streak, Tusk at B, Beru at A, Kaisel at S). Beating one gives three Arise attempts, with odds of 50% + Int/200 up to 90%; after three failures the shadow is lost. Shadows upgrade with essence up to Lv 10.
  - **Demon Castle:** 100 floors; the first entry uses a key, and every tenth floor's boss becomes a shadow.
  - **Raids:** six gates (E–S, 1–24 h), a power gate, at most 3 at once. Start and end times are server-set, and claiming before `endsAt` is refused.
  - **Emergency quests — design change:** there is no 30-minute scheduler. The daily reset plans one on half of days (10:00–20:00 local, 15 minutes long), and the phone schedules a local notification. This costs nothing per hunter.
  - **Hidden quests:** 15 conditions in `functions/src/secret/hiddenQuests.json`, which the catalog sync never copies; the web app only gets the count (`catalog/quests.json`, checked by a test). The checks run on quest progress, penalty clears, Status Checks, trials, challenges and Arise, and each gives a title and a box.
  - **Data:** wallet, items, boxes, titles, counters, bosses, castle, the active challenge and the Emergency quest are fields on the hunter document; only shadows and raids are subcollections.
  - **Screens:** `/army` (bosses, Arise sequence, shadows, raids), `/castle` (floor tower), `/quests` (Emergency, hidden quests as ???, titles), an Items window in the inventory, the bonus-objective logger and reward notices on the dashboard.
  - **Checks:** loot odds over 10,000 rolls, the 5th-box guarantee, the Overachievement limits, each hidden quest once, and secrecy (unit tests). The emulator suite covers boxes, Elixirs, the early-claim refusal, bosses and Arise, castle keys and floor-10 shadows, Emergency windows and hidden quests. The browser playthrough had no errors.

### Phase 7: Hunter rankings
**Goal:** the global, country and weekly boards.
- **Builds:**
  - `syncRanking` (power), `refreshLeaderboard` (one document per board), `getMyRank`, and `weeklyRankingClose` with titles.
  - The anti-cheat flags, and the `/rankings` screen.
- **Exit checks:**
  - The ranking tests pass.
  - A `flagged` hunter and `manual` XP never appear on the boards.
  - A board view costs 1 read.
- **Result (2026-10-29):**
  - **Power counts only verified effort:** `power = floor(rankedXp / 10) + shadow army power`. Ranked XP comes only from camera-, sensor- or GPS-verified tasks, challenges and the fully verified quest bonus, at base rates (no Awakening ×3), capped at 600 a day. Stats and level are shown but don't rank, because stat points also come from manual XP.
  - **Design change, no `syncRanking` trigger:** a trigger on every hunter write would add a function call per write. Instead the public `rankings/{uid}` copy is written in the same transactions that change it (quest progress, challenges, Arise, shadow upgrades, country, awakening).
  - **Boards:** `refreshLeaderboards` (every 10 minutes) saves `leaderboard/global`, `leaderboard/weekly` and `leaderboard/country_{cc}` as one document each, with ↑/↓ against last week's frozen positions. The `/rankings` page reads exactly one document per tab. Country boards come from the codes in `meta/countries`; each costs up to 100 reads per refresh (about 14k reads, under 1¢, a day per country).
  - **`getMyRank`:** `count()` queries against the public copy, cached for an hour on the hunter document; it also returns the previous position for the "Your ranking has risen" popup.
  - **`weeklyRankingClose`** (Monday 00:00 UTC): freezes positions in `rankingSnapshots/{week}`, gives "National Level Hunter" to the weekly top 10 (with XP that week) and "Top Hunter of {CC}" to each country's #1. Weekly XP is kept per ISO week, so it restarts by itself.
  - **Anti-cheat:** `flagged` hunters (from suspicious loads) are written with `flagged: true` and every board and count query filters them out; their position shows as "Under review". The daily cap bounds what any one day can add.
  - **Country:** taken from the device locale at awakening (optional), and changeable on the Hunter page (`setCountry`).
  - **Indexes:** `firestore.indexes.json` has (flagged, power), (flagged, country, power) and (flagged, weekId, weeklyXp).
  - **Screens:** `/rankings` with Global, country and This week tabs; a podium for the top 3 (rank colours, purple glow for National Level); rows with ▲/▼/NEW; your position pinned at the bottom; tap for a public profile. An emulator-only "Dev: refresh boards" stands in for the schedule.
  - **Checks:** unit tests (ISO weeks across the year boundary, the daily cap, power, movement). Emulator tests: manual work never ranks, the cap, boards saved best-first without flagged hunters, country moves, count positions with the 1-hour cache and the risen position, the weekly close with titles and ↑/↓. Rules tests: clients read only `leaderboard/*`, never `rankings` or snapshots, and can't write either. The browser playthrough had no errors.

### Phase 8: Nearby hunters and parties
**Goal:** find hunters nearby and train together, safely.
- **Builds:**
  - Opt-in presence for adults only, using 5 km grid squares and distance bands.
  - `getNearbyHunters`, block and report, and preset messages.
  - Parties, party runs (GPS overlap check) and party goals.
- **Exit checks:**
  - The nearby tests pass.
  - No exact coordinates are ever stored.
  - Two phones complete a party run together.
- **Progress (2026-10-29):**
  - **Presence:** `setNearby` is opt-in and refused under 18; turning it off deletes presence. `updatePresence` turns one fix into a geohash-5 cell and drops the fix. `presence/{uid}` holds only the cell, the card fields, the block list and `lastSeen` / `expiresAt` (30 minutes). Clients can't read it.
  - **Design change, distance bands:** with only ~5 km cells stored, "< 2 km" can't be told honestly. Bands are "< 5 km", "< 10 km" and "< 15 km", from the distance between cell centres, and the search covers the cell and its 8 neighbours (one `in` query).
  - **Safety:** blocks work both ways (the list is copied into presence). A report files `reports/{id}` and blocks. Messages are preset phrases only, at most 10 a day and one an hour to the same hunter, and only to someone currently nearby.
  - **Parties:** invites go to nearby hunters only; a party holds up to 4 including pending invites, and the lead passes on when the leader leaves. Members can read `parties/{id}` (rules); invites and messages arrive in `hunters/{uid}/inbox`.
  - **Party goals:** the leader sets a 48-hour target (100–2,000 push-ups, squats or sit-ups). Reps that daily quests actually store count toward it, inside the same `applyProgress` transaction. Completing it gives every member a Random Box.
  - **Party runs:** `submitPartyRun` logs the run like any cardio, then compares it with the other members' runs that day: start within 10 minutes, ≥ 70% shared time, median gap < 50 m (`program/party.ts`). Each pair is paid +50% of the cardio task's XP, once, and the earlier runner gets it too. The bonus is not ranked XP. Browser runs don't qualify.
  - **Design change, party-run tracks:** the overlap check needs real points, so each member's run (thinned to ≤ 300 points) is kept in `partyRuns/{party}_{date}` for 24 hours. No client can read it, and `expiresAt` drives a TTL. Presence never holds coordinates.
  - **Hidden quests:** "Party Hunter" (5 party runs) and "Learning from the Best" (a party run with a higher rank); the public count is now 17.
  - **Shell:** `LOCATION_ONCE` → `LOCATION_RESULT` (low accuracy is enough).
  - **Screens:** `/nearby` (opt-in explainer, filters, cards with band, preset messages, invite, block, report, inbox with invite answers) and `/party` (members, goal progress per member, goal setting, party run).
  - **At deploy:** the TTL policies on `presence.expiresAt` and `partyRuns.expiresAt` are declared in `firestore.indexes.json` (phase 9) and deploy with the rules.
  - **Checks:** unit tests (geohash against the reference, cells, bands, overlap: side by side, late start, different route, short tag-along). Emulator tests: adults only, opt-out deletes, presence has no coordinates (checked field by field), bands, far, stale and blocked hunters hidden both ways, message limits, report and block, party size and leader handover, goal completion with boxes for both, party run paid once to both and kept with a 24-hour expiry. Rules tests: parties are member-only; presence, tracks and reports are server-only. The browser playthrough used two signed-in hunters (`?devUser=`) through opt-in, bands, message, invite and accept, and the goal, with no errors.
  - **Waiting:** two real phones completing a party run (needs the phase 3 deploy and the shell).

### Phase 9: Launch
- **Builds:**
  - The prod Firebase and hosting setup (Vercel Pro, or Cloudflare Pages, plus a domain).
  - A privacy policy that covers health, location and camera data.
  - Store listings: iOS paid at $1.99, Android free.
  - App Store review, with Sign in with Apple ready as the fallback if guideline 4.8 is raised.
  - Budget and usage alerts checked.
- **Exit check:** both apps approved and live.
- **Progress (2026-10-29):**
  - **Done, tested locally:**
    - Account deletion: More → Settings → Delete account (typed `DELETE`), through the `deleteAccount` callable (`functions/src/hunters/account.ts`). It removes the hunter and all subcollections, the ranking copy and board entries, presence, messages sent, party membership, reports, gear logs and the Auth user. There are 3 integration tests, plus an end-to-end browser run.
    - `/privacy` and `/terms`, public and linked from the sign-in notice and Settings. They cover health, location and camera data, the processors, retention and deletion.
    - Sign in with Apple, behind a flag (see Decision 1).
    - `firestore.indexes.json` now declares the `inbox.fromUid` collection-group index and the TTL policies on `presence` and `partyRuns`, so they deploy with the rules.
    - `docs/LAUNCH.md` holds the store copy, the App Store privacy labels, the Play data safety answers, the review notes and the deploy order.
  - **Waiting on the user:** the trademark decision (docs/LAUNCH.md §2), and everything phase 3 waits on. Also the Apple and Google developer accounts, a contact email, the iOS capabilities in Xcode, and the store submissions.

### Phase 10: 3D avatar and monthly body check
**Goal:** the hunter becomes a 3D character that looks like the player. They style it themselves, and its body follows their real height and weight. A monthly body check keeps it, the BMI and the plan up to date.

- **Look and tech:**
  - An anime-style character that fits the manhwa, rendered with three.js through `@react-three/fiber` and `@react-three/drei`.
  - The character is a VRM model, loaded with `@pixiv/three-vrm`, which gives hair physics through spring bones, eye and expression controls, and a standard skeleton.
  - The 3D code is lazy-loaded, only on the screens that show the avatar.
- **Art pipeline:**
  - Two base bodies, built in VRoid Studio (free, and commercial use of your own model is allowed). The player picks one in the editor; the choice isn't tied to the optional sex answer.
  - In Blender, add three shape keys to each base: `lean`, `heavy` and `muscle`.
  - Hairstyles (about 8) and facial hair (none plus about 5) are separate meshes attached to the head bone, so any hair works on either body.
  - Compress with meshopt. The size budget is ≤ 1.5 MB per base body and ≤ 150 kB per hair piece, so the first avatar load stays under 2.5 MB.
  - A service worker caches the assets, as with the MediaPipe model (§7b).
  - **Alternative if VRoid's look doesn't fit:** commission the base bodies with shape keys, about $300–800 one-off.
- **What the player chooses** (the Appearance editor):
  - Hairstyle, facial hair, hair colour and eye colour, as the request asked.
  - Skin tone and base body, so every player can make themselves.

  Colours come from a curated palette plus a custom picker, and are stored as hex. A live 3D preview can be dragged to turn the model round.
- **What the player does not choose (it comes from their data):**
  - **Height:** the model is scaled by `heightCm / 175`. It stands on a grid with a fixed reference marker so tall and short hunters look different, and the camera reframes to fit.
  - **Build from BMI:** the body shape follows the WHO bands already used in onboarding.

    | BMI | Build | Shape keys |
    |---|---|---|
    | < 18.5 | Lean | `lean` from 0 at 18.5 up to 1 at 15 |
    | 18.5–24.9 | Fit | both 0 |
    | 25–29.9 | Heavier | `heavy` from 0 at 25 up to 0.5 at 30 |
    | ≥ 30 | Heaviest | `heavy` from 0.5 at 30 up to 1 at 40 |

    The keys blend continuously, so the body changes a little with each update instead of jumping between three fixed models.
  - **Muscle definition from training:** `muscle` grows with STR and VIT stats and with rank, so the avatar gets visibly fitter as the player levels up, on top of whatever their real build is.
  - **Wording:** the editor and notices say "lean / fit / heavier build", never "fat", and the body is never shown as a warning or punishment.
- **Rank evolution, kept from the 2D avatar:**
  - The 5 stages become outfits: E-rank tracksuit → D → C → B hunter gear → S-rank Monarch armour.
  - The aura becomes a particle and shader effect around the model that grows stronger with rank. The shadow-purple flames appear from B rank.
- **Animation:**
  - A breathing idle loop.
  - A level-up pose, and a rank-up pose when an outfit changes.
  - The free Mixamo animations can be retargeted to the VRM skeleton.
  - Rendering runs at a 30 fps cap and pauses when the avatar is off screen.
- **Monthly body check:** this replaces the 2-week re-weigh (§4).
  - **The prompt:** 30 days after the last check, a System notice asks: "[Monthly status check: measure your height and weight.]"
    - It shows on the home screen and as a local notification.
    - It stays until it's answered, with no penalty for answering late.
    - A weigh-in can still be logged at any time between checks.
  - **What it updates:** `logBodyCheck {heightCm, weightKg}` saves `bodyChecks/{YYYY-MM}`, updates `profile.heightCm` / `weightKg`, recalculates BMI, the band and the plan, and returns the new build so the avatar updates on screen.
  - **The reveal:** a short "Status update" notice shows the old and new avatar side by side with the BMI change.
  - **Typo guards:**
    - Weight changes over 15 kg are refused, as now.
    - Height can change by at most ±3 cm for adults; under 18 it can rise by up to 6 cm and fall by up to 2 cm, since teenagers grow.
- **Privacy:** height, weight and build are health data.
  - Other hunters see your appearance (hair, colours, outfit, aura) on a **standard fit build at standard height**.
  - Your real build is shown to them only if you turn on "Show my build to others" in Settings. It is off by default.
  - `rankings/{uid}` copies the appearance and, only when opted in, the build band. It never holds height or weight.
  - Update the privacy policy (`/privacy`) and the store privacy answers (docs/LAUNCH.md) when this ships.
- **Fallback:** if WebGL is missing or the device is weak (`navigator.deviceMemory` < 3, or frame times stay above 50 ms), the app uses the 2D SVG avatar, tinted with the chosen hair and eye colours and scaled for build.
  - Leaderboard rows always use the 2D avatar.
  - The 3D model appears on the Hunter page, in the Appearance editor, in onboarding and on a hunter's public profile.
- **Builds:**
  - `web/src/components/avatar3d/`: `AvatarCanvas`, `AvatarModel`, `buildFromBmi()`, `heightScale()`, `appearance.ts` (catalogue of styles and palettes).
  - Assets go in `web/public/avatar/`.
  - **Screens:**
    - an **Appearance** step in Awakening, after Body, with sensible defaults so it can be skipped;
    - `/appearance`, the editor, reached from the Hunter page and from Settings;
    - the Hunter window shows the 3D avatar;
    - the monthly check notice, and its form on the Hunter page.
  - **Functions:**
    - `updateAppearance`, which validates the ids and colours by schema and copies them to `rankings/{uid}`;
    - `logBodyCheck`, which replaces the cadence of `logWeighIn`;
    - `setShowBuild`.
  - **Data:**
    - `hunters/{uid}.appearance {base, hairStyle, hairColor, facialHair, eyeColor, skinTone}`;
    - `hunters/{uid}.lastBodyCheckAt` and `showBuild`;
    - `hunters/{uid}/bodyChecks/{YYYY-MM} {heightCm, weightKg, bmi, at}`;
    - `rankings/{uid}.appearance`, plus `build` only when opted in.
- **Exit checks:**
  - **Unit tests:**
    - `buildFromBmi` at the band edges (15, 18.4, 18.5, 24.9, 25, 29.9, 30, 40);
    - `heightScale` at 140, 175 and 210 cm;
    - the appearance schema, which accepts known ids and hex colours and rejects anything else;
    - the body check limits for adults and teenagers.
  - **Emulator tests:**
    - the monthly prompt appears after 30 days and clears after a check;
    - a body check updates BMI, the plan and the build;
    - `rankings/{uid}` never contains height or weight, and the build appears only after opting in;
    - account deletion also removes `bodyChecks`.
  - **By hand:**
    - the same appearance on BMI 17, 22, 27 and 33 reads as lean, fit, heavier and heaviest;
    - 155 cm and 190 cm hunters look visibly different in height;
    - the editor keeps 30 fps on a low-end Android phone inside the shell;
    - with WebGL off, the 2D fallback shows.
- **Progress (2026-10-30):**
  - **Design change: procedural model instead of VRoid assets.** VRoid and Blender are desktop tools, so the character is generated in code with three.js and `@react-three/fiber` (`web/src/components/avatar3d/`). It has three-step cel shading, a rim light and ink outlines.
    - Body shape blends from `lean`, `heavy` and `muscle`, and the whole figure scales with height.
    - All 8 hairstyles and 6 facial hair options are built.
    - The 5 rank outfits run from an E-rank tracksuit to S-rank Monarch armour with a cape and gold trim.
    - The aura is particles plus a flame shell, shadow-purple from B rank.
    - The poses are breathing idle and level-up.
    - Everything sits behind one component (`Avatar3D`: appearance, height, BMI, muscle, rank), so a VRM model can replace it later without touching the screens.
    - There are no model files. three.js and the rig load in one lazy chunk, about 246 KB gzip, fetched only on screens that show an avatar. Each figure is about 15–22k triangles.
    - Rendering is on demand, capped at 30 fps, and pauses off screen.
    - The tinted 2D avatar is the fallback when there is no WebGL, when `deviceMemory` is under 3, when frames are slow, or when there is a render error.
    - Mixamo animations aren't used; the poses are procedural.
  - **Done, tested locally:**
    - `functions/src/program/avatar.ts` (`buildFromBmi`) and the catalogue `catalog/appearance.json`, synced to the web app.
    - `logBodyCheck`, `updateAppearance` and `setShowBuild` in `hunters/body.ts`. Awakening saves the chosen look (or the defaults), the first `bodyChecks/{YYYY-MM}` and `lastBodyCheckAt`.
    - `rankings/{uid}` and the board entries carry `appearance`, and `build` only when opted in. They never hold height or weight.
    - **Screens:**
      - the Appearance step in Awakening, with a live preview;
      - `/appearance`, the editor, with palette and custom colour pickers;
      - the Hunter window shows the 3D avatar on the height grid with "Edit appearance";
      - the Body check window replaces the weigh-in and shows the avatar before and after;
      - a home alert when the check is due;
      - in Settings, an Appearance link and "Show my build to others";
      - the Rankings profile shows the hunter's 3D avatar on a standard body.
    - A local notification at 09:00 on the day the check is due.
    - The privacy policy and the store privacy answers are updated.
    - **Tests:**
      - unit: 4 in functions (build bands and blending, appearance schema) and 7 in web (bands, height scale, muscle, public body, when the check is due);
      - emulator: 6 (awakening look and first check, appearance on the public copy, body check updates, adult and teen height limits, public copy privacy, deletion removes body checks);
      - an end-to-end browser run through onboarding → body check → editor → Settings.
  - **Still to do:**
    - the frame-rate check on a low-end Android phone in the shell;
    - optionally, replace the procedural figure with a VRoid/VRM model or commissioned art (same `Avatar3D` interface).

    **Known weak spots:** the hands are mitten shapes; long hair and ponytails look a little stringy close up; Monarch knee guards are plain spheres.

### Phase 11: Emotes, outfits, store and titles
**Goal:** give the gold and achievements something to show for themselves. The 3D hunter can do emotes and wear outfits and auras; titles get tiers; a store sells some of it for gold, and the rest is earned.

- **One catalog** (`functions/src/catalog/cosmetics.json`, synced to the web app): 15 outfits, 8 auras, 12 emotes and 29 titles.
  - **Tiers:** Common, Uncommon, Rare, Epic, Legendary, Mythic, each with its own colour, used on the cards, the title text and the rankings profile.
  - **One unlock per item:** free; a level; a rank; the store (gold, sometimes with a minimum level); a hidden quest; a boss defeated; a Blessed Box drop (the four existing box cosmetics); or a weekly ranking title.
  - **Hidden quests stay secret:** the public catalog refers to them by a one-way key (FNV-1a of the quest id), never by id or name. A hidden title reads "???" until cleared. A test checks no quest id appears in the catalog.
  - **Gold only.** Nothing is sold for real money, matching the no-in-app-purchases launch plan (docs/LAUNCH.md).
- **Ownership is worked out, not stored,** from the hunter's level, rank, hidden quests, bosses and titles (`program/cosmetics.ts`, mirrored in `web/src/lib/cosmetics.ts`). Only store purchases and box drops are stored, in `cosmetics`.
- **Callables:**
  - `buyCosmetic {id}`: in a transaction, checks the item is sold, not owned, the level is met and there is enough gold, then takes the gold.
  - `equipCosmetic {slot, id}`: outfit, aura, signature emote or title (by name); only owned items. It rewrites the public ranking.
- **Public:** the rankings copy gains `look` {outfit, aura, emote} and `titleTier`. The title shown is the one chosen, if still held, else the latest earned. The rankings profile plays the hunter's signature emote.
- **3D:**
  - **Outfits** reuse the rig's five outfit cuts with their own colours; "Rank attire" keeps following the rank.
  - **Auras** recolour the rank aura and lift it to at least C-rank strength.
  - **Emotes** (`avatar3d/emotes.ts`) are pose curves (arms, head, shoulders, body bounce and lean, aura flare) blended over the idle animation, so they suit every build. The avatar turns to face the viewer while one plays.
- **Screens:**
  - **Store** (`/store`, in the More menu and on the Program screen): a pinned 3D preview that tries on whatever is tapped (emotes play, even locked ones); tabs for outfits, auras, emotes and titles; tier-coloured cards saying owned, equipped, the price, or how to earn it; and a bar to buy, equip or set the signature emote.
  - **Program:** a row of owned emotes under the avatar.
  - **Home header:** the chosen title.
- **Tests:** 7 unit tests (catalog integrity, box drops match `loot.ts`, every unlock type, buying rules, titles, the quest key) and 2 emulator tests (buying and equipping, including the public ranking).
- **Not done:** a "new items unlocked" badge or notice on level-up, and per-item 3D outfit pieces beyond recolouring the five cuts.

### Phase 12: Settings
**Goal:** let the hunter control their profile, training, reminders and data from one place.

- **Profile:** rename the hunter (`setDisplayName`: 2–24 letters, numbers, spaces, `.`, `_`, `-`; once every 7 days; updates the public ranking and the party roster), plus links to Appearance and the Store.
- **Training:** low-impact mode on or off (`setLowImpact`), as §4 promised. Turning it on is one tap. Turning it off needs the hunter to confirm none of the safety-check conditions apply, or that a doctor cleared them; the server refuses it otherwise. It applies from the next daily quest. Links to home equipment and the country board.
- **Reminders:** each local notification can be turned off (daily quest warning, Penalty Zone ending, Emergency quests, monthly status check), and the quest warning can ring 1, 3 or 6 hours before the reset.
- **Sound and feel:** vibration on or off (every `haptic()` call checks it), and the Penalty Zone sound.
- **3D avatar:** High or Battery saver quality (1× pixel density and 20 fps), and the slow turntable spin on or off.
- **Privacy and data:** show my build, Nearby, and **Download my data** (`exportMyData`): the hunter document with every subcollection and the public ranking copy, as a JSON file. Phones get the share sheet; desktops a download. This covers the privacy policy's "copy of your data" right.
- **Device preferences** (reminders, vibration, avatar) are kept on the phone in `localStorage` (`web/src/lib/prefs.ts`), since they're about the device.
- **Tests:** 3 emulator tests (rename rules, cooldown and ranking update; low-impact on and off; the export).

## Steps

### 0. Project folder and plan
- Create `/Users/wolf/Workspace/Personal/Projects/solo-leveling-fitness/` and run `git init` (branch `main`).
- Save this plan as `docs/PLAN.md`, with the cost section below as `docs/COSTS.md`.
- Add `reference/chapters/` (for the user's manhwa chapters) and put `reference/` in `.gitignore`.
- Make no commit unless the user asks for one.

### 1. Scaffold
- **Web app:**
  - Run `pnpm create next-app web` with TypeScript, App Router, Tailwind and `src/`.
  - Set `output: "export"` and `images.unoptimized`.
  - Add `@tanstack/react-query` and `firebase`.
  - Reuse the Firebase client from `cravio-app/src/lib/firebase-client.ts` and the auth provider pattern from `pulse-app/src/providers/AuthProvider.tsx` (made client-only; no `firebase-admin` in the web app). Connect to the emulators when in dev.
- `firebase init`: Firestore, Functions (ESM), Storage and the emulators. Hosting isn't needed.
- **Vercel:**
  - Two projects serving `web/out`, uploaded by `pnpm deploy:web dev|prod`.
  - Auth sign-in uses Google only, with the `*.vercel.app` domains added to Firebase Auth's authorised domains.
- **Tests:** mocha for functions and Cypress for the web app, matching `pulse-app`'s `cypress` scripts.
- **Shell:**
  - Write `shell.json`:
    - `appName` "Solo Leveling: Arise", `applicationId` `dev.wolf.solo_leveling_fitness.app` (personal, not the Byepo namespace)
    - `webUrl` `{prod, dev}` set to the Vercel URLs
    - dark `colors`
  - Run `../flutter-web-shell/create-shell.sh --config shell.json --out shell`.

### 2. Shell native capabilities
Add them the template's way (comment on `BridgeEventType`): new event types plus one handler.
- `template/lib/core/bridge/bridge_event.dart`: add `HAPTIC {pattern}`, `ACTIVITY_REQUEST {from,to}` → `ACTIVITY_RESULT {steps, distanceM, activeMinutes}` (HealthKit / Health Connect step count plus walking and running distance), `SCHEDULE_NOTIFICATION {id,title,body,at}`, `CANCEL_NOTIFICATION {id}`, `AUTH_GOOGLE_REQUEST` → `AUTH_GOOGLE_RESULT {idToken}`, `AUTH_SIGN_OUT`, `APP_CHECK_TOKEN_REQUEST` → `APP_CHECK_TOKEN_RESULT {token, expireTimeMillis}`. Add each to `BridgeEventType.known`.
- `bridge_message_contract.dart`: add the required fields for each new type to `_requiredPayloadFields`.
- **New handler:** `lib/core/bridge/native_capability_handler.dart` listens to `BridgeService.inboundEvents`, routes each event by type, and replies with `sendEvent(BridgeEvent.outbound(...))`.
  - It follows the pattern of `lifecycle_bridge_handler.dart`.
  - It uses the packages `health`, `flutter_local_notifications`, `HapticFeedback` / `vibration`, `geolocator` (background run tracking) and `proximity_sensor`.
  - It also handles the GPS and proximity events from §3a.
- `web_app_host_page.dart`: grant camera access for the app's own origin in `onPermissionRequest`, and allow inline media playback.
- In `injection_container.dart`, set up both this handler and the existing `LifecycleBridgeHandler`. Nothing creates the lifecycle handler today; it is needed so `APP_LIFECYCLE_CHANGED` can refresh raids when the app resumes.
- **Platform setup:**
  - iOS: HealthKit entitlement, camera and location (When In Use / Always) usage strings, and the location background mode.
  - Android: Health Connect permissions, `ACTIVITY_RECOGNITION`, `CAMERA`, fine and background location, a `location` foreground service, and exact alarms for the Penalty Zone notification.

### 3. Web bridge client
`web/src/lib/native/bridge.ts` is a client-only module. It runs inside `useEffect` or is imported dynamically, so the static build never touches `window`. It:
- Defines `window.__nativeBridge.dispatch`.
- Sends `BRIDGE_READY` and keeps the session token.
- Provides `haptic()`, `getActivity(from, to)`, `scheduleNotification()` and `isNative`.
- Falls back to plain browser behaviour when not inside the shell: `navigator.vibrate`, manual distance entry, no notifications.

### 3a. Verification: proving reps, distance and weight
Every logged activity records a `verification` value: `sensor`, `camera`, `gps` or `manual`.
- Verified activity earns full XP and counts toward the rankings.
- `manual` earns 50% XP and **never counts toward the rankings**.
- This keeps cheating out of the leaderboard without stopping honest offline use.

**Distance (walk, jog, run): GPS tracking**
- **Tracking runs in the shell, not the web page.** The browser's location stops when the screen locks. The shell uses `geolocator` with background location (Android foreground service; iOS `allowsBackgroundLocationUpdates`).
- **Bridge events:** `RUN_TRACK_START {mode}`, `RUN_TRACK_STOP`, then `RUN_TRACK_RESULT {points[{lat,lng,t,acc}], mockedCount, steps}`. Live `RUN_TRACK_TICK {distanceM, paceSecPerKm}` messages drive the on-screen HUD.
- **Server check** (`submitCardio`):
  - It recalculates the distance from the points itself.
  - It removes points with poor accuracy (more than 30 m off).
  - It rejects stretches faster than 20 km/h, which means cycling or a vehicle.
  - It compares steps per km with health data (walking about 1,200–1,500 per km, running about 700–1,000). A route with distance but almost no steps is rejected.
  - It rejects mocked locations (Android `isMocked`, iOS `isSimulatedBySoftware`).
- The route line is saved and shown on the quest summary as a "dungeon run" map.
- Pace decides whether the run counts as walk, jog or run for the phase quest and the trials.

**Push-ups, squats and sit-ups: camera rep counting**
- **On-device pose detection** runs in the web app with MediaPipe Tasks Vision `PoseLandmarker`, in `web/src/lib/pose/`. No video ever leaves the phone.
- **One counter per exercise**, each a small state machine based on joint angles:
  - Push-ups: elbow angle below 90°, then above 160°, with the body kept straight.
  - Squats: knee angle, and the hips must go below the knees for the rep to count.
  - Sit-ups: the angle between torso and hips.
  - A half rep isn't counted, and the screen shows "Form check" in a System window.
- **Shell support:** let the WebView use the camera (`onPermissionRequest` grants camera only for the app's own origin), and add the iOS `NSCameraUsageDescription`.
- **Fallback for push-ups:** the proximity sensor. The phone lies under the chest and each touch counts as one rep. This needs bridge events `PROXIMITY_COUNT_START/STOP` and `REP {count}`.
- **Server check:** reps arrive with their timestamps. A rep faster than about 0.6 s, or too regular to be human (near-zero timing variation), is rejected.

**Weight lifted: can't be truly verified**
- **Sanity limits** in `loads`:
  - Each increase must follow the overload rule (+1 step only after 2 successful sessions).
  - The weight must be under a level-scaled multiple of body weight.
  - Bigger jumps are capped, and repeated attempts set `flagged`.
- **Rankings never use kg directly.** Power comes from verified reps and level progress. A lifting set counts only when the camera counted its reps; the weight is capped by the sanity limits.
- **Optional photo:** for trials using equipment, the user takes a photo of the plates or dumbbells, stored privately. Top-100 hunters can be asked for one.

**Without the shell (plain browser):** camera rep counting still works there (`getUserMedia`). GPS only works while the screen stays on, so those cardio results are marked `manual`.

### 4. Onboarding ("Awakening") and training program
**Onboarding flow** (`/awakening`; users who haven't onboarded are redirected here). It is presented as System windows: *"You have acquired the qualifications to be a Player. Will you accept?"*
1. **Body:** height, weight, age and sex (optional; only used for BMI context), plus how active they are now. Also the home equipment they already own.
2. **Safety check** (simple PAR-Q style questions): heart condition, chest pain, dizziness, joint injury, pregnancy.
   - Any "yes" switches on **low-impact mode**: walking only, no jumping or burpee-type moves, and a "consult a doctor" notice.
   - The user can turn low-impact mode off later in settings.
3. **BMI result:** `weight / (height_m)²`, shown with its WHO category (under 18.5 / 18.5–24.9 / 25–29.9 / 30 and over) as a "Status" stat readout.
4. **Baseline test** (optional, can be skipped): the most knee or full push-ups in 1 minute, and whether they can walk 1 km without stopping.
5. **Plan assigned:** starting phase and strength reps (table below), Rank E, and starting stats from the baseline.
6. The first daily quest appears.

**Cardio progression.** Each phase is unlocked by level. Moving to the next phase also needs a **Rank-up Trial**: a one-off test quest, like the hunter re-evaluation in the anime.

| Phase | Hunter rank / level | Daily cardio quest | Unlock trial |
|---|---|---|---|
| 1 Walk | E · Lv 1–5 | Walk 1 km, rising to 2 km | Walk 2 km in under 25 min |
| 2 Brisk walk | E · Lv 6–10 | Walk 3 km at a brisk pace (≤ 11 min/km) | Walk/jog 3 km |
| 3 Walk–jog | D · Lv 11–20 | Intervals: 1 min jog / 2 min walk for 2–3 km | Jog 1 km without stopping |
| 4 Jog | C · Lv 21–35 | Continuous jog 2 km, rising to 4 km (≤ 8 min/km) | Jog 5 km |
| 5 Run | B · Lv 36–50 | Run 5 km at your target pace | 5 km in under 30 min |
| 6 Endurance | A · Lv 51–70 | Run 5–8 km plus interval days | 10 km |
| 7 Monarch | S · Lv 71+ | The full manhwa quest: 10 km run plus 100 push-ups, sit-ups and squats | — |

**Starting point:**
- BMI 18.5–29.9 with a passed baseline: phase 1.
- BMI 30 or over, a failed 1 km walk, or low-impact mode: phase 1 at 0.5 km, with each step up taking longer.
- A user who is already active can take the trial at onboarding and start up to phase 3.

**Strength reps:**
- Rep counts start at 50–60% of the baseline score.
- Knee push-ups switch to full push-ups at phase 3.
- Reps rise about 10% for every 6 days trained in the phase (not by level; see Awakening Week).

**Home-gym equipment unlocks.** The hunter trains at home and never at a commercial gym, so only home equipment is used. Each level unlocks a piece of equipment, shown as a System *"Item acquired"* notice with a rarity colour. Unlocking it adds that equipment's exercises to the strength part of the daily quest.

| Unlock level | Equipment (rarity) | Exercises it adds |
|---|---|---|
| 1 | Bodyweight (base) | Push-ups, squats, sit-ups, lunges, plank |
| 3 | Jump rope (common) | Skipping intervals (not available in low-impact mode) |
| 5 | Resistance bands (common) | Band rows, pull-aparts, assisted pull-ups |
| 8 | Pull-up bar (uncommon) | Dead hangs, negatives, pull-ups, hanging knee raises |
| 12 | Dumbbells (uncommon) | Goblet squat, DB press, rows, RDL, curls |
| 16 | Ab wheel + parallettes (uncommon) | Rollouts, L-sit, deep push-ups |
| 20 | Kettlebell (rare) | Swings, Turkish get-ups, cleans |
| 25 | Adjustable bench (rare) | Bench DB press, step-ups, Bulgarian split squats |
| 30 | EZ bar (epic) | EZ curls, skull crushers, upright rows |
| 40 | Barbell + plates + squat stand (epic) | Back squat, deadlift, overhead press, bent-over row |
| 50 | Weighted vest (legendary) | Weighted runs, pull-ups and push-ups (Monarch training) |

**Ownership:**
- At onboarding, the user ticks the equipment they **own**. They can change this later in Inventory.
- A quest only uses equipment that is **both unlocked and owned**. If an item is unlocked but not owned, the quest uses the bodyweight alternative, and the item is shown as "Unlocked: acquire to use".

**Load progression:**
- Each weighted exercise records the weight for every set.
- Starting weights are set low, based on body weight and the baseline test.
- Weight goes up one step (dumbbells +1–2 kg, barbell +2.5 kg) after all the target reps are done in **2 sessions in a row**. It goes down after 2 failed sessions.

**Awakening Week (days 1–7): light workouts, big rewards**
- Every daily target is set to **60% of the phase target**, with no penalty for the first missed day.
- **XP is ×3** and there are extra "first time" bonuses: first quest, first 1 km, first 3-day streak. A new hunter reaches about **Lv 6–8 in week 1** and gets the jump rope and resistance bands early. This is the hook.
- **From day 8:**
  - Targets go to 100% of the phase target and the multiplier ends.
  - Levels take longer: `xpToNext = 100 · level^1.6`, so later levels come more slowly.
  - A System window announces it: *"The Awakening period has ended. Quest difficulty has been adjusted."*
- **Rewards and training difficulty are kept apart**, so fast week-1 levels can't throw the user into hard training:
  - **Level** controls rewards: equipment unlocks, titles and shadows.
  - **Training difficulty** (cardio phase, reps, loads) depends on **days actually trained in the current phase** plus passing the trial. Each phase has a minimum of 10 trained days before its trial opens.
- **Rankings:** bonus XP from Awakening Week isn't added to `weeklyXp`, and `power` uses verified activity, so new accounts can't jump up the leaderboard.

**Adaptive difficulty:** in `functions/src/program/progression.ts`, a pure function that is unit-tested.
- Inputs: phase, level, BMI band, low-impact flag, unlocked ∩ owned equipment, last loads and recent results.
- Output: the day's quest.
- **Rules:**
  - Each level gives about a 5% increase in distance or reps within the phase.
  - Two missed days in a row step the target back down one level (the "fail loop" fix).
  - After a rest day, the distance doesn't go up.
- Inputs also include `awakeningDay` (1–7, or null), `trainedDaysInPhase` and the last 3 days of feedback (below).
- **Monthly body check** (changed in phase 10; previously a re-weigh every 2 weeks): every 30 days the user is asked for their height and weight. The new BMI is shown as "Status update", the plan is recalculated, and the 3D avatar's build and height update. A weigh-in can still be logged at any time.

### 4b. Daily "Status Check" feedback, adjustments and gear suggestions
After each day's quest, a System window asks: *"Status Check: report your condition, Player."*
- **Questions per category:** pre-filled chips for each **exercise category the user trained that day**, each with a severity of mild / moderate / sharp.

| Category | Pre-filled chips |
|---|---|
| Cardio (walk, jog, run) | Legs sore · Calves tight · Shin pain · Knee pain · Foot arch pain · Blisters · Side stitch · Out of breath · Felt easy |
| Lower body strength | Quads/glutes sore · Knee discomfort · Hip tight · Lower back tight |
| Upper body strength | Chest/arms sore · Shoulder pain · Wrist pain · Elbow pain |
| Core | Abs sore · Lower back pain · Neck strain |
| Pull-up bar / grip | Hands raw/calluses · Forearms tight · Shoulder pinch |
| Barbell / dumbbells / EZ bar | Wrist strain · Grip slipping · Lower back after lifts |
| General | Tired · Slept badly · Dizzy · Chest pain · Felt great |

- **What happens next:** one rules table, `functions/src/program/feedbackRules.ts`, decides three things:
  1. **Training changes for tomorrow**, for example:
     - Shin or knee pain: cut running by 30%, or switch to walking.
     - Wrist pain: switch to knuckle or parallette push-ups.
     - Lower back pain after lifts: deload by one step and add core and mobility work.
     - Two "felt easy" answers in a row: unlock the next trial early.
  2. **Recovery tips:** stretches and foam rolling shown as a "Recovery skill".
  3. **Gear suggestions**, shown as in-game gear cards (below).
- **Safety:**
  - Chest pain, dizziness, or any "sharp" pain stop the next quest. The user sees a "Rest and consult a doctor" System alert and is **not** shown any gear suggestion; the Penalty Zone is suspended.
  - The same pain reported 3 days running gets the same alert.

**Gear catalogue, sorted by hunter class:** each piece of gear is a card with a rarity frame and a class label, in the game's own style. Shoes are the main example:

| Hunter class | Shoe type | Suggested for |
|---|---|---|
| Tank | Max-cushion running shoe | High BMI, knee or shin pain, legs sore |
| Fighter | Stability / motion-control | Foot arch pain, overpronation, knee pain |
| Assassin | Lightweight racing / tempo | Phase 5+ runners who answer "felt easy" |
| Ranger | Trail shoe | Park or trail routes (from the GPS surface) |
| Healer | Recovery slides / insoles | Blisters, foot arch pain |

**Other categories follow the same pattern:**
- Wrist wraps (wrist pain)
- Knee sleeves (knee)
- Lifting gloves / chalk (hands raw, grip slipping)
- Lifting belt (lower back after barbell lifts)
- Foam roller / massage ball (soreness, tightness)
- Exercise mat (core, back)
- Compression socks (calves, shins)
- Moisture-wicking socks (blisters)
- Doorframe protector (pull-up bar)

**Ready for advertising later:**
- Each `catalog/gear` item has `sponsorId`, `affiliateUrl` and `sponsored` fields, all null or false for now.
- The cards show generic gear types until brands are signed.
- Once an item is sponsored, its card shows a "Sponsored" label.
- Every view and click is logged to `gearImpressions` / `gearClicks` for future advertising reports.

### 4c. Overachievement rewards, as in the manhwa
In the manhwa, doing double the daily quest earns the **Overachievement Reward**: a Random Box or Blessed Random Box.
- **How it's earned:** finish **2× the day's target** in every category, all of it verified (camera reps and GPS distance). At phase 7 that is exactly 200 push-ups, sit-ups and squats plus a 20 km run.
- **Safety limits:**
  - Not available during Awakening Week or in low-impact mode.
  - Not available within 48 hours of any moderate or sharp pain in a Status Check.
  - At most **2 per rolling 7 days**.
  - When the user reaches 1× the target, the quest panel shows *"Bonus objective available"* without forcing it.
- **Loot boxes** (`openBox` callable; the loot tables are kept on the server):
  - **Random Box:** gold, upgrade materials for shadows, and stat points.
  - **Blessed Random Box** (rare; 10% chance per Overachievement, guaranteed on the 5th):
    - **Demon Castle Key:** opens the Demon Castle, a 100-floor challenge tower. Each floor is a set workout, and each boss on a floor drops a shadow.
    - **Elixir of Life ingredients:** collect 3 to craft the Elixir, which protects the streak once or makes the hunter immune to one Penalty Zone.
    - Rare cosmetic armour and aura colours.
- **Not for sale:** boxes can never be bought with real money, which avoids loot-box gambling laws.

### 4d. Hidden quests and Emergency quests
**Hidden quests**
- They appear as "???" in the quest log until the user meets the condition, and then trigger a *"Hidden Quest cleared!"* System alert.
- **Conditions are kept secret:** `catalog/hiddenQuests` holds them as a small condition format, readable only by functions. Functions check them after every `submitQuestProgress`, `submitCardio` and `submitFeedback`.
- **Starter set (about 20):**
  - Train before 6 am for 5 days
  - A 3 km or longer run after 9 pm
  - Clear a Penalty Zone in under half the time limit
  - 1,000 lifetime push-ups
  - Three Overachievements in a row
  - A new personal best in every category in one week
  - Return after a 7-day break ("The Return of the Hunter")
  - Run a route through 3 new map areas (geohash-6 cells)
  - Finish a party run with a hunter of a higher rank
- **Rewards:** titles (shown on the rankings), unique shadows and boxes.

**Emergency quests**
- These come as a random push notification at most once a day, and never during quiet hours.
- Example: *"Emergency Quest: 30 squats within 15 minutes."* The reps must be verified.
- Completing one gives XP and possibly a Random Box. Missing one has **no penalty**.

### 4e. Nearby hunters and co-op parties
**Privacy and safety:**
- Nearby is **opt-in, and blocked for anyone under 18** (age comes from onboarding).
- Location is only stored roughly, as a **5 km grid square** (geohash-5). An exact location is never stored or shown; other hunters see only distance bands ("< 2 km", "< 5 km", "< 10 km").
- Presence expires 30 minutes after the app was last opened.
- **Block** and **report** are available on every hunter card.
- There is no free-text chat. Users send **preset messages** only, such as "Run together tomorrow 6 am?", "Gym-free leg day?" or "Good work, Hunter", which avoids moderating chat.

**What hunters can do together:**
- **Nearby list** (`/nearby`): hunter cards showing rank, level, title, cardio phase and distance band. Filters for similar phase and same rank.
- **Party** (2–4 hunters): invite, accept, and a party page.
- **Party run:**
  - Members start the run within 10 minutes of each other.
  - `submitPartyRun` checks that their GPS tracks are together (at least 70% overlap in time, median gap under 50 m).
  - A party run gives **+50% XP** and counts toward party hidden quests.
- **Party goal:** a shared target over 48 hours, such as 500 push-ups together. It is the simple version of a guild boss, and gives each member a Random Box.

**Bridge:** add `LOCATION_ONCE` → `LOCATION_RESULT {lat,lng,acc}` to the shell. Only the function sees the result; it converts it to the 5 km square on the server.

### 5. Data model (Firestore)
- `hunters/{uid}`: level, xp, rank (E–S), stats {str, agi, vit, int, per}, freePoints, gold, streak, avatarStage, penaltyState, timezone, onboarded
- `hunters/{uid}` → `profile`: heightCm, weightKg, age, sex, bmi, bmiBand, lowImpact, baseline {pushups, walked1k}, program {phase, trialPending}
- `hunters/{uid}/weighIns/{date}`: weightKg, bmi
- `hunters/{uid}/bodyChecks/{YYYY-MM}`: heightCm, weightKg, bmi, at (phase 10: the monthly check)
- `hunters/{uid}` → `appearance {base, hairStyle, hairColor, facialHair, eyeColor, skinTone}`, `lastBodyCheckAt`, `showBuild` (phase 10)
- `hunters/{uid}` → `ownedEquipment: string[]`
- `hunters/{uid}/inventory/{equipmentId}`: unlockedAt, rarity (written by functions only)
- `hunters/{uid}/state/loads`: **one document** holding a map of exerciseId → {currentKg, successStreak, failStreak}. History is kept in the daily quest document, so the app reads one document instead of one per exercise.
- `hunters/{uid}` → `awakeningStartedAt`, `trainedDaysInPhase`
- `hunters/{uid}/feedback/{date}`: answers [{chipId, severity}], adjustments, stop, tips, gearShown []
- `hunters/{uid}` → `penalty`, `penaltyEndsAt`, `lastPenalty`, `awakeningMissForgiven`, `nextAdjustments`, `safetyStop`, `recentPain[]` (last 3 checks), `suggestedGear[]`
- `catalog/feedbackChips`: chips per category, each with its rule ids
- `catalog/gear`: id, name, category, hunterClass, rarity, triggers (chip ids, BMI band, phase), imageUrl, sponsored, sponsorId, affiliateUrl
- `gearImpressions/{id}`, `gearClicks/{id}`: uid, gearId, source, ts (written by functions only)
- `gearStats/{gearId}`: running click count
- `hunters/{uid}/boxes/{id}`: type (random, blessed), openedAt, loot; `hunters/{uid}` → `blessedPity`, `overachieveLog[]`, `items` (keys, elixir parts), `titles[]`
- `hunters/{uid}/hiddenQuests/{id}`: clearedAt (written by functions only)
- `hunters/{uid}/emergencyQuests/{id}`: task, issuedAt, expiresAt, status
- `catalog/hiddenQuests`, `catalog/lootTables`: **not readable by clients**
- `demonCastle/{uid}`: floor, best times
- `presence/{uid}`: geohash5, displayName, rank, level, title, phase, lastSeen. Read only through `getNearbyHunters`; the rules deny direct reads.
- `hunters/{uid}` → `nearbyEnabled`, `blocked[]`
- `parties/{id}`: members[], leader, createdAt
- `parties/{id}/goals/{id}`: target, progress per member, expiresAt
- `partyRuns/{id}`: members, track references, validated
- `reports/{id}`
- `catalog/equipment`, `catalog/exercises`: exerciseId, equipmentId, muscle group, lowImpactOk, bodyweightAlternativeId
- `hunters/{uid}/dailyQuests/{date}`: the day's tasks (pushups, situps, squats, run km / steps) with progress, and a status
- `hunters/{uid}/shadows/{id}`: name (Igris, Tank, Iron, Beru…), grade, power, sourceBossId
- `hunters/{uid}/raids/{id}`: shadowIds, dungeonId, startedAt, endsAt (both set by the server), status
- `catalog/bosses`, `catalog/dungeons`: static game data, read-only
- `rankings/{uid}`: a public copy of a hunter's profile, written only by functions. Fields: displayName, title, rank, level, power, shadowCount, country, weeklyXp, weekId.
  - `power` combines stats, level and shadows; it plays the role of the "Hunter Association" measured power level.
  - Leaderboard queries read this collection, so the private `hunters` documents are never exposed.
- `rankingSnapshots/{weekId}`: the frozen top 100 for each week, used to show rank changes (↑/↓) and award weekly titles

### 6. Cloud Functions (`functions/`)
| Function | Type | Purpose |
|---|---|---|
| `completeAwakening` | callable | Create the hunter document. Check the inputs, work out BMI and band on the server, set low-impact mode and the starting phase and reps, and create the first daily quest |
| `submitCardio` | callable | Check the GPS track (distance, speed, accuracy, mocked locations, steps per km), then mark the walk, jog or run quest progress and its pace class |
| `submitTrial` | callable | Check the trial's distance and time (from health data), then move to the next phase and rank. A rank-up also starts a boss fight. |
| `logWeighIn` | callable | Recalculate BMI and adjust the program |
| `logBodyCheck` | callable | Phase 10: monthly height and weight; recalculate BMI, the plan and the avatar build |
| `updateAppearance` / `setShowBuild` | callable | Phase 10: save the avatar's look (schema-checked ids and colours) and whether others see the real build; copy to `rankings/{uid}` |
| (inside `submitQuestProgress` / `submitCardio`) | — | Detect an Overachievement (2× verified, safety limits passed), give a box, check hidden quests |
| `openBox` | callable | Roll the server-side loot table, counting towards the guaranteed Blessed box |
| `craftElixir` / `useElixir` | callable | Use up the ingredients; apply the streak or penalty protection |
| `startCastleFloor` / `submitCastleFloor` | callable | Demon Castle floors (needs the key) |
| `issueEmergencyQuests` | scheduled every 30 min | Pick eligible hunters at random (not in quiet hours, at most 1 a day) and send the push |
| `submitEmergencyQuest` | callable | Check the time limit and verified reps |
| `updatePresence` | callable | Turn the location into a 5 km square on the server and save presence (only if 18 or over and opted in) |
| `getNearbyHunters` | callable | Search the 5 km squares around the user, leave out blocked users and minors, return distance bands |
| `sendPartyInvite` / `respondInvite` / `leaveParty` | callable | Manage parties; preset messages only |
| `submitPartyRun` | callable | Check the GPS tracks overlap; give the party XP bonus |
| `reportHunter` / `blockHunter` | callable | Safety |
| `submitFeedback` | callable | Run `feedbackRules.ts`, save the adjustments for tomorrow's quest, return recovery tips and gear cards (none when a safety stop applies), and log impressions |
| `trackGearClick` | callable | Log a click on a gear card |
| `updateOwnedEquipment` | callable | Save the equipment the user owns, and rebuild tomorrow's quest |
| (inside `submitQuestProgress`) | — | On level-up, grant any equipment unlock to `inventory`. Update `loads` for overload and deload. |
| `submitQuestProgress` | callable | Check reps and steps (steps are capped by device data when there is any). Award XP, level up and grant stat points. |
| `allocateStats` | callable | Spend free stat points |
| `dailyReset` | scheduled hourly | For hunters whose local midnight has passed: an incomplete quest sets `penaltyState`, then the next quest is created with `progression.ts` |
| `enterPenaltyZone` | callable | Start the 4-hour SURVIVAL clock (once) |
| `submitPenaltyProgress` | callable | Log survival progress: done in time clears the penalty. Late: lose 25% of current-level XP and break the streak (soft, never a full wipe) |
| `challengeBoss` / `arise` | callable | Milestone reached (30-day streak, rank-up, personal record): a boss fight, then extract its shadow |
| `startRaid` / `claimRaid` | callable | Idle raids timed on the server clock, paying out gold and materials |
| `syncRanking` | Firestore trigger on `hunters/{uid}` | Recompute `power` and update `rankings/{uid}` |
| `weeklyRankingClose` | scheduled, Monday 00:00 UTC | Snapshot the top 100, give titles ("National Level Hunter" for the global #1–10, a badge for the top in each country), then reset `weeklyXp` |
| `refreshLeaderboard` | scheduled every 10 min | Write the top 100 into a single document each (`leaderboard/global`, `leaderboard/country_{cc}`, `leaderboard/weekly`). The `/rankings` page only ever reads these documents. |
| `getMyRank` | callable | Return your global and country position, using `count()` aggregation (`where power > mine`) so the whole collection isn't read |

**Anti-cheat for rankings:**
- Daily XP is capped for each quest type.
- Steps above what the device's health data reports are rejected.
- Unusually large jumps set `flagged`, which hides the hunter from the leaderboard until reviewed.

**Indexes:** `power desc`, `country + power desc`, and `weekId + weeklyXp desc`.

`firestore.rules` gives clients read access to their own documents only. Every write goes through a Cloud Function.

### 7a. Visual system matched to the manhwa (done before any screen)
The user will provide a folder of manhwa chapters, expected at `solo-leveling-fitness/reference/chapters/`. The UI must look like the System windows in those chapters.
- **Keep the scans private:** add `reference/` to `.gitignore`. The scans are only a visual reference and are **never shipped** in the app; every effect is rebuilt in CSS and SVG.
- **Survey:**
  1. Go through the chapters and pick panels for each kind of System UI: quest notice, daily quest, status window, level-up, penalty warning, job-change quest, skill acquired, Arise / shadow extraction, inventory, rank and hunter cards, dungeon gate.
  2. Save a crop list to `reference/ui-index.md` (chapter, page, element, what to copy).
- **Extract the design rules** into `web/src/app/globals.css` as Tailwind 4 `@theme` tokens:
  - Colours: the System panel's blue and its glow, near-black background, warning red for the penalty, gold for S rank, purple for shadows.
  - Panel style: thin bordered frame with corner brackets, inner glow, translucent dark fill.
  - Fonts: a condensed sans for headers and a mono font for numbers, picked to match the lettering.
  - Motion: the window opening (horizontal line, then the panel unfolding), text typing out, and glitch and scan lines.
- **Shared components** in `web/src/components/system/`, which every screen is built from:
  - `SystemWindow`, `SystemAlert` (the [!] notices) and `QuestPanel`
  - `StatusWindow`, `ItemCard` / `ItemAcquired`, `LevelUpBurst`, `PenaltyOverlay`, `AriseSequence`, `RankBadge` and `HunterCard`
  - These are shown side by side with the reference crops on a dev-only `/system-gallery` page for checking.
- **Check:** for every component, compare a screenshot of the gallery with its reference crop, and adjust until they match. This is done before any game screen is built.

### 7. Web screens (`web/src/app/*/page.tsx` + `web/src/components/`)
Every screen is built only from the `components/system/` set above.
- **Awakening** (`/awakening`): the onboarding steps above as typed-out System windows, with the BMI shown as a stat bar, the safety check, the optional baseline test and the plan reveal
- **Overachievement:** a gold "Bonus objective" bar on the quest panel once 1× is done, the System reward notice, and the box-opening animation (Blessed boxes glow purple)
- **Quest log:** daily, hidden ("???" until cleared), emergency (with countdown) and the titles collection
- **Demon Castle** (`/castle`): a floor tower with locked or unlocked floors and floor-boss portraits
- **Nearby** (`/nearby`): the opt-in screen, hunter cards with distance bands, the preset-message sheet, block and report
- **Party** (`/party`): members, starting a party run, the party goal progress bar
- **Status Check:** a feedback sheet after the quest with chips for each category, a severity toggle, then the results: tomorrow's changes, a recovery skill and gear cards. It can be skipped, but skipping keeps the plan unchanged.
- **Gear** (`/gear`): browse gear by category and by hunter class, and see what was suggested from recent Status Checks.
- **Inventory** (`/inventory`): an item grid styled like the manhwa inventory, with rarity frames.
  - Locked items appear as silhouettes with the level that unlocks them.
  - Owned and not-owned toggles.
  - Tapping an item shows the exercises it unlocks.
- **Strength logger:** for each set, the reps done and the weight (kg) used, with the target load from `loads` filled in.
- **Program** (`/hunter`): the current phase on the walk → run ladder, a progress bar to the next trial, the "Begin Trial" button, the weigh-in prompt and a BMI history line
- **System window HUD:** the blue System panels, the daily quest ("Preparation to Become Powerful"), level-up popup and stat allocation
- **Quest logger:** rep counters, and a steps sync button (native only)
- **Shadow army:** grid of shadows, the Arise extraction animation, and raid dispatch with a countdown
- **Penalty Zone:** a full-screen takeover while `penaltyState` is active:
  - red glitch shader, looping haptics and an eerie sound loop
  - a 4-hour survival timer
  - reward screens locked, but the rest of the app stays usable
- **Hunter Rankings** (`/rankings`): styled like the Hunter Association board in the anime.
  - Tabs: Global / My country / This week.
  - Top 3 shown as large cards with rank colours (S rank gold, National Level purple glow).
  - Below that, a list of the top 100 with ↑/↓ change since last week, and your own position pinned at the bottom.
  - A System popup appears when you move up, e.g. "Your ranking has risen to #4,812."
  - Tapping a hunter opens a public profile with their avatar, rank, stats and shadow count.
- **Avatar:** 5 silhouette stages driven by rank and total stats, with layered CSS/SVG aura effects that grow stronger with rank. **Phase 10 replaces this with a customisable 3D avatar** whose height and build come from the player's own body data; the SVG version stays as the fallback and in leaderboard rows.

### 7b. Running costs and how to cut them (saved as `docs/COSTS.md`)
**Assumptions:**
- Firebase Blaze (pay-as-you-go) list prices as last known; check them in the Firebase pricing calculator before launch.
- 30% of monthly active users (MAU) use the app on a given day.
- After the cost cuts below, each daily user causes about 40 Firestore reads, 15 writes and 12 function calls a day.

**Fixed costs:**
- Apple Developer **$99/yr**, recovered by making the iOS app **paid at $1.99**; about 59 sales a year cover it.
- Google Play **$25 once**; the Android app is free.
- A domain, about **$10/yr**, when the app launches. Not needed during development (`*.vercel.app`).

**Monthly infrastructure cost (estimate)**
| | 1k MAU | 10k MAU | 100k MAU |
|---|---|---|---|
| Firestore (reads, writes, storage) | $0 (free tier) | ~$3 | ~$45 |
| Cloud Functions (calls + compute) | $0 | ~$2 | ~$25 |
| Web hosting + bandwidth (Vercel Hobby in development; Pro or Cloudflare Pages at launch) | $0 | $0–20 | $20 |
| Cloud Storage (GPS tracks, weigh-in photos) | $0 | ~$1 | ~$8 |
| Push notifications (FCM), on-device rep counting, GPS, health data, Google sign-in, App Check (Play Integrity / App Attest) | $0 | $0 | $0 |
| **Total with the cuts** | **≈ $0–1** | **≈ $6–30** | **≈ $100–120** |
| *Without the cuts (phone sign-in by SMS, Google Maps, model served from Firebase Hosting, raw leaderboard reads, no abuse limits)* | *~$30* | *~$300* | *~$3,000+* |

**What makes it expensive, and the cheaper way to get the same experience:**
1. **Sign-in: Google OAuth only.** It is free, and Firebase Auth's free tier covers 50k MAU. There is no SMS, which would cost about $0.01–0.05 per text and was the largest risk. Inside the app, sign-in happens natively in the shell, because Google blocks WebView sign-in.
2. **Maps:** the route is drawn as a **stylised SVG "dungeon map"** from the encoded track. It costs $0 and fits the manhwa look better than map tiles. No Google Maps and no tile provider.
3. **Rep counting on the phone:**
   - Rep counting runs entirely **on the phone** (MediaPipe), so it costs $0 per rep, and the camera image never leaves the device.
   - It uses the *lite* model (about 5 MB), served with the site with long cache headers.
   - A service worker caches it, so each user downloads it once.
4. **Leaderboard: one document per view.**
   - The scheduled function `refreshLeaderboard` writes the **top 100 into one document every 10 minutes** (`leaderboard/global`, `leaderboard/country_{cc}`, `leaderboard/weekly`). Each page view is **1 read** instead of 100.
   - Your own position uses a `count()` query, which is billed per 1,000 matching entries, and is cached for an hour.
5. **Daily reset and emergency quests:** query only `nextResetAt <= now` (indexed) rather than scanning every hunter each hour.
6. **Static catalogs** (exercises, equipment, gear, bosses, feedback chips) are bundled as JSON in the web build, so reading them costs nothing. The secret catalogs (hidden quests, loot tables) are loaded once per function instance and kept in memory.
7. **Fewer documents:** each day's quest, loads and progress live in one document each. Progress is sent **per set or session, not per rep**.
8. **GPS tracks:** encode them as compressed polylines and store them in **Cloud Storage**, not Firestore. The function checks the track from the request body.
9. **Client caching:** Firestore's persistent local cache plus a TanStack Query `staleTime`, so screens don't read the same data again.
10. **Functions settings:**
    - v2 with **concurrency** (one instance serves many requests), 256 MB memory, minimum instances 0.
    - Region `asia-south1`, close to users.
11. **Presence:** write only when the user's 5 km square changes, or every 30 minutes. A Firestore TTL policy deletes old entries.
12. **Abuse protection without a proxy** (Decision 6):
    - **App Check:** `enforceAppCheck: true` on every callable. In the app, tokens come natively (Play Integrity / App Attest) over the bridge; in a browser, from reCAPTCHA v3. A request without a valid token is rejected before the function runs.
    - **`maxInstances`** on every function, a hard ceiling on what a flood can cost.
    - **A per-uid rate limit** in memory in each instance, free because it keeps no database state.
    - **Budget alerts** at $10, $50 and $200.
13. **Art:** layered SVG/CSS avatars and auras instead of a hand-drawn illustration per stage. This saves a one-off cost of about $500–2,000 for commissioned art.
    - **Phase 10 (3D avatar):** no running cost, since rendering happens on the phone and the assets are static and cached. The one-off art cost is $0 using VRoid Studio and Blender, or about $300–800 to commission base bodies with shape keys. The first avatar load is kept under 2.5 MB.

### 8. Verification
- **`progression.ts` unit tests:**
  - BMI band edges (18.4, 18.5, 24.9, 25, 29.9, 30)
  - Low-impact users never get jog or run quests
  - Steps up by level within a phase
  - A phase is locked until its trial passes
  - Two missed days step the target down
  - Only unlocked and owned equipment is used, otherwise the bodyweight alternative
  - Weight goes up after 2 successful sessions and down after 2 failures
  - Awakening Week targets are 60% with ×3 XP, then on day 8 targets return to full and the steeper level curve starts
  - Fast early levels don't raise training difficulty (`trainedDaysInPhase` limits it)
- **Overachievement and loot tests:**
  - 2× verified gives a box; manual entry, low-impact mode, Awakening Week, pain in the last 48 hours, or a third time in a week do not
  - The 5th Overachievement guarantees a Blessed box
  - Loot-table odds over 10,000 rolls
- **Hidden-quest tests:** each condition fires exactly once, and clients can't read the catalog (rules test)
- **Nearby tests:**
  - Under-18 and not-opted-in users never appear
  - Exact coordinates are never stored (check the `presence` documents)
  - Blocked users are left out
  - Party-run overlap with matching and non-matching GPS track fixtures
- **`feedbackRules.ts` tests:**
  - Each chip produces the expected adjustment
  - Red-flag chips stop the next quest and show no gear
  - The same pain 3 days in a row raises the alert
  - Gear is matched by chip, BMI band and phase
- **Verification tests:**
  - Unit tests for `submitCardio` with recorded GPS fixtures: a real walk passes; driving, a teleport, a mocked track and a route with no steps are all rejected.
  - Rep-counter tests that replay recorded pose-landmark JSON (good and bad push-up and squat clips).
  - Unit tests for the rep timing checks and the load sanity limits.
- `pnpm test`: mocha tests for every callable against the emulators, covering level-up maths, penalty trigger and clear, raid timing (a raid can't be claimed early by changing the device clock) and the rules denying direct writes. Also test `syncRanking` (power maths), `getMyRank` with seeded hunters, the weekly snapshot and reset, and that a `flagged` hunter is excluded.
- Run `pnpm build` in `web/` to confirm the static export to `out/` succeeds (it fails if anything server-only slipped in).
- `pnpm dev` with the Firebase emulators: play one full day in the browser (do the onboarding and check the BMI and plan shown, complete the 1 km walk quest, level up, allocate points, miss a day using a time-shifted `dailyReset`, clear the penalty).
- Cypress test of that same flow.
- **Shell:** run `flutter analyze && flutter test`, then `flutter run --flavor dev -t lib/main_dev.dart` on a real device against the dev Vercel site. Check that:
  - native Google sign-in signs the web app in, and the App Check token reaches the web app (a callable succeeds; a call without the token is rejected)
  - the bridge handshake, haptics, step sync and the scheduled Penalty notification all work. Also do a real 1 km walk with the screen locked and compare the distance with a phone's built-in fitness app, and count 20 camera push-ups to check the counter is right.
- **Build order:** see "Development phases" at the top. Each phase runs only the checks above that belong to the sections it builds.
