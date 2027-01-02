# Launch checklist (Phase 9)

What is already built, what only you can do (accounts, payments, store consoles), and the order to do it in. Tick items off as you go.

## 1. Built and tested

- **Account deletion** (App Store guideline 5.1.1(v), Google Play's account deletion policy): More → Settings → Delete account, after typing `DELETE`. The `deleteAccount` callable (`functions/src/hunters/account.ts`) removes:
  - the hunter document and all its subcollections
  - `rankings/{uid}` and the hunter's leaderboard entries
  - Nearby presence, and the messages they sent to others
  - party membership, their reports, and their gear logs
  - finally, the Firebase Auth user.

  Party run tracks expire within 24 h. Tested in `functions/test/integration/account.int.ts` and end to end in the browser.
- **Privacy policy** at `/privacy` and **terms** at `/terms`. Both are public pages, linked from the sign-in notice and from Settings.
- **Sign in with Apple** (the fallback for guideline 4.8), off by default:
  - in browsers it uses Firebase's popup;
  - in the iOS shell it uses the `AUTH_APPLE_REQUEST` bridge event (`sign_in_with_apple`) with a hashed nonce;
  - it is never shown in the Android shell.
- **Firestore config:** the collection-group index for deletion (`inbox.fromUid`) and TTL policies on `presence.expiresAt` and `partyRuns.expiresAt` are declared in `firestore.indexes.json`, so `firebase deploy` sets them up. No separate `gcloud` step is needed.

## 2. Before anything else: the name

**App Store guideline 5.2.1 and Google Play's IP policy reject apps that use another company's trademarked names or characters without permission.**
- "Solo Leveling", "Arise", "Igris", "Beru" and the manhwa's System lines are owned by D&C Media / Kakao Entertainment.
- A takedown was accepted as a risk, but a **rejection at review** is the likelier outcome.

Decide one of:
- [ ] Get a licence or written permission, and keep the names.
- [ ] Ship under an original name and rename the shadows and quest text, keeping the look. The code keeps names in a few places: `shell.json`, `web/src/app/layout.tsx`, `functions/src/catalog/shadows.json`, the quest name in `web/src/app/page.tsx`, and the legal pages.
- [ ] Ship to the web only (Vercel) first and decide on the stores later.

## 3. Accounts and settings only you can do

- [ ] **Blaze plan** on `sl-arise-dev` and `sl-arise-prod` (Firebase console → Usage and billing).
- [ ] **Budget alerts** at $10, $50 and $200 on the billing account (Google Cloud console → Billing → Budgets & alerts), or:
  ```
  CLOUDSDK_ACTIVE_CONFIG_NAME=personal gcloud billing budgets create --billing-account=<ID> \
    --display-name="sl-arise" --budget-amount=200USD \
    --threshold-rule=percent=0.05 --threshold-rule=percent=0.25 --threshold-rule=percent=1.0
  ```
- [ ] **Google sign-in enabled** in both projects (Authentication → Sign-in method). Copy the web and iOS OAuth client IDs into `shell/lib/core/config/firebase_values.dart`.
- [ ] **OAuth consent screen:** app name, support email, and the privacy policy URL (`https://<prod-host>/privacy/`).
- [ ] **reCAPTCHA v3 key** registered in App Check → Apps → Web. Put it in `web/.env.dev` / `web/.env.prod` as `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`.
- [ ] **Contact email** for privacy requests. Add `NEXT_PUBLIC_CONTACT_EMAIL=` to `web/.env.prod`. Until then the legal pages point to "the contact address on the app's store listing".
- [ ] **Vercel login** (`pnpm exec vercel login`). Use Vercel Pro, or Cloudflare Pages, if the free plan's commercial-use terms don't fit a paid iOS app.
- [ ] **Domain** (optional): add it in Vercel, then update `shell.json → webUrl.prod`, and add the domain to Firebase Auth's authorised domains.
- [ ] **Apple Developer Program** ($99/yr) and **Google Play Console** ($25 once).

## 4. iOS setup (needs the Apple developer account)

- [ ] Register the bundle ID `dev.wolf.solo_leveling_fitness.app`. Turn on **Sign in with Apple** and **App Attest**.
- [ ] In Xcode (`shell/ios/Runner.xcworkspace`) → Signing & Capabilities, add:
  - Sign in with Apple
  - App Attest
  - HealthKit
  - Background Modes → Location updates

  This creates `Runner.entitlements`.
- [ ] Add the reversed iOS client ID as a URL scheme in `Info.plist`, for Google sign-in.
- [ ] Enable **Apple** in Firebase Authentication. The Services ID, key and team ID are only needed for the web popup; the native flow needs only the bundle ID. Then set `NEXT_PUBLIC_APPLE_SIGNIN=true` in `web/.env.prod`.

## 5. Deploy prod

```
pnpm build && pnpm lint && pnpm test && pnpm test:integration
pnpm deploy:functions prod      # functions, rules, indexes and TTL policies
pnpm deploy:web prod            # static site to Vercel
```

Then check:
- [ ] A callable without App Check is rejected (phase 3 exit check).
- [ ] Sign in, finish a quest, delete a test account; the hunter is gone from Firestore and Auth.
- [ ] `/privacy/` and `/terms/` load signed out.

## 6. Store listings

**Shared copy:**
- **Name:** see section 2. **Subtitle (30 chars):** "Level up with real workouts"
- **Category:** Health & Fitness (secondary: Role Playing).
- **Description:**
  > You have been chosen as a Player. Every day the System gives you a quest: walk, then jog, then run, plus push-ups, sit-ups and squats sized to your body. Your phone's camera counts your reps on the device, and GPS verifies your runs. Clear quests to level up, unlock home-gym gear, raise a shadow army and climb the hunter rankings. Miss one, and the Penalty Zone awaits.
  >
  > · Training that starts where you are, from a BMI check and a short safety check
  > · Camera rep counting, done on your phone; no video ever leaves it
  > · GPS dungeon runs, with walk → jog → run phases and rank-up trials
  > · Hidden quests, boss fights, the Demon Castle and loot boxes earned by training, never sold
  > · Global, country and weekly leaderboards that count verified activity only
  > · Optional Nearby hunters and parties for adults, with no exact location and preset messages only
- **Keywords (iOS, 100 chars):** `fitness rpg,workout game,level up,quest,push ups,running,gamified,home workout,rep counter,hunter`
- **Screenshots** (6.9" and 6.5" iPhone, plus a Play phone): Home quest board, the 3D avatar editor, camera rep session, dungeon run map, shadow army, rankings, level-up notice.
- **Privacy policy URL:** `https://<prod-host>/privacy/`. **Account deletion URL** (Play): the same page's "Deleting your account" section.
- **Age rating:** 13+ (12+ on iOS, Teen on Play). There is user interaction through preset messages only, and no unrestricted web access.

**iOS:** paid at $1.99, with no in-app purchases. **Android:** free.

### App Store privacy labels

| Data type | Collected | Linked to user | Tracking | Purpose |
|---|---|---|---|---|
| Name, email (sign-in) | Yes | Yes | No | App functionality |
| Health (height, weight, BMI, monthly body checks, safety and pain answers) | Yes | Yes | No | App functionality |
| Fitness (workouts, steps used to check runs) | Yes | Yes | No | App functionality |
| Precise location (run routes) | Yes | Yes | No | App functionality |
| Coarse location (Nearby, opt-in) | Yes | Yes | No | App functionality |
| User ID | Yes | Yes | No | App functionality |
| Other user content (hunter name, avatar look, preset messages, reports) | Yes | Yes | No | App functionality |
| Product interaction (gear card taps) | Yes | Yes | No | Analytics |
| Photos or videos | No: the camera is processed on device | — | — | — |

### Google Play data safety

- Data is encrypted in transit. Users can request deletion in the app.
- No data is shared with third parties; processors such as Firebase and Vercel don't count as sharing.
- **Collected:**
  - Personal info: name, email, user ID
  - Health and fitness: health info, fitness info
  - Location: approximate (optional), precise (run routes)
  - App activity: in-app actions, other user-generated content
- Every type is used for app functionality; gear taps are also used for analytics. Nothing is used for ads.

### Health data declarations

- **HealthKit:** fill in `NSHealthShareUsageDescription` (already in `Info.plist`). Health data is not used for advertising or sold.
- **Health Connect:** complete Play's Health apps declaration form for read access to steps and distance.

## 7. Review notes for Apple

- Provide a demo account: a Google account kept for review, or Sign in with Apple once it is enabled.
- Explain that camera and GPS are used for verification and are optional, since manual entry works.
- Explain that the health data stays in the app and Firebase and is never used for ads.
- If guideline 4.8 (login services) is raised, turn on Sign in with Apple (section 4) and resubmit.

## 8. After launch

- [ ] Watch the budget alerts, the Functions error rate and Firestore usage for the first week.
- [ ] Check that the TTL policies have removed old `presence` documents (Firestore → TTL).
