"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BossEmblem, hasBossEmblem } from "@/components/hunter/BossEmblem";
import { EmergencyResult, EmergencyWindow } from "@/components/hunter/Emergency";
import { EquipmentIcon } from "@/components/hunter/EquipmentIcon";
import { HunterGate } from "@/components/hunter/HunterGate";
import { HunterHeader } from "@/components/hunter/HunterHeader";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { PenaltyZone } from "@/components/hunter/PenaltyZone";
import { QuestLogger } from "@/components/hunter/QuestLogger";
import { RankUpTrial, TrialResultNotice } from "@/components/hunter/RankUpTrial";
import { hiddenNotices, OverachievementNotice } from "@/components/hunter/RewardNotices";
import { StatusCheck } from "@/components/hunter/StatusCheck";
import { StreakCard } from "@/components/hunter/Streak";
import { Stopwatch } from "@/components/system/ornaments";
import { Hl, SystemWindow } from "@/components/system/SystemWindow";
import { DailyQuestWindow, ItemAcquiredWindow, LevelUpWindow } from "@/components/system/windows";
import { devAdvanceDay, type PenaltyResult, type ProgressResult } from "@/lib/api";
import { devClockSkew, setDevClockSkew, usingEmulators } from "@/lib/auth";
import { availableBosses, bodyCheckDue, overachieveOpen, type Hunter, type Quest } from "@/lib/game";
import { useQuest } from "@/lib/hunter";
import { useQuestNotifications } from "@/lib/native/notifications";
import { useNow } from "@/lib/useNow";

const QUEST_NAME = "Train to become a formidable combatant";

const BONUS_TEXT = {
  firstQuest: "First daily quest cleared",
  first1km: "First kilometre",
  streak3: "Three-day streak",
} as const;

export default function Home() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Dashboard uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

