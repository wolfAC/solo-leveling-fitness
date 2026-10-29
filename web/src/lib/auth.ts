"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect } from "react";

import { firebase } from "@/lib/firebase";
import { isNative } from "@/lib/native/bridge";
import { nativeAppleIdToken, nativeGoogleIdToken, nativeSignOut } from "@/lib/native/capabilities";

export const authKey = ["auth", "user"] as const;

// Google is the main sign-in method (docs/PLAN.md → Decisions). Inside the
// Flutter shell Google blocks WebView OAuth, so the shell signs in natively
// and hands over an ID token via the bridge; browsers use the popup.
export async function signInWithGoogle(): Promise<void> {
  if (isNative()) {
    const idToken = await nativeGoogleIdToken();
    await signInWithCredential(firebase().auth, GoogleAuthProvider.credential(idToken));
    return;
  }
  await signInWithPopup(firebase().auth, new GoogleAuthProvider());
}

/**
 * Sign in with Apple, offered next to Google for App Store guideline 4.8.
 * Off until the Apple provider is set up in Firebase
 * (`NEXT_PUBLIC_APPLE_SIGNIN=true`), and never in the Android shell.
 */
export function appleSignInAvailable(): boolean {
  if (process.env.NEXT_PUBLIC_APPLE_SIGNIN !== "true") return false;
  return !isNative() || /iPhone|iPad|iPod/.test(navigator.userAgent);
}

export async function signInWithApple(): Promise<void> {
  const provider = new OAuthProvider("apple.com");
  if (isNative()) {
    // Apple signs a hash of the nonce; Firebase checks the raw one against it.
    const rawNonce = crypto.randomUUID();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawNonce));
    const nonce = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const idToken = await nativeAppleIdToken(nonce);
    await signInWithCredential(firebase().auth, provider.credential({ idToken, rawNonce }));
    return;
  }
  provider.addScope("email");
  provider.addScope("name");
  await signInWithPopup(firebase().auth, provider);
}

export const usingEmulators = process.env.NEXT_PUBLIC_USE_EMULATORS === "true";

/**
 * Emulator only: the Auth emulator accepts an unsigned Google ID token, so
 * local play and automated checks can sign in without the popup.
 */
export async function devSignIn(name = "test-hunter"): Promise<void> {
  if (!usingEmulators) throw new Error("devSignIn only works against the emulators.");
  const idToken = JSON.stringify({ sub: name, email: `${name}@example.com`, email_verified: true, name });
  await signInWithCredential(firebase().auth, GoogleAuthProvider.credential(idToken));
}

const SKEW_KEY = "dev-clock-skew";

/**
 * Emulator only: "Dev: next day" moves the server clock forward, so countdowns
 * add that offset to the browser clock. Always 0 in production.
 */
export function devClockSkew(): number {
  if (!usingEmulators) return 0;
  try {
    return Number(localStorage.getItem(SKEW_KEY) ?? 0);
  } catch {
    return 0;
  }
}

export function setDevClockSkew(ms: number): void {
  try {
    localStorage.setItem(SKEW_KEY, String(ms));
  } catch {
    // Storage blocked: dev countdowns will read from the real clock.
  }
}

export async function signOutHunter(): Promise<void> {
  // Also drop the shell's Google session, or the next sign-in skips the account picker.
  nativeSignOut();
  await signOut(firebase().auth);
}

/** Mirrors Firebase auth state into the query cache; mount once near the root. */
export function useAuthListener(): void {
  const queryClient = useQueryClient();
  useEffect(
    () => onAuthStateChanged(firebase().auth, (user) => queryClient.setQueryData(authKey, user)),
    [queryClient],
  );
}

export function useAuthUser(): { user: User | null; loading: boolean } {
  // Never fetched: the listener above is the only writer.
  const { data, isPending } = useQuery<User | null>({
    queryKey: authKey,
    queryFn: () => new Promise<User | null>(() => {}),
    staleTime: Infinity,
  });
  return { user: data ?? null, loading: isPending };
}
