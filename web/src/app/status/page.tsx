"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { Gauge, ScreenHeader } from "@/components/system/parts";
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
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <ScreenHeader
        eyebrow="Player"
        title="Status"
        sub={hunter.freePoints > 0 ? "Tap + to spend your ability points" : undefined}
        tiles={[
          { label: "Level", value: hunter.level },
          { label: "Rank", value: hunter.rank },
          { label: "Points", value: hunter.freePoints, tone: hunter.freePoints > 0 ? "text-sys-green" : undefined },
        ]}
      />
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
          <dd>{hunter.trainedDaysInPhase} / 10</dd>
          <dd className="col-span-2 mb-1.5">
            <Gauge value={hunter.trainedDaysInPhase / 10} label="Days trained toward the next trial" />
          </dd>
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
