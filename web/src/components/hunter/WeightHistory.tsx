"use client";

import { useState } from "react";

import type { WeighIn } from "@/lib/game";

const W = 320;
const H = 140;
const PAD = { top: 16, right: 16, bottom: 22, left: 34 };

/**
 * Weight over time from the fortnightly weigh-ins (docs/PLAN.md → §7
 * Program). One series, so no legend: the heading names it. Each point has a
 * hover / focus tooltip, and the table below is the accessible view.
 */
export function WeightHistory({ weighIns }: { weighIns: WeighIn[] }) {
  const [active, setActive] = useState<number | null>(null);
  const points = [...weighIns].sort((a, b) => a.date.localeCompare(b.date));
  if (points.length === 0) return null;

  const kg = points.map((p) => p.weightKg);
  const lo = Math.floor(Math.min(...kg) - 1);
  const hi = Math.ceil(Math.max(...kg) + 1);
  const x = (i: number) => PAD.left + (points.length === 1 ? (W - PAD.left - PAD.right) / 2 : (i * (W - PAD.left - PAD.right)) / (points.length - 1));
  const y = (v: number) => PAD.top + ((hi - v) * (H - PAD.top - PAD.bottom)) / (hi - lo || 1);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.weightKg).toFixed(1)}`).join("");
  const last = points.length - 1;
  const shown = active ?? last;

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Weight at each weigh-in">
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.15" />
            <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.65">
              {Math.round(v)}
            </text>
          </g>
        ))}
        <path d={line} fill="none" stroke="var(--sys-glow)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.date}>
            {/* A larger invisible target than the mark, for touch and hover. */}
            <circle
              cx={x(i)}
              cy={y(p.weightKg)}
              r="12"
              fill="transparent"
              tabIndex={0}
              aria-label={`${p.date}: ${p.weightKg} kg, BMI ${p.bmi}`}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            />
            <circle cx={x(i)} cy={y(p.weightKg)} r={i === shown ? 4.5 : 3} fill="var(--sys-glow)" stroke="var(--void)" strokeWidth="2" pointerEvents="none" />
          </g>
        ))}
        <text x={PAD.left} y={H - 6} fontSize="9" fill="currentColor" opacity="0.65">
          {points[0].date}
        </text>
        {last > 0 && (
          <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.65">
            {points[last].date}
          </text>
        )}
      </svg>
      <figcaption className="mt-1 text-center text-[0.8em]" aria-live="polite">
        {points[shown].date} · {points[shown].weightKg} kg · BMI {points[shown].bmi}
      </figcaption>

      <details className="mt-3 text-[0.75em]">
        <summary className="cursor-pointer opacity-80">Table view</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="opacity-70">
              <th className="font-normal">Date</th>
              <th className="font-normal">kg</th>
              <th className="font-normal">BMI</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.date}>
                <td>{p.date}</td>
                <td>{p.weightKg}</td>
                <td>{p.bmi}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
