"use client";

import { EmergencyResult, EmergencyWindow } from "@/components/hunter/Emergency";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Bar, Gauge, ScreenHeader } from "@/components/system/parts";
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
      <ScreenHeader
        eyebrow="Quest log"
        title="Quests"
        tiles={[
          { label: "Hidden", value: `${cleared.length}/${HIDDEN_QUEST_COUNT}`, tone: cleared.length > 0 ? "text-sys-gold" : undefined },
          { label: "Titles", value: (hunter.titles ?? []).length },
          { label: "Best streak", value: `${hunter.bestStreak ?? 0}d` },
        ]}
      />

      <EmergencyWindow hunter={hunter} onResult={(r) => notices.push(<EmergencyResult result={r} />, ...hiddenNotices(r.hidden))} />

      <SystemWindow title="Hidden quests" icon="none">
        <p className="text-[0.8em] opacity-80">
          [{cleared.length} of {HIDDEN_QUEST_COUNT} cleared]
        </p>
        <Gauge value={cleared.length / HIDDEN_QUEST_COUNT} label="Hidden quests cleared" color="var(--sys-gold)" className="mx-auto mb-5 mt-2 w-2/3" />
        {cleared.length > 0 && (
          <ul className="mb-4 space-y-1.5 text-[0.9em]">
            {cleared.map((q) => (
              <li key={q.title}>
                <Bar icon={<span className="icon-twinkle text-sys-gold">★</span>} label={<Hl tone="gold">{q.title}</Hl>} value="Clear" />
              </li>
            ))}
          </ul>
        )}
        {/* Undiscovered quests as sealed tiles, not a long list of "unknown" rows. */}
        {unknown > 0 && (
          <ul className="grid grid-cols-5 gap-1.5" aria-label={`${unknown} undiscovered hidden quests`}>
            {Array.from({ length: unknown }, (_, i) => (
              <li
                key={i}
                aria-hidden="true"
                className="grid aspect-square place-items-center border border-white/10 bg-[var(--slot-fill)] font-mono text-sm text-white/30"
              >
                ?
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[0.7em] opacity-60">[Their conditions are secret. Keep training.]</p>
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
