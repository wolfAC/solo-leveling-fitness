"use client";

import { useMutation } from "@tanstack/react-query";
import type { User } from "firebase/auth";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { SystemButton } from "@/components/system/SystemWindow";
import { deleteAccount, exportMyData, setDisplayName, setLowImpact, setShowBuild } from "@/lib/api";
import { signOutHunter } from "@/lib/auth";
import { shownTitle } from "@/lib/cosmetics";
import { countryName, type Hunter } from "@/lib/game";
import { isNative } from "@/lib/native/bridge";
import { haptic } from "@/lib/native/capabilities";
import { setPenaltySound, setPrefs, usePenaltySound, usePrefs } from "@/lib/prefs";
import { useNow } from "@/lib/useNow";

export default function SettingsPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Settings user={user} hunter={hunter!} />}</HunterGate>;
}

const PROVIDER_NAME: Record<string, string> = { "google.com": "Google", "apple.com": "Apple" };
const RENAME_COOLDOWN_MS = 7 * 86_400_000;
const noSubscribe = () => () => {};

/** Row icons: 24 × 24 stroke paths. */
const ICON = {
  name: "M4 20h4l10-10-4-4L4 16v4zM13.5 6.5l4 4",
  appearance: "M12 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM4 21c1-4 4.5-6 8-6s7 2 8 6",
  store: "M4 9h16l-1.5 11h-13zM8 9V7a4 4 0 0 1 8 0v2",
  shield: "M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3z",
  dumbbell: "M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12",
  globe: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0",
  clock: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3 2",
  skull: "M12 3a7 7 0 0 0-7 7c0 2.5 1.3 4 2.5 5v3h9v-3c1.2-1 2.5-2.5 2.5-5a7 7 0 0 0-7-7zM9.5 11h.01M14.5 11h.01",
  bolt: "M13 3 5 13h6l-1 8 8-10h-6z",
  scale: "M12 4v16M5 8h14M7 8l-3 6a3 3 0 0 0 6 0zM17 8l-3 6a3 3 0 0 0 6 0z",
  vibrate: "M8 4h8v16H8zM4 8v8M20 8v8",
  sound: "M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11",
  cube: "M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  spin: "M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z",
  pin: "M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11zM12 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
} as const;

/**
 * Settings (docs/PLAN.md → Phase 12), laid out like a phone's settings: a
 * profile card, then grouped lists with an icon per row and small
 * switches. Device preferences live on the phone (lib/prefs.ts); the rest
 * is on the server.
 */
