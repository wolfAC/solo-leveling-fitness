"use client";

import { useState } from "react";

import { SystemWindow } from "@/components/system/SystemWindow";
import type { Hunter } from "@/lib/game";
import { useQuestHistory } from "@/lib/hunter";

/**
 * Streaks (Phase 12): days in a row with the daily quest cleared. A compact
 * card for home (this week, the next milestone), and a full window for the
 * Status screen (four-week calendar, best streak, shields, milestones).
 */

type DayState = "cleared" | "missed" | "rest" | "today" | "none";

const GOLD = "#f3c95a";
const STATE_STYLE: Record<DayState, { bg: string; border: string; label: string }> = {
  cleared: { bg: "rgb(243 201 90 / 0.85)", border: GOLD, label: "Cleared" },
  missed: { bg: "rgb(255 93 108 / 0.25)", border: "rgb(255 93 108 / 0.7)", label: "Missed" },
  rest: { bg: "rgb(94 203 250 / 0.2)", border: "rgb(94 203 250 / 0.6)", label: "Rest day" },
  today: { bg: "transparent", border: "var(--sys-line-peak)", label: "Today" },
  none: { bg: "rgb(255 255 255 / 0.04)", border: "rgb(255 255 255 / 0.1)", label: "No quest" },
};

/** Milestones and what they unlock; the hidden quest's stays a mystery. */
const MILESTONES: { days: number; reward: string }[] = [
  { days: 3, reward: "First-streak bonus XP" },
  { days: 7, reward: "Boss: Kasaka appears" },
  { days: 14, reward: "Two weeks unbroken" },
  { days: 30, reward: "Boss: Tank appears" },
  { days: 60, reward: "???" },
  { days: 100, reward: "Hundred-day hunter" },
];

const nextMilestone = (streak: number) => MILESTONES.find((m) => m.days > streak) ?? null;

