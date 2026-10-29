"use client";


import { EmergencyResult, EmergencyWindow } from "@/components/hunter/Emergency";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Bar } from "@/components/system/parts";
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

      <EmergencyWindow hunter={hunter} onResult={(r) => notices.push(<EmergencyResult result={r} />, ...hiddenNotices(r.hidden))} />

      <SystemWindow title="Hidden quests" icon="none">
        <p className="mb-4 text-[0.8em] opacity-80">
          [{cleared.length} of {HIDDEN_QUEST_COUNT} cleared]
        </p>
        <ul className="space-y-1.5 text-[0.9em]">
          {cleared.map((q) => (
            <li key={q.title}>
              <Bar icon={<span className="text-sys-gold">★</span>} label={<Hl tone="gold">{q.title}</Hl>} value="Clear" />
            </li>
          ))}
          {Array.from({ length: unknown }, (_, i) => (
            <li key={i} aria-label="Undiscovered hidden quest">
              <Bar icon={<span>?</span>} label="(Unknown)" value="???" state="locked" />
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