function Settings({ user, hunter }: { user: User; hunter: Hunter }) {
  const router = useRouter();
  const prefs = usePrefs();
  const sound = usePenaltySound();
  const native = useSyncExternalStore(noSubscribe, isNative, () => false);
  const provider = PROVIDER_NAME[user.providerData[0]?.providerId ?? ""] ?? "your account";
  const title = shownTitle(hunter);
  const signOut = async () => {
    await signOutHunter();
    router.replace("/");
  };

  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-6 px-4 pb-10">
      <header className="pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] uppercase">
        <p className="text-[0.65rem] tracking-[0.25em] text-[var(--sys-line-peak)]">System</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-wide" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.35)" }}>
          Settings
        </h1>
      </header>

      <ProfileCard hunter={hunter} title={title} provider={provider} email={user.email} onEdit={() => router.push("/appearance/")} />

      <Group label="Profile">
        <RenameRow hunter={hunter} />
        <Row icon={ICON.appearance} label="Appearance" sub="Hair, eyes, skin and frame" onClick={() => router.push("/appearance/")} />
        <Row icon={ICON.store} label="Store and wardrobe" sub={title ? `Wearing [${title}]` : "Outfits, auras, emotes, titles"} onClick={() => router.push("/store/")} />
      </Group>

      <Group label="Training">
        <LowImpactRow hunter={hunter} />
        <Row
          icon={ICON.dumbbell}
          label="Home equipment"
          sub={`${hunter.ownedEquipment.length} item${hunter.ownedEquipment.length === 1 ? "" : "s"} owned`}
          onClick={() => router.push("/inventory/")}
        />
        <Row icon={ICON.globe} label="Country board" sub={hunter.country ? countryName(hunter.country) : "Not set"} onClick={() => router.push("/hunter/")} />
      </Group>

      <Group label="Reminders" note={native ? undefined : "Reminders ring in the phone app. Choices made here are kept for it."}>
        <Toggle icon={ICON.bell} label="Daily quest warning" sub="If the quest isn't done before the reset" on={prefs.questReminder} onChange={(v) => setPrefs({ questReminder: v })} />
        {prefs.questReminder && (
          <Choice
            icon={ICON.clock}
            label="Warn me"
            value={prefs.questLeadHours}
            options={[
              [1, "1h"],
              [3, "3h"],
              [6, "6h"],
            ]}
            suffix="before the reset"
            onChange={(v) => setPrefs({ questLeadHours: v })}
          />
        )}
        <Toggle icon={ICON.skull} label="Penalty Zone ending" sub="30 minutes before it runs out" on={prefs.penaltyReminder} onChange={(v) => setPrefs({ penaltyReminder: v })} />
        <Toggle icon={ICON.bolt} label="Emergency quests" sub="When one appears" on={prefs.emergencyReminder} onChange={(v) => setPrefs({ emergencyReminder: v })} />
        <Toggle icon={ICON.scale} label="Monthly status check" sub="Height and weight, the morning it's due" on={prefs.bodyCheckReminder} onChange={(v) => setPrefs({ bodyCheckReminder: v })} />
      </Group>

      <Group label="Sound and feel">
        <Toggle
          icon={ICON.vibrate}
          label="Vibration"
          sub="Rep counts, rewards and warnings"
          on={prefs.haptics}
          onChange={(v) => {
            setPrefs({ haptics: v });
            if (v) haptic("success");
          }}
        />
        <Toggle icon={ICON.sound} label="Penalty Zone sound" sub="The eerie loop while a penalty runs" on={sound} onChange={setPenaltySound} />
      </Group>

      <Group label="3D avatar">
        <Choice
          icon={ICON.cube}
          label="Quality"
          value={prefs.avatarQuality}
          options={[
            ["high", "High"],
            ["saver", "Saver"],
          ]}
          suffix={prefs.avatarQuality === "saver" ? "Lower detail, 20 fps, less battery" : "Sharpest, 30 fps"}
          onChange={(v) => setPrefs({ avatarQuality: v })}
        />
        <Toggle icon={ICON.spin} label="Slow spin" sub="Avatars turn when you aren't dragging them" on={prefs.avatarSpin} onChange={(v) => setPrefs({ avatarSpin: v })} />
      </Group>

      <Group label="Privacy and data">
        <ShowBuild hunter={hunter} />
        <Row icon={ICON.pin} label="Nearby hunters" sub="Find hunters near you (18+, opt-in)" onClick={() => router.push("/nearby/")} />
        <DownloadData />
        <Row icon={ICON.doc} label="Privacy policy" onClick={() => router.push("/privacy/")} />
        <Row icon={ICON.doc} label="Terms of use" onClick={() => router.push("/terms/")} />
      </Group>

      <Group label="Account">
        <Row icon={ICON.logout} label="Sign out" sub={`Signed in with ${provider}`} onClick={signOut} chevron={false} />
        <DeleteAccount onDeleted={signOut} />
      </Group>

      <p className="text-center text-[0.6rem] tracking-[0.2em] uppercase opacity-40">Solo Leveling: Arise</p>
    </main>
  );
}

/* --------------------------------------------------------------- pieces */

