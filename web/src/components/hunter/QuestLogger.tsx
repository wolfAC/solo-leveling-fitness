"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { DungeonMap } from "@/components/hunter/DungeonMap";
import { EquipmentIcon } from "@/components/hunter/EquipmentIcon";
import { repModes, RepSession, type RepMode } from "@/components/hunter/RepSession";
import { Bar } from "@/components/system/parts";
import { Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { submitCardio, submitQuestProgress, type ProgressResult, type TrackInput } from "@/lib/api";
import { EXERCISE_LABEL, EXERCISES, isCoreTask, type Quest, type QuestTask } from "@/lib/game";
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
  title,
  header,
  footer,
  onResult,
}: {
  quest: Quest;
  /** Window title; defaults to "Log progress" (or "Bonus objective"). */
  title?: string;
  /** Shown above the task list, e.g. the quest name and overall progress. */
  header?: ReactNode;
  /** Replaces the verified-XP note under the list. */
  footer?: ReactNode;
  /**
   * The Overachievement bonus objective (docs/PLAN.md → §4c): core tasks at
   * 2× their target, counting only camera- and GPS-verified work.
   */
  bonus?: boolean;
  onResult: (r: ProgressResult) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  // One task open at a time; the first unfinished one until the hunter picks.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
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
  const open = openId === undefined ? tasks.find((t) => t.done < t.target)?.id : openId;
  const toggle = (id: string) => setOpenId(open === id ? null : id);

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
    <SystemWindow title={title ?? (bonus ? "Bonus objective" : "Log progress")} icon={title ? "alert" : "none"}>
      {header}
      {bonus && (
        <p className="mb-4 text-[0.85em] text-sys-gold">
          [Bonus objective available: double every core task, counted by camera or GPS.]
        </p>
      )}
      <ul className={`space-y-2 text-left text-[0.92em] ${title ? "-mx-[7%]" : ""}`}>
        {tasks.map((task) =>
          task.exerciseId ? (
            <EquipmentRow
              key={task.id}
              task={task}
              open={open === task.id}
              onToggle={() => toggle(task.id)}
              busy={log.isPending}
              onLog={(amount, kg) => log.mutate({ taskId: task.id, amount, ...(kg === undefined ? {} : { kg }) })}
            />
          ) : (
            <TaskRow
              key={task.id}
              task={task}
              open={open === task.id}
              onToggle={() => toggle(task.id)}
              busy={log.isPending}
              onLog={(amount) => log.mutate({ taskId: task.id, amount })}
              manual={!bonus}
              onVerify={(mode) => setSession(task.kind === "cardio" ? { kind: "cardio", task } : { kind: "reps", task, mode })}
            />
          ),
        )}
      </ul>
      <Rule className="my-4" />
      {footer ?? (
        <p className="text-[0.75em] opacity-70">
          {bonus
            ? "[Optional. Amounts typed in earlier today don't count toward it.]"
            : "[Verified entries earn full XP. Typed-in amounts earn half.]"}
        </p>
      )}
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

/** Small task glyphs for the list-bar icon square. */
const TASK_PATHS: Record<string, string> = {
  cardio: "M13 4a2 2 0 1 0 0 .01M10 21l2-6 3 3v3m-5-12 4 1 3 4m-7-5-3 4",
  pushups: "M3 17h18M6 17l4-5h6l3 5M10 12l1-3",
  situps: "M4 18h16M8 18l3-6 5 3M11 12l-1-4",
  squats: "M12 4a2 2 0 1 0 0 .01M12 7v5l-4 3v4m4-7 4 3v4",
};

function TaskIcon({ task }: { task: QuestTask }) {
  if (task.exerciseId) {
    const equipment = EXERCISES.find((e) => e.id === task.exerciseId)?.equipment[0] ?? "bodyweight";
    return <EquipmentIcon id={task.standInFor ? "bodyweight" : equipment} className="size-6" />;
  }
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
      <path d={TASK_PATHS[task.id] ?? TASK_PATHS.squats} />
    </svg>
  );
}

const Progress = ({ task, unit }: { task: QuestTask; unit: string }) =>
  task.done >= task.target ? (
    <span className="text-sys-green">[Clear]</span>
  ) : (
    <span>
      [{Math.round(task.done * 10) / 10}/{task.target}
      {unit.trim().toUpperCase()}]
    </span>
  );

