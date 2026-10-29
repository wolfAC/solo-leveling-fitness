"use client";

import Link from "next/link";

import { EmergencyResult, EmergencyWindow } from "@/components/hunter/Emergency";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Hl, SystemWindow } from "@/components/system/SystemWindow";
import { HIDDEN_QUEST_COUNT, type Hunter } from "@/lib/game";

export default function QuestsPage() {
  return <HunterGate need="hunter">{({ hunter }) => <QuestLog hunter={hunter!} />}</HunterGate>;
}

/**
 * The quest log (docs/PLAN.md → §7): the open Emergency quest, hidden quests
 * ("???" until cleared) and earned titles.
 */
function QuestLog({ hunter }: { hunter: Hunter }) {
  const notices = useNoticeQueue();
  const cleared = Object.values(hunter.hiddenCleared ?? {}).sort((a, b) => a.at - b.at);
  const unknown = Math.max(0, HIDDEN_QUEST_COUNT - cleared.length);

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>

      <EmergencyWindow hunter={hunter} onResult={(r) => notices.push(<EmergencyResult result={r} />, ...hiddenNotices(r.hidden))} />

      <SystemWindow title="Hidden quests" icon="none">
        <p className="mb-4 text-[0.8em] opacity-80">
          [{cleared.length} of {HIDDEN_QUEST_COUNT} cleared]
        </p>
        <ul className="space-y-2 text-left text-[0.9em]">
          {cleared.map((q) => (
            <li key={q.title}>
              -<Hl tone="gold">{q.title}</Hl>
            </li>
          ))}
          {Array.from({ length: unknown }, (_, i) => (
            <li key={i} className="opacity-50" aria-label="Undiscovered hidden quest">
              -???
            </li>
          ))}
        </ul>
      </SystemWindow>

      <SystemWindow title="Titles" icon="none">
        {(hunter.titles ?? []).length === 0 ? (
          <p className="text-[0.85em] opacity-80">[No titles yet.]</p>
        ) : (
          <ul className="flex flex-wrap justify-center gap-2">
            {hunter.titles!.map((t) => (
              <li key={t} className="border border-sys-gold/70 px-3 py-1.5 text-[0.75em] text-sys-gold">
                {t}
              </li>
            ))}
          </ul>
        )}
      </SystemWindow>
      {notices.overlay}
    </main>
  );
}
