"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { completeAwakening, type AwakeningInput, type AwakeningResult } from "@/lib/api";
import { BMI_LABEL, CARDIO_PHASE_NAMES, EQUIPMENT, bmi, bmiBand, localeCountry, type Activity } from "@/lib/game";

type Step = "body" | "safety" | "status" | "baseline" | "equipment";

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

  return (
    <main className="flex flex-1 flex-col justify-center gap-6 px-4 py-10">
      {step === "body" && (
        <SystemWindow title="Player registration">
          <p className="mb-5">[Enter your physical data.]</p>
          <div className="space-y-4 text-left">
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
              <select
                className={inputClass}
                value={form.sex ?? ""}
                onChange={(e) => set({ sex: (e.target.value || null) as AwakeningInput["sex"] })}
              >
                <option value="">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
              </select>
            </Field>
            <Field label="How active are you now?">
              <select
                className={inputClass}
                value={form.activity}
                onChange={(e) => set({ activity: e.target.value as Activity })}
              >
                {ACTIVITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            {!bodyValid && (
              <p role="alert" className="text-[0.8em] text-penalty">
                [Enter a name, height 120–230 cm, weight 30–300 kg and age 13–100.]
              </p>
            )}
          </div>
          <Actions>
            <SystemButton primary onClick={() => bodyValid && setStep("safety")}>
              Next
            </SystemButton>
          </Actions>
        </SystemWindow>
      )}

      {step === "safety" && (
        <SystemWindow title="Safety check">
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
          <Actions>
            <SystemButton onClick={() => setStep("body")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("status")}>
              Next
            </SystemButton>
          </Actions>
        </SystemWindow>
      )}

      {step === "status" && (
        <SystemWindow title="Status">
          <p className="mb-4">[Body mass index measured.]</p>
          <p className="text-[2.2em] font-semibold leading-none">{value}</p>
          <p className={`mt-2 ${band === "normal" ? "text-sys-green" : "text-sys-gold"}`}>{BMI_LABEL[band]}</p>
          <BmiBar value={value} />
          <p className="mt-4 text-[0.8em] opacity-80">
            [Your starting quests are set from this reading. Re-weigh every two weeks to update it.]
          </p>
          <Actions>
            <SystemButton onClick={() => setStep("safety")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("baseline")}>
              Next
            </SystemButton>
          </Actions>
        </SystemWindow>
      )}

      {step === "baseline" && (
        <SystemWindow title="Baseline test">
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
          <Actions>
            <SystemButton onClick={() => setStep("status")}>Back</SystemButton>
            <SystemButton primary onClick={() => setStep("equipment")}>
              Next
            </SystemButton>
          </Actions>
        </SystemWindow>
      )}

      {step === "equipment" && (
        <SystemWindow title="Inventory">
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
                  className={`min-h-11 border px-3 py-2 text-left uppercase ${
                    owned ? "border-sys-green bg-sys-green/15 text-sys-green" : "border-white/40 hover:bg-white/10"
                  }`}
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
          <Actions>
            <SystemButton onClick={() => setStep("baseline")}>Back</SystemButton>
            <SystemButton
              primary
              onClick={() => !submit.isPending && submit.mutate()}
            >
              {submit.isPending ? "Awakening…" : "Awaken"}
            </SystemButton>
          </Actions>
        </SystemWindow>
      )}

    </main>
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
  "w-full min-h-11 bg-black/30 border border-white/50 px-3 py-2 text-base normal-case tracking-normal outline-none focus:border-[var(--win-rule-peak)]";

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
          className={`min-h-11 min-w-12 border px-2 text-xs font-semibold uppercase ${
            value === v ? "border-transparent bg-[#5fd0f0] text-[#05213f] [text-shadow:none]" : "border-white/60"
          }`}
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

function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-7 flex justify-center gap-3">{children}</div>;
}

function inRange(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}
