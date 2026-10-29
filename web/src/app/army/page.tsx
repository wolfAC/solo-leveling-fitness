"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { AriseSequence } from "@/components/hunter/AriseSequence";
import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Bar, ScreenHeader } from "@/components/system/parts";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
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

/**
 * The shadow army (docs/PLAN.md → §7 Shadow army): milestone bosses and
 * Arise, the shadows with their upgrades, and idle raids on server timers.
 */
function Army({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const shadows = useShadows(uid).data ?? [];
  const raids = useRaids(uid).data ?? [];
  const notices = useNoticeQueue();
  const wallet = hunter.wallet ?? { gold: 0, essence: 0 };

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6" data-era="monarch">
      <ScreenHeader
        eyebrow="Shadow monarch"
        title="Shadow army"
        sub={`${shadows.length} shadow${shadows.length === 1 ? "" : "s"} · ${raids.length} on raids`}
        tiles={[
          { label: "Gold", value: wallet.gold.toLocaleString(), tone: "text-sys-gold" },
          { label: "Essence", value: wallet.essence, tone: "text-sys-purple" },
          { label: "Power", value: shadows.reduce((sum, s) => sum + s.power, 0) },
        ]}
      />

      <Bosses hunter={hunter} onNotice={notices.push} />
      <Shadows shadows={shadows} essence={wallet.essence} />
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
    return <AriseSequence bossName={boss.name} result={arising.result} onClose={() => setArising(null)} />;
  }

  return (
    <SystemWindow title="Bosses" icon="none">
      {open.length === 0 ? (
        <p className="text-[0.85em] opacity-80">[No boss has appeared. Rank up or keep your streak alive.]</p>
      ) : (
        <ul className="space-y-2">
          {open.map((b) => (
            <li key={b.id}>
              <Bar
                icon={<ShadowGlyph />}
                label={<span className="text-penalty">{b.name}</span>}
                sub={`${EXERCISE_NAME[b.exercise as keyof typeof EXERCISE_NAME]} ×${b.reps} within ${formatDuration(b.seconds)}`}
              >
                {b.id in defeated ? (
                  <SystemButton
                    small
                    primary
                    onClick={() => {
                      if (extract.isPending) return;
                      setArising({ bossId: b.id, result: null });
                      extract.mutate(b.id);
                    }}
                  >
                    Arise ({defeated[b.id].attemptsLeft} left)
                  </SystemButton>
                ) : (
                  <ChallengeRunner kind="boss" refId={b.id} title={b.name} label="Challenge" active={hunter.challenge} onResult={onFight} />
                )}
              </Bar>
            </li>
          ))}
        </ul>
      )}
    </SystemWindow>
  );
}

