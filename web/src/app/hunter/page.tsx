"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AVATAR_STAGE_NAMES, avatarStage } from "@/components/hunter/Avatar";
import { EmoteIcon } from "@/components/hunter/ExerciseIcon";
import { MyAvatar } from "@/components/hunter/HunterAvatar";
import { HunterGate } from "@/components/hunter/HunterGate";
import { WeightHistory } from "@/components/hunter/WeightHistory";
import { Gauge, ScreenHeader } from "@/components/system/parts";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { logBodyCheck, setCountry, type BodyCheckResult } from "@/lib/api";
import { BUILD_LABEL, buildFromBmi } from "@/lib/avatar";
import { cosmeticsOf, owns, TIERS } from "@/lib/cosmetics";
import { BMI_LABEL, bodyCheckDue, CARDIO_PHASE_NAMES, countryName, TRIALS, type Hunter } from "@/lib/game";
import { useWeighIns } from "@/lib/hunter";
import { useNow } from "@/lib/useNow";

export default function HunterPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Program uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

/**
 * The hunter's program (docs/PLAN.md → §7 Program): avatar, the walk → run
 * ladder with progress to the next trial, and the weigh-in with BMI history.
 */
function Program({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const router = useRouter();
  const stage = avatarStage(hunter.rank);
  const phase = hunter.program.phase;
  const trial = TRIALS[phase];
  const days = Math.min(10, hunter.trainedDaysInPhase);
  const [emote, setEmote] = useState<{ id: string; at: number } | null>(null);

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
        <MyAvatar hunter={hunter} showGrid emote={emote} className="mx-auto h-72 w-full" />
        <p className="mt-2 text-[0.85em]">
          [{AVATAR_STAGE_NAMES[stage]}] · Rank <Hl tone="green">{hunter.rank}</Hl> · Lv {hunter.level}
        </p>
        <EmoteBar hunter={hunter} onPlay={(id) => setEmote((prev) => ({ id, at: (prev?.at ?? 0) + 1 }))} />
        <div className="mt-4 grid grid-cols-2 gap-2 [&_button]:w-full">
          <SystemButton onClick={() => router.push("/appearance/")}>Appearance</SystemButton>
          <SystemButton onClick={() => router.push("/store/")}>Store</SystemButton>
        </div>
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

      <BodyCheckWindow uid={uid} hunter={hunter} />
      <CountryWindow hunter={hunter} />
    </main>
  );
}

/**
 * The monthly body check (docs/PLAN.md → Phase 10): height and weight update
 * the BMI, the plan and the avatar's height and build. It can be done any
 * time; it is asked for every 30 days.
 */
/** The emotes this hunter owns, as a scrolling row of chips; tapping one plays it. */
function EmoteBar({ hunter, onPlay }: { hunter: Hunter; onPlay: (id: string) => void }) {
  const emotes = cosmeticsOf("emote").filter((c) => owns(hunter, c));
  return (
    <div className="-mx-[7%] mt-3">
      <p className="mb-1.5 text-left text-[0.6rem] tracking-[0.2em] opacity-70">Emotes · tap to play</p>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {emotes.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPlay(c.id)}
            className="flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 border py-1 pr-3 pl-1.5 text-[0.65rem] tracking-wider uppercase transition-colors hover:bg-white/5"
            style={{ borderColor: `color-mix(in srgb, ${TIERS[c.tier].color} 55%, transparent)`, color: TIERS[c.tier].color }}
          >
            <EmoteIcon emote={c.id} className="size-7" />
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function BodyCheckWindow({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const queryClient = useQueryClient();
  const history = useWeighIns(uid);
  const now = useNow(60_000);
  const [height, setHeight] = useState(String(hunter.profile.heightCm));
  const [weight, setWeight] = useState("");
  const save = useMutation({
    mutationFn: (v: { heightCm: number; weightKg: number }) => logBodyCheck(v),
    onSuccess: () => {
      setWeight("");
      void queryClient.invalidateQueries({ queryKey: ["weighIns", uid] });
    },
  });
  const h = Number(height);
  const w = Number(weight);
  const valid = h >= 120 && h <= 230 && w >= 25 && w <= 300;
  const due = bodyCheckDue(hunter, now);

  // The awakening weight is the first point until a weigh-in exists.
  const points = history.data?.length
    ? history.data
    : [{ date: hunter.awakeningStartedOn, weightKg: hunter.profile.weightKg, bmi: hunter.profile.bmi, bmiBand: hunter.profile.bmiBand }];

  return (
    <SystemWindow title="Body check">
      <p className="text-[0.85em]">
        {hunter.profile.heightCm} cm · {hunter.profile.weightKg} kg · BMI {hunter.profile.bmi} ({BMI_LABEL[hunter.profile.bmiBand]})
      </p>
      <p className="mt-1 text-[0.75em] opacity-80">{BUILD_LABEL[buildFromBmi(hunter.profile.bmi).build]}</p>
      {due && <p className="mt-2 text-[0.8em] text-sys-gold">[Monthly status check: measure your height and weight.]</p>}
      <div className="mt-4 flex flex-wrap items-end justify-center gap-2">
        <label className="text-[0.7em] tracking-wider uppercase">
          Height (cm)
          <input
            inputMode="decimal"
            value={height}
            onChange={(e) => setHeight(e.target.value.replace(/[^0-9.]/g, ""))}
            className="sys-input mt-1 block min-h-11 w-24 px-2 text-base"
          />
        </label>
        <label className="text-[0.7em] tracking-wider uppercase">
          Weight (kg)
          <input
            inputMode="decimal"
            value={weight}
            onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ""))}
            className="sys-input mt-1 block min-h-11 w-24 px-2 text-base"
          />
        </label>
        <SystemButton primary disabled={!valid || save.isPending} onClick={() => valid && !save.isPending && save.mutate({ heightCm: h, weightKg: w })}>
          {save.isPending ? "Saving…" : due ? "Submit check" : "Update"}
        </SystemButton>
      </div>
      {save.data && <BodyCheckChange hunter={hunter} result={save.data} />}
      {save.isError && (
        <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
          {save.error instanceof Error ? save.error.message : "Could not save the body check."}
        </p>
      )}
      <Rule className="my-4" />
      <p className="mb-2 text-[0.8em] text-sys-green">Weight (kg)</p>
      <WeightHistory weighIns={points} />
    </SystemWindow>
  );
}

/** "Status update": the avatar before and after the check, with the change. */
function BodyCheckChange({ hunter, result }: { hunter: Hunter; result: BodyCheckResult }) {
  const diff = Math.round((result.weightKg - result.previous.weightKg) * 10) / 10;
  const grew = Math.round((result.heightCm - result.previous.heightCm) * 10) / 10;
  return (
    <div className="mt-4" role="status">
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["Before", result.previous],
            ["Now", result],
          ] as const
        ).map(([label, b]) => (
          <figure key={label}>
            <MyAvatar hunter={hunter} body={{ heightCm: b.heightCm, bmi: b.bmi }} showGrid className="h-44 w-full" />
            <figcaption className="mt-1 text-[0.7em]">
              {label} · {BUILD_LABEL[b.build]}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-3 text-[0.85em]">
        [Status updated: {diff === 0 ? "weight unchanged" : `${diff > 0 ? "+" : ""}${diff} kg`}
        {grew !== 0 && `, ${grew > 0 ? "+" : ""}${grew} cm`}. BMI {result.bmi} ({BMI_LABEL[result.bmiBand]}).]
      </p>
    </div>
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
