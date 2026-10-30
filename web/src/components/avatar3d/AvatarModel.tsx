"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";

import { avatarStage } from "@/components/hunter/Avatar";
import { buildFromBmi, heightScale, type Appearance } from "@/lib/avatar";
import type { Rank } from "@/lib/game";

import { Aura } from "./Aura";
import { emotePose } from "./emotes";
import { buildRig, type Outfit } from "./rig";

export type AvatarPose = "idle" | "levelup";

export interface AvatarModelProps {
  appearance: Appearance;
  heightCm: number;
  bmi: number;
  /** 0–1, from `muscleFor(hunter)`. */
  muscle: number;
  rank: string;
  pose?: AvatarPose;
  /** Phase 11: an outfit cosmetic (style 0 follows the rank). */
  outfit?: { style: number; palette?: Partial<Outfit> } | null;
  /** Phase 11: an aura cosmetic's colours. */
  auraColors?: readonly [string, string, string] | null;
  /** Plays an emote; a new `at` replays it. */
  emote?: { id: string; at: number } | null;
}

const RANKS = ["E", "D", "C", "B", "A", "S"];
const round2 = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;

/** Level-up pose: arms up fast, hold, settle. Returns 0–1. */
function liftCurve(t: number) {
  if (t < 0) return 0;
  if (t < 0.35) return 1 - (1 - t / 0.35) ** 3;
  if (t < 1.9) return 1;
  if (t < 2.6) {
    const k = (t - 1.9) / 0.7;
    return 1 - k * k * (3 - 2 * k);
  }
  return 0;
}

/**
 * Scene content for the procedural hunter (no Canvas). Kept behind this
 * one component so a VRM model can replace it later with the same props.
 * Feet sit at y = 0; 175 cm is 1.75 units.
 */
export function AvatarModel({ appearance, heightCm, bmi, muscle, rank, pose = "idle", outfit, auraColors, emote }: AvatarModelProps) {
  const r = RANKS.includes(rank) ? (rank as Rank) : "E";
  const { lean, heavy } = buildFromBmi(bmi);
  const m = round2(muscle);
  const stage = outfit?.style ? outfit.style : avatarStage(r);
  const palette = outfit?.palette;
  const paletteKey = palette ? JSON.stringify(palette) : "";
  const { base, hairStyle, facialHair } = appearance;

  const rig = useMemo(
    () => buildRig({ base, lean, heavy, muscle: m, stage, sRank: r === "S", hairStyle, facialHair, palette }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- palette is compared by value
    [base, lean, heavy, m, stage, r, hairStyle, facialHair, paletteKey],
  );
  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => rig.setColors(appearance), [rig, appearance]);

  const liftStart = useRef<number | null>(null);
  const wantLift = useRef(pose === "levelup");
  const boostRef = useRef(0);
  useEffect(() => {
    wantLift.current = pose === "levelup";
    if (pose !== "levelup") liftStart.current = null;
  }, [pose]);

  // Emote clock: starts on the first frame after a new request.
  const emoteRef = useRef<{ id: string; at: number; start: number | null } | null>(null);
  useEffect(() => {
    emoteRef.current = emote ? { id: emote.id, at: emote.at, start: null } : null;
  }, [emote?.id, emote?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (wantLift.current && liftStart.current === null) liftStart.current = t;
    const lift = liftStart.current === null ? 0 : liftCurve(t - liftStart.current);
    const e = emoteRef.current;
    if (e && e.start === null) e.start = t;
    const ep = e ? emotePose(e.id, t - (e.start ?? t)) : null;
    if (e && !ep) emoteRef.current = null;
    boostRef.current = Math.max(lift, (ep?.w ?? 0) * (ep?.boost ?? 0));
    rig.update(t, lift, ep);
  });

  const s = heightScale(heightCm);
  return (
    <group scale={s}>
      <primitive object={rig.root} />
      <Aura rank={r} boostRef={boostRef} colors={auraColors} />
    </group>
  );
}

export default AvatarModel;
