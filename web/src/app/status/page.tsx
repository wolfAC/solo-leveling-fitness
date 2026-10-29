"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { StatusWindow } from "@/components/system/windows";
import { allocateStats } from "@/lib/api";
import { BMI_LABEL, CARDIO_PHASE_NAMES, vitals, type Hunter, type StatName } from "@/lib/game";
import { SystemWindow } from "@/components/system/SystemWindow";

export default function StatusPage() {
  return <HunterGate need="hunter">{({ hunter }) => <Status hunter={hunter!} />}</HunterGate>;
}

function Status({ hunter }: { hunter: Hunter }) {
  const [error, setError] = useState<string | null>(null);
  const spend = useMutation({
    mutationFn: (stat: StatName) => allocateStats({ stat, points: 1 }),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not spend that point."),
    onSuccess: () => setError(null),
  });
  const { hp, mp } = vitals(hunter);

  return (
    <main className="flex flex-1 flex-col gap-8 px-4 py-6">

      <StatusWindow
        stats={{
          name: hunter.displayName,
          job: "None",
          title: hunter.profile.lowImpact ? "Steady walker" : "None",
          level: hunter.level,
          fatigue: 0,
          hp,
          mp,
          ...hunter.stats,
          freePoints: hunter.freePoints,
        }}
        onAllocate={spend.isPending ? undefined : (stat) => spend.mutate(stat)}
      />
      {error && (
        <p role="alert" className="text-center text-sm text-penalty">
          {error}
        </p>
      )}

      <SystemWindow title="Program" icon="none">
        <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-left text-[0.9em]">
          <dt>Cardio phase</dt>
          <dd>
            {hunter.program.phase} · {CARDIO_PHASE_NAMES[hunter.program.phase]}
          </dd>
          <dt>Trained days in phase</dt>
          <dd>{hunter.trainedDaysInPhase}</dd>
          <dt>BMI</dt>
          <dd>
            {hunter.profile.bmi} · {BMI_LABEL[hunter.profile.bmiBand]}
          </dd>
          {hunter.program.lowImpact && (
            <>
              <dt>Mode</dt>
              <dd>Low impact</dd>
            </>
          )}
        </dl>
      </SystemWindow>
    </main>
  );
}
