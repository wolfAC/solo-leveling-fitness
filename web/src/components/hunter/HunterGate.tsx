"use client";

import type { User } from "firebase/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { BottomNav } from "@/components/hunter/BottomNav";
import { Hl, SystemButton, eraForRank } from "@/components/system/SystemWindow";
import { QuestNoticeWindow } from "@/components/system/windows";
import { appleSignInAvailable, devSignIn, signInWithApple, signInWithGoogle, useAuthUser, usingEmulators } from "@/lib/auth";
import type { Hunter } from "@/lib/game";
import { useHunter } from "@/lib/hunter";

/** "any" turns redirects off, e.g. while the Awakening reveal is on screen. */
type Need = "hunter" | "no-hunter" | "any";

/**
 * Routes a visitor to the right place: the "Player" notice when signed out,
 * /awakening until they have onboarded, and the game once they have. It also
 * sets the window style from the hunter's rank.
 */
export function HunterGate({
  need,
  children,
}: {
  need: Need;
  children: (ctx: { user: User; hunter: Hunter | null }) => ReactNode;
}) {
  const router = useRouter();
  const { user, loading } = useAuthUser();
  const hunter = useHunter(user?.uid ?? null);

  const ready = user && hunter.isSuccess;
  const redirect = ready ? (need === "hunter" && !hunter.data ? "/awakening/" : need === "no-hunter" && hunter.data ? "/" : null) : null;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (loading) return <Splash />;
  if (!user) return <SignInNotice />;
  if (!hunter.isSuccess || redirect) return <Splash />;

  // Game screens get the tab bar; the Penalty Zone takes the whole screen.
  const nav = need === "hunter" && hunter.data && !hunter.data.penalty;
  return (
    <div
      data-era={hunter.data ? eraForRank(hunter.data.rank) : undefined}
      className={`flex flex-1 flex-col ${nav ? "pb-[calc(4rem+env(safe-area-inset-bottom))]" : ""}`}
    >
      {children({ user, hunter: hunter.data ?? null })}
      {nav && <BottomNav hunter={hunter.data!} />}
    </div>
  );
}

function Splash() {
  return (
    <main className="flex flex-1 items-center justify-center" aria-busy="true">
      <p className="animate-pulse text-sm tracking-[0.3em] text-sys-blue uppercase">System loading</p>
    </main>
  );
}

const noSubscribe = () => () => {};

function SignInNotice() {
  const [error, setError] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  // False in the static build, which has no user agent to check.
  const apple = useSyncExternalStore(noSubscribe, appleSignInAvailable, () => false);

  const signIn = (how: () => Promise<void>) => async () => {
    setError(null);
    try {
      await how();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    }
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-16">
      <QuestNoticeWindow onAccept={signIn(signInWithGoogle)} onDecline={() => setDeclined(true)}>
        <p>
          [You have acquired the qualifications to be a <Hl tone="green">&quot;Player&quot;</Hl>. Will you
          accept?]
        </p>
        <p className="mt-3 text-[0.8em] opacity-80">Accept signs you in with Google.</p>
      </QuestNoticeWindow>
      {apple && <SystemButton onClick={signIn(signInWithApple)}>Continue with Apple</SystemButton>}
      <p className="max-w-sm text-center text-[0.7rem] tracking-wider text-white/60 uppercase">
        By accepting you agree to the{" "}
        <Link href="/terms/" className="underline underline-offset-2 hover:text-white">
          terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy/" className="underline underline-offset-2 hover:text-white">
          privacy policy
        </Link>
        .
      </p>
      {declined && (
        <p className="max-w-sm text-center text-sm text-penalty uppercase">
          [Declining is not possible. The System awaits your answer.]
        </p>
      )}
      {error && (
        <p role="alert" className="max-w-sm text-center text-sm text-penalty">
          {error}
        </p>
      )}
      {usingEmulators && (
        <SystemButton
          onClick={() =>
            // ?devUser=name signs in a different test hunter, e.g. a second "phone" for parties.
            devSignIn(new URLSearchParams(window.location.search).get("devUser") ?? undefined).catch((e: Error) => setError(e.message))
          }
        >
          Dev: sign in as test hunter
        </SystemButton>
      )}
    </main>
  );
}
