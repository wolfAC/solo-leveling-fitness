"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Avatar, AVATAR_STAGE_NAMES, avatarStage } from "@/components/hunter/Avatar";
import { HunterGate } from "@/components/hunter/HunterGate";
import { WeightHistory } from "@/components/hunter/WeightHistory";
import { Gauge, ScreenHeader } from "@/components/system/parts";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { logWeighIn, setCountry, type WeighInResult } from "@/lib/api";
import { BMI_LABEL, CARDIO_PHASE_NAMES, countryName, TRIALS, weighInDue, type Hunter } from "@/lib/game";
import { useWeighIns } from "@/lib/hunter";

export default function HunterPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Program uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

/**
 * The hunter's program (docs/PLAN.md → §7 Program): avatar, the walk → run
 * ladder with progress to the next trial, and the weigh-in with BMI history.
 */
function Program({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const stage = avatarStage(hunter.rank);
  const phase = hunter.program.phase;
  const trial = TRIALS[phase];
  const days = Math.min(10, hunter.trainedDaysInPhase);

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <ScreenHeader
        eyebrow="Hunter"
        title="Program"
        tiles={[
          { label: "Phase", value: `${phase} · ${CARDIO_PHASE_NAMES[phase]}` },
          { label: "Weight", value: `${hunter.profile.weightKg} kg` },
          { label: "BMI", value: hunter.profile.bmi },
        ]}
      />

      <SystemWindow title="Hunter" icon="none">
        <Avatar hunter={hunter} className="mx-auto w-40" />
        <p className="mt-2 text-[0.85em]">
          [{AVATAR_STAGE_NAMES[stage]}] · Rank <Hl tone="green">{hunter.rank}</Hl> · Lv {hunter.level}
        </p>
      </SystemWindow>

      <SystemWindow title="Program" icon="none">
        {/* The walk → run ladder as a stepper: done, current, locked. */}
        <ol className="text-left text-[0.85em]">
          {Object.entries(CARDIO_PHASE_NAMES).map(([n, name], i, all) => {
            const p = Number(n);
            const state = p < phase ? "done" : p === phase ? "current" : "locked";
            return (
              <li key={n} className="relative flex items-center gap-3 py-1.5" aria-current={state === "current" ? "step" : undefined}>
                {i < all.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-[0.6875rem] top-[calc(50%+0.75rem)] h-[calc(100%-1.5rem)] w-px ${p < phase ? "bg-[var(--sys-line-peak)]" : "bg-white/15"}`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`grid size-6 shrink-0 place-items-center rotate-45 border text-[0.6rem] ${
                    state === "done"
                      ? "border-[var(--sys-line-peak)] bg-[var(--sys-line-peak)]/25"
                      : state === "current"
                        ? "border-sys-green bg-sys-green/20 shadow-[0_0_10px_var(--sys-green)]"
                        : "border-white/20"
                  }`}
                >
                  <span className="-rotate-45">{state === "done" ? "✓" : p}</span>
                </span>
                <span className={state === "current" ? "text-sys-green" : state === "done" ? "opacity-75" : "opacity-40"}>
                  Phase {n}: {name}
                </span>
                {state === "current" && <span className="ml-auto text-[0.75em] tracking-wider text-sys-green">Now</span>}
              </li>
            );
          })}
        </ol>
        {trial && (
          <>
            <Rule className="my-4" />
            <p className="text-[0.8em]">Next trial: {trial.label}</p>
            <Gauge value={days / 10} label="Days trained toward the trial" className="mt-2" />
            <p className="mt-1 text-[0.7em] opacity-75">{days} / 10 days trained in this phase</p>
          </>
        )}
      </SystemWindow>

      <WeighInWindow uid={uid} hunter={hunter} />
      <CountryWindow hunter={hunter} />
    </main>
  );
}

function WeighInWindow({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const queryClient = useQueryClient();
  const history = useWeighIns(uid);
  const [value, setValue] = useState("");
  const save = useMutation({
    mutationFn: (weightKg: number) => logWeighIn({ weightKg }),
    onSuccess: () => {
      setValue("");
      void queryClient.invalidateQueries({ queryKey: ["weighIns", uid] });
    },
  });
  const submit = () => {
    const kg = Number(value);
    if (kg >= 25 && kg <= 300) save.mutate(kg);
  };

  // The awakening weight is the first point until a weigh-in exists.
  const points = history.data?.length
    ? history.data
    : [{ date: hunter.awakeningStartedOn, weightKg: hunter.profile.weightKg, bmi: hunter.profile.bmi, bmiBand: hunter.profile.bmiBand }];

  return (
    <SystemWindow title="Status update" icon="none">
      <p className="text-[0.85em]">
        Weight {hunter.profile.weightKg} kg · BMI {hunter.profile.bmi} ({BMI_LABEL[hunter.profile.bmiBand]})
      </p>
      {weighInDue(hunter) && <p className="mt-2 text-[0.8em] text-sys-gold">[Re-weigh due: it has been two weeks.]</p>}
      <div className="mt-4 flex items-end justify-center gap-2">
        <label className="text-[0.7em] tracking-wider uppercase">
          Today&apos;s weight (kg)
          <input
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ""))}
            className="sys-input mt-1 block min-h-11 w-28 px-2 text-base"
          />
        </label>
        <SystemButton primary onClick={() => !save.isPending && submit()}>
          {save.isPending ? "Saving…" : "Weigh in"}
        </SystemButton>
      </div>
      {save.data && <WeighInChange result={save.data} />}
      {save.isError && (
        <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
          {save.error instanceof Error ? save.error.message : "Could not save the weigh-in."}
        </p>
      )}
      <Rule className="my-4" />
      <p className="mb-2 text-[0.8em] text-sys-green">Weight (kg)</p>
      <WeightHistory weighIns={points} />
    </SystemWindow>
  );
}

function WeighInChange({ result }: { result: WeighInResult }) {
  const diff = Math.round((result.weightKg - result.previous.weightKg) * 10) / 10;
  return (
    <p className="mt-3 text-[0.85em]" role="status">
      [Status updated: {diff === 0 ? "no change" : `${diff > 0 ? "+" : ""}${diff} kg`}. BMI {result.bmi} (
      {BMI_LABEL[result.bmiBand]}).]
    </p>
  );
}

/** The country board the hunter appears on (docs/PLAN.md → §6). */
function CountryWindow({ hunter }: { hunter: Hunter }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(hunter.country ?? "");
  const save = useMutation({
    mutationFn: (country: string) => setCountry({ country }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["myRank"] }),
  });
  const code = value.toUpperCase();
  const valid = /^[A-Z]{2}$/.test(code);

  return (
    <SystemWindow title="Hunter Association" icon="none">
      <p className="text-[0.85em]">
        Registered country: {hunter.country ? `${countryName(hunter.country)} (${hunter.country})` : "none"}
      </p>
      <div className="mt-4 flex items-end justify-center gap-2">
        <label className="text-[0.7em] tracking-wider uppercase">
          Country code
          <input
            value={value}
            maxLength={2}
            autoCapitalize="characters"
            onChange={(e) => setValue(e.target.value.replace(/[^a-zA-Z]/g, ""))}
            className="sys-input mt-1 block min-h-11 w-20 px-2 text-base uppercase"
          />
        </label>
        <SystemButton primary onClick={() => valid && code !== hunter.country && !save.isPending && save.mutate(code)}>
          {save.isPending ? "Saving…" : "Register"}
        </SystemButton>
      </div>
      <p className="mt-2 text-[0.75em] opacity-75">{valid ? countryName(code) : "Two letters, e.g. IN, JP, KR, US."}</p>
      {save.isError && (
        <p role="alert" className="mt-2 text-[0.8em] text-penalty normal-case">
          {save.error instanceof Error ? save.error.message : "Could not save the country."}
        </p>
      )}
    </SystemWindow>
  );
}
