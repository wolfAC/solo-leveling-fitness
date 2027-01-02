"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Avatar3D } from "@/components/avatar3d";
import { AppearanceEditor, LookTabs, type LookTab } from "@/components/hunter/AppearanceEditor";
import { HunterGate } from "@/components/hunter/HunterGate";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { ScreenFrame } from "@/components/system/ScreenFrame";
import { SystemSelect } from "@/components/system/SystemSelect";
import { completeAwakening, type AwakeningInput, type AwakeningResult } from "@/lib/api";
import { BUILD_LABEL, buildFromBmi, DEFAULT_APPEARANCE } from "@/lib/avatar";
import { BMI_LABEL, CARDIO_PHASE_NAMES, EQUIPMENT, bmi, bmiBand, localeCountry, type Activity } from "@/lib/game";

type Step = "body" | "appearance" | "safety" | "status" | "baseline" | "equipment";

const STEP_TITLE: Record<Step, string> = {
  body: "Player registration",
  appearance: "Appearance",
  safety: "Safety check",
  status: "Status",
  baseline: "Baseline test",
  equipment: "Inventory",
};

const SAFETY_QUESTIONS: { key: keyof AwakeningInput["safety"]; text: string }[] = [
  { key: "heart", text: "Has a doctor ever said you have a heart condition?" },
  { key: "chestPain", text: "Do you get chest pain during activity or at rest?" },
  { key: "dizziness", text: "Do you lose balance from dizziness, or ever faint?" },
  { key: "jointInjury", text: "Do you have a bone or joint problem that exercise could worsen?" },
  { key: "pregnant", text: "Are you pregnant?" },
];

const ACTIVITY_OPTIONS: { value: Activity; label: string }[] = [
  { value: "none", label: "Rarely active" },
  { value: "light", label: "Light (walks, 1–2 days a week)" },
  { value: "active", label: "Active (3–4 days a week)" },
  { value: "very-active", label: "Very active (5+ days a week)" },
];

export default function AwakeningPage() {
  const router = useRouter();
  // Held above the gate: the hunter document can arrive (via the live
  // listener) before the callable returns, and the gate would then redirect
  // home before the player sees the reveal. Redirects stay off from the tap.
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AwakeningResult | null>(null);

  return (
    <HunterGate need={submitting || result ? "any" : "no-hunter"}>
      {({ user }) =>
        result ? (
          <main className="flex flex-1 flex-col justify-center px-4 py-10">
            <PlanReveal result={result} onBegin={() => router.replace("/")} />
          </main>
        ) : (
          <Awakening defaultName={user.displayName ?? ""} onSubmitting={setSubmitting} onAwakened={setResult} />
        )
      }
    </HunterGate>
  );
}

