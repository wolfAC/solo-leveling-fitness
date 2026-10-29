"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { useEffect } from "react";

import { firebase } from "@/lib/firebase";

export const authKey = ["auth", "user"] as const;

// Google is the only sign-in method (docs/PLAN.md → Decisions). Inside the
// Flutter shell Google blocks WebView OAuth, so the shell will sign in
// natively and hand over an ID token via the bridge (step 3); until then the
// popup flow covers the browser.
export async function signInWithGoogle(): Promise<void> {
  await signInWithPopup(firebase().auth, new GoogleAuthProvider());
}

export async function signOutHunter(): Promise<void> {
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