function ProfileCard({ hunter, title, provider, email, onEdit }: { hunter: Hunter; title: string | null; provider: string; email: string | null; onEdit: () => void }) {
  return (
    <section
      className="relative overflow-hidden border border-[var(--bar-rim)] px-4 py-4 uppercase"
      style={{
        clipPath: "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)",
        background: "radial-gradient(ellipse at 0% 0%, rgb(94 203 250 / 0.18), transparent 60%), linear-gradient(180deg, #0d2547, #071328)",
      }}
    >
      <div className="flex items-center gap-4">
        <div className="relative grid size-16 shrink-0 place-items-center" aria-label={`Rank ${hunter.rank}`}>
          <span aria-hidden="true" className="absolute inset-[9%] rotate-45 border border-[var(--win-ornament)] bg-[var(--slot-fill)]" style={{ boxShadow: "0 0 14px var(--win-halo)" }} />
          <span className="relative text-2xl font-bold" style={{ textShadow: "0 0 8px var(--sys-line-peak)" }}>
            {hunter.rank}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg leading-tight font-semibold tracking-wide">{hunter.displayName}</p>
          <p className="truncate text-[0.68rem] tracking-wider text-sys-gold">{title ? `[${title}]` : `${hunter.rank}-rank hunter`}</p>
          <p className="mt-1 truncate text-[0.62rem] tracking-wide normal-case opacity-60">
            {provider}
            {email ? ` · ${email}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onEdit}
          aria-label="Edit appearance"
          className="grid size-11 shrink-0 cursor-pointer place-items-center border border-[var(--bar-rim)] bg-black/25 transition-colors hover:border-[var(--sys-line-peak)]"
        >
          <Glyph d={ICON.name} />
        </button>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <Mini label="Level" value={hunter.level} />
        <Mini label="Streak" value={`${hunter.streak}d`} gold={hunter.streak > 0} />
        <Mini label="Gold" value={(hunter.wallet?.gold ?? 0).toLocaleString()} />
      </dl>
    </section>
  );
}

function Mini({ label, value, gold = false }: { label: string; value: ReactNode; gold?: boolean }) {
  return (
    <div className="border border-white/10 bg-black/20 py-1.5">
      <dt className="text-[0.55rem] tracking-[0.2em] opacity-60">{label}</dt>
      <dd className={`font-mono text-sm font-semibold ${gold ? "text-sys-gold" : ""}`}>{value}</dd>
    </div>
  );
}

function Glyph({ d, className = "size-[18px]" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A labelled group: one panel, rows split by hairlines. */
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

/** One settings row. With onClick it's a button with a chevron. */
function Row({
  icon,
  label,
  sub,
  right,
  onClick,
  chevron = true,
  danger = false,
}: {
  icon: string;
  label: string;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  danger?: boolean;
}) {
  const body = (
    <>
      <IconBox d={icon} tone={danger ? "border-penalty/40 bg-penalty/10 text-penalty" : undefined} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[0.82rem] tracking-wide uppercase ${danger ? "text-penalty" : ""}`}>{label}</span>
        {sub && <span className="block truncate text-[0.66rem] opacity-60">{sub}</span>}
      </span>
      {right}
      {onClick && chevron && !right && (
        <svg viewBox="0 0 12 12" className="size-3 shrink-0 opacity-50" aria-hidden="true">
          <path d="M4.5 2 8.5 6l-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      )}
    </>
  );
  const cls = "flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} cursor-pointer transition-colors hover:bg-white/[0.04]`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? "border-sys-green bg-sys-green/35" : "border-white/20 bg-white/5"}`}
      style={on ? { boxShadow: "0 0 8px rgb(80 220 140 / 0.35)" } : undefined}
    >
      <span className={`absolute top-[3px] size-4 rounded-full transition-[left,background-color] duration-200 ${on ? "left-[19px] bg-sys-green" : "left-[3px] bg-white/60"}`} />
    </span>
  );
}

function Toggle({ icon, label, sub, on, onChange, disabled = false }: { icon: string; label: string; sub?: ReactNode; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-white/[0.04] disabled:opacity-50"
    >
      <IconBox d={icon} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.82rem] tracking-wide uppercase">{label}</span>
        {sub && <span className="block truncate text-[0.66rem] opacity-60">{sub}</span>}
      </span>
      <Switch on={on} />
    </button>
  );
}

