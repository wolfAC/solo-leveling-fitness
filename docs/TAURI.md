# Tauri 2 plan: Android + iOS

Replace the Flutter WebView shell (`shell/`) with a Tauri 2 shell (`src-tauri/`) for **Android and iOS only**. Desktop is out of scope (decided 2026-12-07). Modelled on `../pulse-app` (`docs/tauri-migration.md`). The Next.js static export (`web/out`) and the Firebase backend do not change.

## Decisions

| Item | Decision |
| --- | --- |
| Targets | Android, iOS. No desktop, so no updater plugin, single-instance, loopback OAuth or desktop App Check question. |
| Identifier | `dev.wolf.solo_leveling_fitness.app` (same as the Flutter prod id). Dev gets a `.dev` suffix. Never reuse `in.byepo.*` values. |
| Frontend | Bundle `web/out` as `frontendDist` (offline, avoids App Store 4.2). `devUrl` points at `pnpm dev` for `tauri dev`. A web change needs an app release. |
| Backend | Unchanged. The web app calls Firebase callables directly. |
| Deep-link scheme | `solo-leveling://` |
| Flavors | One environment: the `sl-arise-dev` Firebase project (the prod project was deleted 2026-12-08). `tauri.dev.conf.json` is kept for a future second flavor. |
| Distribution (for now) | Android: signed APK on GitHub Releases, with a version check against the releases API (as Pulse does). iOS: TestFlight, then App Store (GitHub cannot distribute iOS builds). |
| Flutter shell | Kept until Tauri reaches parity on a real Android and iPhone, then deleted. |
| Branching | Work on `main` only. |

## Layout

```
src-tauri/
  Cargo.toml  tauri.conf.json  tauri.dev.conf.json
  capabilities/default.json
  src/lib.rs                    plugin registration
  plugins/                      local mobile plugins (Kotlin + Swift)
    app-check/  health/  proximity/  apple-signin/  run-tracker/
  gen/android  gen/apple        generated, committed
web/src/lib/native/tauri.ts     Tauri adapter for the existing bridge
scripts/build-tauri.mjs         env check, then `pnpm --filter web build`
```

## Phases

Each phase ends with something that runs. The next phase does not start until its exit check passes. The riskiest items come first.

### Phase 0: Prerequisites
- Install full Xcode (not Command Line Tools), run it once, then `sudo xcode-select -s /Applications/Xcode.app`.
- Install the Android SDK, NDK 28 and JDK 21. Set `ANDROID_HOME`, `NDK_HOME` and `JAVA_HOME`.
- `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android aarch64-apple-ios aarch64-apple-ios-sim`.
- `brew install cocoapods`. Have an Apple Developer account and Team ID, and a Google Play Console account ready.
- You need a real Android phone and a real iPhone. Camera, sensors, health and background location cannot be tested on simulators.

**Exit:** `pnpm dlx @tauri-apps/cli info` shows no missing items for Android and iOS.

### Phase 1: Feasibility spike (2 days, throwaway branch not needed, just do not merge `gen/` until it passes)
Prove the riskiest assumptions before committing to the migration.
- Add `@tauri-apps/cli` and `@tauri-apps/api` with `pnpm add -D`. Run `pnpm tauri init`, then `tauri android init` and `tauri ios init`.
- Point `frontendDist` at `../web/out`.
- On one Android phone and one iPhone, check:
  1. the home screen renders, and navigation works across the static routes;
  2. the three.js avatar runs at an acceptable frame rate;
  3. the MediaPipe wasm model loads and the camera works in `getUserMedia`;
  4. IndexedDB persists across restarts;
  5. Firebase Auth with an emulator or dev session works.
- Write one small local plugin (the `health` plugin on Android, Health Connect step count) to measure the real cost of custom native code.

**Exit:** all five checks pass and the plugin returns real steps. **If camera or MediaPipe fails in either webview, stop and revisit Flutter.** That is the go/no-go for the whole migration.

