"use client";

import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { BOX_NAME } from "@/components/hunter/RewardNotices";
import { Hl, Rule, SystemWindow } from "@/components/system/SystemWindow";
import type { ChallengeResult } from "@/lib/api";
import { EXERCISE_NAME, type Hunter } from "@/lib/game";
import { formatDuration } from "@/lib/geo/route";
import { useNow } from "@/lib/useNow";

/** Shows an Emergency quest only while its window is open: it's meant to be a surprise. */
export function EmergencyWindow({ hunter, onResult }: { hunter: Hunter; onResult: (r: ChallengeResult) => void }) {
  const now = useNow(1000);
  const e = hunter.emergency;
  if (!e || e.status !== "open" || now < e.startsAt || now > e.expiresAt) return null;

  return (
    <SystemWindow title="Emergency quest">
      <p>
        [<Hl tone="red">Emergency Quest</Hl>: {EXERCISE_NAME[e.exercise]} ×{e.reps} within {formatDuration((e.expiresAt - now) / 1000)}.]
      </p>
      <p className="mt-2 text-[0.8em] opacity-80">[No penalty if you miss it. Reps must be counted by the camera.]</p>
      <Rule className="my-4" />
      <div className="flex justify-center">
        <ChallengeRunner
          kind="emergency"
          refId={String(e.startsAt)}
          title="Emergency quest"
          label="Accept"
          active={hunter.challenge}
          onResult={onResult}
        />
      </div>
    </SystemWindow>
  );
}

export function EmergencyResult({ result }: { result: ChallengeResult }) {
  return (
    <SystemWindow title="Notice">
      {result.cleared ? (
        <>
          <p>
            [Emergency quest <Hl tone="green">cleared</Hl>.] [+{result.xpGained} XP]
          </p>
          {result.box && <p className="mt-2">[Reward: {BOX_NAME[result.box]}]</p>}
        </>
      ) : (
        <p>
          [Emergency quest not cleared: {result.counted}/{result.reps}.]
        </p>
      )}
    </SystemWindow>
  );
}
