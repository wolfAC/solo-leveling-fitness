"use client";

import { useMutation } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { AriseSequence } from "@/components/hunter/AriseSequence";
import { BossEmblem, hasBossEmblem } from "@/components/hunter/BossEmblem";
import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Gauge, ScreenHeader } from "@/components/system/parts";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { arise, claimRaid, startRaid, upgradeShadow, type AriseResult, type ChallengeResult } from "@/lib/api";
import { formatDuration } from "@/lib/geo/route";
import {
  availableBosses,
  BOSSES,
  DUNGEONS,
  EXERCISE_NAME,
  GRADES,
  SHADOW_MAX_LEVEL,
  type Hunter,
  type Raid,
  type Shadow,
} from "@/lib/game";
import { useRaids, useShadows } from "@/lib/hunter";
import { useNow } from "@/lib/useNow";

export default function ArmyPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Army uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

const MAX_RAIDS = 3;
const PURPLE = "var(--shadow-purple-hl)";

/**
 * The shadow army (docs/PLAN.md → §7 Shadow army): milestone bosses and
 * Arise, the soldiers as cards with their upgrades, and idle raids on
 * server timers.
 */
function Army({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const shadows = useShadows(uid).data ?? [];
  const raids = useRaids(uid).data ?? [];
  const notices = useNoticeQueue();
  const wallet = hunter.wallet ?? { gold: 0, essence: 0 };

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 pb-8">
      <ScreenHeader
        eyebrow="Shadow monarch"
        title="Shadow army"
        sub={`${shadows.length} soldier${shadows.length === 1 ? "" : "s"} · ${raids.length} on raids`}
        tiles={[
          { label: "Power", value: shadows.reduce((sum, s) => sum + s.power, 0) },
          { label: "Essence", value: wallet.essence, tone: "text-sys-purple" },
          { label: "Gold", value: wallet.gold.toLocaleString(), tone: "text-sys-gold" },
        ]}
      />

      <Bosses hunter={hunter} onNotice={notices.push} />
      <Soldiers shadows={shadows} essence={wallet.essence} />
      <Raids shadows={shadows} raids={raids} hunter={hunter} onNotice={notices.push} />
      {notices.overlay}
    </main>
  );
}