function Dashboard({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const quest = useQuest(uid, hunter.currentQuestDate);
  const notices = useNoticeQueue();
  const fractionLeft = useFractionOfDayLeft(hunter.nextResetAt);
  const now = useNow(60_000);
  const bossWaiting = availableBosses(hunter).length > 0;
  useMissedPenaltyNotice(hunter, notices.push);
  useQuestNotifications(hunter, quest.data);

  // Kept open once shown: submitting flips feedbackSubmitted, which would
  // otherwise unmount the check before its results are read.
  const [checkDate, setCheckDate] = useState<string | null>(null);
  const needsCheck = quest.data?.status === "completed" && !quest.data.feedbackSubmitted;
  if (needsCheck && checkDate !== quest.data!.date) setCheckDate(quest.data!.date);
  const checkOpen = checkDate !== null && checkDate === quest.data?.date;

  const onPenalty = (r: PenaltyResult) => {
    if (r.outcome === "cleared") {
      markPenaltySeen(Date.now() + devClockSkew());
      notices.push(
        <SystemWindow title="Notice">
          <p>
            [You have <Hl tone="green">survived</Hl> the Penalty Zone.]
          </p>
        </SystemWindow>,
        ...hiddenNotices(r.hidden),
      );
    }
    if (r.outcome === "failed") {
      markPenaltySeen(Date.now() + devClockSkew());
      notices.push(<PenaltyFailedNotice xpLost={r.xpLost} />);
    }
  };

  const onResult = (r: ProgressResult) => {
    if (r.questCompleted) {
      notices.push(
        <SystemWindow title="Notice">
          <p>[The daily quest has been completed.]</p>
          <p className="mt-2">
            <Hl tone="gold">Reward: {r.xpGained} XP</Hl>
          </p>
        </SystemWindow>,
      );
    }
    for (const bonus of r.bonuses) {
      notices.push(
        <SystemWindow title="Notice">
          <p>
            [<Hl tone="gold">Bonus</Hl>: {BONUS_TEXT[bonus]}]
          </p>
        </SystemWindow>,
      );
    }
    if (r.box) notices.push(<OverachievementNotice box={r.box} />);
    notices.push(...hiddenNotices(r.hidden));
    if (r.levelsGained > 0) notices.push(<LevelUpWindow level={r.level} />);
    for (const item of r.unlocked ?? []) {
      notices.push(
        <ItemAcquiredWindow
          item={item.label}
          rarity={item.rarity}
          icon={<EquipmentIcon id={item.id} />}
          description="Unlocked. Mark it as owned in the inventory to add its exercises to your quests."
        />,
      );
    }
    if (r.rankChanged) {
      notices.push(
        <SystemWindow title="Notice">
          <p>
            [Your rank has risen to <Hl tone="green">{r.rank}</Hl>.]
          </p>
        </SystemWindow>,
      );
    }
  };

  // The Penalty Zone replaces the whole screen, so nothing behind it is
  // reachable by keyboard or screen reader either.
  if (hunter.penalty) {
    return (
      <>
        <PenaltyZone penalty={hunter.penalty} elixirs={hunter.items?.elixirs ?? 0} onResult={onPenalty} />
        {usingEmulators && (
          <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
            <DevTools />
          </div>
        )}
        {notices.overlay}
      </>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-5 px-4 pb-8">
      <HunterHeader hunter={hunter} />

      <Alerts
        awakeningDay={quest.data?.awakeningDay ?? null}
        bossWaiting={bossWaiting}
        bossId={availableBosses(hunter)[0]?.id ?? null}
        bodyCheck={bodyCheckDue(hunter, now)}
      />

      <StreakCard hunter={hunter} uid={uid} todayStatus={quest.data?.status} />

      {quest.data?.status === "rest" ? (
        <SystemWindow title="Notice">
          <p>[Rest day. Your body comes first.]</p>
          <p className="mt-3 text-[0.85em]">[If the pain continues, consult a doctor before training again.]</p>
        </SystemWindow>
      ) : quest.data ? (
        <>
          {quest.data.status === "active" ? (
            <QuestLogger
              quest={quest.data}
              title="Quest Info"
              header={<QuestSummary quest={quest.data} />}
              footer={<QuestCaution fractionLeft={fractionLeft} />}
              onResult={onResult}
            />
          ) : (
            <DailyQuestWindow
              name={QUEST_NAME}
              fractionLeft={fractionLeft}
              goals={quest.data.tasks.map((t) => ({
                label: t.label,
                done: t.done,
                target: t.target,
                unit: t.unit === "km" ? "KM" : undefined,
              }))}
            />
          )}
          <EmergencyWindow
            hunter={hunter}
            onResult={(r) => notices.push(<EmergencyResult result={r} />, ...hiddenNotices(r.hidden))}
          />
          <RankUpTrial
            hunter={hunter}
            onResult={(r) => notices.push(<TrialResultNotice result={r} />, ...hiddenNotices(r.hidden))}
          />
          {quest.data.status === "completed" && !checkOpen && overachieveOpen(hunter, quest.data, now) && (
            <QuestLogger quest={quest.data} bonus onResult={onResult} />
          )}
          {checkOpen && <StatusCheck quest={quest.data} />}
          {quest.data.status === "completed" && !checkOpen && (
            <SystemWindow title="Notice">
              <p>[Today&apos;s quest is complete. Rest, Player.]</p>
            </SystemWindow>
          )}
        </>
      ) : (
        <p className="text-center text-sm opacity-70">Loading today&apos;s quest…</p>
      )}

      {usingEmulators && <DevTools />}

      {notices.overlay}
    </main>
  );
}

/** Quest banner: the quest name, overall percent and one segment per goal, lit as it fills. */
function QuestSummary({ quest }: { quest: Quest }) {
  const cleared = quest.tasks.filter((t) => t.done >= t.target).length;
  const share = quest.tasks.reduce((sum, t) => sum + Math.min(1, t.done / t.target), 0) / Math.max(1, quest.tasks.length);
  return (
    <div className="-mx-[7%] mb-4 border border-[var(--bar-rim)]/60 bg-[radial-gradient(ellipse_at_top_left,rgb(94_203_250/0.18),transparent_65%),rgb(5_12_28/0.5)] px-3 pt-3 pb-3.5 text-left uppercase">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[0.6rem] tracking-[0.25em] text-sys-green">
            <span aria-hidden="true" className="size-1.5 rotate-45 bg-sys-green shadow-[0_0_6px_var(--sys-green)]" />
            Daily quest
          </p>
          <p className="mt-1 text-[0.95rem] leading-snug font-semibold tracking-wide">{QUEST_NAME}</p>
        </div>
        <p className="shrink-0 text-right leading-none">
          <span className="font-mono text-3xl font-semibold" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.55)" }}>
            {Math.round(share * 100)}
          </span>
          <span className="font-mono text-sm opacity-70">%</span>
        </p>
      </div>
      <div className="mt-3 flex gap-1" role="progressbar" aria-label="Daily quest progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        {quest.tasks.map((t) => {
          const f = Math.min(1, t.done / t.target);
          const full = f >= 1;
          return (
            <span key={t.id} className="h-1.5 flex-1 -skew-x-[20deg] bg-white/10">
              <span
                className="block h-full transition-[width] duration-500"
                style={{ width: `${f * 100}%`, background: full ? "var(--sys-green)" : "var(--sys-line-peak)", boxShadow: f > 0 ? `0 0 6px ${full ? "var(--sys-green)" : "var(--sys-line-peak)"}` : undefined }}
              />
            </span>
          );
        })}
      </div>
      <p className="mt-2 text-[0.62rem] tracking-wider opacity-70">
        {cleared} / {quest.tasks.length} goals cleared · tap a goal to log it
      </p>
    </div>
  );
}

