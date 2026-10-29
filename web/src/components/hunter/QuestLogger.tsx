"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { DungeonMap } from "@/components/hunter/DungeonMap";
import { repModes, RepSession, type RepMode } from "@/components/hunter/RepSession";
import { Rule, SystemWindow } from "@/components/system/SystemWindow";
import { submitCardio, submitQuestProgress, type ProgressResult, type TrackInput } from "@/lib/api";
import { EXERCISE_LABEL, isCoreTask, type Quest, type QuestTask } from "@/lib/game";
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
export function QuestLogger({
  quest,
  bonus = false,
  onResult,
}: {
  quest: Quest;
  /**
   * The Overachievement bonus objective (docs/PLAN.md → §4c): core tasks at
   * 2× their target, counting only camera- and GPS-verified work.
   */
  bonus?: boolean;
  onResult: (r: ProgressResult) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const done = (result: ProgressResult) => {
    setError(null);
    setSession(null);
    onResult(result);
  };
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Could not log that.");
  const log = useMutation({
    mutationFn: (v: {
      taskId: string;
      amount: number;
      verification?: "camera" | "sensor";
      repTimes?: number[];
      kg?: number;
    }) =>
      submitQuestProgress({ date: quest.date, ...v }),
    onSuccess: done,
    onError: (e) => {
      setSession(null);
      fail(e);
    },
  });

  if (quest.status !== (bonus ? "completed" : "active")) return null;
  const tasks = bonus
    ? quest.tasks.filter((t) => isCoreTask(t.id)).map((t) => ({ ...t, target: 2 * t.target, done: t.verifiedDone ?? 0 }))
    : quest.tasks;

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
    <SystemWindow title={bonus ? "Bonus objective" : "Log progress"} icon="none">
      {bonus && (
        <p className="mb-4 text-[0.85em] text-sys-gold">
          [Bonus objective available: double every core task, counted by camera or GPS.]
        </p>
      )}
      <ul className="space-y-4 text-left">
        {tasks.map((task) =>
          task.exerciseId ? (
            <EquipmentRow
              key={task.id}
              task={task}
              busy={log.isPending}
              onLog={(amount, kg) => log.mutate({ taskId: task.id, amount, ...(kg === undefined ? {} : { kg }) })}
            />
          ) : (
            <TaskRow
              key={task.id}
              task={task}
              busy={log.isPending}
              onLog={(amount) => log.mutate({ taskId: task.id, amount })}
              manual={!bonus}
              onVerify={(mode) => setSession(task.kind === "cardio" ? { kind: "cardio", task } : { kind: "reps", task, mode })}
            />
          ),
        )}
      </ul>
      <Rule className="my-4" />
      <p className="text-[0.75em] opacity-70">
        {bonus
          ? "[Optional. Amounts typed in earlier today don't count toward it.]"
          : "[Verified entries earn full XP. Typed-in amounts earn half.]"}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

const MODE_LABEL: Record<RepMode, string> = { camera: "Camera", proximity: "Proximity" };

const unitSuffix = (unit: QuestTask["unit"]) => (unit === "km" ? " km" : unit === "sec" ? " s" : "");

/**
 * An equipment exercise (docs/PLAN.md → §4): logged set by set, with the load
 * used. The target load is filled in; the server bounds what it accepts.
 */
function EquipmentRow({
  task,
  busy,
  onLog,
}: {
  task: QuestTask;
  busy: boolean;
  onLog: (amount: number, kg?: number) => void;
}) {
  const perSet = task.perSet ?? task.target;
  const [amount, setAmount] = useState(String(perSet));
  const [kg, setKg] = useState(task.load ? String(task.load.kg) : "");
  const remaining = Math.max(0, task.target - task.done);
  const done = remaining === 0;
  const unit = unitSuffix(task.unit);
  const each = task.load?.perHand ? " each" : "";
  const standIn = task.standInFor ? EXERCISE_LABEL.get(task.standInFor) : null;

  const submit = () => {
    const a = Number(amount);
    const k = Number(kg);
    if (!(a > 0)) return;
    if (task.load && !(k > 0)) return;
    onLog(Math.min(a, 300), task.load ? k : undefined);
  };

  return (
    <li>
      <div className="mb-1 flex justify-between gap-3 text-[0.9em]">
        <span>-{task.label}</span>
        <span className={done ? "text-sys-green" : undefined}>{done ? "Cleared" : `${remaining}${unit} left`}</span>
      </div>
      <p className="mb-2 text-[0.75em] opacity-85">
        {task.sets} × {perSet}
        {unit}
        {task.load && (
          <>
            {" "}
            @ <span className="text-sys-gold">{task.load.kg} kg</span>
            {each}
          </>
        )}
        {standIn && <span className="block normal-case opacity-80">Stand-in for {standIn}: acquire the item to use it.</span>}
      </p>
      {(task.setsLogged ?? []).length > 0 && (
        <ol className="mb-2 flex flex-wrap gap-x-3 text-[0.7em] opacity-75">
          {task.setsLogged!.map((set, i) => (
            <li key={set.at + "-" + i}>
              Set {i + 1}: {set.amount}
              {unit}
              {set.kg !== null && ` @ ${set.kg} kg`}
            </li>
          ))}
        </ol>
      )}
      {!done && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[0.7em] tracking-wider uppercase">
            {task.unit === "sec" ? "Seconds" : "Reps"}
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
              className="mt-1 block min-h-11 w-20 border border-white/60 bg-transparent px-2 text-base"
            />
          </label>
          {task.load && (
            <label className="text-[0.7em] tracking-wider uppercase">
              kg{each}
              <input
                inputMode="decimal"
                value={kg}
                onChange={(e) => setKg(e.target.value.replace(/[^0-9.]/g, ""))}
                className="mt-1 block min-h-11 w-20 border border-white/60 bg-transparent px-2 text-base"
              />
            </label>
          )}
          <LogButton primary disabled={busy} onClick={submit}>
            Log set
          </LogButton>
        </div>
      )}
    </li>
  );
}

function TaskRow({
  task,
  busy,
  manual = true,
  onLog,
  onVerify,
}: {
  task: QuestTask;
  busy: boolean;
  /** Show the typed-in amount buttons. */
  manual?: boolean;
  onLog: (amount: number) => void;
  onVerify: (mode: RepMode) => void;
}) {
  const remaining = Math.max(0, Math.round((task.target - task.done) * 10) / 10);
  const steps = task.unit === "km" ? KM_STEPS : REP_STEPS;
  const unit = unitSuffix(task.unit);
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
      {!done && manual && (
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
