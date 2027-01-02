"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";

import { AVATAR_STAGE_NAMES, avatarStage } from "@/components/hunter/Avatar";
import { EmoteIcon, ExerciseIcon } from "@/components/hunter/ExerciseIcon";
import { MyAvatar } from "@/components/hunter/HunterAvatar";
import { HunterGate } from "@/components/hunter/HunterGate";
import { WeightHistory } from "@/components/hunter/WeightHistory";
import { logBodyCheck, setCountry, type BodyCheckResult } from "@/lib/api";
import { BUILD_LABEL, buildFromBmi } from "@/lib/avatar";
import { cosmeticsOf, owns, TIERS } from "@/lib/cosmetics";
import {
  BMI_LABEL,
  bodyCheckDue,
  CARDIO_PHASE_NAMES,
  countryName,
  PHASE_MIN_LEVEL,
  TRIAL_MIN_DAYS,
  TRIALS,
  type BmiBand,
  type Hunter,
} from "@/lib/game";
import { useWeighIns } from "@/lib/hunter";
import { useNow } from "@/lib/useNow";

export default function HunterPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Program uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

const CHAMFER = "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)";
const CARD: CSSProperties = {
  clipPath: CHAMFER,
  background: "radial-gradient(ellipse at 50% 0%, rgb(94 203 250 / 0.16), transparent 65%), linear-gradient(180deg, #0d2547, #071328)",
};

const ICON = {
  appearance: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c.8-4 4-6 8-6s7.2 2 8 6",
  store: "M4 8h16l-1.5 12h-13zM9 8V6a3 3 0 0 1 6 0v2",
  scale: "M5 20h14l-1.5-12h-11zM12 8l2.5-3M9 4h6",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18",
  gate: "M5 21V9a7 7 0 0 1 14 0v12M3 21h18M9 21v-6a3 3 0 0 1 6 0v6",
};

/**
 * The hunter's program (docs/PLAN.md → §7 Program): avatar, the walk → run
 * ladder with progress to the next trial, the body check with BMI history,
 * and the registered country.
 */
function Program({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const router = useRouter();
  const [emote, setEmote] = useState<{ id: string; at: number } | null>(null);

  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-6 px-4 pb-10">
      <header className="pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] uppercase">
        <p className="text-[0.65rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Hunter</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-wide" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.35)" }}>
          Program
        </h1>
      </header>

      <HeroCard
        hunter={hunter}
        emote={emote}
        onPlay={(id) => setEmote((prev) => ({ id, at: (prev?.at ?? 0) + 1 }))}
        onAppearance={() => router.push("/appearance/")}
        onStore={() => router.push("/store/")}
      />
      <TrainingPath hunter={hunter} />
      <BodyCheck uid={uid} hunter={hunter} />
      <CountryGroup hunter={hunter} />
    </main>
  );
}

/* ------------------------------------------------------------------ hero */

function HeroCard({
  hunter,
  emote,
  onPlay,
  onAppearance,
  onStore,
}: {
  hunter: Hunter;
  emote: { id: string; at: number } | null;
  onPlay: (id: string) => void;
  onAppearance: () => void;
  onStore: () => void;
}) {
  const stage = AVATAR_STAGE_NAMES[avatarStage(hunter.rank)];
  return (
    <section className="relative overflow-hidden border border-[var(--bar-rim)] uppercase" style={CARD}>
      <div className="relative">
        <MyAvatar hunter={hunter} showGrid emote={emote} className="h-80 w-full" />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div>
            <p className="truncate text-base leading-tight font-semibold tracking-wide">{hunter.displayName}</p>
            <p className="mt-0.5 text-[0.62rem] tracking-[0.2em] text-sys-gold">[{stage}]</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="text-right">
              <p className="text-[0.55rem] tracking-[0.2em] opacity-60">Level</p>
              <p className="font-mono text-lg leading-none font-semibold">{hunter.level}</p>
            </div>
            <div className="relative grid size-12 place-items-center" aria-label={`Rank ${hunter.rank}`}>
              <span aria-hidden="true" className="absolute inset-[12%] rotate-45 border border-[var(--win-ornament)] bg-[var(--slot-fill)]" style={{ boxShadow: "0 0 12px var(--win-halo)" }} />
              <span className="relative text-lg font-bold" style={{ textShadow: "0 0 8px var(--sys-line-peak)" }}>
                {hunter.rank}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="border-t border-white/[0.07] bg-black/20 px-3 pt-3 pb-3">
        <EmoteBar hunter={hunter} onPlay={onPlay} />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <HeroButton icon={ICON.appearance} label="Appearance" onClick={onAppearance} />
          <HeroButton icon={ICON.store} label="Store" onClick={onStore} gold />
        </div>
      </div>
    </section>
  );
}

