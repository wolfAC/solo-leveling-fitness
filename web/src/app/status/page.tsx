"use client";

import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { StreakWindow } from "@/components/hunter/Streak";
import { Gauge, StatTile } from "@/components/system/parts";
import { SystemWindow } from "@/components/system/SystemWindow";
import { allocateStats } from "@/lib/api";
import { useQuest } from "@/lib/hunter";
import { BMI_LABEL, CARDIO_PHASE_NAMES, vitals, type Hunter, type StatName } from "@/lib/game";

export default function StatusPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Status uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

/** The five abilities in radar order (clockwise from the top), with their short codes and icons. */
const ABILITIES: { id: StatName; name: string; code: string; note?: string; icon: ReactNode }[] = [
  { id: "strength", name: "Strength", code: "STR", icon: <path d="M6 9v6M18 9v6M3 11v2M21 11v2M6 12h12" /> },
  { id: "agility", name: "Agility", code: "AGI", icon: <path d="M13 3 5 13h6l-1 8 8-10h-6l1-8Z" /> },
  { id: "sense", name: "Sense", code: "SEN", icon: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></> },
  { id: "intelligence", name: "Intelligence", code: "INT", note: "+MP", icon: <path d="M12 3 4 7v5c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V7l-8-4ZM9 12l2 2 4-4" /> },
  { id: "vitality", name: "Vitality", code: "VIT", note: "+HP", icon: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" /> },
];

const HP_COLOR = "#ff5d6c";
const MP_COLOR = "#4f8dff";

/**
 * Status screen: a character sheet. The plate up top carries identity and
 * HP/MP, the abilities window shows the five stats as a radar and as rows
 * with "+" buttons while there are points to spend, and the program window
 * summarises training.
 */
function Status({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const today = useQuest(uid, hunter.currentQuestDate).data?.status;
  const [error, setError] = useState<string | null>(null);
  const spend = useMutation({
    mutationFn: (stat: StatName) => allocateStats({ stat, points: 1 }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not spend that point."),
    onSuccess: () => setError(null),
  });
  const { hp, mp } = vitals(hunter);
  const title = hunter.titles?.[hunter.titles.length - 1];
  const canSpend = hunter.freePoints > 0 && !spend.isPending;
  // Bars share one scale: the next round ten above the best stat.
  const scale = Math.max(20, Math.ceil((Math.max(...ABILITIES.map((a) => hunter.stats[a.id])) + 1) / 10) * 10);

  return (
    <main className="flex flex-1 flex-col gap-5 px-4 pb-8">
      <header className="mx-auto w-full max-w-[30rem] pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] uppercase">
        <div className="flex items-center gap-4">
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
            <p className="text-[0.65rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Status</p>
            <h1 className="truncate text-lg font-semibold leading-tight tracking-wide">{hunter.displayName}</h1>
            <p className="truncate text-[0.7rem] tracking-wider text-sys-gold">{title ?? `${hunter.rank}-rank hunter`}</p>
          </div>
          <div className="shrink-0 text-right leading-none">
            <p className="text-[0.65rem] tracking-[0.25em] opacity-70">Level</p>
            <p className="mt-1 font-mono text-4xl font-semibold" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.55)" }}>
              {hunter.level}
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <Vital label="HP" value={hp} color={HP_COLOR} />
          <Vital label="MP" value={mp} color={MP_COLOR} />
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <StatTile label="Job" value="None" />
          <StatTile label="Fatigue" value={0} />
          <StatTile label="Points" value={hunter.freePoints} tone={hunter.freePoints > 0 ? "text-sys-green" : undefined} />
        </dl>
      </header>

      {hunter.freePoints > 0 && (
        <p
          role="status"
          className="mx-auto flex w-full max-w-[30rem] items-center gap-2.5 border border-sys-green/60 bg-sys-green/10 px-3 py-2.5 text-[0.75rem] tracking-wider uppercase"
          style={{ boxShadow: "0 0 12px rgb(80 220 140 / 0.25)" }}
        >
          <span aria-hidden="true" className="size-2 shrink-0 rotate-45 animate-[nav-pulse_1.6s_ease-in-out_infinite] bg-sys-green" />
          <span className="flex-1">
            {hunter.freePoints} ability {hunter.freePoints === 1 ? "point" : "points"} to spend
          </span>
          <span className="opacity-70">Tap +</span>
        </p>
      )}

      <SystemWindow title="Abilities" icon="none">
        <Radar stats={hunter.stats} scale={scale} />

        <ul className="mt-4 space-y-1.5 text-left">
          {ABILITIES.map((a) => (
            <AbilityRow
              key={a.id}
              ability={a}
              value={hunter.stats[a.id]}
              scale={scale}
              onAdd={hunter.freePoints > 0 ? () => canSpend && spend.mutate(a.id) : undefined}
              busy={spend.isPending && spend.variables === a.id}
            />
          ))}
        </ul>
        {error && (
          <p role="alert" className="mt-3 text-center text-sm text-penalty normal-case">
            {error}
          </p>
        )}
      </SystemWindow>

      <StreakWindow hunter={hunter} uid={uid} todayStatus={today} />

      <SystemWindow title="Program" icon="none">
        <dl className="grid grid-cols-2 gap-2 text-center">
          <StatTile label="Phase" value={`${hunter.program.phase} · ${CARDIO_PHASE_NAMES[hunter.program.phase]}`} />
          <StatTile label={`BMI · ${BMI_LABEL[hunter.profile.bmiBand]}`} value={hunter.profile.bmi} />
        </dl>
        <div className="mt-4 text-left">
          <div className="mb-1.5 flex justify-between text-[0.72rem] tracking-wider uppercase">
            <span className="opacity-75">Days toward the trial</span>
            <span className="font-mono">{Math.min(hunter.trainedDaysInPhase, 10)} / 10</span>
          </div>
          <Gauge value={hunter.trainedDaysInPhase / 10} label="Days trained toward the next trial" />
        </div>
        {hunter.program.lowImpact && (
          <p className="mt-3 text-left text-[0.72rem] tracking-wider text-sys-gold uppercase">Low-impact mode on</p>
        )}
        <Link
          href="/hunter/"
          className="mt-4 flex min-h-11 items-center justify-center gap-2 border border-[var(--bar-rim)] bg-[var(--bar-fill)] text-[0.75rem] tracking-[0.2em] uppercase transition-colors hover:border-[var(--sys-line-peak)]"
        >
          View program <span aria-hidden="true">›</span>
        </Link>
      </SystemWindow>
    </main>
  );
}

/** HP or MP: a segmented bar, always full (fatigue isn't tracked yet), with the value on the right. */
function Vital({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-7 text-sm font-semibold tracking-wider" style={{ color }}>
        {label}
      </span>
      <div className="flex h-3 flex-1 gap-[3px]" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <span key={i} className="flex-1 -skew-x-[20deg]" style={{ background: color, boxShadow: `0 0 6px ${color}`, opacity: 0.55 + (i / 16) * 0.45 }} />
        ))}
      </div>
      <span className="w-16 text-right font-mono text-sm font-semibold">
        <span className="sr-only">{label} </span>
        {value.toLocaleString()}
      </span>
    </div>
  );
}