const inputClass = "mt-1 block min-h-11 w-20 border border-[var(--bar-rim)] bg-[var(--slot-fill)] px-2 text-base text-white";

/**
 * An equipment exercise (docs/PLAN.md → §4): logged set by set, with the load
 * used. The target load is filled in; the server bounds what it accepts.
 */
function EquipmentRow({
  task,
  busy,
  open,
  onToggle,
  onLog,
}: {
  task: QuestTask;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  onLog: (amount: number, kg?: number) => void;
}) {
  const perSet = task.perSet ?? task.target;
  const [amount, setAmount] = useState(String(perSet));
  const [kg, setKg] = useState(task.load ? String(task.load.kg) : "");
  const done = task.done >= task.target;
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
      <Bar
        icon={<TaskIcon task={task} />}
        label={task.label}
        sub={
          <>
            {task.sets} × {perSet}
            {unit}
            {task.load && ` @ ${task.load.kg} kg${each}`}
            {standIn && ` · stand-in for ${standIn}`}
          </>
        }
        value={<Progress task={task} unit={unit} />}
        state={done ? "locked" : "normal"}
        onClick={onToggle}
        expanded={open}
        progress={task.done / task.target}
      >
        {open && (task.setsLogged ?? []).length > 0 && (
          <ol className="mb-2 flex flex-wrap gap-x-3 text-[0.72em] opacity-80">
            {task.setsLogged!.map((set, i) => (
              <li key={set.at + "-" + i}>
                Set {i + 1}: {set.amount}
                {unit}
                {set.kg !== null && ` @ ${set.kg} kg`}
              </li>
            ))}
          </ol>
        )}
        {open && !done && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[0.68em] tracking-wider">
              {task.unit === "sec" ? "Seconds" : "Reps"}
              <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} className={inputClass} />
            </label>
            {task.load && (
              <label className="text-[0.68em] tracking-wider">
                kg{each}
                <input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^0-9.]/g, ""))} className={inputClass} />
              </label>
            )}
            <SystemButton small primary disabled={busy} onClick={submit}>
              Log set
            </SystemButton>
          </div>
        )}
      </Bar>
    </li>
  );
}

function TaskRow({
  task,
  busy,
  manual = true,
  open,
  onToggle,
  onLog,
  onVerify,
}: {
  task: QuestTask;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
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
      <Bar
        icon={<TaskIcon task={task} />}
        label={task.label}
        sub={verified ? <span className="text-sys-green">Verified</span> : undefined}
        value={<Progress task={task} unit={unit} />}
        state={done ? "locked" : "normal"}
        onClick={onToggle}
        expanded={open}
        progress={task.done / task.target}
      >
        {open && !done && (
          <div className="space-y-3">
            {/* Verified first: it earns full XP. */}
            <div className="grid auto-cols-fr grid-flow-col gap-2">
              {task.kind === "cardio" ? (
                <SystemButton small primary disabled={busy} onClick={() => onVerify("camera")}>
                  Start run
                </SystemButton>
              ) : (
                modes.map((mode) => (
                  <SystemButton key={mode} small primary disabled={busy} onClick={() => onVerify(mode)}>
                    {MODE_LABEL[mode]}
                  </SystemButton>
                ))
              )}
            </div>
            {manual && (
              <div>
                <p className="mb-1.5 text-[0.65em] tracking-wider opacity-60">Type it in · half XP</p>
                <div className="grid grid-cols-3 gap-2">
                  {steps.map((step) => (
                    <SystemButton key={step} small disabled={busy} onClick={() => onLog(step)}>
                      +{step}
                      {unit}
                    </SystemButton>
                  ))}
                  <SystemButton small disabled={busy} onClick={() => onLog(remaining)}>
                    All
                  </SystemButton>
                </div>
              </div>
            )}
          </div>
        )}
        {open && lastRun && (
          <figure className="mt-3">
            <DungeonMap points={decodePolyline(lastRun.route)} label={`Route of the last run, ${lastRun.distanceKm} km`} />
            <figcaption className="mt-1 text-center text-[0.72em] opacity-80">
              {lastRun.distanceKm} km · {formatPace(lastRun.paceSecPerKm)} /km · {lastRun.paceClass.replace("-", " ")}
            </figcaption>
          </figure>
        )}
      </Bar>
    </li>
  );
}