function HeroButton({ icon, label, onClick, gold = false }: { icon: string; label: string; onClick: () => void; gold?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 border text-[0.75rem] tracking-[0.15em] uppercase transition-colors ${
        gold
          ? "border-sys-gold/45 bg-sys-gold/10 text-sys-gold hover:bg-sys-gold/20"
          : "border-[var(--sys-line-peak)]/45 bg-[var(--sys-line-peak)]/10 text-[var(--sys-line-peak)] hover:bg-[var(--sys-line-peak)]/20"
      }`}
    >
      <Glyph d={icon} />
      {label}
    </button>
  );
}

/** The emotes this hunter owns, as a scrolling row of chips; tapping one plays it. */
function EmoteBar({ hunter, onPlay }: { hunter: Hunter; onPlay: (id: string) => void }) {
  const emotes = cosmeticsOf("emote").filter((c) => owns(hunter, c));
  return (
    <div>
      <p className="mb-2 text-[0.58rem] tracking-[0.25em] opacity-60">Emotes · tap to play</p>
      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
        {emotes.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPlay(c.id)}
            className="flex w-16 shrink-0 cursor-pointer flex-col items-center gap-1 border bg-black/25 px-1 pt-1.5 pb-1 text-[0.55rem] tracking-wider uppercase transition-colors hover:bg-white/5"
            style={{ borderColor: `color-mix(in srgb, ${TIERS[c.tier].color} 45%, transparent)`, color: TIERS[c.tier].color }}
          >
            <EmoteIcon emote={c.id} className="size-8" />
            <span className="w-full truncate text-center">{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------------------------------- training path */

/** The walk → run ladder: the current phase large, a 7-step track and the next trial's requirements. */
function TrainingPath({ hunter }: { hunter: Hunter }) {
  const phase = hunter.program.phase;
  const trial = TRIALS[phase];
  const days = Math.min(TRIAL_MIN_DAYS, hunter.trainedDaysInPhase);
  const needLevel = PHASE_MIN_LEVEL[phase + 1];
  const capped = hunter.program.lowImpact && phase >= 2;
  const phases = Object.entries(CARDIO_PHASE_NAMES).map(([n, name]) => ({ n: Number(n), name }));

  return (
    <Group label="Training path">
      <div className="flex items-center gap-3 px-3 py-3">
        <span className="grid size-14 shrink-0 place-items-center border border-sys-green/40 bg-sys-green/10 text-sys-green" style={{ boxShadow: "0 0 14px rgb(74 222 128 / 0.18)" }}>
          <ExerciseIcon motion={phase >= 4 ? "run" : "walk"} className="size-10" />
        </span>
        <div className="min-w-0 flex-1 uppercase">
          <p className="text-[0.58rem] tracking-[0.25em] text-sys-green">Phase {phase} of 7 · current</p>
          <p className="truncate text-xl leading-tight font-semibold tracking-wide">{CARDIO_PHASE_NAMES[phase]}</p>
          {phase < 7 && <p className="mt-0.5 truncate text-[0.62rem] tracking-wider opacity-55">Next: {CARDIO_PHASE_NAMES[phase + 1]}</p>}
        </div>
      </div>

      {/* The 7-step track: done, current, locked. */}
      <ol className="grid grid-cols-7 px-2 pt-3 pb-3 uppercase" aria-label="Cardio phases">
        {phases.map(({ n, name }) => {
          const state = n < phase ? "done" : n === phase ? "current" : "locked";
          return (
            <li key={n} className="relative flex flex-col items-center gap-1.5" aria-current={state === "current" ? "step" : undefined}>
              {n < 7 && (
                <span
                  aria-hidden="true"
                  className={`absolute top-3 left-1/2 h-px w-full ${n < phase ? "bg-[var(--sys-line-peak)]" : "bg-white/15"}`}
                />
              )}
              <span
                aria-hidden="true"
                className={`relative grid size-6 rotate-45 place-items-center border text-[0.6rem] ${
                  state === "done"
                    ? "border-[var(--sys-line-peak)] bg-[#0b2a4c]"
                    : state === "current"
                      ? "border-sys-green bg-[#0c3326] shadow-[0_0_10px_var(--sys-green)]"
                      : "border-white/20 bg-[#0a1830]"
                }`}
              >
                <span className={`-rotate-45 font-mono ${state === "current" ? "text-sys-green" : state === "done" ? "text-[var(--sys-line-peak)]" : "opacity-50"}`}>
                  {state === "done" ? "✓" : n}
                </span>
              </span>
              <span
                className={`px-0.5 text-center text-[0.5rem] leading-tight tracking-wide ${state === "current" ? "text-sys-green" : state === "done" ? "opacity-75" : "opacity-40"}`}
              >
                {name}
              </span>
            </li>
          );
        })}
      </ol>

      {trial ? (
        <div className="px-3 py-3">
          <div className="flex items-start gap-3">
            <IconBox d={ICON.gate} tone="border-sys-gold/35 bg-sys-gold/10 text-sys-gold" />
            <div className="min-w-0 flex-1">
              <p className="text-[0.58rem] tracking-[0.25em] text-sys-gold uppercase">Rank-up trial</p>
              <p className="mt-0.5 text-[0.85rem] leading-snug tracking-wide uppercase">{trial.label}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-1" role="img" aria-label={`${days} of ${TRIAL_MIN_DAYS} days trained`}>
            {Array.from({ length: TRIAL_MIN_DAYS }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 -skew-x-[20deg] ${i < days ? "bg-[var(--sys-line-peak)] shadow-[0_0_6px_var(--sys-line-peak)]" : "bg-white/10"}`}
              />
            ))}
          </div>
          <ul className="mt-3 grid gap-1.5 text-[0.7rem] tracking-wide uppercase">
            <Need met={days >= TRIAL_MIN_DAYS} label={`Train ${TRIAL_MIN_DAYS} days in this phase`} value={`${days}/${TRIAL_MIN_DAYS}`} />
            {needLevel && <Need met={hunter.level >= needLevel} label={`Reach level ${needLevel}`} value={`Lv ${hunter.level}`} />}
          </ul>
          {capped && <p className="mt-2 text-[0.62rem] leading-snug opacity-60">Low-impact mode keeps you on walking phases. Change it in Settings.</p>}
        </div>
      ) : (
        <p className="px-3 py-3 text-[0.75rem] tracking-wide text-sys-gold uppercase">[The final phase. There is no higher trial.]</p>
      )}
    </Group>
  );
}