/** Pentagon radar of the five abilities against the shared scale, with rings at each quarter. */
function Radar({ stats, scale }: { stats: Record<StatName, number>; scale: number }) {
  const C = 100;
  const R = 70;
  const at = (i: number, r: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / ABILITIES.length;
    return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
  };
  const ring = (f: number) => ABILITIES.map((_, i) => at(i, R * f).join(",")).join(" ");
  const shape = ABILITIES.map((a, i) => at(i, R * Math.min(1, stats[a.id] / scale)).join(",")).join(" ");

  return (
    <svg
      viewBox="0 0 200 200"
      className="mx-auto block w-full max-w-[16rem] overflow-visible"
      role="img"
      aria-label={`Ability chart: ${ABILITIES.map((a) => `${a.name} ${stats[a.id]}`).join(", ")}`}
    >
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill={f === 1 ? "rgb(13 39 71 / 0.6)" : "none"} stroke="rgb(143 211 244 / 0.25)" strokeWidth={f === 1 ? 1 : 0.6} />
      ))}
      {ABILITIES.map((_, i) => {
        const [x, y] = at(i, R);
        return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="rgb(143 211 244 / 0.18)" strokeWidth={0.6} />;
      })}
      <polygon
        points={shape}
        fill="rgb(94 203 250 / 0.28)"
        stroke="var(--sys-line-peak)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        style={{ filter: "drop-shadow(0 0 4px var(--sys-line-peak))", transition: "all 500ms ease-out" }}
      />
      {ABILITIES.map((a, i) => {
        const [x, y] = at(i, R * Math.min(1, stats[a.id] / scale));
        return <circle key={a.id} cx={x} cy={y} r={2.6} fill="#fff" />;
      })}
      {ABILITIES.map((a, i) => {
        const [x, y] = at(i, R + 17);
        return (
          <text key={a.id} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-white font-mono" fontSize={9}>
            <tspan x={x} dy="-0.5em" fill="var(--sys-line-peak)" letterSpacing="1.5">
              {a.code}
            </tspan>
            <tspan x={x} dy="1.15em" fontWeight={600}>
              {stats[a.id]}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}

function AbilityRow({
  ability,
  value,
  scale,
  onAdd,
  busy,
}: {
  ability: (typeof ABILITIES)[number];
  value: number;
  scale: number;
  onAdd?: () => void;
  busy: boolean;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 border border-[var(--bar-rim)]/60 bg-[var(--bar-fill)] px-3 py-2">
      <span className="grid size-9 shrink-0 place-items-center border border-[var(--win-ornament-dim)]/60 bg-[var(--slot-fill)] text-[var(--sys-line-peak)]">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {ability.icon}
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 uppercase">
          <span className="text-[0.82rem] tracking-wider">{ability.name}</span>
          {ability.note && <span className="text-[0.6rem] tracking-wider text-[var(--sys-line-peak)] opacity-80">{ability.note}</span>}
        </div>
        <div className="mt-1.5">
          <Gauge value={value / scale} label={`${ability.name} ${value}`} />
        </div>
      </div>
      <span className="w-9 text-right font-mono text-lg font-semibold">{value}</span>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          disabled={busy}
          aria-label={`Add a point to ${ability.name}`}
          className="grid size-11 shrink-0 cursor-pointer place-items-center border border-sys-green/70 bg-sys-green/10 text-xl leading-none text-sys-green transition-colors hover:bg-sys-green/25 disabled:opacity-50"
          style={{ boxShadow: "0 0 8px rgb(80 220 140 / 0.3)" }}
        >
          +
        </button>
      )}
    </li>
  );
}
