/**
 * Line icons for the home-gym items, drawn in the System's thin-stroke style
 * so they sit in item tiles without any image assets.
 */
const PATHS: Record<string, string> = {
  bodyweight: "M12 4a2 2 0 1 0 0 .01M12 7v6m0 0-3 6m3-6 3 6M7 10h10",
  "jump-rope": "M5 4v6m14-6v6M5 10c0 8 14 8 14 0",
  "resistance-bands": "M4 8c4-4 12 4 16 0M4 16c4-4 12 4 16 0M4 8v8m16-8v8",
  "pull-up-bar": "M3 6h18M7 6v3m10-3v3M9 12a3 3 0 0 0 6 0",
  dumbbells: "M3 10v4m3-6v8m0-4h12m0-4v8m3-6v4",
  "ab-wheel-parallettes": "M12 12a5 5 0 1 0 0 .01M4 12h3m10 0h3M12 10v4",
  kettlebell: "M9 9a3 3 0 1 1 6 0M7 11h10l1 7H6z",
  "adjustable-bench": "M4 12h11l5-5M6 12v6m8-6v6",
  "ez-bar": "M2 12h4l2-2 2 4 2-4 2 4 2-2h4M4 9v6m16-6v6",
  barbell: "M2 12h20M5 7v10m3-8v6m8-6v6m3-8v10",
  "weighted-vest": "M8 4h8l2 4v12H6V8zM10 4v4h4V4M9 12h6",
};

/**
 * Each item's idle motion, acting out how it is used (globals.css → equip-*):
 * weights are lifted, the rope turns, bands stretch, the kettlebell swings.
 */
const MOTION: Record<string, string> = {
  bodyweight: "equip-jump",
  "jump-rope": "equip-turn",
  "resistance-bands": "equip-stretch",
  "pull-up-bar": "equip-sway",
  dumbbells: "equip-lift",
  "ab-wheel-parallettes": "equip-roll",
  kettlebell: "equip-swing",
  "adjustable-bench": "equip-tilt",
  "ez-bar": "equip-lift",
  barbell: "equip-lift",
  "weighted-vest": "equip-breathe",
};

export function EquipmentIcon({ id, className = "size-8", still = false }: { id: string; className?: string; still?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <g className={still ? undefined : MOTION[id]}>
        <path d={PATHS[id] ?? PATHS.bodyweight} />
      </g>
    </svg>
  );
}
