"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { DungeonMap } from "@/components/hunter/DungeonMap";
import { ExerciseIcon, motionFor } from "@/components/hunter/ExerciseIcon";
import { repModes, RepSession, type RepMode } from "@/components/hunter/RepSession";
import { SystemButton, SystemWindow } from "@/components/system/SystemWindow";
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
      <ul className={`space-y-2.5 text-left ${title ? "-mx-[7%]" : ""}`}>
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
      <div className="mt-5">
      {footer ?? (
        <p className="text-[0.75em] opacity-70">
          {bonus
            ? "[Optional. Amounts typed in earlier today don't count toward it.]"
            : "[Verified entries earn full XP. Typed-in amounts earn half.]"}
        </p>
      )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

const MODE: Record<RepMode, { label: string; hint: string; icon: ReactNode }> = {
  camera: {
    label: "Count with camera",
    hint: "Full body in view",
    icon: (
      <>
        <path d="M4 8h3l2-3h6l2 3h3v11H4V8Z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
  },
  proximity: {
    label: "Chest-to-phone",
    hint: "Phone under your chest",
    icon: (
      <>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M10 6h4M12 17v.01" />
      </>
    ),
  },
};

const RUN_ICON = (
  <>
    <path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11Z" />
    <circle cx="12" cy="10" r="2.2" />
  </>
);

const unitSuffix = (unit: QuestTask["unit"]) => (unit === "km" ? " km" : unit === "sec" ? " s" : "");
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * One goal of the quest as a card: the exercise acting itself out, the goal
 * and its numbers, and a progress edge along the bottom. Tapping it opens
 * the ways to log it; a cleared goal turns green with a tick.
 */
function QuestCard({
  task,
  sub,
  open,
  onToggle,
  children,
}: {
  task: QuestTask;
  sub?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  const done = task.done >= task.target;
  const share = Math.min(1, Math.max(0, task.done / task.target));
  const unit = unitSuffix(task.unit).trim();
  return (
    <li
      className={`relative overflow-hidden border uppercase transition-[border-color,box-shadow,background-color] duration-300 ${
        done
          ? "border-sys-green/45 bg-sys-green/[0.06]"
          : open
            ? "border-[#9fe6ff]/80 bg-[var(--bar-selected)] shadow-[0_0_12px_rgb(95_208_240/0.3)]"
            : "border-[var(--bar-rim)]/70 bg-[var(--bar-fill)]"
      }`}
    >
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left uppercase hover:bg-white/[0.04]">
        <span
          className={`relative grid size-12 shrink-0 place-items-center border ${done ? "border-sys-green/50 text-sys-green" : "border-[var(--bar-rim)] text-white"} bg-[var(--slot-fill)]`}
        >
          <ExerciseIcon motion={motionFor(task)} className="size-9" />
          {done && (
            <span aria-hidden="true" className="absolute -right-1.5 -bottom-1.5 grid size-5 rotate-45 place-items-center bg-sys-green">
              <svg viewBox="0 0 12 12" className="size-3 -rotate-45" fill="none" stroke="#04140b" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="m2.5 6.2 2.3 2.3 4.7-5" />
              </svg>
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[0.88rem] tracking-wide ${done ? "opacity-80" : ""}`}>{task.label}</span>
          {sub && <span className="mt-0.5 block truncate text-[0.62rem] tracking-wider opacity-70">{sub}</span>}
        </span>
        <span className="shrink-0 text-right leading-none">
          {done ? (
            <span className="text-[0.75rem] font-semibold tracking-[0.2em] text-sys-green">Clear</span>
          ) : (
            <>
              <span className="font-mono text-lg font-semibold">{round1(task.done)}</span>
              <span className="font-mono text-[0.75rem] opacity-60">
                {" "}
                / {task.target}
                {unit && ` ${unit}`}
              </span>
            </>
          )}
        </span>
        <svg viewBox="0 0 12 12" aria-hidden="true" className={`size-3 shrink-0 opacity-60 transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
          <path d="M2 4.5 6 8l4-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && children && <div className="border-t border-white/[0.08] px-3 pt-3 pb-3.5">{children}</div>}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.07]">
        <span
          className="block h-full transition-[width] duration-500"
          style={{
            width: `${share * 100}%`,
            background: done ? "var(--sys-green)" : "var(--sys-line-peak)",
            boxShadow: `0 0 6px ${done ? "var(--sys-green)" : "var(--sys-line-peak)"}`,
          }}
        />
      </span>
    </li>
  );
}

/** The verified way to log: a big glowing action that earns full XP. */
function VerifyButton({ icon, label, hint, disabled, onClick }: { icon: ReactNode; label: string; hint: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 border border-[#9fe6ff] uppercase bg-[linear-gradient(90deg,rgb(64_190_230/0.35),rgb(64_190_230/0.12))] px-3 py-2 text-left shadow-[0_0_12px_rgb(95_208_240/0.35)] transition-[background-color,box-shadow] hover:shadow-[0_0_18px_rgb(95_208_240/0.55)] disabled:opacity-50"
    >
      <svg viewBox="0 0 24 24" className="size-6 shrink-0 text-[var(--sys-line-peak)]" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {icon}
      </svg>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.82rem] tracking-wider">{label}</span>
        <span className="block truncate text-[0.6rem] tracking-wider normal-case opacity-70">{hint}</span>
      </span>
      <span className="shrink-0 bg-sys-green px-1.5 py-0.5 text-[0.55rem] font-semibold tracking-[0.15em] text-[#04140b]">Full XP</span>
    </button>
  );
}

/** Small typed-in amount button (half XP). */
function ManualChip({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 cursor-pointer border border-white/15 bg-black/20 font-mono text-[0.75rem] tracking-wide transition-colors hover:border-[var(--bar-rim)] hover:bg-white/5 disabled:opacity-45"
    >
      {children}
    </button>
  );
}

const inputClass = "mt-1 block min-h-11 w-20 border border-[var(--bar-rim)] bg-[var(--slot-fill)] px-2 font-mono text-base text-white";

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
  const logged = task.setsLogged ?? [];

  const submit = () => {
    const a = Number(amount);
    const k = Number(kg);
    if (!(a > 0)) return;
    if (task.load && !(k > 0)) return;
    onLog(Math.min(a, 300), task.load ? k : undefined);
  };

  return (
    <QuestCard
      task={task}
      open={open}
      onToggle={onToggle}
      sub={
        <>
          {task.sets} × {perSet}
          {unit}
          {task.load && ` @ ${task.load.kg} kg${each}`}
          {standIn && ` · for ${standIn}`}
        </>
      }
    >
      {/* Set pips: one per planned set, lit as they are logged. */}
      <ol className="mb-3 flex flex-wrap gap-1.5">
        {Array.from({ length: Math.max(task.sets ?? 0, logged.length) }, (_, i) => {
          const set = logged[i];
          return (
            <li
              key={i}
              className={`min-w-16 border px-2 py-1 text-center font-mono text-[0.62rem] ${set ? "border-sys-green/50 bg-sys-green/10 text-sys-green" : "border-white/15 opacity-60"}`}
            >
              Set {i + 1}
              <span className="block">{set ? `${set.amount}${unit}${set.kg !== null ? ` · ${set.kg}kg` : ""}` : "—"}</span>
            </li>
          );
        })}
      </ol>
      {!done && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[0.62rem] tracking-wider">
            {task.unit === "sec" ? "Seconds" : "Reps"}
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} className={inputClass} />
          </label>
          {task.load && (
            <label className="text-[0.62rem] tracking-wider">
              kg{each}
              <input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^0-9.]/g, ""))} className={inputClass} />
            </label>
          )}
          <div className="flex-1 [&_button]:w-full">
            <SystemButton small primary disabled={busy} onClick={submit}>
              Log set {Math.min(logged.length + 1, Math.max(task.sets ?? 1, logged.length + 1))}
            </SystemButton>
          </div>
        </div>
      )}
    </QuestCard>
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
  const remaining = Math.max(0, round1(task.target - task.done));
  const steps = task.unit === "km" ? KM_STEPS : REP_STEPS;
  const unit = unitSuffix(task.unit);
  const done = remaining === 0;
  const verified = task.verification !== "manual";
  const modes = task.kind === "cardio" ? [] : repModes(task.id);
  const lastRun = task.runs?.[task.runs.length - 1];

  return (
    <QuestCard
      task={task}
      open={open}
      onToggle={onToggle}
      sub={
        done ? (
          verified ? <span className="text-sys-green">Verified</span> : "Typed in"
        ) : (
          <>
            {remaining}
            {unit} to go{verified && task.done > 0 && <span className="text-sys-green"> · verified</span>}
          </>
        )
      }
    >
      {(!done || lastRun) && (
        <>
      {!done && (
        <div className="space-y-3">
          {/* Verified first: it earns full XP. */}
          <div className="space-y-2">
            {task.kind === "cardio" ? (
              <VerifyButton icon={RUN_ICON} label="Start run" hint="GPS tracks your route" disabled={busy} onClick={() => onVerify("camera")} />
            ) : (
              modes.map((mode) => (
                <VerifyButton key={mode} icon={MODE[mode].icon} label={MODE[mode].label} hint={MODE[mode].hint} disabled={busy} onClick={() => onVerify(mode)} />
              ))
            )}
          </div>
          {manual && (
            <div>
              <p className="mb-1.5 flex items-center gap-2 text-[0.6rem] tracking-[0.2em] opacity-60">
                <span className="h-px flex-1 bg-white/20" />
                Or type it in · half XP
                <span className="h-px flex-1 bg-white/20" />
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {steps.map((step) => (
                  <ManualChip key={step} disabled={busy} onClick={() => onLog(step)}>
                    +{step}
                    {unit}
                  </ManualChip>
                ))}
                <ManualChip disabled={busy} onClick={() => onLog(remaining)}>
                  All {remaining}
                  {unit}
                </ManualChip>
              </div>
            </div>
          )}
        </div>
      )}
      {lastRun && (
        <figure className={done ? "" : "mt-3"}>
          <DungeonMap points={decodePolyline(lastRun.route)} label={`Route of the last run, ${lastRun.distanceKm} km`} />
          <figcaption className="mt-1 text-center text-[0.65rem] opacity-80">
            {lastRun.distanceKm} km · {formatPace(lastRun.paceSecPerKm)} /km · {lastRun.paceClass.replace("-", " ")}
          </figcaption>
        </figure>
      )}
        </>
      )}
    </QuestCard>
  );
}
