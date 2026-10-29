"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { AriseSequence } from "@/components/hunter/AriseSequence";
import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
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
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>
      <p className="mx-auto text-xs tracking-widest uppercase opacity-85">
        Gold <span className="text-sys-gold">{wallet.gold}</span> · Essence <span className="text-sys-purple">{wallet.essence}</span>
      </p>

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
        <ul className="space-y-5 text-left">
          {open.map((b) => (
            <li key={b.id}>
              <p className="text-sys-green">[{b.name}]</p>
              <p className="mt-1 text-[0.8em] opacity-85">
                {EXERCISE_NAME[b.exercise as keyof typeof EXERCISE_NAME]} ×{b.reps} within {formatDuration(b.seconds)}
              </p>
              <div className="mt-3">
                {b.id in defeated ? (
                  <SystemButton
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
              </div>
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
    <SystemWindow title="Shadow army" icon="none">
      {shadows.length === 0 ? (
        <p className="text-[0.85em] opacity-80">[No shadows yet. Defeat a boss and extract it.]</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 text-left">
          {shadows.map((s) => {
            const cost = s.level;
            const canUpgrade = !s.raidId && s.level < SHADOW_MAX_LEVEL && essence >= cost;
            return (
              <li key={s.id} className="border border-[var(--win-ornament-dim)] bg-black/30 p-3">
                <p className="truncate text-sys-purple">{s.name}</p>
                <p className="text-[0.7em] opacity-80">
                  {GRADES[s.grade].label} · Lv {s.level}
                </p>
                <p className="mt-1 font-mono text-lg">{s.power}</p>
                <p className="text-[0.65em] tracking-wider uppercase opacity-70">{s.raidId ? "On a raid" : "Power"}</p>
                {s.level < SHADOW_MAX_LEVEL && (
                  <button
                    type="button"
                    disabled={!canUpgrade || upgrade.isPending}
                    onClick={() => upgrade.mutate(s.id)}
                    className="mt-2 min-h-11 w-full border border-white/60 text-[0.7em] tracking-wider uppercase disabled:opacity-40"
                  >
                    Upgrade · {cost} essence
                  </button>
                )}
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
        <ul className="mb-4 space-y-3 text-left text-[0.85em]">
          {raids.map((r) => {
            const left = r.endsAt - now;
            return (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span>
                  {DUNGEONS.find((d) => d.id === r.dungeonId)?.label}
                  <span className="block text-[0.8em] opacity-75">{left > 0 ? `Returns in ${formatDuration(left / 1000)}` : "Returned"}</span>
                </span>
                <SystemButton primary={left <= 0} onClick={() => left <= 0 && !claim.isPending && claim.mutate(r.id)}>
                  {left > 0 ? "In progress" : "Claim"}
                </SystemButton>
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
            <div className="flex flex-wrap gap-2">
              {DUNGEONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={d.id === dungeonId}
                  onClick={() => setDungeonId(d.id)}
                  className={`min-h-11 border px-3 text-[0.7em] uppercase ${d.id === dungeonId ? "border-sys-glow bg-sys-glow/25" : "border-white/40"}`}
                >
                  {d.label} · {d.hours}h
                </button>
              ))}
            </div>
            <p className="mt-2 text-[0.75em] opacity-80">
              Needs {dungeon.minPower} power · Pays {dungeon.gold[0]}–{dungeon.gold[1]} gold
            </p>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-[0.8em] text-sys-green">Shadows</legend>
            <div className="flex flex-wrap gap-2">
              {idle.map((s) => {
                const on = chosen.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPicked(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])}
                    className={`min-h-11 border px-3 text-[0.7em] uppercase ${on ? "border-sys-purple bg-shadow/40" : "border-white/40"}`}
                  >
                    {s.name} · {s.power}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="flex items-center justify-between">
            <span className={`text-[0.85em] ${power >= dungeon.minPower ? "text-sys-green" : "opacity-80"}`}>Power {power}</span>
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
