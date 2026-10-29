"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { DailyQuestWindow, ItemAcquiredWindow, LevelUpWindow } from "@/components/system/windows";
import { devAdvanceDay, type PenaltyResult, type ProgressResult } from "@/lib/api";
import { devClockSkew, setDevClockSkew, usingEmulators } from "@/lib/auth";
import { availableBosses, overachieveOpen, weighInDue, type Hunter } from "@/lib/game";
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
    <main className="flex flex-1 flex-col gap-8 px-4 pb-16">
      <HunterHeader hunter={hunter} />

      {quest.data?.status === "rest" ? (
        <SystemWindow title="Notice">
          <p>[Rest day. Your body comes first.]</p>
          <p className="mt-3 text-[0.85em]">[If the pain continues, consult a doctor before training again.]</p>
        </SystemWindow>
      ) : quest.data ? (
        <>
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
          {quest.data.awakeningDay !== null && (
            <p className="mx-auto max-w-[30rem] text-center text-xs tracking-wider text-sys-gold uppercase">
              [Awakening week · day {quest.data.awakeningDay} of 7 · XP ×3]
            </p>
          )}
          <EmergencyWindow
            hunter={hunter}
            onResult={(r) => notices.push(<EmergencyResult result={r} />, ...hiddenNotices(r.hidden))}
          />
          {bossWaiting && (
            <Link href="/army/" className="mx-auto text-center text-xs tracking-wider text-penalty uppercase underline-offset-4 hover:underline">
              [A boss has appeared · face it in the shadow army]
            </Link>
          )}
          <RankUpTrial
            hunter={hunter}
            onResult={(r) => notices.push(<TrialResultNotice result={r} />, ...hiddenNotices(r.hidden))}
          />
          {quest.data.status === "active" && <QuestLogger quest={quest.data} onResult={onResult} />}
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

      {weighInDue(hunter) && (
        <Link href="/hunter/" className="mx-auto text-center text-xs tracking-wider text-sys-gold uppercase underline-offset-4 hover:underline">
          [Re-weigh due · update your status]
        </Link>
      )}

      <nav className="mx-auto flex w-full max-w-[30rem] flex-wrap justify-center gap-3">
        {[
          ["/hunter/", "Hunter"],
          ["/rankings/", "Rankings"],
          ["/army/", "Army"],
          ["/quests/", "Quests"],
          ["/nearby/", "Nearby"],
          ["/party/", "Party"],
          ["/castle/", "Castle"],
          ["/inventory/", "Inventory"],
          ["/gear/", "Gear"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="min-h-11 border border-white/60 px-4 py-3 text-xs tracking-wider uppercase hover:bg-white/10">
            {label}
          </Link>
        ))}
      </nav>

      {usingEmulators && <DevTools />}
      {notices.overlay}
    </main>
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
      <SystemButton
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
        Dev: next day
      </SystemButton>
    </div>
  );
}
