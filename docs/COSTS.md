# Running costs and how to cut them

**Assumptions:**
- Firebase Blaze (pay-as-you-go) list prices as last known; check them in the Firebase pricing calculator before launch.
- 30% of monthly active users (MAU) use the app on a given day.
- After the cost cuts below, each daily user causes about 40 Firestore reads, 15 writes and 12 function calls a day.

**Fixed costs:**
- Apple Developer **$99/yr**, recovered by making the iOS app **paid at $1.99**; about 59 sales a year cover it.
- Google Play **$25 once**; the Android app is free.
- A domain on Cloudflare, about **$10/yr**.

**Monthly infrastructure cost (estimate)**
| | 1k MAU | 10k MAU | 100k MAU |
|---|---|---|---|
| Firestore (reads, writes, storage) | $0 (free tier) | ~$3 | ~$45 |
| Cloud Functions (calls + compute) | $0 | ~$2 | ~$25 |
| Web hosting + bandwidth (Cloudflare Pages) | $0 | $0 | $0 |
| Cloudflare Worker API proxy | $0 (free 100k req/day) | $0 | ~$5 (Workers Paid; 100k MAU is about 360k calls a day) |
| Cloud Storage (GPS tracks, weigh-in photos) | $0 | ~$1 | ~$8 |
| Push notifications (FCM), on-device rep counting, GPS, health data, Google sign-in, App Check (Play Integrity / App Attest) | $0 | $0 | $0 |
| **Total with the cuts** | **≈ $0–1** | **≈ $6–10** | **≈ $85–95** |
| *Without the cuts (phone sign-in by SMS, Google Maps, model served from Firebase Hosting, raw leaderboard reads, no abuse limits)* | *~$30* | *~$300* | *~$3,000+* |

**What makes it expensive, and the cheaper way to get the same experience:**
1. **Sign-in: Google OAuth only.** It is free, and Firebase Auth's free tier covers 50k MAU. There is no SMS, which would cost about $0.01–0.05 per text and was the largest risk. Inside the app, sign-in happens natively in the shell, because Google blocks WebView sign-in.
2. **Maps:** the route is drawn as a **stylised SVG "dungeon map"** from the encoded track. It costs $0 and fits the manhwa look better than map tiles. No Google Maps and no tile provider.
3. **Rep counting on the phone:**
   - Rep counting runs entirely **on the phone** (MediaPipe), so it costs $0 per rep, and the camera image never leaves the device.
   - It uses the *lite* model (about 5 MB), served from **Cloudflare Pages** with long cache headers.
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
12. **Abuse protection: Cloudflare and App Check together.**
    - **Cloudflare first:**
      - WAF and bot protection on the domain.
      - **Rate-limiting rules** on `api.<domain>`, for example 60 calls a minute per IP. The Worker also limits each uid, for example 10 a minute on `submit*` calls.
      - Floods are stopped at Cloudflare, so they never reach Firebase billing.
    - **Then App Check:** `enforceAppCheck: true` on every callable.
      - In the app, tokens come natively (Play Integrity / App Attest) and are passed over the bridge.
      - In a browser, they come from reCAPTCHA v3.
      - A request without a valid token is rejected even when it skips Cloudflare and calls the function URL directly.
    - **Budget alerts** at $10, $50 and $200, plus a Cloudflare usage alert.
13. **Art:** layered SVG/CSS avatars and auras instead of a hand-drawn illustration per stage. This saves a one-off cost of about $500–2,000 for commissioned art.

