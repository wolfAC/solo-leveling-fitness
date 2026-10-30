/** Bosses with an emblem in public/bosses/ (black and white, cut from the user's reference sheet). */
const EMBLEMS = new Set(["tusk", "kaisel", "beru", "igris", "iron", "tank"]);

export const hasBossEmblem = (id: string) => EMBLEMS.has(id);

/**
 * A boss's emblem, also used for the shadow extracted from it. The emblems
 * are mostly black, so a thin white edge and a faint cyan glow keep the
 * silhouette readable on the dark System panels.
 */
export function BossEmblem({ id, className = "size-8" }: { id: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export, images.unoptimized
    <img
      src={`/bosses/${id}.png`}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`object-contain ${className}`}
      style={{ filter: "drop-shadow(0 0 0.5px #fff) drop-shadow(0 0 0.5px #fff) drop-shadow(0 0 4px rgb(94 203 250 / 0.45))" }}
    />
  );
}
