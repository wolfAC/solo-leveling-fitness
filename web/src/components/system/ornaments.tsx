// Original filigree drawn for the System window: scrollwork corners and a
// top crest in the spirit of the manhwa's chrome (ui-index.md → Panel
// anatomy). Strokes use currentColor so the era tokens recolour them.

const strokeProps = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Top-left scroll corner; the window mirrors it for the other three. */
export function CornerScroll({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g {...strokeProps} strokeWidth={3.2}>
        {/* Main frame arc with a curl at the end of each arm */}
        <path d="M5 62 C4 32 12 12 32 6 L62 4" />
        <path d="M62 4 C72 2 78 10 72 16 C67 20 61 15 64 11 C66 9 69 11 67 13" />
        <path d="M5 62 C3 72 10 78 16 72 C20 67 15 61 11 64 C9 66 11 69 13 67" />
        {/* Inner scroll leaving the corner */}
        <path d="M13 13 C25 12 32 20 29 29 C26 35 17 32 20 25 C22 22 26 23 25 27" />
      </g>
      <g {...strokeProps} strokeWidth={2.2} stroke="var(--win-ornament-dim)">
        {/* Leaves along each arm */}
        <path d="M32 6 C35 14 43 16 50 11" />
        <path d="M6 32 C14 35 16 43 11 50" />
        <path d="M40 9 C44 4 50 4 53 8" />
        <path d="M9 40 C4 44 4 50 8 53" />
      </g>
      <g fill="currentColor">
        <circle cx="52" cy="13" r="1.6" />
        <circle cx="13" cy="52" r="1.6" />
        <circle cx="36" cy="36" r="1.3" />
      </g>
    </svg>
  );
}

/** Crown-like crest centred on the window's top edge. */
export function Crest({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 32" className={className} aria-hidden="true">
      <g {...strokeProps} strokeWidth={2.4}>
        <path d="M60 4 L66 12 L60 20 L54 12 Z" />
        <path d="M54 12 C44 4 32 6 30 14 C28 21 37 23 39 17 C40 14 37 12 35 14" />
        <path d="M66 12 C76 4 88 6 90 14 C92 21 83 23 81 17 C80 14 83 12 85 14" />
        <path d="M30 14 C22 24 10 24 4 28" />
        <path d="M90 14 C98 24 110 24 116 28" />
      </g>
      <g {...strokeProps} strokeWidth={1.2} stroke="var(--win-ornament-dim)">
        <path d="M45 20 C50 26 56 27 60 26 C64 27 70 26 75 20" />
        <path d="M20 22 C24 17 28 17 31 19" />
        <path d="M100 22 C96 17 92 17 89 19" />
      </g>
      <circle cx="60" cy="12" r="2" fill="currentColor" />
    </svg>
  );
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
      <g fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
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
