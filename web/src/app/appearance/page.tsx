"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AppearanceEditor, LookTabs, randomAppearance, type LookTab } from "@/components/hunter/AppearanceEditor";
import { HunterGate } from "@/components/hunter/HunterGate";
import { MyAvatar } from "@/components/hunter/HunterAvatar";
import { SystemButton } from "@/components/system/SystemWindow";
import { updateAppearance } from "@/lib/api";
import { BUILD_LABEL, buildFromBmi, DEFAULT_APPEARANCE, type Appearance } from "@/lib/avatar";
import type { Hunter } from "@/lib/game";

export default function AppearancePage() {
  return <HunterGate need="hunter">{({ hunter }) => <Editor hunter={hunter!} />}</HunterGate>;
}

const CHAMFER = "polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%, 0 12px)";

/**
 * The avatar editor (docs/PLAN.md → Phase 10), laid out like a game's
 * character creator: the 3D preview stays pinned at the top while the
 * options below change it, and a save bar appears only with unsaved changes.
 */
function Editor({ hunter }: { hunter: Hunter }) {
  const saved = hunter.appearance ?? DEFAULT_APPEARANCE;
  const router = useRouter();
  const [draft, setDraft] = useState<Appearance>(saved);
  const [tab, setTab] = useState<LookTab>("hair");
  const save = useMutation({ mutationFn: () => updateAppearance(draft) });
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const build = buildFromBmi(hunter.profile.bmi).build;
  const edit = (next: Appearance) => {
    setDraft(next);
    save.reset();
  };

  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-4 px-4 pb-28">
      {/* Pinned stage and category tabs: the avatar stays in view while scrolling the options. */}
      <div className="sticky top-0 z-20 -mx-4 bg-gradient-to-b from-[#05070d] from-90% to-transparent px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div style={{ filter: "drop-shadow(0 0 8px var(--win-halo))" }}>
          <div className="bg-[linear-gradient(90deg,rgb(84_178_220/0.35),var(--sys-line-peak)_50%,rgb(84_178_220/0.35))] p-px" style={{ clipPath: CHAMFER }}>
            <div
              className="relative"
              style={{ clipPath: CHAMFER, background: "radial-gradient(ellipse at 50% 85%, rgb(38 214 251 / 0.18), transparent 60%), linear-gradient(180deg, #0d2547, #050b18)" }}
            >
              <MyAvatar hunter={hunter} appearance={draft} interactive showGrid className="h-[15.5rem] w-full" />
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-2.5">
                <div className="pointer-events-auto">
                  <IconButton label="Back" onClick={() => router.back()}>
                    <path d="M15 5l-7 7 7 7" />
                  </IconButton>
                </div>
                <div className="min-w-0 flex-1 pt-1 uppercase">
                  <p className="text-[0.58rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Appearance</p>
                  <p className="truncate text-sm leading-tight font-semibold tracking-wide">{hunter.displayName}</p>
                </div>
                <div className="pointer-events-auto flex gap-1.5">
                  <IconButton label="Random look" onClick={() => edit(randomAppearance())}>
                    <path d="M4 7h3l10 10h3M4 17h3l3-3m4-4 3-3h3M18 4l2 3-2 3M18 14l2 3-2 3" />
                  </IconButton>
                  <IconButton label="Undo changes" disabled={!changed} onClick={() => edit(saved)}>
                    <path d="M4 9h11a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4" />
                  </IconButton>
                </div>
              </div>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-2.5 text-[0.56rem] tracking-[0.2em] uppercase">
                <span className="border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono tracking-wider opacity-85">
                  {hunter.profile.heightCm} cm · {BUILD_LABEL[build]}
                </span>
                <span className="opacity-50">Drag to turn</span>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-2">
          <LookTabs tab={tab} onTab={setTab} />
        </div>
      </div>

      <section className="border border-[var(--bar-rim)]/60 bg-[rgb(8_20_40/0.72)] px-3 py-4">
        <AppearanceEditor value={draft} onChange={edit} tab={tab} />
      </section>

      {/* Save bar: only while there are unsaved changes, just above the tab bar. */}
      {(changed || save.isPending || save.isError || save.isSuccess) && (
        <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 animate-[sys-fade_200ms_ease-out] px-3">
          <div
            className="mx-auto flex max-w-[30rem] items-center gap-3 border border-[var(--sys-line-peak)]/60 bg-[#081a33]/95 px-3 py-2 backdrop-blur"
            style={{ boxShadow: "0 0 14px var(--win-halo)" }}
            role="status"
          >
            <p className="flex-1 text-[0.72rem] tracking-wider uppercase">
              {save.isError ? (
                <span className="text-penalty normal-case">{save.error instanceof Error ? save.error.message : "Could not save."}</span>
              ) : save.isSuccess && !changed ? (
                <span className="text-sys-green">[Appearance updated]</span>
              ) : (
                "Unsaved changes"
              )}
            </p>
            {changed && (
              <SystemButton small primary disabled={save.isPending} onClick={() => !save.isPending && save.mutate()}>
                {save.isPending ? "Saving…" : "Save"}
              </SystemButton>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function IconButton({ label, disabled = false, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 cursor-pointer place-items-center border border-[var(--bar-rim)] bg-[#081a33]/80 text-white/80 transition-colors hover:border-[var(--sys-line-peak)] hover:text-white disabled:cursor-default disabled:opacity-35"
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}
