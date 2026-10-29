"use client";

import type { Hunter } from "@/lib/game";
import { useNow } from "@/lib/useNow";

const XP_SEGMENTS = 20;

function resetIn(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/**
 * Hunter status plate at the top of home: rank emblem, name and title, a big
 * level readout, a segmented XP gauge and three quick stats.
 */
export function HunterHeader({ hunter }: { hunter: Hunter }) {
  const now = useNow(30_000);
  const pct = Math.min(100, (hunter.xp / hunter.nextLevelXp) * 100);
  const lit = Math.round((pct / 100) * XP_SEGMENTS);
  const title = hunter.titles?.[hunter.titles.length - 1];

  return (
    <header className="relative mx-auto w-full max-w-[30rem] pt-[max(1.25rem,env(safe-area-inset-top))] uppercase">
      <div className="flex items-center gap-4">
        {/* Rank emblem: a glowing diamond, like the Association's rank stones. */}
        <div className="relative grid size-16 shrink-0 place-items-center" aria-label={`Rank ${hunter.rank}`}>
          <span
            aria-hidden="true"
            className="absolute inset-[9%] rotate-45 border border-[var(--win-ornament)] bg-[var(--slot-fill)]"
            style={{ boxShadow: "0 0 14px var(--win-halo), inset 0 0 12px rgb(94 203 250 / 0.25)" }}
          />
          <span aria-hidden="true" className="absolute inset-[22%] rotate-45 border border-[var(--win-ornament-dim)]/60" />
          <span className="relative text-2xl font-bold" style={{ textShadow: "0 0 8px var(--sys-line-peak)" }}>
            {hunter.rank}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[0.65rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Player</p>
          <p className="truncate text-lg font-semibold leading-tight tracking-wide">{hunter.displayName}</p>
          <p className="truncate text-[0.7rem] tracking-wider text-sys-gold">{title ?? `${hunter.rank}-rank hunter`}</p>
        </div>

        <div className="shrink-0 text-right leading-none">
          <p className="text-[0.65rem] tracking-[0.25em] opacity-70">Level</p>
          <p className="mt-1 font-mono text-4xl font-semibold" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.55)" }}>
            {hunter.level}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <div
          className="flex h-2.5 gap-[3px]"
          role="progressbar"
          aria-label="Experience"
          aria-valuenow={hunter.xp}
          aria-valuemin={0}
          aria-valuemax={hunter.nextLevelXp}
        >
          {Array.from({ length: XP_SEGMENTS }, (_, i) => (
            <span
              key={i}
              className="flex-1 -skew-x-[20deg] transition-[background-color,box-shadow] duration-500"
              style={
                i < lit
                  ? { background: "var(--sys-line-peak)", boxShadow: "0 0 6px var(--sys-line-peak)", transitionDelay: `${i * 25}ms` }
                  : { background: "rgb(255 255 255 / 0.08)" }
              }
            />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[0.7rem] opacity-75">
          <span>XP {hunter.xp.toLocaleString()} / {hunter.nextLevelXp.toLocaleString()}</span>
          <span>{Math.floor(pct)}%</span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Stat label="Streak" value={`${hunter.streak}d`} tone={hunter.streak > 0 ? "text-sys-gold" : undefined} />
        <Stat label="Gold" value={(hunter.wallet?.gold ?? 0).toLocaleString()} />
        <Stat label="Reset in" value={resetIn(hunter.nextResetAt - now)} />
      </dl>
    </header>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="border border-[var(--bar-rim)] bg-[var(--bar-fill)] px-2 py-2">
      <dt className="text-[0.6rem] tracking-[0.2em] opacity-70">{label}</dt>
      <dd className={`mt-0.5 font-mono text-sm font-semibold ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}
