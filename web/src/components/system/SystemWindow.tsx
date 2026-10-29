"use client";

import type { CSSProperties, ReactNode } from "react";

import { Grow } from "./Grow";
import { AlertMark, CornerScroll, Crest, MessageMark } from "./ornaments";

export type Era = "awakened" | "monarch";

const MONARCH_RANKS = new Set(["B", "A", "S", "National"]);

/** The System window grows darker and starts to glow from B rank on. */
export function eraForRank(rank: string): Era {
  return MONARCH_RANKS.has(rank) ? "monarch" : "awakened";
}

interface SystemWindowProps {
  title?: string;
  icon?: "alert" | "message" | "none";
  /** Hide the full-width rule and title row (shadow-extraction toasts). */
  bare?: boolean;
  era?: Era;
  className?: string;
  children: ReactNode;
}

/**
 * The manhwa's System window: feathered translucent panel, knotwork corners,
 * a crest on the first rule, the circled-"!" title and a shorter rule above
 * the body (ui-index.md → Panel anatomy). The manhwa's "— X" controls are
 * left out: they do nothing in the app.
 */
export function SystemWindow({
  title,
  icon = "alert",
  bare = false,
  era,
  className = "",
  children,
}: SystemWindowProps) {
  const panel: CSSProperties = {
    background: "radial-gradient(ellipse at center, var(--win-fill) 55%, var(--win-fill-edge) 100%)",
    opacity: "var(--win-opacity)",
    boxShadow: "0 0 14px 2px var(--win-halo), inset 0 0 40px var(--win-fill-edge)",
  };
  const ornament: CSSProperties = {
    color: "var(--win-ornament)",
    filter: "var(--win-ornament-glow)",
  };

  return (
    <section
      data-era={era}
      aria-label={title}
      className={`relative mx-auto w-full max-w-[30rem] animate-[sys-open_160ms_ease-out] text-center uppercase tracking-[0.02em] text-sys-text ${className}`}
      style={{ textShadow: "var(--win-text-glow)" }}
    >
      {/* Panel sits behind the content so the content stays fully opaque. */}
      <div className="absolute inset-0 rounded-[3px]" style={panel} aria-hidden="true" />

      <div className="pointer-events-none absolute inset-0" style={ornament} aria-hidden="true">
        {/* Traced corners: 19% of the width, flush with the panel edge (SL11/012). */}
        <CornerScroll className="absolute left-0 top-0 w-[19%] max-w-[5.75rem]" />
        <CornerScroll className="absolute right-0 top-0 w-[19%] max-w-[5.75rem] -scale-x-100" />
        <CornerScroll className="absolute bottom-0 left-0 w-[19%] max-w-[5.75rem] -scale-y-100" />
        <CornerScroll className="absolute bottom-0 right-0 w-[19%] max-w-[5.75rem] -scale-100" />
      </div>

      <div className={`relative px-[13%] pb-[9%] ${bare ? "pt-[11%]" : "pt-[2%]"}`}>
        {bare && (
          <Crest
            className="absolute left-1/2 top-[3px] w-[30%] max-w-[9rem] -translate-x-1/2"
            style={{ color: "var(--win-ornament)", filter: "var(--win-ornament-glow)" }}
          />
        )}
        {!bare && (
          <>
            {/* The crest sits on the first rule, as in the reference. */}
            <Crest
              className="mx-auto mt-[2%] w-[24%] max-w-[7.5rem]"
              style={{ color: "var(--win-ornament)", filter: "var(--win-ornament-glow)" }}
            />
            {/* Spans ~8–92% of the width, stopping short of the corner knots (SL14/025). */}
            <Rule className="-mx-[5%]" />
            {title && (
              <h2 className="my-[4.5%] flex items-center justify-center gap-2.5 text-[clamp(1rem,4.2vw,1.3rem)] font-medium tracking-[0.04em]">
                {icon === "alert" && <AlertMark className="size-[1.25em] shrink-0" />}
                {icon === "message" && <MessageMark className="size-[1.25em] shrink-0" />}
                {title}
              </h2>
            )}
            <Rule className="mx-auto mb-[6%] w-[58%]" />
          </>
        )}

        <Grow className="text-[clamp(0.8rem,3.5vw,1rem)] leading-[1.4]">{children}</Grow>
      </div>
    </section>
  );
}

/** Divider rule: bright at the centre, fading out to both ends. */
export function Rule({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`h-[2px] animate-[sys-rule-flash_420ms_ease-out] ${className}`}
      style={{ background: "linear-gradient(90deg, transparent, var(--win-rule-peak) 50%, transparent)" }}
    />
  );
}

type Tone = "green" | "red" | "gold" | "purple";

const toneClass: Record<Tone, string> = {
  green: "text-sys-green",
  red: "text-penalty",
  gold: "text-sys-gold",
  purple: "text-sys-purple",
};

/** Recoloured keyword inside window text, e.g. LEVEL in "LEVEL UP!". */
export function Hl({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={toneClass[tone]}>{children}</span>;
}

/**
 * System button (SL10/015 ACCEPT / DECLINE, SL12/013): a dark translucent
 * rectangle with a thin rim and small corner ticks. `primary` is the
 * selected state: cyan-tinted fill and a glowing rim.
 */
export function SystemButton({
  primary = false,
  small = false,
  disabled = false,
  onClick,
  children,
}: {
  primary?: boolean;
  /** Compact chip for secondary actions in lists. */
  small?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`sys-button relative min-h-11 font-medium uppercase tracking-wider transition-[background-color,box-shadow] disabled:opacity-45 ${
        small ? "min-w-11 px-3 text-xs" : "min-w-[7.5rem] px-5 text-sm"
      } ${primary ? "sys-button-primary" : ""}`}
    >
      <span aria-hidden="true" className="sys-ticks" />
      <span className="relative">{children}</span>
    </button>
  );
}
