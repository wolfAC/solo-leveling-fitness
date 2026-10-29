import { useId } from "react";

import type { LatLng } from "@/lib/geo/route";

const SIZE = 320;
const PAD = 28;

/**
 * The route as a dungeon map (docs/PLAN.md → Decision 4): the GPS track
 * drawn as a glowing path over a stone-tile grid, with the gate where it
 * started and the boss room where it ended. No map tiles, so it costs nothing.
 */
export function DungeonMap({ points, label }: { points: LatLng[]; label: string }) {
  const id = useId();
  if (points.length < 2) return null;

  // Flat projection around the route's middle: fine at walk-and-run scale.
  const midLat = (Math.min(...points.map((p) => p.lat)) + Math.max(...points.map((p) => p.lat))) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xy = points.map((p) => ({ x: p.lng * kx, y: -p.lat }));
  const minX = Math.min(...xy.map((p) => p.x));
  const maxX = Math.max(...xy.map((p) => p.x));
  const minY = Math.min(...xy.map((p) => p.y));
  const maxY = Math.max(...xy.map((p) => p.y));
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const scale = (SIZE - PAD * 2) / span;
  const offX = (SIZE - (maxX - minX) * scale) / 2;
  const offY = (SIZE - (maxY - minY) * scale) / 2;
  const pts = xy.map((p) => ({ x: offX + (p.x - minX) * scale, y: offY + (p.y - minY) * scale }));
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const start = pts[0];
  const end = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="mx-auto block w-full max-w-80">
      <defs>
        <pattern id={`${id}-tiles`} width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill="var(--void)" />
          <path d="M20 0H0V20" fill="none" stroke="var(--sys-border-dim)" strokeOpacity="0.35" strokeWidth="0.6" />
        </pattern>
        <filter id={`${id}-glow`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width={SIZE} height={SIZE} fill={`url(#${id}-tiles)`} />
      <rect x="1" y="1" width={SIZE - 2} height={SIZE - 2} fill="none" stroke="var(--sys-border)" strokeOpacity="0.6" />

      <path d={d} fill="none" stroke="var(--gate-blue)" strokeOpacity="0.35" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={d}
        fill="none"
        stroke="var(--sys-glow)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter={`url(#${id}-glow)`}
      />

      {/* The gate: a blue portal ring where the run began. */}
      <circle cx={start.x} cy={start.y} r="9" fill="var(--void)" stroke="var(--gate-blue)" strokeWidth="2.5" filter={`url(#${id}-glow)`} />
      <circle cx={start.x} cy={start.y} r="3.5" fill="var(--gate-blue)" />
      {/* The boss room: a red diamond where it ended. */}
      <path
        d={`M${end.x} ${end.y - 9}L${end.x + 9} ${end.y}L${end.x} ${end.y + 9}L${end.x - 9} ${end.y}Z`}
        fill="var(--void)"
        stroke="var(--gate-red)"
        strokeWidth="2.5"
        filter={`url(#${id}-glow)`}
      />
      <circle cx={end.x} cy={end.y} r="3" fill="var(--gate-red)" />
    </svg>
  );
}
