import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";

import { isEmulator } from "./clock.js";

/** Calls per uid per minute, per instance (docs/PLAN.md → Decision 6). */
export const RATE_LIMITS = { default: 30, submit: 10 } as const;
const WINDOW_MS = 60_000;

/**
 * Fixed-window counter per uid. It lives in instance memory, so it is free
 * and resets when the instance is recycled; with `maxInstances` it bounds
 * what one account can cost without a proxy in front.
 */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly limit: number) {}

  /** Records one call; returns false once `uid` is over the limit for this window. */
  take(uid: string, now: number): boolean {
    const w = this.windows.get(uid);
    if (!w || now - w.start >= WINDOW_MS) {
      // Drop stale windows now and then so memory stays bounded.
      if (this.windows.size > 10_000) this.prune(now);
      this.windows.set(uid, { start: now, count: 1 });
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }

  private prune(now: number): void {
    for (const [uid, w] of this.windows) if (now - w.start >= WINDOW_MS) this.windows.delete(uid);
  }
}

/**
 * A signed-in callable with the abuse limits every endpoint shares: App Check
 * (skipped in the emulator, which has no attestation), an instance cap, and a
 * per-uid rate limit. `submit*` endpoints get the tighter limit.
 */
export function signedInCall<T>(name: string, handler: (uid: string, request: CallableRequest) => Promise<T>) {
  const limiter = new RateLimiter(name.startsWith("submit") ? RATE_LIMITS.submit : RATE_LIMITS.default);
  return onCall({ enforceAppCheck: !isEmulator, maxInstances: 10 }, async (request) => {
    if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    const uid = request.auth.uid;
    if (!limiter.take(uid, Date.now())) {
      throw new HttpsError("resource-exhausted", "Too many requests. Wait a minute and try again.");
    }
    return handler(uid, request);
  });
}
