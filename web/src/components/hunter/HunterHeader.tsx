import Link from "next/link";

import type { Hunter } from "@/lib/game";

/** Top bar: name, rank, level and progress to the next level. */
export function HunterHeader({ hunter }: { hunter: Hunter }) {
  const pct = Math.min(100, Math.round((hunter.xp / hunter.nextLevelXp) * 100));
  return (
    <header className="mx-auto flex w-full max-w-[30rem] items-center gap-4 px-1 pt-6 uppercase">
      <div
        className="grid size-12 shrink-0 place-items-center border border-[var(--win-ornament)] text-xl font-bold"
        style={{ boxShadow: "0 0 10px var(--win-halo)", textShadow: "var(--win-text-glow)" }}
        aria-label={`Rank ${hunter.rank}`}
      >
        {hunter.rank}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate font-semibold tracking-wide">{hunter.displayName}</p>
          <p className="shrink-0 text-sm">Lv. {hunter.level}</p>
        </div>
        <div
          className="mt-1.5 h-1.5 bg-white/10"
          role="progressbar"
          aria-label="Experience"
          aria-valuenow={hunter.xp}
          aria-valuemin={0}
          aria-valuemax={hunter.nextLevelXp}
        >
          <div className="h-full bg-[var(--win-rule-peak)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 flex justify-between text-[0.7rem] opacity-75">
          <span>
            XP {hunter.xp} / {hunter.nextLevelXp}
          </span>
          <span>Streak {hunter.streak}</span>
        </div>
      </div>
      <Link
        href="/status/"
        className="relative shrink-0 border border-white/60 px-3 py-2 text-xs tracking-wider hover:bg-white/10"
      >
        Stats
        {hunter.freePoints > 0 && (
          <span className="absolute -right-1.5 -top-1.5 size-3 rounded-full bg-sys-green" aria-label="Points to spend" />
        )}
      </Link>
    </header>
  );
}