/** Local date key `YYYY-MM-DD`, `n` days before `from`. */
function daysBefore(from: string, n: number): string {
  const d = new Date(`${from}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function useDays(hunter: Hunter, uid: string, count: number, todayStatus: string | undefined) {
  const history = useQuestHistory(uid, count, todayStatus).data ?? [];
  const byDate = new Map(history.map((q) => [q.date, q.status]));
  return Array.from({ length: count }, (_, i) => {
    const date = daysBefore(hunter.currentQuestDate, count - 1 - i);
    const status = byDate.get(date);
    const state: DayState =
      status === "completed" ? "cleared" : status === "failed" ? "missed" : status === "rest" ? "rest" : status === "active" ? "today" : "none";
    return { date, state };
  });
}

export function Flame({ lit, className = "size-10" }: { lit: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 32 40" className={`${className} ${lit ? "streak-flame" : ""}`} aria-hidden="true" style={lit ? { filter: `drop-shadow(0 0 6px ${GOLD})` } : undefined}>
      <defs>
        <linearGradient id="streak-flame-g" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={lit ? "#ff7a2e" : "#3a4458"} />
          <stop offset="0.55" stopColor={lit ? GOLD : "#56607c"} />
          <stop offset="1" stopColor={lit ? "#fff3c4" : "#7f8aa3"} />
        </linearGradient>
      </defs>
      <path d="M16 2c2 7 10 11 10 22a10 10 0 0 1-20 0c0-5 2-8 4-10 0 4 2 6 4 6-2-6 0-12 2-18Z" fill="url(#streak-flame-g)" />
      {lit && <path d="M16 22c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1 1 2 2 2-1-2 0-4 0-6Z" fill="#fff8e0" opacity="0.9" />}
    </svg>
  );
}

function ShieldNote({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="flex items-center gap-1 text-[0.62rem] tracking-wider text-[var(--sys-line-peak)] uppercase">
      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M8 1.5 2.5 3.5v4c0 3.4 2.3 6 5.5 7 3.2-1 5.5-3.6 5.5-7v-4L8 1.5Z" />
      </svg>
      {count} shield{count === 1 ? "" : "s"}
    </span>
  );
}

function statusLine(hunter: Hunter, today: string | undefined): { text: string; tone: string } {
  if (today === "completed") return { text: `Kept today · come back tomorrow for day ${hunter.streak + 1}`, tone: "text-sys-green" };
  if (today === "rest") return { text: "Rest day · your streak is safe", tone: "text-[var(--sys-line-peak)]" };
  if (hunter.streak === 0) return { text: "Clear today's quest to start a streak", tone: "opacity-80" };
  return { text: `Clear today's quest to make it ${hunter.streak + 1}`, tone: "text-sys-gold" };
}

/** Home: the flame, the count, this week's days and the next milestone. */
export function StreakCard({ hunter, uid, todayStatus }: { hunter: Hunter; uid: string; todayStatus: string | undefined }) {
  const week = useDays(hunter, uid, 7, todayStatus);
  const next = nextMilestone(hunter.streak);
  const prev = [...MILESTONES].reverse().find((m) => m.days <= hunter.streak)?.days ?? 0;
  const line = statusLine(hunter, todayStatus);
  const lit = hunter.streak > 0;

  return (
    <section
      aria-label={`Streak: ${hunter.streak} days`}
      className="mx-auto w-full max-w-[30rem] border px-3 py-3 uppercase"
      style={{
        borderColor: lit ? "rgb(243 201 90 / 0.55)" : "var(--bar-rim)",
        background: lit ? "radial-gradient(ellipse at 10% 50%, rgb(243 201 90 / 0.16), transparent 60%), rgb(10 12 22 / 0.6)" : "var(--bar-fill)",
        boxShadow: lit ? "0 0 14px rgb(243 201 90 / 0.18)" : undefined,
      }}
    >
      <div className="flex items-center gap-3">
        <Flame lit={lit} className="size-11 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-1.5">
            <span className="font-mono text-3xl leading-none font-semibold" style={{ color: lit ? GOLD : undefined, textShadow: lit ? `0 0 10px ${GOLD}` : undefined }}>
              {hunter.streak}
            </span>
            <span className="text-[0.7rem] tracking-[0.2em] opacity-80">day streak</span>
          </p>
          <p className={`mt-1 truncate text-[0.62rem] tracking-wider normal-case ${line.tone}`}>{line.text}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[0.55rem] tracking-[0.2em] opacity-60">Best</p>
          <p className="font-mono text-sm">{Math.max(hunter.bestStreak ?? 0, hunter.streak)}</p>
          <ShieldNote count={hunter.shields?.streak ?? 0} />
        </div>
      </div>

      <ol className="mt-3 grid grid-cols-7 gap-1.5" aria-label="The last seven days">
        {week.map((d) => {
          const st = STATE_STYLE[d.state];
          const weekday = new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "narrow", timeZone: "UTC" });
          return (
            <li key={d.date} className="flex flex-col items-center gap-1" aria-label={`${d.date}: ${st.label}`}>
              <span
                className={`grid h-6 w-full -skew-x-[14deg] place-items-center border ${d.state === "today" ? "animate-pulse" : ""}`}
                style={{ background: st.bg, borderColor: st.border, boxShadow: d.state === "cleared" ? `0 0 6px ${GOLD}` : undefined }}
              >
                {d.state === "cleared" && (
                  <svg viewBox="0 0 12 12" className="size-3 skew-x-[14deg]" fill="none" stroke="#2a1d00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m2.5 6.2 2.3 2.3 4.7-5" />
                  </svg>
                )}
                {d.state === "missed" && <span className="skew-x-[14deg] text-[0.6rem] text-penalty">✕</span>}
              </span>
              <span className={`text-[0.55rem] ${d.state === "today" ? "text-[var(--sys-line-peak)]" : "opacity-60"}`}>{weekday}</span>
            </li>
          );
        })}
      </ol>

      {next && (
        <div className="mt-3">
          <div className="mb-1 flex justify-between text-[0.58rem] tracking-wider">
            <span className="opacity-70">Next: {next.days} days · {next.reward}</span>
            <span className="font-mono">{next.days - hunter.streak} to go</span>
          </div>
          <div className="h-1.5 bg-white/10" role="progressbar" aria-label="Progress to the next streak milestone" aria-valuemin={prev} aria-valuemax={next.days} aria-valuenow={hunter.streak}>
            <div
              className="h-full transition-[width] duration-700"
              style={{ width: `${((hunter.streak - prev) / (next.days - prev)) * 100}%`, background: GOLD, boxShadow: `0 0 6px ${GOLD}` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

/** Status screen: a four-week calendar, records, shields and every milestone. */
export function StreakWindow({ hunter, uid, todayStatus }: { hunter: Hunter; uid: string; todayStatus: string | undefined }) {
  const [weeks, setWeeks] = useState<4 | 8>(4);
  const days = useDays(hunter, uid, weeks * 7, todayStatus);
  const best = Math.max(hunter.bestStreak ?? 0, hunter.streak);
  const cleared = days.filter((d) => d.state === "cleared").length;
  const tracked = days.filter((d) => d.state !== "none" && d.state !== "today").length;

  return (
    <SystemWindow title="Streak" icon="none">
      <div className="-mx-[7%] space-y-4 text-left uppercase">
        <div className="flex items-center gap-3">
          <Flame lit={hunter.streak > 0} className="size-14 shrink-0" />
          <dl className="grid flex-1 grid-cols-3 gap-2 text-center">
            <Stat label="Current" value={`${hunter.streak}d`} gold />
            <Stat label="Best" value={`${best}d`} />
            <Stat label="Cleared" value={tracked ? `${Math.round((cleared / tracked) * 100)}%` : "–"} />
          </dl>
        </div>
        <div className="flex items-center justify-between">
          <ShieldNote count={hunter.shields?.streak ?? 0} />
          <div className="ml-auto flex gap-1" role="radiogroup" aria-label="Calendar length">
            {([4, 8] as const).map((w) => (
              <button key={w} type="button" role="radio" aria-checked={weeks === w} onClick={() => setWeeks(w)} className="sys-tab min-h-8 cursor-pointer px-2.5 text-[0.6rem] tracking-wider uppercase">
                {w} weeks
              </button>
            ))}
          </div>
        </div>

        <ol className="grid grid-cols-7 gap-1" aria-label={`The last ${weeks} weeks`}>
          {days.map((d) => {
            const st = STATE_STYLE[d.state];
            return (
              <li
                key={d.date}
                aria-label={`${d.date}: ${st.label}`}
                title={`${d.date} · ${st.label}`}
                className={`grid aspect-square place-items-center border font-mono text-[0.55rem] ${d.state === "today" ? "animate-pulse" : ""}`}
                style={{ background: st.bg, borderColor: st.border, color: d.state === "cleared" ? "#2a1d00" : undefined, boxShadow: d.state === "cleared" ? `0 0 5px rgb(243 201 90 / 0.6)` : undefined }}
              >
                {Number(d.date.slice(8))}
              </li>
            );
          })}
        </ol>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[0.55rem] tracking-wider opacity-80">
          {(["cleared", "missed", "rest", "today"] as const).map((k) => (
            <li key={k} className="flex items-center gap-1">
              <span aria-hidden="true" className="size-2.5 border" style={{ background: STATE_STYLE[k].bg, borderColor: STATE_STYLE[k].border }} />
              {STATE_STYLE[k].label}
            </li>
          ))}
        </ul>

        <div>
          <p className="mb-2 text-[0.6rem] tracking-[0.2em] text-[var(--sys-line-peak)]">Milestones</p>
          <ol className="space-y-1.5">
            {MILESTONES.map((m) => {
              const reached = best >= m.days;
              return (
                <li key={m.days} className={`flex min-h-10 items-center gap-3 border px-3 py-1.5 ${reached ? "border-sys-gold/50 bg-sys-gold/[0.07]" : "border-white/10"}`}>
                  <span className="w-12 shrink-0 font-mono text-sm" style={{ color: reached ? GOLD : undefined }}>
                    {m.days}d
                  </span>
                  <span className={`flex-1 text-[0.68rem] tracking-wide ${reached ? "" : "opacity-60"}`}>{m.reward}</span>
                  {reached ? <span className="text-[0.6rem] tracking-wider text-sys-gold">✓ Reached</span> : <span className="font-mono text-[0.6rem] opacity-60">{m.days - hunter.streak} to go</span>}
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-[0.6rem] tracking-wide normal-case opacity-60">An Elixir of Life shield saves your streak from one missed day.</p>
        </div>
      </div>
    </SystemWindow>
  );
}

function Stat({ label, value, gold = false }: { label: string; value: string; gold?: boolean }) {
  return (
    <div className="border border-[var(--bar-rim)] bg-[var(--bar-fill)] px-1 py-1.5">
      <dt className="text-[0.55rem] tracking-[0.2em] opacity-70">{label}</dt>
      <dd className="font-mono text-base font-semibold" style={gold ? { color: GOLD } : undefined}>
        {value}
      </dd>
    </div>
  );
}