/** A row with a small segmented choice on the right. */
function Choice<T extends string | number>({
  icon,
  label,
  value,
  options,
  suffix,
  onChange,
}: {
  icon: string;
  label: string;
  value: T;
  options: [T, string][];
  suffix?: string;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 px-3 py-2">
      <IconBox d={icon} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.82rem] tracking-wide uppercase">{label}</span>
        {suffix && <span className="block truncate text-[0.66rem] opacity-60">{suffix}</span>}
      </span>
      <div role="radiogroup" aria-label={label} className="flex shrink-0 border border-white/15 bg-black/30 p-0.5">
        {options.map(([v, text]) => {
          const on = value === v;
          return (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(v)}
              className={`min-h-9 min-w-10 cursor-pointer px-2.5 font-mono text-[0.7rem] uppercase transition-colors ${
                on ? "bg-[var(--sys-line-peak)]/25 text-white shadow-[inset_0_0_0_1px_#9fe6ff]" : "opacity-60 hover:opacity-100"
              }`}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Inline panel under a row (rename, confirmations). */
function Panel({ tone = "blue", children }: { tone?: "blue" | "gold" | "red"; children: ReactNode }) {
  const c = { blue: "bg-[var(--sys-line-peak)]/[0.06]", gold: "bg-sys-gold/[0.06]", red: "bg-penalty/[0.07]" }[tone];
  return <div className={`animate-[sys-fade_200ms_ease-out] px-3 pt-1 pb-3.5 text-[0.8rem] ${c}`}>{children}</div>;
}

/* ------------------------------------------------------------- profile */

function RenameRow({ hunter }: { hunter: Hunter }) {
  const now = useNow(60_000);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(hunter.displayName);
  const rename = useMutation({
    mutationFn: () => setDisplayName({ name }),
    onSuccess: () => setEditing(false),
  });
  const next = (hunter.nameChangedAt ?? 0) + RENAME_COOLDOWN_MS;
  const daysLeft = Math.ceil((next - now) / 86_400_000);
  const locked = daysLeft > 0;

  return (
    <div>
      <Row
        icon={ICON.name}
        label="Hunter name"
        sub={locked ? `${hunter.displayName} · change again in ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : hunter.displayName}
        right={locked ? <LockTag /> : editing ? undefined : <span className="text-[0.65rem] tracking-[0.15em] text-[var(--sys-line-peak)] uppercase">Edit</span>}
        onClick={
          locked || editing
            ? undefined
            : () => {
                setName(hunter.displayName);
                rename.reset();
                setEditing(true);
              }
        }
      />
      {editing && (
        <Panel>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            autoComplete="off"
            spellCheck={false}
            aria-label="Hunter name"
            className="sys-input block min-h-11 w-full px-3 text-base"
          />
          <p className="mt-1.5 text-[0.65rem] opacity-60">2–24 letters, numbers, spaces, dots, dashes or underscores. Once a week.</p>
          {rename.isError && (
            <p role="alert" className="mt-2 text-penalty">
              {rename.error instanceof Error ? rename.error.message : "Could not rename."}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <SystemButton small onClick={() => setEditing(false)}>
              Cancel
            </SystemButton>
            <SystemButton small primary disabled={rename.isPending || name.trim() === hunter.displayName} onClick={() => !rename.isPending && rename.mutate()}>
              {rename.isPending ? "Saving…" : "Save"}
            </SystemButton>
          </div>
        </Panel>
      )}
    </div>
  );
}

function LockTag() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 opacity-50" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

/* ------------------------------------------------------------- training */

const SAFETY = ["Heart condition", "Chest pain when active", "Dizziness or fainting", "A joint or bone injury", "Pregnancy"];

/**
 * Low-impact mode (docs/PLAN.md → §4): walking-only cardio, no jumping.
 * Turning it on is one tap; turning it off asks the hunter to confirm the
 * safety conditions no longer apply. Applies from the next daily quest.
 */
function LowImpactRow({ hunter }: { hunter: Hunter }) {
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const save = useMutation({
    mutationFn: (v: { on: boolean; cleared?: boolean }) => setLowImpact(v),
    onSuccess: () => {
      setConfirming(false);
      setCleared(false);
    },
  });
  const on = save.isPending ? save.variables.on : hunter.program.lowImpact;

  return (
    <div>
      <Toggle
        icon={ICON.shield}
        label="Low-impact mode"
        sub={on ? "Walking only, no jumping" : "Running and jumping allowed"}
        on={on}
        onChange={(next) => (next ? save.mutate({ on: true }) : setConfirming(true))}
        disabled={save.isPending}
      />
      {confirming && (
        <Panel tone="gold">
          <p className="text-[0.7rem] tracking-wider text-sys-gold uppercase">[Before turning it off]</p>
          <p className="mt-1.5 opacity-90">Turn it off only if none of these apply to you, or a doctor has cleared you:</p>
          <ul className="mt-2 grid grid-cols-1 gap-1 opacity-90">
            {SAFETY.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span aria-hidden="true" className="size-1.5 rotate-45 bg-sys-gold" />
                {s}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} className="size-5 shrink-0 accent-[var(--sys-green)]" />
            None of these apply, or a doctor has cleared me.
          </label>
          {save.isError && (
            <p role="alert" className="mt-2 text-penalty">
              {save.error instanceof Error ? save.error.message : "Could not change it."}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <SystemButton small onClick={() => setConfirming(false)}>
              Keep it on
            </SystemButton>
            <SystemButton small primary disabled={!cleared || save.isPending} onClick={() => cleared && save.mutate({ on: false, cleared: true })}>
              Turn off
            </SystemButton>
          </div>
          <p className="mt-2 text-[0.62rem] opacity-55">Changes apply from the next daily quest.</p>
        </Panel>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- privacy */

/**
 * Whether other hunters see your real build (phase 10). Off by default:
 * build comes from BMI, which is health data.
 */
function ShowBuild({ hunter }: { hunter: Hunter }) {
  const toggle = useMutation({ mutationFn: (show: boolean) => setShowBuild({ show }) });
  const on = toggle.isPending ? toggle.variables : (hunter.showBuild ?? false);
  return (
    <Toggle
      icon={ICON.eye}
      label="Show my build"
      sub={on ? "Others see your real build" : "Others see a standard build"}
      on={on}
      onChange={(v) => !toggle.isPending && toggle.mutate(v)}
    />
  );
}

/** Everything stored about you, as a JSON file (privacy policy → "Your rights"). */
function DownloadData() {
  const save = useMutation({
    mutationFn: async () => {
      const data = await exportMyData({});
      const name = `hunter-data-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([JSON.stringify(data, null, 2)], name, { type: "application/json" });
      // Phones (and the app's WebView, which can't download): the share sheet
      // saves or sends the file. Desktops, or if sharing fails: a normal download.
      const touch = isNative() || window.matchMedia?.("(pointer: coarse)").matches;
      if (touch && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Hunter data" });
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  });
  return (
    <div>
      <Row
        icon={ICON.download}
        label="Download my data"
        sub={save.isPending ? "Preparing…" : save.isSuccess ? "Saved" : "Everything stored about you, as JSON"}
        right={save.isSuccess ? <span className="text-[0.7rem] text-sys-green">✓</span> : undefined}
        onClick={() => !save.isPending && save.mutate()}
      />
      {save.isError && (
        <p role="alert" className="px-3 pb-2 text-[0.72rem] text-penalty">
          {save.error instanceof Error ? save.error.message : "Could not prepare your data."}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- account */

function DeleteAccount({ onDeleted }: { onDeleted: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  // Signing out inside the mutation: deleting the hunter document unmounts
  // this screen before the call returns, so an onSuccess here might not run.
  const remove = useMutation({
    mutationFn: async () => {
      await deleteAccount({ confirm: "DELETE" });
      await onDeleted();
    },
  });
  const ready = typed.trim() === "DELETE" && !remove.isPending;

  return (
    <div>
      <Row icon={ICON.trash} label="Delete account" sub="Permanently delete your hunter and data" danger onClick={open ? undefined : () => setOpen(true)} />
      {open && (
        <Panel tone="red">
          <p className="text-[0.7rem] tracking-wider text-penalty uppercase">[Warning: this cannot be undone]</p>
          <p className="mt-1.5 opacity-90">
            Your level, stats, shadows, rewards, workouts, runs, weigh-ins, health answers, leaderboard entries, party
            membership and the messages you sent are deleted straight away. To keep a copy, use Download my data first.
          </p>
          <label className="mt-3 block text-[0.68rem] tracking-wider uppercase">
            Type DELETE to confirm
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="sys-input mt-1.5 block min-h-11 w-full px-3 text-base"
            />
          </label>
          {remove.isError && (
            <p role="alert" className="mt-2 text-penalty">
              {remove.error instanceof Error ? remove.error.message : "Could not delete the account. Try again."}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <SystemButton small onClick={() => setOpen(false)}>
              Cancel
            </SystemButton>
            <SystemButton small primary disabled={!ready} onClick={() => ready && remove.mutate()}>
              {remove.isPending ? "Deleting…" : "Delete forever"}
            </SystemButton>
          </div>
        </Panel>
      )}
    </div>
  );
}
