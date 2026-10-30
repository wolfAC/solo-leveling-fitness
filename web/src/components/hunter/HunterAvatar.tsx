"use client";

import { Avatar3D } from "@/components/avatar3d";
import type { BoardEntry } from "@/lib/api";
import { BUILD_LABEL, buildFromBmi, DEFAULT_APPEARANCE, muscleFor, type Appearance, type Build } from "@/lib/avatar";
import type { Hunter } from "@/lib/game";

type View = { interactive?: boolean; showGrid?: boolean; pose?: "idle" | "levelup"; className?: string };

/** The player's own 3D avatar: their look, real height and build, and rank. */
export function MyAvatar({
  hunter,
  appearance,
  body,
  ...view
}: View & {
  hunter: Hunter;
  /** An unsaved look from the editor. */
  appearance?: Appearance;
  /** Height and weight to show instead of the profile's (e.g. before a body check). */
  body?: { heightCm: number; bmi: number };
}) {
  const heightCm = body?.heightCm ?? hunter.profile.heightCm;
  const bmi = body?.bmi ?? hunter.profile.bmi;
  return (
    <Avatar3D
      appearance={appearance ?? hunter.appearance ?? DEFAULT_APPEARANCE}
      heightCm={heightCm}
      bmi={bmi}
      muscle={muscleFor(hunter)}
      rank={hunter.rank}
      label={`Your avatar: ${heightCm} cm, ${BUILD_LABEL[buildFromBmi(bmi).build].toLowerCase()}, rank ${hunter.rank}`}
      {...view}
    />
  );
}

/** A typical BMI for each public build band; hidden builds show as fit. */
const BUILD_BMI: Record<Build, number> = { lean: 17, fit: 22, heavier: 27.5, heaviest: 33 };

/**
 * Another hunter's avatar from their public copy: their look on a standard
 * 175 cm body, with their build only if they chose to share it.
 */
export function PublicAvatar({ entry, ...view }: View & { entry: BoardEntry }) {
  const bmi = entry.build ? BUILD_BMI[entry.build] : BUILD_BMI.fit;
  return (
    <Avatar3D
      appearance={entry.appearance ?? DEFAULT_APPEARANCE}
      heightCm={175}
      bmi={bmi}
      muscle={muscleFor({ rank: entry.rank, stats: entry.stats })}
      rank={entry.rank}
      label={`${entry.displayName}'s avatar, rank ${entry.rank}`}
      {...view}
    />
  );
}
