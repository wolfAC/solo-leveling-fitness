"use client";

import { useState } from "react";

import gearCatalog from "@/data/gear.json";
import { trackGearClick } from "@/lib/api";

export type GearItem = (typeof gearCatalog.items)[number];

export const GEAR_BY_ID = new Map(gearCatalog.items.map((g) => [g.id, g]));
const CLASS_LABEL = new Map(gearCatalog.classes.map((c) => [c.id, c.label]));

const RARITY_COLOR: Record<string, string> = {
  common: "rgb(255 255 255 / 0.45)",
  uncommon: "var(--item-glow-green)",
  rare: "var(--sys-glow)",
  epic: "var(--sys-purple-hl)",
  legendary: "var(--rank-gold)",
};

/**
 * Gear shown as an in-game item card with a rarity frame and hunter class.
 * Sponsored cards will carry a "Sponsored" label once brands are signed.
 */
export function GearCard({ item, source }: { item: GearItem; source: "status-check" | "gear-page" }) {
  const [open, setOpen] = useState(false);
  const color = RARITY_COLOR[item.rarity] ?? RARITY_COLOR.common;

  return (
    <li
      className="bg-black/35 p-3 text-left"
      style={{ border: `1px solid ${color}`, boxShadow: `0 0 10px -2px ${color}` }}
    >
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 text-left uppercase"
        onClick={() => {
          if (!open) void trackGearClick({ gearId: item.id, source }).catch(() => {});
          setOpen(!open);
        }}
      >
        <span>
          <span className="block text-[0.85em] text-sys-green">[{item.name}]</span>
          <span className="mt-0.5 block text-[0.7em] opacity-75">
            {CLASS_LABEL.get(item.hunterClass)} class · {item.rarity}
          </span>
        </span>
        <span aria-hidden="true" className="text-[0.8em] opacity-70">
          {open ? "−" : "+"}
        </span>
      </button>
      {open && <p className="mt-2 text-[0.8em] normal-case opacity-90">{item.description}</p>}
      {item.sponsored && <p className="mt-1 text-[0.65em] tracking-wider opacity-60">Sponsored</p>}
    </li>
  );
}
