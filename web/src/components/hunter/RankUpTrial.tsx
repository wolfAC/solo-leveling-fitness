"use client";

import { useState } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { submitTrial, type TrialResult } from "@/lib/api";
import { CARDIO_PHASE_NAMES, TRIALS, trialOpen, type Hunter } from "@/lib/game";
import { isNative } from "@/lib/native/bridge";

/**
 * The Rank-up Trial offer (docs/PLAN.md → §4): shown once the hunter's level
 * and trained days open the next cardio phase. Trials need the app's GPS, so
 * a browser only sees the offer.
 */
export function RankUpTrial({ hunter, onResult }: { hunter: Hunter; onResult: (r: TrialResult) => void }) {
  const [running, setRunning] = useState(false);
  if (!trialOpen(hunter)) return null;
  const trial = TRIALS[hunter.program.phase];
  const next = CARDIO_PHASE_NAMES[hunter.program.phase + 1];

  if (running) {
    return (
      <CardioSession
        title="Rank-up Trial"
        goal={trial.label}
        onClose={() => setRunning(false)}
        onFinish={async (track) => {
          const result = await submitTrial(track);
          setRunning(false);
          onResult(result);
        }}
      />
    );
  }

  return (
    <SystemWindow title="Quest info">
      <p>
        [A <Hl tone="gold">Rank-up Trial</Hl> is available.]
      </p>
      <p className="mt-3 text-[0.9em]">-{trial.label}</p>
      <p className="mt-2 text-[0.8em] opacity-85">[Clear it to advance to: {next}.] [One attempt per day.]</p>
      <div className="mt-6 flex justify-center">
        {isNative() ? (
          <SystemButton primary onClick={() => setRunning(true)}>
            Begin trial
          </SystemButton>
        ) : (
          <p className="text-[0.75em] normal-case opacity-80">Trials use the app&apos;s GPS tracking. Open the app to begin.</p>
        )}
      </div>
    </SystemWindow>
  );
}

const FAIL_TEXT = {
  distance: "The distance fell short.",
  time: "The time limit was exceeded.",
  stopped: "You stopped for too long.",
} as const;

export function TrialResultNotice({ result }: { result: TrialResult }) {
  if (result.passed) {
    return (
      <SystemWindow title="Notice">
        <p>
          [Trial <Hl tone="green">cleared</Hl>.]
        </p>
        <p className="mt-2">[You have advanced to: {CARDIO_PHASE_NAMES[result.phase]}.]</p>
      </SystemWindow>
    );
  }
  return (
    <SystemWindow title="Notice">
      <p>
        [Trial <Hl tone="red">failed</Hl>. {result.reason ? FAIL_TEXT[result.reason] : ""}]
      </p>
      <p className="mt-2 text-[0.85em]">[You may try again tomorrow.]</p>
    </SystemWindow>
  );
}