function Need({ met, label, value }: { met: boolean; label: string; value: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`grid size-4 shrink-0 place-items-center border text-[0.55rem] ${met ? "border-sys-green bg-sys-green/20 text-sys-green" : "border-white/25"}`}
      >
        {met ? "✓" : ""}
      </span>
      <span className={`min-w-0 flex-1 ${met ? "opacity-90" : "opacity-65"}`}>
        {label}
        <span className="sr-only">{met ? " (done)" : " (not yet)"}</span>
      </span>
      <span className={`font-mono ${met ? "text-sys-green" : "opacity-70"}`}>{value}</span>
    </li>
  );
}

/* ------------------------------------------------------------ body check */

const BAND_COLOR: Record<BmiBand, string> = {
  under: "var(--sys-gold)",
  normal: "var(--sys-green)",
  over: "var(--sys-gold)",
  obese: "var(--color-penalty)",
};

/**
 * The monthly body check (docs/PLAN.md → Phase 10): height and weight update
 * the BMI, the plan and the avatar's height and build. It can be done any
 * time; it is asked for every 30 days.
 */
function BodyCheck({ uid, hunter }: { uid: string; hunter: Hunter }) {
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
  const { profile } = hunter;

  // The awakening weight is the first point until a weigh-in exists.
  const points = history.data?.length
    ? history.data
    : [{ date: hunter.awakeningStartedOn, weightKg: profile.weightKg, bmi: profile.bmi, bmiBand: profile.bmiBand }];

  return (
    <Group label="Body check">
      {due && (
        <div className="flex items-center gap-2 bg-sys-gold/10 px-3 py-2.5 text-[0.7rem] tracking-wide text-sys-gold uppercase">
          <span aria-hidden="true" className="size-1.5 rotate-45 bg-sys-gold" />
          Monthly status check: measure your height and weight.
        </div>
      )}
      <div className="px-3 py-3">
        <dl className="grid grid-cols-3 gap-2 text-center uppercase">
          <Tile label="Height" value={profile.heightCm} unit="cm" />
          <Tile label="Weight" value={profile.weightKg} unit="kg" />
          <Tile label="BMI" value={profile.bmi} color={BAND_COLOR[profile.bmiBand]} />
        </dl>
        <BmiScale bmi={profile.bmi} band={profile.bmiBand} />
        <p className="mt-2 text-[0.62rem] tracking-wider uppercase opacity-60">Avatar build: {BUILD_LABEL[buildFromBmi(profile.bmi).build]}</p>
      </div>

      <div className="px-3 py-3">
        <p className="mb-2 text-[0.58rem] tracking-[0.25em] uppercase opacity-60">New measurement</p>
        <div className="flex items-end gap-2">
          <Field label="Height" unit="cm" value={height} onChange={setHeight} />
          <Field label="Weight" unit="kg" value={weight} onChange={setWeight} placeholder={String(profile.weightKg)} />
          <button
            type="button"
            disabled={!valid || save.isPending}
            onClick={() => valid && !save.isPending && save.mutate({ heightCm: h, weightKg: w })}
            className="min-h-11 shrink-0 cursor-pointer border border-sys-green/50 bg-sys-green/15 px-3 text-[0.72rem] tracking-[0.15em] text-sys-green uppercase transition-colors hover:bg-sys-green/25 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-transparent disabled:text-white/35"
          >
            {save.isPending ? "Saving…" : due ? "Submit" : "Update"}
          </button>
        </div>
        {save.data && <BodyCheckChange hunter={hunter} result={save.data} />}
        {save.isError && (
          <p role="alert" className="mt-2 text-[0.72rem] text-penalty">
            {save.error instanceof Error ? save.error.message : "Could not save the body check."}
          </p>
        )}
      </div>

      <div className="px-3 pt-3 pb-2">
        <p className="mb-1 text-[0.58rem] tracking-[0.25em] uppercase opacity-60">Weight history (kg)</p>
        <WeightHistory weighIns={points} />
      </div>
    </Group>
  );
}

