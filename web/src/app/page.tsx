"use client";

import { useEffect, useState } from "react";

import { HunterGate } from "@/components/hunter/HunterGate";
import { HunterHeader } from "@/components/hunter/HunterHeader";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { QuestLogger } from "@/components/hunter/QuestLogger";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { DailyQuestWindow, LevelUpWindow } from "@/components/system/windows";
import { devAdvanceDay, type ProgressResult } from "@/lib/api";
import { usingEmulators } from "@/lib/auth";
import type { Hunter } from "@/lib/game";
import { useQuest } from "@/lib/hunter";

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
    if (r.levelsGained > 0) notices.push(<LevelUpWindow level={r.level} />);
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

  return (
    <main className="flex flex-1 flex-col gap-8 px-4 pb-16">
      <HunterHeader hunter={hunter} />

      {quest.data ? (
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
          {quest.data.status === "completed" ? (
            <SystemWindow title="Notice">
              <p>[Today&apos;s quest is complete. Rest, Player.]</p>
            </SystemWindow>
          ) : (
            <QuestLogger quest={quest.data} onResult={onResult} />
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

/** Share of the hunter's local day still left, for the stopwatch colour. */
function useFractionOfDayLeft(nextResetAt: number): number {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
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
            await devAdvanceDay({});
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
