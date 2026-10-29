"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { DungeonMap } from "@/components/hunter/DungeonMap";
import { repModes, RepSession, type RepMode } from "@/components/hunter/RepSession";
import { Rule, SystemWindow } from "@/components/system/SystemWindow";
import { submitCardio, submitQuestProgress, type ProgressResult, type TrackInput } from "@/lib/api";
import type { Quest, QuestTask } from "@/lib/game";
import { decodePolyline, formatPace } from "@/lib/geo/route";
import type { Exercise } from "@/lib/pose/counters";

const REP_STEPS = [5, 10];
const KM_STEPS = [0.5, 1];

type Session = { kind: "cardio"; task: QuestTask } | { kind: "reps"; task: QuestTask; mode: RepMode };

/**
 * Logs progress per set or session (never per rep, docs/COSTS.md). Verified
 * entries (camera or sensor reps, GPS runs) earn full XP; typed-in amounts
 * earn half (docs/PLAN.md → §3a).
 */
export function QuestLogger({ quest, onResult }: { quest: Quest; onResult: (r: ProgressResult) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const done = (result: ProgressResult) => {
    setError(null);
    setSession(null);
    onResult(result);
  };
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Could not log that.");
  const log = useMutation({
    mutationFn: (v: { taskId: string; amount: number; verification?: "camera" | "sensor"; repTimes?: number[] }) =>
      submitQuestProgress({ date: quest.date, ...v }),
    onSuccess: done,
    onError: (e) => {
      setSession(null);
      fail(e);
    },
  });

  if (quest.status !== "active") return null;

  if (session?.kind === "cardio") {
    return (
      <CardioSession
        title="Dungeon run"
        goal={`${session.task.label} ${Math.max(0, Math.round((session.task.target - session.task.done) * 10) / 10)} km`}
        onClose={() => setSession(null)}
        onFinish={async (track: TrackInput) => done(await submitCardio({ date: quest.date, taskId: session.task.id, ...track }))}
      />
    );
  }
  if (session?.kind === "reps") {
    return (
      <RepSession
        exercise={session.task.id as Exercise}
        label={session.task.label}
        mode={session.mode}
        onClose={() => setSession(null)}
        onSubmit={(repTimes, verification) =>
          log.mutate({ taskId: session.task.id, amount: repTimes.length, verification, repTimes })
        }
      />
    );
  }

  return (
    <SystemWindow title="Log progress" icon="none">
      <ul className="space-y-4 text-left">
        {quest.tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            busy={log.isPending}
            onLog={(amount) => log.mutate({ taskId: task.id, amount })}
            onVerify={(mode) => setSession(task.kind === "cardio" ? { kind: "cardio", task } : { kind: "reps", task, mode })}
          />
        ))}
      </ul>
      <Rule className="my-4" />
      <p className="text-[0.75em] opacity-70">[Verified entries earn full XP. Typed-in amounts earn half.]</p>
      {error && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

const MODE_LABEL: Record<RepMode, string> = { camera: "Camera", proximity: "Proximity" };

function TaskRow({
  task,
  busy,
  onLog,
  onVerify,
}: {
  task: QuestTask;
  busy: boolean;
  onLog: (amount: number) => void;
  onVerify: (mode: RepMode) => void;
}) {
  const remaining = Math.max(0, Math.round((task.target - task.done) * 10) / 10);
  const steps = task.unit === "km" ? KM_STEPS : REP_STEPS;
  const unit = task.unit === "km" ? " km" : "";
  const done = remaining === 0;
  const verified = task.verification !== "manual";
  const modes = task.kind === "cardio" ? [] : repModes(task.id);
  const lastRun = task.runs?.[task.runs.length - 1];

  return (
    <li>
      <div className="mb-2 flex justify-between gap-3 text-[0.9em]">
        <span>
          -{task.label}
          {verified && <span className="ml-2 text-[0.75em] text-sys-green">[Verified]</span>}
        </span>
        <span className={done ? "text-sys-green" : undefined}>{done ? "Cleared" : `${remaining}${unit} left`}</span>
      </div>
      {!done && (
        <div className="mb-2 flex flex-wrap gap-2">
          {task.kind === "cardio" ? (
            <LogButton primary disabled={busy} onClick={() => onVerify("camera")}>
              Start run (GPS)
            </LogButton>
          ) : (
            modes.map((mode) => (
              <LogButton key={mode} primary disabled={busy} onClick={() => onVerify(mode)}>
                Count: {MODE_LABEL[mode]}
              </LogButton>
            ))
          )}
        </div>
      )}
      {!done && (
        <div className="flex flex-wrap gap-2">
          {steps.map((step) => (
            <LogButton key={step} disabled={busy} onClick={() => onLog(step)}>
              +{step}
              {unit}
            </LogButton>
          ))}
          <LogButton disabled={busy} onClick={() => onLog(remaining)}>
            Finish ({remaining}
            {unit})
          </LogButton>
        </div>
      )}
      {lastRun && (
        <figure className="mt-3">
          <DungeonMap points={decodePolyline(lastRun.route)} label={`Route of the last run, ${lastRun.distanceKm} km`} />
          <figcaption className="mt-1 text-center text-[0.75em] opacity-80">
            {lastRun.distanceKm} km · {formatPace(lastRun.paceSecPerKm)} /km · {lastRun.paceClass.replace("-", " ")}
          </figcaption>
        </figure>
      )}
    </li>
  );
}

function LogButton({
  primary = false,
  disabled,
  onClick,
  children,
}: {
  primary?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-11 px-3 text-xs font-semibold tracking-wider uppercase disabled:opacity-50 ${
        primary ? "bg-[#5fd0f0] text-[#05213f] [text-shadow:none]" : "border border-white/70 hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}
