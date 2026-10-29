"use client";


import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Gauge, GoldPanel, ScreenHeader } from "@/components/system/parts";
import { Hl, SystemWindow } from "@/components/system/SystemWindow";
import type { ChallengeResult } from "@/lib/api";
import { castleFloor, EXERCISE_NAME, GRADES, type Hunter } from "@/lib/game";
import { formatDuration } from "@/lib/geo/route";

export default function CastlePage() {
  return <HunterGate need="hunter">{({ hunter }) => <Castle hunter={hunter!} />}</HunterGate>;
}

const FLOORS = Array.from({ length: 100 }, (_, i) => i + 1);

/**
 * The Demon Castle (docs/PLAN.md → §4c, §7): a 100-floor tower opened by a
 * Demon Castle Key. Each floor is a timed set; every tenth has a boss whose
 * shadow joins the army.
 */
function Castle({ hunter }: { hunter: Hunter }) {
  const notices = useNoticeQueue();
  const castle = hunter.castle ?? { unlocked: false, floor: 0 };
  const keys = hunter.items?.castleKeys ?? 0;
  const next = castleFloor(castle.floor + 1);
  const canEnter = castle.unlocked || keys > 0;

  const onResult = (r: ChallengeResult) =>
    notices.push(
      <SystemWindow title="Notice">
        {r.cleared ? (
          <>
            <p>
              [Floor cleared.] [+{r.xpGained} XP, +{r.gold} gold]
            </p>
            {r.shadow && (
              <p className="mt-2">
                [The floor boss&apos;s shadow rises: <Hl tone="green">{r.shadow.name}</Hl>, {GRADES[r.shadow.grade].label}.]
              </p>
            )}
          </>
        ) : (
          <p>
            [Floor failed: {r.counted}/{r.reps} {r.reason === "time" ? "before time ran out" : "reps"}.]
          </p>
        )}
      </SystemWindow>,
      ...hiddenNotices(r.hidden),
    );

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6" data-era="monarch">

      <ScreenHeader
        eyebrow="Regular quest"
        title="Demon Castle"
        accent="var(--rank-gold)"
        tiles={[
          { label: "Floor", value: `${castle.floor}/100`, tone: "text-rank-gold" },
          { label: "Keys", value: keys },
          { label: "Next boss", value: castle.floor >= 100 ? "—" : `F${Math.ceil((castle.floor + 1) / 10) * 10}`, tone: "text-[#ff8a5c]" },
        ]}
      />

      <GoldPanel title="Next floor">
        {!canEnter ? (
          <p>[The gate is sealed. A Demon Castle Key from a Blessed Random Box opens it.]</p>
        ) : castle.floor >= 100 ? (
          <p>[The Demon King has fallen. The castle is yours.]</p>
        ) : (
          <>
            <p>
              [Regular quest:
              <br />
              Climb the Demon Castle! ({castle.floor}/100)]
            </p>
            <Gauge value={castle.floor / 100} label="Floors cleared" color="var(--rank-gold)" />
            <p className="opacity-90">{castle.unlocked ? `Highest floor cleared: ${castle.floor}.` : "Entering uses your Demon Castle Key."}</p>
            <div className="border-t border-rank-gold/40 pt-3">
              <p>Floor {next.floor} requirements:</p>
              <p>
                -{EXERCISE_NAME[next.exercise]} ×{next.reps} within {formatDuration(next.seconds)}
              </p>
              {next.boss && <p className="text-[#ff8a5c]">-Boss: {next.boss}</p>}
            </div>
            <div className="flex justify-center pt-2">
              <ChallengeRunner
                kind="castle"
                refId={String(next.floor)}
                title={`Floor ${next.floor}`}
                label="Enter floor"
                active={hunter.challenge}
                onResult={onResult}
              />
            </div>
          </>
        )}
      </GoldPanel>

      <GoldPanel title="Floors">
        <ol className="grid grid-cols-10 gap-[3px]" aria-label="Castle floors">
          {FLOORS.map((f) => {
            const cleared = f <= castle.floor;
            const boss = f % 10 === 0;
            const nextFloor = f === castle.floor + 1;
            return (
              <li
                key={f}
                aria-label={`Floor ${f}${boss ? ", boss" : ""}${cleared ? ", cleared" : ""}`}
                className={`grid aspect-square place-items-center border text-[0.55rem] ${
                  cleared
                    ? "border-rank-gold/70 bg-rank-gold/25 text-rank-gold"
                    : nextFloor
                      ? "border-rank-gold text-rank-gold shadow-[0_0_6px_var(--rank-gold)]"
                      : "border-rank-gold/15 text-rank-gold/35"
                } ${boss ? "font-bold" : ""}`}
              >
                {boss ? "◆" : f}
              </li>
            );
          })}
        </ol>
        <p className="text-[0.8em] opacity-80">◆ Boss floor: its shadow joins your army.</p>
      </GoldPanel>
      {notices.overlay}
    </main>
  );
}
