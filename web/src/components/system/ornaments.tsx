// System window chrome (ui-index.md → Panel anatomy): the traced corner and
// crest, plus the title icons and the daily-quest stopwatch.

import type { CSSProperties } from "react";

/**
 * The System window's knotwork, traced from the manhwa (public/ornaments/*.svg)
 * and painted as a CSS mask in `currentColor`, so the era tokens recolour it
 * and each file is fetched once however many windows are on screen.
 */
function Ornament({ src, ratio, className, style }: { src: string; ratio: string; className?: string; style?: CSSProperties }) {
  const mask = `url(${src}) center / 100% 100% no-repeat`;
  // The wrapper carries colour and glow: a filter on the masked span itself
  // would be clipped away by its own mask.
  return (
    <span aria-hidden="true" className={`block ${className ?? ""}`} style={{ aspectRatio: ratio, ...style }}>
      <span className="block size-full" style={{ backgroundColor: "currentColor", WebkitMask: mask, mask }} />
    </span>
  );
}

/** Top-left corner knot; the window mirrors it for the other three. */
export function CornerScroll({ className }: { className?: string }) {
  return <Ornament src="/ornaments/corner.svg" ratio="1" className={className} />;
}

/** Domed crest of spiral scrolls; its base sits on the window's first rule. */
export function Crest({ className, style }: { className?: string; style?: CSSProperties }) {
  return <Ornament src="/ornaments/crest.svg" ratio="100 / 36.51" className={className} style={style} />;
}

/** Circled "!" shown before window titles. */
export function AlertMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth={2} />
      <path d="M12 6.5 V13.5" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
      <circle cx="12" cy="17.3" r="1.5" fill="currentColor" />
    </svg>
  );
}

/** Envelope used by MESSAGE windows in place of the "!". */
export function MessageMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth={2} />
      <path d="M3.5 7 L12 13 L20.5 7" fill="none" stroke="currentColor" strokeWidth={2} />
    </svg>
  );
}

/** Stopwatch under the daily quest; colour follows the time left. */
export function Stopwatch({ className, color }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} style={{ color }} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
        <circle cx="24" cy="27" r="15" />
        <path d="M24 27 V18" />
        <path d="M24 27 L30 31" />
        <path d="M20 6 H28" />
        <path d="M24 6 V12" />
        <path d="M9 13 L13 9" />
        <path d="M39 13 L35 9" />
      </g>
    </svg>
  );
}
