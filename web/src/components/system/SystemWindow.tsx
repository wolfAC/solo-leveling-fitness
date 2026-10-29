"use client";

import type { CSSProperties, ReactNode } from "react";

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
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * The manhwa's System window: feathered translucent panel, scroll corners,
 * top crest, "— X" controls, a full-width rule, the circled-"!" title and a
 * shorter rule above the body (ui-index.md → Panel anatomy).
 */
export function SystemWindow({
  title,
  icon = "alert",
  bare = false,
  era,
  onClose,
  className = "",
  children,
}: SystemWindowProps) {
  const panel: CSSProperties = {
    background: "radial-gradient(ellipse at center, var(--win-fill) 55%, var(--win-fill-edge) 100%)",
    opacity: "var(--win-opacity)",
    boxShadow: "0 0 10px 3px var(--win-halo), inset 0 0 22px var(--win-fill-edge)",
  };
  const ornament: CSSProperties = {
    color: "var(--win-ornament)",
    filter: "var(--win-ornament-glow)",
  };

  return (
    <section
      data-era={era}
      aria-label={title}
      className={`sys-animate relative mx-auto w-full max-w-[30rem] animate-[sys-open_160ms_ease-out] text-center uppercase tracking-[0.02em] text-sys-text ${className}`}
      style={{ textShadow: "var(--win-text-glow)" }}
    >
      {/* Panel sits behind the content so the content stays fully opaque. */}
      <div className="absolute inset-0 rounded-[3px]" style={panel} aria-hidden="true" />

      <div className="pointer-events-none absolute inset-0" style={ornament} aria-hidden="true">
        <CornerScroll className="absolute left-0 top-0 w-[22%] max-w-28" />
        <CornerScroll className="absolute right-0 top-0 w-[22%] max-w-28 -scale-x-100" />
        <CornerScroll className="absolute bottom-0 left-0 w-[22%] max-w-28 -scale-y-100" />
        <CornerScroll className="absolute bottom-0 right-0 w-[22%] max-w-28 -scale-100" />
        <Crest className="absolute left-1/2 top-0 w-1/4 -translate-x-1/2" />
      </div>

      <div className={`relative px-[13%] pb-[9%] ${bare ? "pt-[11%]" : "pt-[7%]"}`}>
        <div className="absolute right-[16%] top-[4%] flex items-center gap-2 text-[0.7rem] leading-none">
          <span aria-hidden="true">—</span>
          {onClose ? (
            <button type="button" onClick={onClose} aria-label="Close" className="p-1 -m-1">
              X
            </button>
          ) : (
            <span aria-hidden="true">X</span>
          )}
        </div>

        {!bare && (
          <>
            <Rule className="-mx-[13%] mt-[6%]" />
            {title && (
              <h2 className="my-[5%] flex items-center justify-center gap-2.5 text-[clamp(1rem,4.2vw,1.35rem)] font-semibold">
                {icon === "alert" && <AlertMark className="size-[1.25em] shrink-0" />}
                {icon === "message" && <MessageMark className="size-[1.25em] shrink-0" />}
                {title}
              </h2>
            )}
            <Rule className="mx-auto mb-[6%] w-[72%]" />
          </>
        )}

        <div className="text-[clamp(0.8rem,3.5vw,1rem)] leading-[1.4]">{children}</div>
      </div>
    </section>
  );
}

/** Divider rule: bright at the centre, fading out to both ends. */
export function Rule({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`h-[2.5px] animate-[sys-rule-flash_420ms_ease-out] ${className}`}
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

/** Outlined System button; `primary` is the filled cyan selected state. */
export function SystemButton({
  primary = false,
  onClick,
  children,
}: {
  primary?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-11 min-w-[7.5rem] px-4 text-sm font-semibold uppercase tracking-wider transition-colors ${
        primary
          ? "bg-[#5fd0f0] text-[#05213f] [text-shadow:none]"
          : "border border-white/80 text-sys-text hover:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}
