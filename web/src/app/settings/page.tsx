"use client";

import { useMutation } from "@tanstack/react-query";
import type { User } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { Bar, ScreenHeader } from "@/components/system/parts";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { deleteAccount, setShowBuild } from "@/lib/api";
import { signOutHunter } from "@/lib/auth";
import type { Hunter } from "@/lib/game";

export default function SettingsPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Settings user={user} hunter={hunter!} />}</HunterGate>;
}

const PROVIDER_NAME: Record<string, string> = { "google.com": "Google", "apple.com": "Apple" };

/** Account, legal pages and account deletion (App Store 5.1.1(v), Play's deletion policy). */
function Settings({ user, hunter }: { user: User; hunter: Hunter }) {
  const router = useRouter();
  const provider = PROVIDER_NAME[user.providerData[0]?.providerId ?? ""] ?? "your account";
  const signOut = async () => {
    await signOutHunter();
    router.replace("/");
  };

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <ScreenHeader eyebrow="System" title="Settings" />
      <SystemWindow title="Account" icon="none">
        <div className="space-y-2 text-left">
          <Bar label={hunter.displayName} sub={`Signed in with ${provider}${user.email ? ` · ${user.email}` : ""}`} />
          <Bar label="Appearance" sub="Hair, eyes, skin and frame" value="›" onClick={() => router.push("/appearance/")} />
          <ShowBuild hunter={hunter} />
          <Bar label="Privacy policy" value="›" onClick={() => router.push("/privacy/")} />
          <Bar label="Terms of use" value="›" onClick={() => router.push("/terms/")} />
        </div>
        <div className="mt-6 flex justify-center">
          <SystemButton onClick={signOut}>Sign out</SystemButton>
        </div>
      </SystemWindow>

      <DeleteAccount onDeleted={signOut} />
    </main>
  );
}

/**
 * Whether other hunters see your real build (phase 10). Off by default:
 * build comes from BMI, which is health data.
 */
function ShowBuild({ hunter }: { hunter: Hunter }) {
  const toggle = useMutation({ mutationFn: (show: boolean) => setShowBuild({ show }) });
  const on = toggle.isPending ? toggle.variables : (hunter.showBuild ?? false);
  return (
    <Bar
      label="Show my build to others"
      sub={on ? "Others see your real build" : "Others see a standard build and height"}
      value={
        <span
          aria-hidden="true"
          className={`relative inline-block h-6 w-11 border transition-colors ${on ? "border-sys-green bg-sys-green/30" : "border-[var(--bar-rim)] bg-white/5"}`}
        >
          <span className={`absolute top-0.5 size-4.5 transition-[left] ${on ? "left-[1.375rem] bg-sys-green" : "left-0.5 bg-white/60"}`} />
        </span>
      }
      onClick={() => !toggle.isPending && toggle.mutate(!on)}
      state={on ? "selected" : "normal"}
    />
  );
}

function DeleteAccount({ onDeleted }: { onDeleted: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  // Signing out inside the mutation: deleting the hunter document unmounts
  // this screen before the call returns, so an onSuccess here might not run.
  const remove = useMutation({
    mutationFn: async () => {
      await deleteAccount({ confirm: "DELETE" });
      await onDeleted();
    },
  });
  const ready = typed.trim() === "DELETE" && !remove.isPending;

  return (
    <SystemWindow title="Delete account">
      {!open ? (
        <>
          <p className="text-[0.9em]">[Permanently delete your hunter and all of your data.]</p>
          <div className="mt-5 flex justify-center">
            <SystemButton onClick={() => setOpen(true)}>Delete account</SystemButton>
          </div>
        </>
      ) : (
        <div className="text-left">
          <p>
            [<Hl tone="red">Warning</Hl>: this cannot be undone.]
          </p>
          <p className="mt-3 text-[0.85em] normal-case opacity-90">
            Your level, stats, shadows, rewards, workouts, runs, weigh-ins, health answers, leaderboard entries,
            party membership and the messages you sent will be deleted straight away, and you will be signed out.
          </p>
          <label className="mt-5 block text-[0.75em] tracking-wider">
            Type DELETE to confirm
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="sys-input mt-1.5 block min-h-11 w-full px-3 text-base"
            />
          </label>
          {remove.isError && (
            <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
              {remove.error instanceof Error ? remove.error.message : "Could not delete the account. Try again."}
            </p>
          )}
          <div className="mt-5 flex justify-center gap-3">
            <SystemButton onClick={() => setOpen(false)}>Cancel</SystemButton>
            <SystemButton primary disabled={!ready} onClick={() => ready && remove.mutate()}>
              {remove.isPending ? "Deleting…" : "Delete forever"}
            </SystemButton>
          </div>
        </div>
      )}
    </SystemWindow>
  );
}
