"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { repModes, RepSession } from "@/components/hunter/RepSession";
import { SystemButton } from "@/components/system/SystemWindow";
import { startChallenge, submitChallenge, type ChallengeResult } from "@/lib/api";
import { EXERCISE_NAME, type Challenge, type ChallengeKind } from "@/lib/game";
import { useNow } from "@/lib/useNow";

/**
 * Starts a timed challenge (boss, castle floor or Emergency quest) and runs
 * the rep counter against its server deadline (docs/PLAN.md → §6). A
 * challenge already in progress, e.g. after a reload, resumes.
 */
export function ChallengeRunner({
  kind,
  refId,
  title,
  label,
  active,
  onResult,
}: {
  kind: ChallengeKind;
  refId: string;
  title: string;
  /** Button text. */
  label: string;
  /** hunter.challenge, to resume one in progress. */
  active: Challenge | null | undefined;
  onResult: (r: ChallengeResult) => void;
}) {
  const now = useNow(5000);
  const [error, setError] = useState<string | null>(null);
  const resumable = active && active.kind === kind && active.ref === refId && active.endsAt > now ? active : null;
  const [running, setRunning] = useState<Challenge | null>(null);
  const current = running ?? resumable;

  const start = useMutation({
    mutationFn: () => startChallenge({ kind, ref: refId }),
    onSuccess: (c) => {
      setError(null);
      setRunning(c);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not start."),
  });
  const submit = useMutation({
    mutationFn: (v: { repTimes: number[]; verification: "camera" | "sensor" }) => submitChallenge(v),
    onSuccess: (r) => {
      setRunning(null);
      onResult(r);
    },
    onError: (e) => {
      setRunning(null);
      setError(e instanceof Error ? e.message : "Could not check that set.");
    },
  });

  if (current) {
    return (
      <RepSession
        exercise={current.exercise}
        label={`${EXERCISE_NAME[current.exercise]} ×${current.reps}`}
        mode={repModes(current.exercise)[0] ?? "camera"}
        title={title}
        deadline={current.endsAt}
        busy={submit.isPending}
        onClose={() => setRunning(null)}
        onSubmit={(repTimes, verification) => submit.mutate({ repTimes, verification })}
      />
    );
  }

  return (
    <>
      <SystemButton primary onClick={() => !start.isPending && start.mutate()}>
        {start.isPending ? "Entering…" : resumable ? "Resume" : label}
      </SystemButton>
      {error && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </>
  );
}
