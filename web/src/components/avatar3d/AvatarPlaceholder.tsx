"use client";

import { createContext, useContext } from "react";

import type { Appearance } from "@/lib/avatar";

/** What the loading placeholder needs from `Avatar3D`'s props (dynamic() gives it none). */
export interface PlaceholderInfo {
  appearance: Appearance;
  rank: string;
  className?: string;
  label: string;
}

export const PlaceholderContext = createContext<PlaceholderInfo | null>(null);

/** Shown while the 3D chunk loads: the same box as the canvas with a pulsing floor glow, never a 2D figure. */
export function AvatarPlaceholder() {
  const info = useContext(PlaceholderContext);
  if (!info) return null;
  return (
    <div role="img" aria-label={info.label} aria-busy="true" className={`relative ${info.className ?? ""}`}>
      <AvatarStage loading />
    </div>
  );
}

/** An empty, softly glowing stage: shown while the 3D chunk loads, and where WebGL is missing. */
export function AvatarStage({ loading = false }: { loading?: boolean }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 flex items-end justify-center">
      <span
        className={`mb-[4%] h-[8%] w-[55%] rounded-[50%] bg-[radial-gradient(closest-side,rgb(94_203_250/0.45),transparent)] ${loading ? "animate-pulse" : ""}`}
      />
    </div>
  );
}
