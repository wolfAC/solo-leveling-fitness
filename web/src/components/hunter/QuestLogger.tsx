"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Rule, SystemWindow } from "@/components/system/SystemWindow";
import { submitQuestProgress, type ProgressResult } from "@/lib/api";
import type { Quest, QuestTask } from "@/lib/game";

const REP_STEPS = [5, 10];
const KM_STEPS = [0.5, 1];

/**
 * Logs progress per set or session (never per rep, docs/COSTS.md). Entries
 * are manual until phase 4 adds camera and GPS verification.
 */
export function QuestLogger({ quest, onResult }: { quest: Quest; onResult: (r: ProgressResult) => void }) {
  const [error, setError] = useState<string | null>(null);
  const log = useMutation({
    mutationFn: (v: { taskId: string; amount: number }) => submitQuestProgress({ date: quest.date, ...v }),
    onSuccess: (result) => {
      setError(null);
      onResult(result);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not log that."),
  });

  if (quest.status !== "active") return null;

  return (
    <SystemWindow title="Log progress" icon="none">
      <ul className="space-y-4 text-left">
        {quest.tasks.map((task) => (
          <TaskRow key={task.id} task={task} busy={log.isPending} onLog={(amount) => log.mutate({ taskId: task.id, amount })} />
        ))}
      </ul>
      <Rule className="my-4" />
      <p className="text-[0.75em] opacity-70">[Manual entries earn half XP until verification unlocks.]</p>
      {error && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

function TaskRow({ task, busy, onLog }: { task: QuestTask; busy: boolean; onLog: (amount: number) => void }) {
  const remaining = Math.max(0, Math.round((task.target - task.done) * 10) / 10);
  const steps = task.unit === "km" ? KM_STEPS : REP_STEPS;
  const unit = task.unit === "km" ? " km" : "";
  const done = remaining === 0;

  return (
    <li>
      <div className="mb-2 flex justify-between gap-3 text-[0.9em]">
        <span>-{task.label}</span>
        <span className={done ? "text-sys-green" : undefined}>{done ? "Cleared" : `${remaining}${unit} left`}</span>
      </div>
      {!done && (
        <div className="flex flex-wrap gap-2">
          {steps.map((step) => (
            <LogButton key={step} disabled={busy} onClick={() => onLog(step)}>
              +{step}
              {unit}
            </LogButton>
          ))}
          <LogButton primary disabled={busy} onClick={() => onLog(remaining)}>
            Finish ({remaining}
            {unit})
          </LogButton>
        </div>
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
