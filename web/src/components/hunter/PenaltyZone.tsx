"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { PenaltyQuestWindow } from "@/components/system/windows";
import { drinkElixir, enterPenaltyZone, submitPenaltyProgress, type PenaltyResult } from "@/lib/api";
import type { PenaltyState } from "@/lib/game";
import { readMuted, usePenaltyAmbience, writeMuted } from "@/lib/penaltySound";
import { useNow } from "@/lib/useNow";

/**
 * Full-screen Penalty Zone (docs/PLAN.md → §7). Pending: a warning with
 * "Enter", which starts the 4-hour clock. Active: the SURVIVAL quest with a
 * live countdown. XP and stat points stay locked until it is survived.
 */
export function PenaltyZone({
  penalty,
  elixirs = 0,
  onResult,
}: {
  penalty: PenaltyState;
  /** Elixirs of Life on hand: one lifts the penalty (docs/PLAN.md → §4c). */
  elixirs?: number;
  onResult: (r: PenaltyResult) => void;
}) {
  const [entered, setEntered] = useState(false);
  const [muted, setMuted] = useState(readMuted);
  const [error, setError] = useState<string | null>(null);
  const now = useNow(1000);

  // Ambience needs a tap first, so it starts once the hunter enters in this session.
  usePenaltyAmbience(entered && !muted && penalty.status === "active");

  const enter = useMutation({
    mutationFn: () => enterPenaltyZone({}),
    onSuccess: () => setEntered(true),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not enter."),
  });
  const log = useMutation({
    mutationFn: (amount: number) => submitPenaltyProgress({ amount }),
    onSuccess: (r) => {
      setError(null);
      onResult(r);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not log that."),
  });

  const lift = useMutation({
    mutationFn: () => drinkElixir({ kind: "penalty" }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not use the Elixir."),
  });

  const msLeft = penalty.endsAt === null ? 4 * 3_600_000 : Math.max(0, penalty.endsAt - now);
  const remaining = Math.max(0, Math.round((penalty.task.target - penalty.task.done) * 10) / 10);
  const unit = penalty.task.unit === "km" ? " km" : "";
  const steps = penalty.task.unit === "km" ? [0.1, 0.25] : [5, 10];

  return (
    <div className="penalty-zone fixed inset-0 z-40 overflow-y-auto" data-era="awakened">
      <main className="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-10">
        <p className="animate-[penalty-pulse_2.4s_ease-in-out_infinite] text-xs tracking-[0.4em] text-penalty uppercase">
          Penalty Zone
        </p>

        {penalty.status === "pending" ? (
          <div className="penalty-glitch w-full">
            <SystemWindow title="Notice">
              <p>
                [You have failed to complete the daily quest. You will now be transported to the{" "}
                <Hl tone="red">&quot;Penalty Zone&quot;</Hl>.]
              </p>
              <p className="mt-4 text-[0.85em]">[Survive for 4 hours. The clock starts when you enter.]</p>
              <div className="mt-7 flex justify-center">
                <SystemButton primary onClick={() => !enter.isPending && enter.mutate()}>
                  {enter.isPending ? "Entering…" : "Enter"}
                </SystemButton>
              </div>
            </SystemWindow>
          </div>
        ) : (
          <>
            <div className="penalty-glitch w-full">
              <PenaltyQuestWindow
                task={`${penalty.task.label}: ${penalty.task.done}/${penalty.task.target}${unit}`}
                allottedHours={4}
                msLeft={msLeft}
              />
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {steps.map((step) => (
                <SystemButton key={step} onClick={() => !log.isPending && log.mutate(step)}>
                  +{step}
                  {unit}
                </SystemButton>
              ))}
              <SystemButton primary onClick={() => !log.isPending && remaining > 0 && log.mutate(remaining)}>
                Finish ({remaining}
                {unit})
              </SystemButton>
            </div>
            {!entered && (
              <SystemButton onClick={() => setEntered(true)}>Resume sound</SystemButton>
            )}
          </>
        )}

        {elixirs > 0 && (
          <SystemButton onClick={() => !lift.isPending && lift.mutate()}>Drink the Elixir of Life ({elixirs})</SystemButton>
        )}

        {error && (
          <p role="alert" className="max-w-sm text-center text-sm text-penalty">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            writeMuted(!muted);
            setMuted(!muted);
          }}
          className="min-h-11 px-3 text-xs tracking-[0.2em] uppercase opacity-70 hover:opacity-100"
        >
          {muted ? "Sound off" : "Sound on"}
        </button>
      </main>
    </div>
  );
}