function Tile({ label, value, unit, color }: { label: string; value: ReactNode; unit?: string; color?: string }) {
  return (
    <div className="border border-white/10 bg-black/25 py-2">
      <dt className="text-[0.55rem] tracking-[0.2em] opacity-60">{label}</dt>
      <dd className="font-mono text-lg leading-tight font-semibold" style={color ? { color } : undefined}>
        {value}
        {unit && <span className="ml-0.5 text-[0.6rem] font-normal opacity-60">{unit}</span>}
      </dd>
    </div>
  );
}

/** The WHO bands on a 15–35 scale with a marker at the hunter's BMI. */
function BmiScale({ bmi, band }: { bmi: number; band: BmiBand }) {
  const LO = 15;
  const HI = 35;
  const pct = (v: number) => ((Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO)) * 100;
  const bands: { band: BmiBand; from: number; to: number }[] = [
    { band: "under", from: LO, to: 18.5 },
    { band: "normal", from: 18.5, to: 25 },
    { band: "over", from: 25, to: 30 },
    { band: "obese", from: 30, to: HI },
  ];
  return (
    <figure className="mt-4" aria-label={`BMI ${bmi}, ${BMI_LABEL[band]}`}>
      <div className="relative h-2">
        <div className="absolute inset-0 flex gap-[2px]">
          {bands.map((b) => (
            <span
              key={b.band}
              className="h-full"
              style={{ width: `${pct(b.to) - pct(b.from)}%`, background: BAND_COLOR[b.band], opacity: b.band === band ? 0.85 : 0.25 }}
            />
          ))}
        </div>
        <span
          aria-hidden="true"
          className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-[#071328] bg-white"
          style={{ left: `${pct(bmi)}%`, boxShadow: "0 0 8px rgb(255 255 255 / 0.6)" }}
        />
      </div>
      <figcaption className="mt-1.5 flex justify-between text-[0.52rem] tracking-wider uppercase opacity-60">
        {bands.map((b) => (
          <span key={b.band} style={b.band === band ? { color: BAND_COLOR[b.band], opacity: 1 } : undefined} className={b.band === band ? "font-semibold" : ""}>
            {BMI_LABEL[b.band]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function Field({ label, unit, value, onChange, placeholder }: { label: string; unit: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="min-w-0 flex-1 text-[0.6rem] tracking-[0.2em] uppercase opacity-90">
      {label}
      <span className="relative mt-1 block">
        <input
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
          className="sys-input block min-h-11 w-full pr-9 pl-3 font-mono text-base tracking-normal placeholder:opacity-30"
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[0.65rem] opacity-50">{unit}</span>
      </span>
    </label>
  );
}

/** "Status update": the avatar before and after the check, with the change. */
function BodyCheckChange({ hunter, result }: { hunter: Hunter; result: BodyCheckResult }) {
  const diff = Math.round((result.weightKg - result.previous.weightKg) * 10) / 10;
  const grew = Math.round((result.heightCm - result.previous.heightCm) * 10) / 10;
  return (
    <div className="mt-3 border border-sys-green/30 bg-sys-green/[0.06] p-2" role="status">
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["Before", result.previous],
            ["Now", result],
          ] as const
        ).map(([label, b]) => (
          <figure key={label}>
            <MyAvatar hunter={hunter} body={{ heightCm: b.heightCm, bmi: b.bmi }} showGrid className="h-44 w-full" />
            <figcaption className="mt-1 text-center text-[0.62rem] tracking-wider uppercase">
              {label} · {BUILD_LABEL[b.build]}
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="mt-2 text-center text-[0.72rem] tracking-wide text-sys-green uppercase">
        [Status updated: {diff === 0 ? "weight unchanged" : `${diff > 0 ? "+" : ""}${diff} kg`}
        {grew !== 0 && `, ${grew > 0 ? "+" : ""}${grew} cm`}. BMI {result.bmi} ({BMI_LABEL[result.bmiBand]}).]
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- country */

/** The country board the hunter appears on (docs/PLAN.md → §6). */
function CountryGroup({ hunter }: { hunter: Hunter }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(hunter.country ?? "");
  const save = useMutation({
    mutationFn: (country: string) => setCountry({ country }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["myRank"] });
    },
  });
  const code = value.toUpperCase();
  const valid = /^[A-Z]{2}$/.test(code);

  return (
    <Group label="Hunter Association" note="Your country decides which national board you appear on in Rankings.">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-white/[0.04]"
      >
        <IconBox d={ICON.globe} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.82rem] tracking-wide uppercase">Registered country</span>
          <span className="block truncate text-[0.66rem] opacity-60">{hunter.country ? countryName(hunter.country) : "Not registered"}</span>
        </span>
        {hunter.country && (
          <span className="border border-[var(--sys-line-peak)]/40 bg-[var(--sys-line-peak)]/10 px-2 py-0.5 font-mono text-[0.7rem] text-[var(--sys-line-peak)]">
            {hunter.country}
          </span>
        )}
        <span className="text-[0.65rem] tracking-[0.15em] text-[var(--sys-line-peak)] uppercase">{open ? "Close" : "Edit"}</span>
      </button>
      {open && (
        <div className="bg-[var(--sys-line-peak)]/[0.05] px-3 py-3 text-[0.75rem]">
          <div className="flex items-end gap-2">
            <label className="w-24 shrink-0 text-[0.6rem] tracking-[0.2em] uppercase">
              Code
              <input
                value={value}
                maxLength={2}
                autoCapitalize="characters"
                onChange={(e) => setValue(e.target.value.replace(/[^a-zA-Z]/g, ""))}
                className="sys-input mt-1 block min-h-11 w-full px-3 font-mono text-base uppercase"
              />
            </label>
            <p className="min-h-11 min-w-0 flex-1 self-end truncate py-3 text-[0.72rem] tracking-wide uppercase opacity-75">
              {valid ? countryName(code) : "e.g. IN, JP, KR, US"}
            </p>
            <button
              type="button"
              disabled={!valid || code === hunter.country || save.isPending}
              onClick={() => valid && code !== hunter.country && !save.isPending && save.mutate(code)}
              className="min-h-11 shrink-0 cursor-pointer border border-sys-green/50 bg-sys-green/15 px-3 text-[0.72rem] tracking-[0.15em] text-sys-green uppercase transition-colors hover:bg-sys-green/25 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-transparent disabled:text-white/35"
            >
              {save.isPending ? "Saving…" : "Register"}
            </button>
          </div>
          {save.isError && (
            <p role="alert" className="mt-2 text-penalty">
              {save.error instanceof Error ? save.error.message : "Could not save the country."}
            </p>
          )}
        </div>
      )}
    </Group>
  );
}

/* ---------------------------------------------------------------- pieces */

function Glyph({ d, className = "size-[18px]" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A labelled group: one panel, sections split by hairlines (as in Settings). */
function Group({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-[0.62rem] tracking-[0.25em] text-[var(--sys-line-peak)] uppercase">{label}</h2>
      <div className="divide-y divide-white/[0.07] border border-[var(--bar-rim)]/60 bg-[rgb(8_20_40/0.72)]">{children}</div>
      {note && <p className="mt-1.5 px-1 text-[0.62rem] leading-snug opacity-55">{note}</p>}
    </section>
  );
}

function IconBox({ d, tone }: { d: string; tone?: string }) {
  return (
    <span className={`grid size-8 shrink-0 place-items-center border ${tone ?? "border-[var(--sys-line-peak)]/30 bg-[var(--sys-line-peak)]/10 text-[var(--sys-line-peak)]"}`}>
      <Glyph d={d} />
    </span>
  );
}
