"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { CardioSession } from "@/components/hunter/CardioSession";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { ScreenHeader } from "@/components/system/parts";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { leaveParty, setPartyGoal, submitPartyRun, type PartyRunResult, type TrackInput } from "@/lib/api";
import { EXERCISE_NAME, type ChallengeExercise, type Hunter, type Party } from "@/lib/game";
import { formatDuration } from "@/lib/geo/route";
import { useParty, useQuest } from "@/lib/hunter";
import { isNative } from "@/lib/native/bridge";
import { useNow } from "@/lib/useNow";

export default function PartyPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <PartyView uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

/**
 * The party page (docs/PLAN.md → §4e): members, the 48-hour shared goal, and
 * party runs. A party run is a normal GPS run; the server checks it against
 * the other members' runs that day and pays +50% XP to pairs who ran together.
 */
function PartyView({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const party = useParty(hunter.partyId);
  const notices = useNoticeQueue();
  const leave = useMutation({ mutationFn: () => leaveParty({}) });

  if (!hunter.partyId || party.data === null) {
    return (
      <Page>
        <SystemWindow title="Notice">
          <p>[You are not in a party.]</p>
          <p className="mt-2 text-[0.85em]">[Invite a hunter from the Nearby list to form one. Parties hold up to 4.]</p>
          <div className="mt-5 flex justify-center">
            <Link href="/nearby/" className="sys-button relative inline-grid min-h-11 place-items-center px-5 text-xs tracking-wider uppercase">
              Nearby hunters
            </Link>
          </div>
        </SystemWindow>
      </Page>
    );
  }
  if (!party.data) return <Page>{<p className="text-center text-sm opacity-70">Loading the party…</p>}</Page>;
  const p = party.data;

  return (
    <Page>
      <SystemWindow title="Members" icon="none">
        <ul className="space-y-2 text-left">
          {p.members.map((m) => (
            <li key={m} className="flex justify-between gap-3">
              <span>
                {p.names[m]}
                {m === uid && <span className="opacity-70"> (you)</span>}
              </span>
              <span className="text-[0.8em] opacity-85">
                {p.leader === m && <Hl tone="gold">Leader · </Hl>}Rank {p.ranks[m] ?? "?"}
              </span>
            </li>
          ))}
        </ul>
        {p.invites.length > 0 && <p className="mt-3 text-[0.75em] opacity-75">[{p.invites.length} invite(s) waiting for an answer]</p>}
      </SystemWindow>

      <Goal party={p} isLeader={p.leader === uid} />
      <PartyRun uid={uid} hunter={hunter} onResult={(r) => notices.push(<PartyRunNotice result={r} />, ...hiddenNotices(r.partyHidden), ...hiddenNotices(r.hidden))} />

      <div className="flex justify-center">
        <SystemButton onClick={() => !leave.isPending && leave.mutate()}>Leave party</SystemButton>
      </div>
      {notices.overlay}
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <ScreenHeader eyebrow="Co-op" title="Party" sub="Up to 4 hunters · party runs earn +50% XP" />
      {children}
    </main>
  );
}

function Goal({ party, isLeader }: { party: Party; isLeader: boolean }) {
  const now = useNow(60_000);
  const [exercise, setExercise] = useState<ChallengeExercise>("pushups");
  const [target, setTarget] = useState("500");
  const set = useMutation({ mutationFn: () => setPartyGoal({ exercise, target: Number(target) }) });
  const goal = party.goal;
  const active = goal && !goal.done && goal.expiresAt > now;

  return (
    <SystemWindow title="Party goal" icon="none">
      {goal && (active || goal.done) ? (
        <>
          <p>
            [{EXERCISE_NAME[goal.exercise]} together: {goal.total} / {goal.target}]
          </p>
          <div className="mt-3 h-2 bg-white/10" role="progressbar" aria-valuenow={goal.total} aria-valuemin={0} aria-valuemax={goal.target} aria-label="Party goal">
            <div className="h-full bg-[var(--win-rule-peak)]" style={{ width: `${Math.min(100, (goal.total / goal.target) * 100)}%` }} />
          </div>
          <ul className="mt-3 text-left text-[0.8em]">
            {party.members.map((m) => (
              <li key={m} className="flex justify-between">
                <span>{party.names[m]}</span>
                <span className="font-mono">{goal.progress[m] ?? 0}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.8em]">
            {goal.done ? (
              <Hl tone="green">[Goal cleared. Every member received a Random Box.]</Hl>
            ) : (
              `[${formatDuration((goal.expiresAt - now) / 1000)} left. Reps logged in daily quests count.]`
            )}
          </p>
        </>
      ) : isLeader ? (
        <div className="space-y-3">
          <p className="text-[0.85em]">[Set a shared target for the next 48 hours. Clearing it gives every member a Random Box.]</p>
          <div className="flex flex-wrap items-end justify-center gap-2">
            {(["pushups", "squats", "situps"] as const).map((e) => (
              <button
                key={e}
                type="button"
                aria-pressed={exercise === e}
                onClick={() => setExercise(e)}
                className="sys-tab min-h-11 px-3 text-[0.7em] uppercase"
              >
                {EXERCISE_NAME[e]}
              </button>
            ))}
            <label className="text-[0.7em] tracking-wider uppercase">
              Target
              <input
                inputMode="numeric"
                value={target}
                onChange={(e) => setTarget(e.target.value.replace(/[^0-9]/g, ""))}
                className="sys-input mt-1 block min-h-11 w-24 px-2 text-base"
              />
            </label>
          </div>
          <div className="flex justify-center">
            <SystemButton primary onClick={() => !set.isPending && set.mutate()}>
              Set goal
            </SystemButton>
          </div>
          {set.isError && (
            <p role="alert" className="text-[0.8em] text-penalty normal-case">
              {set.error instanceof Error ? set.error.message : "Could not set the goal."}
            </p>
          )}
        </div>
      ) : (
        <p className="text-[0.85em] opacity-80">[No goal yet. The leader can set one.]</p>
      )}
    </SystemWindow>
  );
}

function PartyRun({ uid, hunter, onResult }: { uid: string; hunter: Hunter; onResult: (r: PartyRunResult) => void }) {
  const quest = useQuest(uid, hunter.currentQuestDate);
  const [running, setRunning] = useState(false);
  const cardio = quest.data?.tasks.find((t) => t.id === "cardio");
  const open = quest.data && (quest.data.status === "active" || quest.data.status === "completed") && cardio;

  if (running && open) {
    return (
      <CardioSession
        title="Party run"
        goal={`${cardio.label} with your party`}
        onClose={() => setRunning(false)}
        onFinish={async (track: TrackInput) => {
          const r = await submitPartyRun({ date: quest.data!.date, taskId: "cardio", ...track });
          setRunning(false);
          onResult(r);
        }}
      />
    );
  }

  return (
    <SystemWindow title="Party run" icon="none">
      <p className="text-[0.85em]">[Start within 10 minutes of each other and stay together. Pairs who ran together earn +50% XP.]</p>
      {!isNative() && <p className="mt-2 text-[0.75em] normal-case opacity-80">Party runs are checked with the app&apos;s GPS tracking.</p>}
      <Rule className="my-4" />
      <div className="flex justify-center">
        {open ? (
          <SystemButton primary onClick={() => setRunning(true)}>
            Start party run
          </SystemButton>
        ) : (
          <p className="text-[0.8em] opacity-80">[No open quest today.]</p>
        )}
      </div>
    </SystemWindow>
  );
}

function PartyRunNotice({ result }: { result: PartyRunResult }) {
  return (
    <SystemWindow title="Notice">
      <p>
        [Run logged: {result.distanceKm} km, +{result.xpGained} XP.]
      </p>
      {result.partners.length > 0 ? (
        <p className="mt-2">
          [Party bonus with {result.partners.map((p) => p.name).join(", ")}: <Hl tone="gold">+{result.bonusXp} XP</Hl>]
        </p>
      ) : (
        <p className="mt-2 text-[0.85em] opacity-85">[No party member&apos;s run matched yet. If they finish later, you&apos;ll both get the bonus.]</p>
      )}
    </SystemWindow>
  );
}
