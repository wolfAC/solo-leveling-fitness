import { useId } from "react";

import type { Hunter, Rank } from "@/lib/game";

/**
 * The hunter's avatar (docs/PLAN.md → §7 Avatar): five silhouette stages
 * driven by rank, with layered SVG aura that strengthens with total stats.
 * No illustrated art, so it costs nothing (§7b, Art).
 */
const STAGE: Record<Rank, number> = { E: 1, D: 2, C: 3, B: 4, A: 5, S: 5 };

interface StageShape {
  shoulder: number;
  waist: number;
  /** Forward slump of head and shoulders, in px. */
  hunch: number;
  coat: boolean;
  aura: string;
  eyes: string | null;
}

const SHAPES: Record<number, StageShape> = {
  1: { shoulder: 15, waist: 12, hunch: 6, coat: false, aura: "rgb(160 175 200)", eyes: null },
  2: { shoulder: 18, waist: 12, hunch: 2, coat: false, aura: "var(--sys-border-dim)", eyes: null },
  3: { shoulder: 21, waist: 13, hunch: 0, coat: false, aura: "var(--gate-blue)", eyes: "var(--sys-glow)" },
  4: { shoulder: 23, waist: 13, hunch: 0, coat: true, aura: "var(--sys-glow)", eyes: "var(--sys-glow)" },
  5: { shoulder: 24, waist: 13, hunch: 0, coat: true, aura: "var(--shadow-purple-hl)", eyes: "var(--shadow-purple-hl)" },
};

export const AVATAR_STAGE_NAMES = ["", "Awakened", "Trained", "Hunter", "Elite", "Monarch"];

export function avatarStage(rank: Rank): number {
  return STAGE[rank];
}

/** 0–1 aura strength from total stats: 50 at awakening, ~400 at the top. */
function auraStrength(stats: Hunter["stats"]): number {
  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  return Math.max(0.15, Math.min(1, (total - 40) / 360));
}

export interface AvatarTint {
  hair: string;
  eye: string;
  skin: string;
}

/** 0–1 body inputs (see `buildFromBmi`, `muscleFor`) that widen the silhouette. */
export interface AvatarBuild {
  lean: number;
  heavy: number;
  muscle: number;
}

export function Avatar({
  hunter,
  className = "w-40",
  tint,
  build,
  decorative = false,
}: {
  hunter: Pick<Hunter, "rank" | "stats">;
  className?: string;
  /** Colour the head, hair and eyes (the 3D avatar's 2D fallback). */
  tint?: AvatarTint;
  build?: AvatarBuild;
  /** Hide from assistive tech when a wrapper already labels it. */
  decorative?: boolean;
}) {
  const id = useId();
  const stage = avatarStage(hunter.rank);
  const shape = SHAPES[stage];
  const s = build
    ? {
        ...shape,
        shoulder: shape.shoulder * (1 + build.muscle * 0.12 + build.heavy * 0.1 - build.lean * 0.1),
        waist: shape.waist * (1 + build.heavy * 0.6 - build.lean * 0.15),
      }
    : shape;
  const strength = auraStrength(hunter.stats);
  const gold = hunter.rank === "S";
  const cx = 60;
  const headY = 34 + s.hunch;
  const neckY = headY + 11;
  const shoulderY = neckY + 6 + s.hunch / 2;
  const waistY = 98;
  const hemY = s.coat ? 132 : 104;

  // Torso and legs as one outline; arms hang from the shoulders.
  const body = [
    `M${cx - 4} ${neckY}`,
    `L${cx - s.shoulder} ${shoulderY}`,
    `L${cx - s.waist} ${waistY}`,
    s.coat ? `L${cx - s.waist - 9} ${hemY}L${cx - 5} ${hemY - 6}` : "",
    `L${cx - 9} 150L${cx - 3} 150L${cx} ${s.coat ? hemY - 4 : 106}L${cx + 3} 150L${cx + 9} 150`,
    s.coat ? `L${cx + 5} ${hemY - 6}L${cx + s.waist + 9} ${hemY}` : "",
    `L${cx + s.waist} ${waistY}`,
    `L${cx + s.shoulder} ${shoulderY}`,
    `L${cx + 4} ${neckY}Z`,
  ].join("");
  const arm = (dir: 1 | -1) => {
    const x = cx + dir * s.shoulder;
    return `M${x} ${shoulderY}L${x + dir * 5} ${shoulderY + 28}L${x + dir * 3} ${shoulderY + 52}`;
  };

  return (
    <svg
      viewBox="0 0 120 160"
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": `Avatar stage ${stage}: ${AVATAR_STAGE_NAMES[stage]}` })}
      className={className}
    >
      <defs>
        <radialGradient id={`${id}-aura`} cx="50%" cy="58%" r="55%">
          <stop offset="0%" stopColor={s.aura} stopOpacity={0.55 * strength} />
          <stop offset="60%" stopColor={s.aura} stopOpacity={0.18 * strength} />
          <stop offset="100%" stopColor={s.aura} stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}-blur`}>
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <ellipse cx={cx} cy="92" rx="58" ry="72" fill={`url(#${id}-aura)`} />
      {/* Rising aura flames from stage 3: the shadow energy of later ranks. */}
      {stage >= 3 && (
        <g filter={`url(#${id}-blur)`} opacity={0.35 + 0.5 * strength} className="animate-[aura-rise_3.2s_ease-in-out_infinite]">
          {[-30, -18, 18, 30].map((dx, i) => (
            <path
              key={dx}
              d={`M${cx + dx} 150C${cx + dx - 6} ${120 - i * 4} ${cx + dx + 8} ${100 - i * 3} ${cx + dx * 0.6} ${70 - (stage - 3) * 8}`}
              stroke={gold && i % 2 ? "var(--rank-gold)" : s.aura}
              strokeWidth={3 + stage}
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </g>
      )}

      <g fill="var(--void)" stroke={gold ? "var(--rank-gold)" : s.aura} strokeWidth="1.2" strokeLinejoin="round">
        <circle cx={cx + s.hunch / 3} cy={headY} r="10" fill={tint?.skin} />
        <path d={body} />
        <path d={arm(-1)} fill="none" strokeWidth="6" strokeLinecap="round" stroke="var(--void)" />
        <path d={arm(1)} fill="none" strokeWidth="6" strokeLinecap="round" stroke="var(--void)" />
        <path d={arm(-1)} fill="none" />
        <path d={arm(1)} fill="none" />
      </g>
      {tint && (
        <path
          d={`M${cx + s.hunch / 3 - 10.5} ${headY + 1}a10.5 10.5 0 0 1 21 0c-3-4-7-5.5-10.5-5.5s-7.5 1.5-10.5 5.5z`}
          fill={tint.hair}
          stroke={gold ? "var(--rank-gold)" : s.aura}
          strokeWidth="0.8"
        />
      )}
      {(s.eyes || tint) && (
        <g fill={tint?.eye ?? s.eyes ?? undefined}>
          <ellipse cx={cx - 3.5} cy={headY} rx="1.8" ry="1" />
          <ellipse cx={cx + 3.5} cy={headY} rx="1.8" ry="1" />
        </g>
      )}
    </svg>
  );
}