### Phase 2: Shell, config and bridge adapter
- Finalise `tauri.conf.json`: identifier, product name, window, `frontendDist`, `devUrl`, `beforeBuildCommand: pnpm --filter web build`.
- CSP: `connect-src` for `*.googleapis.com`, `*.cloudfunctions.net`, `*.run.app`, `*.firebaseio.com`, Firebase Auth and Installations hosts; `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'` (Next export and MediaPipe wasm, with `dangerousDisableAssetCspModification: ["script-src"]` as in Pulse); `worker-src 'self' blob:`; `frame-src` for Google sign-in.
- Add `web/src/lib/native/tauri.ts`. `isNative()` returns true when `window.__TAURI_INTERNALS__` exists. `send`, `request` and `on` route to Tauri `invoke` and `listen`. Event names stay (`HAPTIC`, `LOCATION_ONCE`, `RUN_TRACK_*`, ...), so `capabilities.ts` and the screens are untouched.
- `scripts/build-tauri.mjs`: fail the build if the Firebase `NEXT_PUBLIC_*` values are missing (Pulse lesson: otherwise the app boots into `auth/invalid-api-key`). Inline only `NEXT_PUBLIC_*`.
- Icons from the existing launcher art with `pnpm tauri icon`. Splash and status bar use `#05070D`.
- Dev and prod config files with the `.dev` suffix.

**Exit:** a debug build on both devices renders the game in dev and prod configs. Typecheck and the mocha suite pass. A bridge test with a stubbed `__TAURI_INTERNALS__` passes.

### Phase 3: Sign-in and App Check

