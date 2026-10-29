"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect } from "react";

import { firebase } from "@/lib/firebase";
import { isNative } from "@/lib/native/bridge";
import { nativeGoogleIdToken, nativeSignOut } from "@/lib/native/capabilities";

export const authKey = ["auth", "user"] as const;

// Google is the only sign-in method (docs/PLAN.md → Decisions). Inside the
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
