"use client";

import { isNative, on, request, send } from "@/lib/native/bridge";
import { getPrefs } from "@/lib/prefs";

// What the shell adds on top of the browser (docs/PLAN.md → §2). Each call
// falls back to plain browser behaviour, or does nothing, outside the shell.

export type HapticPattern = "light" | "medium" | "heavy" | "success" | "warning" | "penalty";

const VIBRATE: Record<HapticPattern, number | number[]> = {
  light: 10,
  medium: 25,
  heavy: 50,
  success: [20, 60, 20],
  warning: [60, 80, 60],
  penalty: [200, 100, 200, 100, 400],
};

/** The iOS WebView ignores navigator.vibrate, so the shell plays these natively. */
export function haptic(pattern: HapticPattern): void {
  if (!getPrefs().haptics) return;
  if (isNative()) send("HAPTIC", { pattern });
  else navigator.vibrate?.(VIBRATE[pattern]);
}

/** Schedules a local notification. `id` replaces any earlier one with the same id. */
export function scheduleNotification(n: { id: string; title: string; body: string; at: number }): void {
  send("SCHEDULE_NOTIFICATION", { id: n.id, title: n.title, body: n.body, at: new Date(n.at).toISOString() });
}

export function cancelNotification(id: string): void {
  send("CANCEL_NOTIFICATION", { id });
}

/** Native Google sign-in: Google blocks its sign-in page inside WebViews. */
export async function nativeGoogleIdToken(): Promise<string> {
  const result = await request("AUTH_GOOGLE_REQUEST");
  if (typeof result.idToken !== "string") throw new Error("Google sign-in returned no token.");
  return result.idToken;
}

/** Native Sign in with Apple (iOS shell). `nonce` is the SHA-256 of the raw nonce. */
export async function nativeAppleIdToken(nonce: string): Promise<string> {
  const result = await request("AUTH_APPLE_REQUEST", { nonce });
  if (typeof result.idToken !== "string") throw new Error("Apple sign-in returned no token.");
  return result.idToken;
}

export function nativeSignOut(): void {
  send("AUTH_SIGN_OUT");
}

/** App Check token from Play Integrity / App Attest, for the custom provider. */
export async function nativeAppCheckToken(): Promise<{ token: string; expireTimeMillis: number }> {
  const result = await request("APP_CHECK_TOKEN_REQUEST");
  if (typeof result.token !== "string" || typeof result.expireTimeMillis !== "number") {
    throw new Error("App Check returned no token.");
  }
  return { token: result.token, expireTimeMillis: result.expireTimeMillis };
}

/** `resumed`, `inactive`, `paused`, … as broadcast by the shell's lifecycle handler. */
export function onAppLifecycle(fn: (state: string) => void): () => void {
  return on("APP_LIFECYCLE_CHANGED", (p) => typeof p.state === "string" && fn(p.state));
}