**Status (2026-12-07): Android code done and running on a Poco; iOS and the console steps are open.**
- Local plugin `src-tauri/plugins/native-auth` (Rust + Kotlin): `google_sign_in` (Credential Manager), `sign_out`, `app_check_token` (Play Integrity, debug provider in debuggable builds). Handlers are in `web/src/lib/native/tauri.ts`.
- Verified on device: the `appCheckToken` command reaches Kotlin, Firebase starts from the public ids the web app sends, and the debug provider prints its debug secret to logcat.
- **You still need to do:**
  1. Register the App Check debug secret (`adb logcat | grep "debug secret"`) under App Check -> Apps -> Manage debug tokens, for each Firebase project.
  2. Enable Google sign-in in Firebase Authentication and put the OAuth **web client ID** in `web/.env.dev` as `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Without it the app says Google sign-in is not configured.
  3. Add the signing key's SHA-1 to the Firebase Android app (debug: `keytool -list -v -keystore ~/.android/debug.keystore -storepass android`).
  4. Register the Play Integrity provider in App Check before a release build.
- iOS (Google sign-in, Sign in with Apple, App Attest) needs Xcode; `AUTH_APPLE_REQUEST` answers "not available on this device" until then.
- The Android identifier is written with hyphens (`dev.wolf.solo-leveling-fitness.app`) because Tauri rejects underscores; the Android applicationId still comes out as `dev.wolf.solo_leveling_fitness.app`.

| | Android | iOS |
| --- | --- | --- |
| Google sign-in | Credential Manager via a local Kotlin plugin (or a community plugin), then `AUTH_GOOGLE_RESULT {idToken}` | Google iOS OAuth client with the reversed client-id scheme, PKCE, deep link |
| Apple sign-in | not shown | Swift plugin over `ASAuthorizationController` with a hashed nonce, feeding `AUTH_APPLE_REQUEST` (off by default, as today) |
| App Check | Play Integrity provider | App Attest provider |

The web side keeps the existing `AUTH_*` and `APP_CHECK_TOKEN_*` contracts, so the Firebase code does not change.

**Exit on both devices:** sign in, finish a quest with App Check enforced, delete a test account.

### Phase 4: Native capabilities (parity with `shell/lib/core/native/`)

**Status (2026-12-07): web side done with unit tests; installed on a Poco with the right permissions merged. Not yet tried by hand on the phone.**
- Done in `web/src/lib/native/tauri.ts` (42 tests): haptics, scheduled and cancelled notifications on a `quests` channel (same FNV-1a ids as Flutter), `LOCATION_ONCE`, foreground run tracking with the live HUD tick, steps and proximity hooks. Manifest has `CAMERA`; location and notification permissions come from the plugins.
- **Run tracking:** the Android `run-tracker` plugin (`src-tauri/plugins/run-tracker`, Kotlin) records fixes in a foreground service of type `location` with the screen locked, counts mocked locations (`Location.isMock`), streams `RUN_TRACK_TICK`-shaped ticks over a Tauri channel and returns `{points, mockedCount}` on stop. A run recorded this way carries no `source`, so `tracking.ts` reports `"shell"` (verified GPS, party bonuses and rank trials, as with Flutter). Where the plugin is missing (iOS for now) `tauri.ts` falls back to foreground tracking and reports `source: "browser"`, because that path cannot see mocked locations and stops when the screen locks. `tracking.ts` honours a `source` from the shell; Flutter sends none and stays trusted.
- **Run-tracker status (device test on a Poco, Android 16, 2026-12-07):** verified: `start` creates a foreground service of type `location` with the `run_tracker` notification channel and a high-accuracy request; ticks reach the web app once a second (152 ticks over ~150 s, including 90 s with the screen off); the service, notification channel and process stayed alive with the screen locked; `stop` returns points and `mockedCount: 0`, ends the service and removes the location request. **Not proven: that fixes keep being recorded with the screen locked.** The phone sat still and the plugin only reports a fix after 5 m of movement, so only 4 points arrived in 150 s, all before the lock. Needs a 2-minute walk with the screen locked, then checking that the points span the whole walk and the server accepts the run as "gps". Also not tried: the real in-app run flow, and a genuine mock-location app (expect `mockedCount > 0`).
- Local plugins still to write. Each replaces a fallback in `tauri.ts`:

| Plugin | Commands and events | Wraps |
| --- | --- | --- |
| `health` | `steps_in_interval {start, end}` (ms) -> `{steps}` | Health Connect (Android), HealthKit (iOS); needs the permission prompt for steps |
| `proximity` | `start`, `stop`; emits `proximity-rep` per cover-then-uncover (min 300 ms apart) | `Sensor.TYPE_PROXIMITY`, `UIDevice.proximityState` |
| `run-tracker` (iOS) | same commands as the Android plugin | `CLLocationManager` with background updates; `CLLocationSourceInformation.isSimulatedBySoftware` for mocks. Android is done |

- Manual checks on the phone: grant location and notifications, finish a short walk, schedule a quest warning, haptics on tap, camera for rep counting.

Port one at a time, each with its own device check.
1. Haptics: `tauri-plugin-haptics` (the iOS WebView ignores `navigator.vibrate`).
2. Notifications: `tauri-plugin-notification` for `SCHEDULE_NOTIFICATION` and `CANCEL_NOTIFICATION`, including the quest and penalty warnings and the Android 13 permission prompt.
3. Lifecycle: `APP_LIFECYCLE_CHANGED` from Tauri app events.
4. Location: `tauri-plugin-geolocation` for `LOCATION_ONCE`.
5. Run tracking: local plugin. Android foreground service, iOS background location, emitting `RUN_TRACK_TICK` and `RUN_TRACK_RESULT`. **The hardest item.**
6. Steps and body data: HealthKit and Health Connect (Phase 1 plugin, extended).
7. Proximity rep counting: local plugin for `PROXIMITY_COUNT_*`.
8. Camera permissions: `NSCameraUsageDescription`, Android `CAMERA`, WebView permission grant.

**Exit:** each item verified on a real device, including a 20-minute locked-screen run that keeps tracking and a penalty warning that fires while the app is closed.

### Phase 5: Mobile project hardening
- Commit `gen/android` and `gen/apple`. Move Kotlin sources under `dev/wolf/solo_leveling_fitness/app`.
- Android: minSdk 24, `keystore.properties` (gitignored; **one key for every release of this id**), adaptive icon, Play Integrity setup.
- iOS: Team ID in `bundle.iOS.developmentTeam`, capabilities Sign in with Apple, App Attest, HealthKit and Background Modes (location). Add the Google reversed client id URL scheme.
- Safe areas, notch, keyboard resize, orientation lock, back button on Android.

**Exit:** release-signed APK and an iOS archive both install and pass the full loop.

### Phase 6: CI and releases

**Status (2026-12-07): workflow and release signing written; the workflow has not run.** Only the YAML was parsed and the Gradle change built a debug APK.
- `.github/workflows/release-tauri.yml`: on a `v*` tag, checks that the tag matches `src-tauri/tauri.conf.json` and `package.json`, builds a signed release APK (`aarch64`), refuses an unsigned one, and creates a **draft** release with the APK attached. Publish the draft to roll out.
- `src-tauri/gen/android/app/build.gradle.kts` reads `gen/android/keystore.properties` (gitignored) for release signing.
- Repository secrets to add: `SL_ENV_DEV` (the `NEXT_PUBLIC_*` lines of `web/.env.dev`, including `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID`), `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`. **Make a new release keystore for this app and back it up; every later release must use the same one.** Do not reuse Pulse's or any other project's keystore.
- Not done: the in-app Android update check (it needs to know whether `wolfAC/solo-leveling-fitness` releases are public), and the iOS archive and TestFlight upload (needs Xcode).
- The release build also needs the Play Integrity provider registered in App Check, and the release signing SHA-1 added to the Firebase Android app, or sign-in and App Check fail on release builds.

- `.github/workflows/release-tauri.yml` (adapted from Pulse): on `v*` tags, build a signed Android APK/AAB and attach to a draft GitHub release. The workflow fails if the tag and `tauri.conf.json` versions differ.
- Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `SL_ENV_PROD` (the `NEXT_PUBLIC_*` lines only).
- Android in-app update check against the GitHub releases API, opening the APK asset.
- iOS: archive and upload to TestFlight (macOS runner or local `xcodebuild`).
- Note: a GitHub APK and a Play Store install of the same id have different signatures and cannot update each other. Pick one channel per device.

**Exit:** tag `v0.1.0` produces a draft release with an installable APK, and a TestFlight build is available.

### Phase 7: Testing and cutover
- Manual matrix on one Android and one iPhone: launch, sign in, quest, run, steps, notifications, camera rep counting, delete account.
- Run the existing mocha and Cypress suites plus the bridge test.
- Staged rollout: internal testers, then Play internal and TestFlight tracks, then public.
- When parity is confirmed on real devices: delete `shell/` and `shell.json`, and update `README.md`, `docs/PLAN.md` and `docs/LAUNCH.md` (this removes the Flutter flavor setup there).

## Risks

1. **Camera and MediaPipe in mobile webviews:** the go/no-go in Phase 1.
2. **Background run tracking and scheduled notifications:** weaker in Tauri mobile than in Flutter. Phase 4 items 2 and 5 decide whether the migration holds.
3. **Custom plugin work:** health, proximity, App Check, Apple sign-in and run tracking are real Kotlin and Swift. Budget more than any other phase.
4. **Bundled frontend** ties web fixes to app releases.
5. **Store policy:** trademark (5.2.1), Sign in with Apple (4.8), health data privacy labels. See `docs/LAUNCH.md`.
6. **A webview has no remote debugging on iOS without Safari Web Inspector:** budget time for device debugging.


## Running the phone build against the local emulators

Use this while `sl-arise-dev` has no deployed functions (it needs the Blaze plan).

1. `pnpm emulators:phone` starts Auth, Firestore, Functions and Storage on shifted ports (19099, 18080, 15001, 19199, via `firebase.phone.json`) so they do not clash with another project's emulator on 8080.
2. `web/.env.emulator` (git-ignored) holds the emulator web config plus `NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID` of `sl-arise-dev`, so Google sign-in can still mint a token; the Auth emulator accepts it.
3. Build and install: `SL_ENV=emulator pnpm tauri android build --debug --apk --target aarch64 --config src-tauri/tauri.emulator.conf.json`. The extra config only adds the loopback emulator hosts to the CSP.
4. Forward the phone's ports to the Mac every time the phone reconnects:
   `adb reverse tcp:9099 tcp:19099 && adb reverse tcp:8080 tcp:18080 && adb reverse tcp:5001 tcp:15001 && adb reverse tcp:9199 tcp:19199`

Emulator data is lost when the emulators stop. Do not ship this build.
