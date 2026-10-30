"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";

import { avatarStage } from "@/components/hunter/Avatar";
import { buildFromBmi, heightScale, type Appearance } from "@/lib/avatar";
import type { Rank } from "@/lib/game";

import { Aura } from "./Aura";
import { buildRig } from "./rig";

export type AvatarPose = "idle" | "levelup";

export interface AvatarModelProps {
  appearance: Appearance;
  heightCm: number;
  bmi: number;
  /** 0–1, from `muscleFor(hunter)`. */
  muscle: number;
  rank: string;
  pose?: AvatarPose;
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
export function AvatarModel({ appearance, heightCm, bmi, muscle, rank, pose = "idle" }: AvatarModelProps) {
  const r = RANKS.includes(rank) ? (rank as Rank) : "E";
  const { lean, heavy } = buildFromBmi(bmi);
  const m = round2(muscle);
  const stage = avatarStage(r);
  const { base, hairStyle, facialHair } = appearance;

  const rig = useMemo(
    () => buildRig({ base, lean, heavy, muscle: m, stage, sRank: r === "S", hairStyle, facialHair }),
    [base, lean, heavy, m, stage, r, hairStyle, facialHair],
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

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (wantLift.current && liftStart.current === null) liftStart.current = t;
    const lift = liftStart.current === null ? 0 : liftCurve(t - liftStart.current);
    boostRef.current = lift;
    rig.update(t, lift);
  });

  const s = heightScale(heightCm);
  return (
    <group scale={s}>
      <primitive object={rig.root} />
      <Aura rank={r} boostRef={boostRef} />
    </group>
  );
}

export default AvatarModel;