function Bosses({ hunter, onNotice }: { hunter: Hunter; onNotice: (...n: React.ReactNode[]) => void }) {
  const [arising, setArising] = useState<{ bossId: string; result: AriseResult | null } | null>(null);
  const extract = useMutation({
    mutationFn: (bossId: string) => arise({ bossId }),
    onSuccess: (result, bossId) => {
      setArising({ bossId, result });
      onNotice(...hiddenNotices(result.hidden));
    },
    onError: () => setArising(null),
  });
  const defeated = hunter.bosses?.defeated ?? {};
  const open = availableBosses(hunter);

  const onFight = (r: ChallengeResult) =>
    onNotice(
      <SystemWindow title="Notice">
        {r.cleared ? (
          <>
            <p>
              [Boss <Hl tone="green">defeated</Hl>.] [+{r.xpGained} XP, +{r.gold} gold]
            </p>
            <p className="mt-2 text-[0.85em]">[Its shadow lingers. Extract it with Arise.]</p>
          </>
        ) : (
          <p>
            [The boss withstood you: {r.counted}/{r.reps} {r.reason === "time" ? "before time ran out" : "reps"}.] [Try again.]
          </p>
        )}
      </SystemWindow>,
      ...hiddenNotices(r.hidden),
    );

  if (arising) {
    const boss = BOSSES.find((b) => b.id === arising.bossId)!;
    return <AriseSequence bossId={boss.id} bossName={boss.name} result={arising.result} onClose={() => setArising(null)} />;
  }

  return (
    <SystemWindow title="Bosses" icon="none">
      {open.length === 0 ? (
        <Empty>[No boss has appeared. Rank up or keep your streak alive.]</Empty>
      ) : (
        <ul className="-mx-[7%] space-y-3 text-left">
          {open.map((b) => {
            const beaten = b.id in defeated;
            const [name, epithet] = b.name.split(/,\s*/);
            return (
              <li
                key={b.id}
                className="relative overflow-hidden border px-3 py-3"
                style={{
                  borderColor: beaten ? "rgb(213 157 240 / 0.6)" : "rgb(255 93 108 / 0.55)",
                  background: beaten
                    ? "radial-gradient(circle at 15% 40%, rgb(135 100 166 / 0.35), transparent 60%), rgb(10 8 24 / 0.55)"
                    : "radial-gradient(circle at 15% 40%, rgb(255 60 80 / 0.22), transparent 60%), rgb(10 8 24 / 0.55)",
                  boxShadow: beaten ? "0 0 14px rgb(213 157 240 / 0.25)" : "0 0 14px rgb(255 60 80 / 0.18)",
                }}
              >
                <div className="flex items-center gap-3">
                  <div className="grid size-20 shrink-0 place-items-center bg-black/40 [&_img]:size-16 [&_svg]:size-12">
                    {hasBossEmblem(b.id) ? <BossEmblem id={b.id} /> : <ShadowGlyph />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[0.6rem] tracking-[0.25em] uppercase ${beaten ? "text-sys-purple" : "text-penalty"}`}>
                      {beaten ? "Defeated" : "Boss appeared"}
                    </p>
                    <p className="mt-0.5 text-base leading-tight font-semibold tracking-wide uppercase">{name}</p>
                    {epithet && <p className="text-[0.7rem] tracking-wider uppercase opacity-70">{epithet}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Chip>
                        {EXERCISE_NAME[b.exercise as keyof typeof EXERCISE_NAME]} ×{b.reps}
                      </Chip>
                      <Chip>{formatDuration(b.seconds)}</Chip>
                    </div>
                  </div>
                </div>
                <div className="mt-3 [&_button]:w-full">
                  {beaten ? (
                    <div className="space-y-2">
                      <SystemButton
                        primary
                        onClick={() => {
                          if (extract.isPending) return;
                          setArising({ bossId: b.id, result: null });
                          extract.mutate(b.id);
                        }}
                      >
                        Arise
                      </SystemButton>
                      <p className="flex items-center justify-center gap-1.5 text-[0.65rem] tracking-wider uppercase opacity-75">
                        {Array.from({ length: 3 }, (_, i) => (
                          <span
                            key={i}
                            aria-hidden="true"
                            className="size-1.5 rotate-45"
                            style={{ background: i < defeated[b.id].attemptsLeft ? PURPLE : "rgb(255 255 255 / 0.15)" }}
                          />
                        ))}
                        <span className="ml-1">{defeated[b.id].attemptsLeft} attempts left</span>
                      </p>
                    </div>
                  ) : (
                    <ChallengeRunner kind="boss" refId={b.id} title={b.name} label="Challenge" active={hunter.challenge} onResult={onFight} />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </SystemWindow>
  );
}

/** The soldiers as a two-column card grid: portrait, name, grade, level pips, power and the upgrade. */
function Soldiers({ shadows, essence }: { shadows: Shadow[]; essence: number }) {
  const [error, setError] = useState<string | null>(null);
  const upgrade = useMutation({
    mutationFn: (shadowId: string) => upgradeShadow({ shadowId }),
    onSuccess: () => setError(null),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not upgrade."),
  });

  return (
    <SystemWindow title="Soldiers" icon="none">
      {shadows.length === 0 ? (
        <Empty>[No shadows yet. Defeat a boss and extract it.]</Empty>
      ) : (
        <ul className="-mx-[7%] grid grid-cols-2 gap-2.5 text-left">
          {shadows.map((s) => {
            const cost = s.level;
            const maxed = s.level >= SHADOW_MAX_LEVEL;
            const canUpgrade = !s.raidId && !maxed && essence >= cost;
            return (
              <li
                key={s.id}
                className={`flex flex-col border border-[rgb(213_157_240/0.4)] bg-[rgb(10_8_24/0.5)] p-2.5 ${s.raidId ? "opacity-60" : ""}`}
                style={{ boxShadow: "inset 0 -30px 40px -20px rgb(135 100 166 / 0.35)" }}
              >
                <div className="relative grid h-24 place-items-center [&_img]:size-20 [&_svg]:size-14">
                  <span aria-hidden="true" className="absolute bottom-1 h-3 w-20 rounded-[50%] bg-[rgb(135_100_166/0.45)] blur-sm" />
                  <span className="relative">
                    <SoldierIcon shadow={s} />
                  </span>
                  <span className="absolute top-0 left-0 border border-[rgb(213_157_240/0.5)] px-1.5 py-0.5 text-[0.55rem] tracking-[0.15em] text-sys-purple uppercase">
                    {GRADES[s.grade].label}
                  </span>
                  {s.raidId && (
                    <span className="absolute top-0 right-0 bg-[var(--gate-blue)]/20 px-1.5 py-0.5 text-[0.55rem] tracking-[0.15em] text-[var(--gate-blue)] uppercase">
                      On raid
                    </span>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 min-h-[2.5em] text-[0.78rem] leading-tight font-semibold tracking-wide uppercase">{s.name}</p>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[0.7rem]">
                  <span className="opacity-80">Lv {s.level}</span>
                  <span>
                    <span className="opacity-60">PW </span>
                    <span className="font-semibold">{s.power}</span>
                  </span>
                </div>
                <div className="mt-1 flex gap-[2px]" role="img" aria-label={`Level ${s.level} of ${SHADOW_MAX_LEVEL}`}>
                  {Array.from({ length: SHADOW_MAX_LEVEL }, (_, i) => (
                    <span
                      key={i}
                      className="h-1 flex-1"
                      style={i < s.level ? { background: PURPLE, boxShadow: `0 0 4px ${PURPLE}` } : { background: "rgb(255 255 255 / 0.1)" }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!canUpgrade || upgrade.isPending}
                  onClick={() => upgrade.mutate(s.id)}
                  aria-label={maxed ? `${s.name} is at max level` : `Upgrade ${s.name} for ${cost} essence`}
                  className="mt-2.5 flex min-h-11 cursor-pointer items-center justify-center gap-1.5 border border-[rgb(213_157_240/0.55)] bg-[rgb(135_100_166/0.18)] text-[0.68rem] tracking-[0.15em] uppercase transition-colors hover:bg-[rgb(135_100_166/0.35)] disabled:cursor-default disabled:border-white/10 disabled:bg-transparent disabled:opacity-50"
                >
                  {maxed ? (
                    "Max level"
                  ) : s.raidId ? (
                    "Away"
                  ) : (
                    <>
                      Upgrade
                      <span className="flex items-center gap-1 font-mono text-sys-purple">
                        <EssenceIcon />
                        {cost}
                      </span>
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

/** Gate colour by rank letter, from the dull E gate up to the red S gate. */
const GATE_COLOR: Record<string, string> = {
  E: "#9fb3c8",
  D: "#5ecb8a",
  C: "#3cbdf4",
  B: "#8a86ff",
  A: "#d59df0",
  S: "#ff5d6c",
};
const gateLetter = (label: string) => label.split("-")[0];

function Raids({
  shadows,
  raids,
  hunter,
  onNotice,
}: {
  shadows: Shadow[];
  raids: Raid[];
  hunter: Hunter;
  onNotice: (...n: React.ReactNode[]) => void;
}) {
  const now = useNow(1000);
  const [dungeonId, setDungeonId] = useState(DUNGEONS[0].id);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const idle = shadows.filter((s) => !s.raidId);
  const chosen = picked.filter((id) => idle.some((s) => s.id === id));
  const power = idle.filter((s) => chosen.includes(s.id)).reduce((sum, s) => sum + s.power, 0);
  const dungeon = DUNGEONS.find((d) => d.id === dungeonId)!;
  const color = GATE_COLOR[gateLetter(dungeon.label)];
  const slotsFull = (hunter.activeRaids ?? 0) >= MAX_RAIDS;
  const ready = chosen.length > 0 && power >= dungeon.minPower;
  const blocker =
    chosen.length === 0
      ? "Pick shadows for the squad"
      : power < dungeon.minPower
        ? `Needs ${dungeon.minPower - power} more power`
        : slotsFull
          ? `All ${MAX_RAIDS} raid slots are busy`
          : null;

  const start = useMutation({
    mutationFn: () => startRaid({ dungeonId, shadowIds: chosen }),
    onSuccess: () => {
      setPicked([]);
      setError(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Could not start the raid."),
  });
  const claim = useMutation({
    mutationFn: (raidId: string) => claimRaid({ raidId }),
    onSuccess: (r) =>
      onNotice(
        <SystemWindow title="Notice">
          <p>[Raid complete.]</p>
          <p className="mt-2">
            [<Hl tone="gold">+{r.gold} gold</Hl>
            {r.essence > 0 && <>, +{r.essence} essence</>}]
          </p>
        </SystemWindow>,
      ),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not claim the raid."),
  });

  return (
    <SystemWindow title="Raids" icon="none">
      <div className="-mx-[7%] space-y-5 text-left">
        {/* Raid slots: three, filled by active raids. */}
        <section>
          <Label>
            Raid slots · {raids.length} / {MAX_RAIDS}
          </Label>
          <ul className="space-y-2">
            {raids.map((r) => {
              const left = r.endsAt - now;
              const done = left <= 0;
              const gate = DUNGEONS.find((d) => d.id === r.dungeonId);
              const c = GATE_COLOR[gateLetter(gate?.label ?? "E")];
              const squad = shadows.filter((s) => r.shadowIds.includes(s.id));
              return (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border px-3 py-2.5"
                  style={{
                    borderColor: done ? "var(--sys-green)" : `color-mix(in srgb, ${c} 55%, transparent)`,
                    background: done ? "rgb(80 220 140 / 0.1)" : `linear-gradient(90deg, color-mix(in srgb, ${c} 16%, transparent), rgb(5 10 20 / 0.5) 60%)`,
                  }}
                >
                  <Portal color={done ? "var(--sys-green)" : c} letter={gateLetter(gate?.label ?? "?")} size="size-12" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-[0.78rem] tracking-wider uppercase">{gate?.label}</p>
                      <p className={`shrink-0 font-mono text-[0.75rem] ${done ? "text-sys-green" : ""}`}>{done ? "Returned" : formatDuration(left / 1000)}</p>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      {squad.map((s) => (
                        <span key={s.id} className="grid size-6 place-items-center bg-black/40 [&_img]:size-5 [&_svg]:size-4" title={s.name}>
                          <SoldierIcon shadow={s} />
                        </span>
                      ))}
                      <span className="ml-1 font-mono text-[0.65rem] opacity-70">PW {r.power}</span>
                    </div>
                    {!done && (
                      <Gauge className="mt-1.5" color={c} value={(now - r.startedAt) / (r.endsAt - r.startedAt)} label={`${gate?.label} raid progress`} />
                    )}
                  </div>
                  {done && (
                    <SystemButton small primary onClick={() => !claim.isPending && claim.mutate(r.id)}>
                      Claim
                    </SystemButton>
                  )}
                </li>
              );
            })}
            {raids.length < MAX_RAIDS && (
              <li className="flex min-h-10 items-center justify-center gap-2 border border-dashed border-white/15 text-[0.62rem] tracking-[0.2em] uppercase opacity-55">
                {Array.from({ length: MAX_RAIDS }, (_, i) => (
                  <span key={i} aria-hidden="true" className={`size-1.5 rotate-45 ${i < raids.length ? "bg-[var(--sys-line-peak)]" : "border border-white/50"}`} />
                ))}
                <span className="ml-1">
                  {raids.length === 0 ? "No raids out · " : ""}
                  {MAX_RAIDS - raids.length} slot{MAX_RAIDS - raids.length === 1 ? "" : "s"} free
                </span>
              </li>
            )}
          </ul>
        </section>

        {idle.length === 0 ? (
          <Empty>[Every shadow is away. Wait for them to return.]</Empty>
        ) : (
          <div className="border border-[var(--bar-rim)]/60 bg-[rgb(5_10_20/0.45)] p-3">
            <Label>Dispatch</Label>

            {/* The chosen gate as a big portal, with its rewards. */}
            <div className="flex items-center gap-4">
              <Portal color={color} letter={gateLetter(dungeon.label)} size="size-28" big />
              <div className="min-w-0 flex-1 text-[0.72rem] uppercase">
                <p className="mb-1.5 text-sm font-semibold tracking-wider" style={{ color }}>
                  {dungeon.label}
                </p>
                <dl className="space-y-1.5">
                <GateFact label="Time" value={`${dungeon.hours} h`} />
                <GateFact label="Gold" value={`${dungeon.gold[0]}–${dungeon.gold[1]}`} tone="text-sys-gold" />
                <GateFact label="Essence" value={`${dungeon.essence[0]}–${dungeon.essence[1]}`} tone="text-sys-purple" />
                <GateFact label="Needs" value={`${dungeon.minPower} PW`} tone={power >= dungeon.minPower && chosen.length > 0 ? "text-sys-green" : undefined} />
                </dl>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-6 gap-1" role="radiogroup" aria-label="Gate">
              {DUNGEONS.map((d) => {
                const L = gateLetter(d.label);
                const c = GATE_COLOR[L];
                const selected = d.id === dungeonId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`${d.label}, ${d.hours} hours, needs ${d.minPower} power`}
                    onClick={() => setDungeonId(d.id)}
                    className="flex min-h-11 cursor-pointer flex-col items-center justify-center border text-sm font-bold transition-colors"
                    style={{
                      color: c,
                      borderColor: selected ? c : "rgb(255 255 255 / 0.12)",
                      background: selected ? `color-mix(in srgb, ${c} 20%, transparent)` : "rgb(255 255 255 / 0.03)",
                      boxShadow: selected ? `0 0 10px color-mix(in srgb, ${c} 55%, transparent)` : undefined,
                    }}
                  >
                    {L}
                    <span className="font-mono text-[0.5rem] font-normal text-white/60">{d.hours}h</span>
                  </button>
                );
              })}
            </div>

            <p className="mt-4 mb-2 text-[0.62rem] tracking-[0.2em] uppercase opacity-70">Squad · tap to add</p>
            <div className="grid grid-cols-4 gap-2">
              {idle.map((s) => {
                const on = chosen.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${s.name}, ${s.power} power`}
                    onClick={() => setPicked(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])}
                    className="relative flex cursor-pointer flex-col items-center gap-1 border px-1 pt-2 pb-1.5 transition-colors"
                    style={{
                      borderColor: on ? PURPLE : "rgb(255 255 255 / 0.12)",
                      background: on ? "rgb(135 100 166 / 0.3)" : "rgb(255 255 255 / 0.03)",
                      boxShadow: on ? "0 0 10px rgb(213 157 240 / 0.4)" : undefined,
                    }}
                  >
                    <span className={`grid size-10 place-items-center transition-[filter] [&_img]:size-10 [&_svg]:size-8 ${on ? "" : "grayscale-[60%]"}`}>
                      <SoldierIcon shadow={s} />
                    </span>
                    <span className="w-full truncate text-center text-[0.55rem] tracking-wide uppercase">{s.name}</span>
                    <span className="font-mono text-[0.6rem] opacity-80">{s.power}</span>
                    {on && (
                      <span aria-hidden="true" className="absolute top-0.5 right-0.5 grid size-4 place-items-center bg-sys-purple text-[0.55rem] text-black">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex justify-between text-[0.68rem] tracking-wider uppercase">
                <span className="opacity-75">Squad power</span>
                <span className={`font-mono ${ready ? "text-sys-green" : ""}`}>
                  {power} / {dungeon.minPower}
                </span>
              </div>
              <Gauge
                value={dungeon.minPower === 0 ? (chosen.length > 0 ? 1 : 0) : power / dungeon.minPower}
                color={ready ? "var(--sys-green)" : color}
                label="Squad power toward the gate's requirement"
              />
            </div>
            <div className="mt-3 [&_button]:w-full">
              <SystemButton primary disabled={!!blocker || start.isPending} onClick={() => !blocker && !start.isPending && start.mutate()}>
                {start.isPending ? "Opening the gate…" : "Enter the gate"}
              </SystemButton>
            </div>
            {blocker && <p className="mt-2 text-center text-[0.65rem] tracking-wider uppercase opacity-70">{blocker}</p>}
          </div>
        )}
        {error && (
          <p role="alert" className="text-[0.8em] text-penalty normal-case">
            {error}
          </p>
        )}
      </div>
    </SystemWindow>
  );
}

function GateFact({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between gap-2 border-b border-white/[0.07] pb-1">
      <dt className="tracking-wider opacity-60">{label}</dt>
      <dd className={`font-mono ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}

/** A dungeon gate: counter-rotating swirl rings around the rank letter, in the gate's colour. */
function Portal({ color, letter, size, big = false }: { color: string; letter: string; size: string; big?: boolean }) {
  return (
    <div className={`relative grid shrink-0 place-items-center ${size}`} aria-hidden="true">
      <span className="absolute inset-0 rounded-full blur-md" style={{ background: `radial-gradient(circle, color-mix(in srgb, ${color} 55%, transparent), transparent 70%)` }} />
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" fill="none" stroke={color} strokeLinecap="round">
        <g className="origin-center animate-[icon-spin_9s_linear_infinite]" style={{ transformBox: "fill-box" }}>
          <circle cx="50" cy="50" r="44" strokeWidth="2" strokeDasharray="40 18 8 18" opacity="0.9" />
        </g>
        <g className="origin-center animate-[icon-spin_6s_linear_infinite_reverse]" style={{ transformBox: "fill-box" }}>
          <circle cx="50" cy="50" r="34" strokeWidth="1.5" strokeDasharray="22 12" opacity="0.7" />
        </g>
        <g className="origin-center animate-[icon-spin_4s_linear_infinite]" style={{ transformBox: "fill-box" }}>
          <path d="M50 26c12 4 16 18 8 26s-22 4-20-6 14-8 14-2" strokeWidth="2" opacity="0.85" />
        </g>
        <circle cx="50" cy="50" r="24" fill="rgb(3 6 14 / 0.75)" stroke="none" />
      </svg>
      <span className={`relative font-bold ${big ? "text-3xl" : "text-sm"}`} style={{ color, textShadow: `0 0 10px ${color}` }}>
        {letter}
      </span>
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-[0.65rem] tracking-[0.22em] text-[var(--sys-line-peak)] uppercase">{children}</p>;
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="border border-white/20 bg-black/30 px-2 py-0.5 font-mono text-[0.65rem] tracking-wide uppercase">{children}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-[0.85em] opacity-80">{children}</p>;
}

/** Essence: a small purple flame-drop. */
function EssenceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden="true">
      <path d="M12 2c3 4.5 6 7.5 6 12a6 6 0 0 1-12 0c0-2.5 1.2-4.3 2.5-5.6.2 1.8 1 3 2 3.6C10 9 10.8 5.5 12 2Z" />
    </svg>
  );
}

/** A shadow extracted from a boss wears that boss's emblem; others the hooded glyph. */
function SoldierIcon({ shadow }: { shadow: Shadow }) {
  return hasBossEmblem(shadow.source) ? <BossEmblem id={shadow.source} /> : <ShadowGlyph />;
}

/** Shadow soldier glyph: a hooded silhouette with glowing eyes. */
function ShadowGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path d="M12 3c-3.5 0-5.5 3-5.5 6.5 0 2 .7 3.6 1.5 4.6L6 21h12l-2-6.9c.8-1 1.5-2.6 1.5-4.6C17.5 6 15.5 3 12 3z" fill="#0a0a14" stroke="var(--shadow-purple-hl)" strokeWidth="1.2" />
      <path className="icon-blink" d="M9.6 10.2h1.6M12.8 10.2h1.6" stroke="var(--sys-glow)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