function QuestCaution({ fractionLeft }: { fractionLeft: number }) {
  const color = fractionLeft > 0.5 ? "var(--sys-green)" : fractionLeft > 0.25 ? "#e8d35a" : "var(--penalty-red-bright)";
  return (
    <div className="flex items-center gap-3 text-left text-[0.78em]">
      <Stopwatch className="size-9 shrink-0" color={color} />
      <p>
        <Hl tone="red">Caution!</Hl> If the daily quest remains incomplete, penalties will be given accordingly.
        <span className="mt-1 block text-[0.9em] opacity-70">Verified entries earn full XP. Typed-in amounts earn half.</span>
      </p>
    </div>
  );
}

/** Short System alerts above the quest: each one a single tappable bar. */
function Alerts({
  awakeningDay,
  bossWaiting,
  bossId,
  bodyCheck,
}: {
  awakeningDay: number | null;
  bossWaiting: boolean;
  bossId: string | null;
  bodyCheck: boolean;
}) {
  if (awakeningDay === null && !bossWaiting && !bodyCheck) return null;
  const bar = "mx-auto flex w-full max-w-[30rem] min-h-11 items-center gap-3 border px-3 py-2 text-left text-[0.72rem] tracking-wider uppercase";
  return (
    <div className="flex flex-col gap-2">
      {awakeningDay !== null && (
        <p className={`${bar} border-[var(--sys-gold)]/50 bg-[rgb(207_192_117/0.08)] text-sys-gold`}>
          <span aria-hidden="true" className="size-2 rotate-45 bg-sys-gold shadow-[0_0_6px_var(--sys-gold)]" />
          <span className="flex-1">Awakening week · day {awakeningDay} of 7</span>
          <span className="font-mono font-semibold">XP ×3</span>
        </p>
      )}
      {bossWaiting && (
        <Link href="/army/" className={`${bar} border-penalty/60 bg-penalty/10 text-penalty transition-colors hover:bg-penalty/20`}>
          {bossId && hasBossEmblem(bossId) ? (
            <BossEmblem id={bossId} className="size-7 shrink-0" />
          ) : (
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-penalty" />
          )}
          <span className="flex-1">A boss has appeared · face it</span>
          <span aria-hidden="true">›</span>
        </Link>
      )}
      {bodyCheck && (
        <Link href="/hunter/" className={`${bar} border-[var(--sys-gold)]/50 bg-[rgb(207_192_117/0.08)] text-sys-gold transition-colors hover:bg-[rgb(207_192_117/0.16)]`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-sys-gold" />
          <span className="flex-1">Monthly status check · height and weight</span>
          <span aria-hidden="true">›</span>
        </Link>
      )}
    </div>
  );
}

function PenaltyFailedNotice({ xpLost }: { xpLost: number }) {
  return (
    <SystemWindow title="Notice">
      <p>
        [Penalty quest <Hl tone="red">failed</Hl>.]
      </p>
      <p className="mt-2">[XP lost: {xpLost}. Your streak has been reset.]</p>
    </SystemWindow>
  );
}

const PENALTY_SEEN_KEY = "last-penalty-seen";

function markPenaltySeen(at: number) {
  try {
    localStorage.setItem(PENALTY_SEEN_KEY, String(at));
  } catch {
    // Storage blocked: the notice may show again next visit.
  }
}

/** Tells the hunter once if a penalty expired while the app was closed. */
function useMissedPenaltyNotice(hunter: Hunter, push: (...n: React.ReactNode[]) => void) {
  const last = hunter.lastPenalty;
  useEffect(() => {
    if (!last || last.result !== "failed") return;
    let seen = 0;
    try {
      seen = Number(localStorage.getItem(PENALTY_SEEN_KEY) ?? 0);
    } catch {
      seen = 0;
    }
    if (last.at > seen) {
      markPenaltySeen(last.at);
      push(<PenaltyFailedNotice xpLost={last.xpLost} />);
    }
  }, [last, push]);
}

/** Share of the hunter's local day still left, for the stopwatch colour. */
function useFractionOfDayLeft(nextResetAt: number): number {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() + devClockSkew());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return 1;
  return Math.max(0, Math.min(1, (nextResetAt - now) / 86_400_000));
}

function DevTools() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto flex max-w-[30rem] justify-center">
      <button
        type="button"
        className="min-h-9 cursor-pointer text-[0.65rem] tracking-wider uppercase underline underline-offset-2 opacity-60 hover:opacity-100"
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          try {
            const { now } = await devAdvanceDay({});
            setDevClockSkew(now - Date.now());
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Advancing…" : "Dev: next day"}
      </button>
    </div>
  );
}