function Awakening({
  defaultName,
  onSubmitting,
  onAwakened,
}: {
  defaultName: string;
  onSubmitting: (submitting: boolean) => void;
  onAwakened: (r: AwakeningResult) => void;
}) {
  const [step, setStep] = useState<Step>("body");
  const [lookTab, setLookTab] = useState<LookTab>("hair");
  const [form, setForm] = useState<AwakeningInput>({
    displayName: defaultName.slice(0, 24),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    heightCm: 170,
    weightKg: 70,
    age: 25,
    sex: null,
    activity: "light",
    safety: { heart: false, chestPain: false, dizziness: false, jointInjury: false, pregnant: false },
    baseline: { pushups: null, walked1k: null },
    ownedEquipment: [],
    appearance: DEFAULT_APPEARANCE,
  });
  const set = (patch: Partial<AwakeningInput>) => setForm((f) => ({ ...f, ...patch }));

  const submit = useMutation({
    mutationFn: () => {
      onSubmitting(true);
      const country = localeCountry();
      return completeAwakening(country ? { ...form, country } : form);
    },
    onSuccess: onAwakened,
    onError: () => onSubmitting(false),
  });
  const value = bmi(form.heightCm, form.weightKg);
  const band = bmiBand(value);
  const anySafetyYes = Object.values(form.safety).some(Boolean);

  const bodyValid =
    form.displayName.trim().length > 0 &&
    inRange(form.heightCm, 120, 230) &&
    inRange(form.weightKg, 30, 300) &&
    inRange(form.age, 13, 100);

  // The look step is exactly one screen tall: the avatar, tabs and buttons stay
  // put and only the option tiles scroll.
  if (step === "appearance") {
    const appearance = form.appearance ?? DEFAULT_APPEARANCE;
    return (
      <ScreenFrame title={STEP_TITLE.appearance}>
        <p className="relative mt-1 text-[0.75rem] opacity-80">[Design your hunter. Height and build come from your data.]</p>
        <div className="relative mt-2 min-h-0 flex-[0_1_14rem] basis-[14rem]">
          <Avatar3D
            appearance={appearance}
            heightCm={form.heightCm}
            bmi={value}
            muscle={0}
            rank="E"
            interactive
            label={`Your avatar: ${form.heightCm} cm, ${BUILD_LABEL[buildFromBmi(value).build].toLowerCase()}`}
            className="h-full w-full"
          />
        </div>
        <p className="relative mb-2 text-[0.7rem] opacity-80">
          {form.heightCm} cm · {BUILD_LABEL[buildFromBmi(value).build]}
        </p>
        <div className="relative"><LookTabs tab={lookTab} onTab={setLookTab} /></div>
        <div className="relative -mx-[8%] mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-[8%] pb-2 [scrollbar-width:none]">
          <AppearanceEditor value={appearance} onChange={(next) => set({ appearance: next })} tab={lookTab} rail />
          <p className="mt-4 text-[0.7em] normal-case opacity-70">You can change this any time from the Hunter page.</p>
        </div>
        <div className="relative flex shrink-0 justify-center gap-3 pt-3">
          <SystemButton onClick={() => setStep("body")}>Back</SystemButton>
          <SystemButton primary onClick={() => setStep("safety")}>
            Next
          </SystemButton>
        </div>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame title={STEP_TITLE[step]}>
      {/* Full screen for every step: the content scrolls, the buttons stay at the bottom. */}
      <div key={step} className="relative -mx-[8%] flex min-h-0 flex-1 animate-[sys-fade_220ms_ease-out] flex-col overflow-y-auto text-[clamp(0.8rem,3.5vw,1rem)] leading-[1.4] overscroll-contain px-[8%] [scrollbar-width:none]">
      {step === "body" && (
        <>
          <p className="mb-5">[Enter your physical data.]</p>
          <div className="flex flex-1 flex-col justify-evenly gap-4 text-left">
            <Field label="Hunter name">
              <input
                className={inputClass}
                value={form.displayName}
                maxLength={24}
                autoComplete="nickname"
                onChange={(e) => set({ displayName: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <NumberField label="Height (cm)" value={form.heightCm} onChange={(heightCm) => set({ heightCm })} />
              <NumberField label="Weight (kg)" value={form.weightKg} onChange={(weightKg) => set({ weightKg })} />
              <NumberField label="Age" value={form.age} onChange={(age) => set({ age })} />
            </div>
            <Field label="Sex (optional)">
              <SystemSelect
                label="Sex"
                title="Sex (optional)"
                value={form.sex ?? ""}
                options={[
                  { value: "", label: "Prefer not to say" },
                  { value: "female", label: "Female" },
                  { value: "male", label: "Male" },
                ]}
                onChange={(v) => set({ sex: (v || null) as AwakeningInput["sex"] })}
              />
            </Field>
            <Field label="How active are you now?">
              <SystemSelect
                label="Activity level"
                title="How active are you now?"
                value={form.activity}
                options={ACTIVITY_OPTIONS}
                onChange={(activity) => set({ activity })}
              />
            </Field>
            {!bodyValid && (
              <p role="alert" className="text-[0.8em] text-penalty">
                [Enter a name, height 120–230 cm, weight 30–300 kg and age 13–100.]
              </p>
            )}
          </div>
          <Actions pinned>
            <SystemButton primary onClick={() => bodyValid && setStep("appearance")}>
              Next
            </SystemButton>
          </Actions>
        </>
      )}

      {step === "safety" && (
        <>
          <p className="mb-5">[Answer honestly. The System adapts your training to your body.]</p>
          <ul className="space-y-3 text-left normal-case">
            {SAFETY_QUESTIONS.map((q) => (
              <li key={q.key} className="flex items-center justify-between gap-3 text-[0.9em]">
                <span>{q.text}</span>
                <YesNo
                  value={form.safety[q.key]}
                  onChange={(v) => set({ safety: { ...form.safety, [q.key]: v } })}
                  label={q.text}
                />
              </li>
            ))}
          </ul>
          {anySafetyYes && (
            <p className="mt-5 text-[0.85em]">
              [<Hl tone="gold">Low-impact mode</Hl> will be enabled: walking only, no jumping. Please consult a
              doctor before starting.]
            </p>
          )}
          <Actions pinned>
            <SystemButton onClick={() => setStep("appearance")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("status")}>
              Next
            </SystemButton>
          </Actions>
        </>
      )}

      {step === "status" && (
        <>
          <p className="mb-4">[Body mass index measured.]</p>
          <p className="text-[2.2em] font-semibold leading-none">{value}</p>
          <p className={`mt-2 ${band === "normal" ? "text-sys-green" : "text-sys-gold"}`}>{BMI_LABEL[band]}</p>
          <BmiBar value={value} />
          <p className="mt-4 text-[0.8em] opacity-80">
            [Your starting quests are set from this reading. Re-weigh every two weeks to update it.]
          </p>
          <Actions pinned>
            <SystemButton onClick={() => setStep("safety")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("baseline")}>
              Next
            </SystemButton>
          </Actions>
        </>
      )}

      {step === "baseline" && (
        <>
          <p className="mb-5">[Optional. Skip it and the System will estimate.]</p>
          <div className="space-y-4 text-left">
            <Field label="Most push-ups in 1 minute (knee push-ups count)">
              <input
                className={inputClass}
                inputMode="numeric"
                placeholder="Skip"
                value={form.baseline.pushups ?? ""}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  set({ baseline: { ...form.baseline, pushups: Number.isNaN(n) ? null : Math.min(150, Math.max(0, n)) } });
                }}
              />
            </Field>
            <div className="flex items-center justify-between gap-3 text-[0.9em] normal-case">
              <span>Can you walk 1 km without stopping?</span>
              <YesNo
                value={form.baseline.walked1k}
                onChange={(walked1k) => set({ baseline: { ...form.baseline, walked1k } })}
                label="Can you walk 1 km without stopping?"
              />
            </div>
          </div>
          <Actions pinned>
            <SystemButton onClick={() => setStep("status")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("equipment")}>
              Next
            </SystemButton>
          </Actions>
        </>
      )}

      {step === "equipment" && (
        <>
          <p className="mb-5">[Select the home equipment you own. Items unlock as you level up.]</p>
          <div className="grid grid-cols-2 gap-2 text-left text-[0.8em]">
            {EQUIPMENT.map((item) => {
              const owned = form.ownedEquipment.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={owned}
                  onClick={() =>
                    set({
                      ownedEquipment: owned
                        ? form.ownedEquipment.filter((id) => id !== item.id)
                        : [...form.ownedEquipment, item.id],
                    })
                  }
                  className="sys-tab min-h-11 px-3 py-2 text-left uppercase"
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          {submit.isError && (
            <p role="alert" className="mt-4 text-[0.8em] text-penalty normal-case">
              {submit.error instanceof Error ? submit.error.message : "Registration failed."}
            </p>
          )}
          <Actions pinned>
            <SystemButton onClick={() => setStep("baseline")}>Back</SystemButton>
            <SystemButton
              primary
              onClick={() => !submit.isPending && submit.mutate()}
            >
              {submit.isPending ? "Awakening…" : "Awaken"}
            </SystemButton>
          </Actions>
        </>
      )}
      </div>
    </ScreenFrame>
  );
}

function PlanReveal({ result, onBegin }: { result: AwakeningResult; onBegin: () => void }) {
  return (
    <SystemWindow title="Notice">
      <p className="mb-4">
        [You have become a <Hl tone="green">&quot;Player&quot;</Hl>.]
      </p>
      <p>
        [Rank: <Hl tone="green">E</Hl>] [Level: 1]
      </p>
      <p className="mt-2">
        [Training phase {result.phase}: {CARDIO_PHASE_NAMES[result.phase]}]
      </p>
      {result.lowImpact && (
        <p className="mt-2">
          [<Hl tone="gold">Low-impact mode</Hl> active.]
        </p>
      )}
      <p className="mt-4 text-[0.85em]">
        [<Hl tone="gold">Awakening week</Hl>: lighter quests and triple XP for 7 days.]
      </p>
      <Actions>
        <SystemButton primary onClick={onBegin}>
          Begin
        </SystemButton>
      </Actions>
    </SystemWindow>
  );
}

const inputClass =
  "sys-input w-full min-h-11 px-3 py-2 text-base normal-case tracking-normal";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.75em] tracking-wider opacity-85">{label}</span>
      {children}
    </label>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <input
        className={inputClass}
        inputMode="decimal"
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </Field>
  );
}

function YesNo({ value, onChange, label }: { value: boolean | null; onChange: (v: boolean) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 gap-1.5">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className="sys-tab min-h-11 min-w-12 px-2 text-xs uppercase"
        >
          {v ? "Yes" : "No"}
        </button>
      ))}
    </div>
  );
}

function BmiBar({ value }: { value: number }) {
  // 15–35 mapped across the bar, with the WHO bands marked.
  const pos = Math.max(0, Math.min(100, ((value - 15) / 20) * 100));
  return (
    <div className="relative mx-auto mt-5 h-2 w-full" aria-hidden="true">
      <div className="flex h-full overflow-hidden">
        <div className="bg-sys-blue" style={{ width: "17.5%" }} />
        <div className="bg-sys-green" style={{ width: "32.5%" }} />
        <div className="bg-sys-gold" style={{ width: "25%" }} />
        <div className="bg-penalty" style={{ width: "25%" }} />
      </div>
      <div className="absolute -top-1.5 h-5 w-0.5 bg-white" style={{ left: `${pos}%` }} />
    </div>
  );
}

/** `pinned` keeps the buttons at the foot of a full-screen step, over the scrolling content. */
function Actions({ children, pinned = false }: { children: ReactNode; pinned?: boolean }) {
  if (!pinned) return <div className="mt-7 flex justify-center gap-3">{children}</div>;
  return (
    <div className="sticky bottom-0 mt-auto flex justify-center gap-3 pb-1 pt-6">
      {children}
    </div>
  );
}

function inRange(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}