function Shadows({ shadows, essence }: { shadows: Shadow[]; essence: number }) {
  const [error, setError] = useState<string | null>(null);
  const upgrade = useMutation({
    mutationFn: (shadowId: string) => upgradeShadow({ shadowId }),
    onSuccess: () => setError(null),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not upgrade."),
  });

  return (
    <SystemWindow title="Soldiers" icon="none">
      {shadows.length === 0 ? (
        <p className="text-[0.85em] opacity-80">[No shadows yet. Defeat a boss and extract it.]</p>
      ) : (
        <ul className="space-y-2">
          {shadows.map((s) => {
            const cost = s.level;
            const canUpgrade = !s.raidId && s.level < SHADOW_MAX_LEVEL && essence >= cost;
            return (
              <li key={s.id}>
                <Bar
                  icon={<ShadowGlyph />}
                  label={
                    <>
                      [{s.name} Lv.{s.level}]
                    </>
                  }
                  sub={`Rank: ${GRADES[s.grade].label}${s.raidId ? " · on a raid" : ""}`}
                  value={s.power}
                  state={s.raidId ? "locked" : "normal"}
                >
                  {s.level < SHADOW_MAX_LEVEL && !s.raidId && (
                    <SystemButton small disabled={!canUpgrade || upgrade.isPending} onClick={() => upgrade.mutate(s.id)}>
                      Upgrade · {cost} essence
                    </SystemButton>
                  )}
                </Bar>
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
      {raids.length > 0 && (
        <ul className="mb-4 space-y-2">
          {raids.map((r) => {
            const left = r.endsAt - now;
            return (
              <li key={r.id}>
                <Bar
                  icon={<GateGlyph />}
                  label={DUNGEONS.find((d) => d.id === r.dungeonId)?.label}
                  sub={left > 0 ? `Returns in ${formatDuration(left / 1000)}` : "Returned"}
                  value={
                    <SystemButton small primary={left <= 0} disabled={left > 0} onClick={() => !claim.isPending && claim.mutate(r.id)}>
                      {left > 0 ? "Raiding" : "Claim"}
                    </SystemButton>
                  }
                  state={left > 0 ? "normal" : "selected"}
                />
              </li>
            );
          })}
        </ul>
      )}
      {raids.length > 0 && <Rule className="my-4" />}

      {idle.length === 0 ? (
        <p className="text-[0.85em] opacity-80">[No idle shadows to send.]</p>
      ) : (
        <div className="space-y-4 text-left">
          <fieldset>
            <legend className="mb-2 text-[0.8em] text-sys-green">Gate</legend>
            {/* Gates as a 3 × 2 grid of tiles: rank letter, hours and gold. */}
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Gate">
              {DUNGEONS.map((d) => {
                const selected = d.id === dungeonId;
                const reachable = power >= d.minPower;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`${d.label}, ${d.hours} hours, needs ${d.minPower} power, ${d.gold[0]} to ${d.gold[1]} gold`}
                    onClick={() => setDungeonId(d.id)}
                    className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-0.5 border px-1 py-2 text-center transition-colors ${
                      selected
                        ? "border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_10px_rgb(95_208_240/0.45)]"
                        : reachable
                          ? "border-[var(--bar-rim)] bg-[var(--bar-fill)] hover:bg-white/5"
                          : "border-white/10 bg-white/[0.03] text-white/45"
                    }`}
                  >
                    <GateGlyph />
                    <span className="text-lg font-semibold leading-none">{d.label.split("-")[0]}</span>
                    <span className="text-[0.62rem] tracking-wider opacity-80">{d.hours} h · {d.minPower}+ pw</span>
                    <span className="font-mono text-[0.65rem] text-sys-gold">
                      {d.gold[0]}–{d.gold[1]} G
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[0.8em] text-sys-green">Shadows</legend>
            <div className="space-y-1.5">
              {idle.map((s) => {
                const on = chosen.includes(s.id);
                return (
                  <Bar
                    key={s.id}
                    icon={<ShadowGlyph />}
                    label={s.name}
                    value={s.power}
                    state={on ? "selected" : "normal"}
                    onClick={() => setPicked(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])}
                  />
                );
              })}
            </div>
          </fieldset>
          <div className="flex items-center justify-between">
            <span className={`text-[0.85em] ${power >= dungeon.minPower ? "text-sys-green" : "opacity-80"}`}>
              Power {power} / {dungeon.minPower}
            </span>
            <SystemButton
              primary
              onClick={() =>
                chosen.length > 0 && power >= dungeon.minPower && (hunter.activeRaids ?? 0) < 3 && !start.isPending && start.mutate()
              }
            >
              Send
            </SystemButton>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}

/** Shadow soldier glyph: a hooded silhouette with glowing eyes. */
function ShadowGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path d="M12 3c-3.5 0-5.5 3-5.5 6.5 0 2 .7 3.6 1.5 4.6L6 21h12l-2-6.9c.8-1 1.5-2.6 1.5-4.6C17.5 6 15.5 3 12 3z" fill="#0a0a14" stroke="var(--shadow-purple-hl)" strokeWidth="1.2" />
      <path d="M9.6 10.2h1.6M12.8 10.2h1.6" stroke="var(--sys-glow)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** Dungeon gate glyph: a swirling portal (SL47/012). */
function GateGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="var(--gate-blue)" strokeWidth={1.4} strokeLinecap="round" aria-hidden>
      <ellipse cx="12" cy="12" rx="7" ry="9" />
      <path d="M12 6c2.5 1.5 3 5 1 7s-5 .5-4-2 3.5-1.5 3 0" />
    </svg>
  );
}
