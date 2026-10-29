import Link from "next/link";
import { Children, type ReactNode } from "react";

import { Grow } from "./Grow";

/**
 * Building blocks inside System windows, each copied from a reference crop
 * (reference/ui-index.md). Screens use these instead of ad-hoc boxes so every
 * card reads as part of the same System.
 */

type BarState = "normal" | "selected" | "locked";

const barStyle: Record<BarState, string> = {
  normal: "bg-[var(--bar-fill)] border-[var(--bar-rim)]",
  selected: "bg-[var(--bar-selected)] border-[#9fe6ff] shadow-[0_0_10px_rgb(95_208_240/0.45)]",
  locked: "bg-white/[0.04] border-white/10 text-white/40",
};

/**
 * List bar (SL12/014 skills, SL12/013 rewards): a translucent lighter strip
 * with a thin rim, an optional icon square on the left and a value on the
 * right ("Lv.1", "+3"). Locked rows are greyed like "(UNKNOWN) MAX".
 */
export function Bar({
  icon,
  label,
  sub,
  value,
  state = "normal",
  onClick,
  expanded,
  progress,
  children,
  className = "",
}: {
  icon?: ReactNode;
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  state?: BarState;
  onClick?: () => void;
  /** With onClick: the row opens and closes the content below it. */
  expanded?: boolean;
  /** 0–1: a thin gauge along the bottom of the row. */
  progress?: number;
  /** Extra content below the row (actions, details). */
  children?: ReactNode;
  className?: string;
}) {
  const row = (
    <div className="flex min-h-11 items-center gap-3 px-3 py-2">
      {icon && (
        <span className="grid size-9 shrink-0 place-items-center border border-[var(--bar-rim)] bg-[var(--slot-fill)]">{icon}</span>
      )}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate">{label}</span>
        {sub && <span className="block truncate text-[0.72em] normal-case opacity-75">{sub}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-right font-mono text-[0.95em]">{value}</span>}
      {expanded !== undefined && (
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={`size-3 shrink-0 opacity-70 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
        >
          <path d="M2 4.5 6 8l4-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      )}
    </div>
  );
  const gauge = progress !== undefined && (
    <div aria-hidden="true" className="mx-3 mb-2 h-[3px] bg-white/10">
      <div
        className="h-full bg-[var(--sys-line-peak)] shadow-[0_0_6px_var(--sys-line-peak)] transition-[width] duration-500"
        style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%` }}
      />
    </div>
  );
  return (
    <div className={`border uppercase ${barStyle[state]} ${className}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-expanded={expanded}
          className="block w-full cursor-pointer uppercase text-inherit transition-colors hover:bg-white/5"
        >
          {row}
          {gauge}
        </button>
      ) : (
        <>
          {row}
          {gauge}
        </>
      )}
      {Children.toArray(children).length > 0 && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

/** Section label inside a window: bracketed caps, like "[PASSIVE]" (SL12/014). */
export function Section({ children }: { children: ReactNode }) {
  return <p className="mb-2 mt-1 text-left text-[0.85em] opacity-90">[{children}]</p>;
}

/** Inventory slot (SL13/012): a dark square in the item grid. */
export function Slot({
  children,
  glow,
  dim = false,
  selected = false,
  label,
  onClick,
  corner,
}: {
  children?: ReactNode;
  /** Rarity glow colour for an item that is in use. */
  glow?: string;
  dim?: boolean;
  selected?: boolean;
  label: string;
  onClick?: () => void;
  /** Small text in the bottom corner (unlock level). */
  corner?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={`relative grid aspect-square w-full place-items-center border bg-[var(--slot-fill)] ${
        selected ? "border-white" : "border-[var(--win-ornament-dim)]/70"
      } ${dim ? "text-white/25" : ""}`}
      style={glow ? { boxShadow: `inset 0 0 12px ${glow}, 0 0 6px ${glow}`, borderColor: selected ? undefined : glow } : undefined}
    >
      {children}
      {corner && <span className="absolute bottom-0.5 right-1 text-[0.55rem] text-white/70">{corner}</span>}
    </button>
  );
}

/** Item card (SL13/018): green panel, bright green glow, icon tile on the left. */
export function ItemCard({
  icon,
  name,
  lines,
  glow = "var(--item-glow-green)",
  fill = "var(--item-card)",
}: {
  icon?: ReactNode;
  name: ReactNode;
  lines?: ReactNode[];
  glow?: string;
  fill?: string;
}) {
  return (
    <div
      className="mx-auto flex w-full max-w-[30rem] items-center gap-4 border p-4 text-left uppercase"
      style={{ background: fill, borderColor: glow, boxShadow: `0 0 18px 2px ${glow}, inset 0 0 18px rgb(0 0 0 / 0.35)` }}
    >
      {icon && <div className="grid size-20 shrink-0 place-items-center bg-black/40 text-white">{icon}</div>}
      <div className="min-w-0 space-y-1.5 text-[0.9em]">
        <p>[ITEM: {name}]</p>
        {lines?.map((l, i) => (
          <p key={i} className="opacity-90">
            {l}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Demon Castle skin (SL57/003): near-black panel, thin gold rule, gold left-aligned text. */
export function GoldPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="gold-skin mx-auto w-full max-w-[30rem] border border-rank-gold/70 p-5 text-left uppercase text-rank-gold"
      style={{ background: "linear-gradient(160deg, rgb(19 19 17 / 0.94), rgb(30 28 22 / 0.94))" }}
    >
      <h2 className="mb-4 text-xl font-medium tracking-wide">{title}</h2>
      <Grow className="text-[0.9em] leading-snug">
        <div className="space-y-3">{children}</div>
      </Grow>
    </section>
  );
}

/**
 * Hunter name plate (RG30/007): a black box with a thin tan border and bold
 * condensed white caps. The manhwa has no System UI for the Association's
 * ranks, so rankings use this caption plate.
 */
export function NamePlate({ children, highlight, className = "" }: { children: ReactNode; highlight?: string; className?: string }) {
  return (
    <div
      className={`border-2 bg-black text-center font-semibold uppercase tracking-wide text-white ${className}`}
      style={{ borderColor: highlight ?? "var(--plate-tan)", boxShadow: highlight ? `0 0 12px ${highlight}` : undefined }}
    >
      {children}
    </div>
  );
}

/** A menu of screens as list bars inside a window (the manhwa's game-menu look). */
export function MenuGrid({ items }: { items: { href: string; label: string; icon?: ReactNode; badge?: boolean }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {items.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            className="relative flex min-h-11 items-center gap-2 border border-[var(--bar-rim)] bg-[var(--bar-fill)] px-3 py-2 text-left text-[0.8em] tracking-wider hover:bg-[var(--bar-selected)]"
          >
            {item.icon && <span className="opacity-90">{item.icon}</span>}
            {item.label}
            {item.badge && <span className="absolute right-2 top-2 size-2 rounded-full bg-sys-green" aria-label="New" />}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Screen header, matching the home screen's status plate: a small cyan
 * eyebrow, the screen name, an optional line under it and quick stat tiles.
 */
export function ScreenHeader({
  eyebrow,
  title,
  sub,
  tiles,
  accent = "var(--sys-line-peak)",
}: {
  eyebrow: string;
  title: string;
  /** Eyebrow colour; the Demon Castle uses gold. */
  accent?: string;
  sub?: ReactNode;
  tiles?: { label: string; value: ReactNode; tone?: string }[];
}) {
  return (
    <header className="mx-auto w-full max-w-[30rem] pt-[max(0.5rem,env(safe-area-inset-top))] uppercase">
      <p className="text-[0.65rem] tracking-[0.25em]" style={{ color: accent }}>
        {eyebrow}
      </p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-wide" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.35)" }}>
        {title}
      </h1>
      {sub && <p className="mt-1 text-[0.72rem] tracking-wider opacity-75">{sub}</p>}
      {tiles && tiles.length > 0 && (
        <dl className="mt-4 grid gap-2 text-center" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
          {tiles.map((t) => (
            <StatTile key={t.label} {...t} />
          ))}
        </dl>
      )}
    </header>
  );
}

/** Small boxed stat: label above, mono value below (inside a <dl>). */
export function StatTile({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="border border-[var(--bar-rim)] bg-[var(--bar-fill)] px-2 py-2">
      <dt className="truncate text-[0.6rem] tracking-[0.2em] opacity-70">{label}</dt>
      <dd className={`mt-0.5 truncate font-mono text-sm font-semibold ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}

/** Thin glowing progress line, 0–1, with an accessible label. */
export function Gauge({ value, label, color = "var(--sys-line-peak)", className = "" }: { value: number; label: string; color?: string; className?: string }) {
  const v = Math.min(1, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={`h-1.5 bg-white/10 ${className}`}
    >
      <div className="h-full transition-[width] duration-700" style={{ width: `${v * 100}%`, background: color, boxShadow: `0 0 6px ${color}` }} />
    </div>
  );
}
