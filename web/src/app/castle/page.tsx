"use client";


import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
import { Gauge, ScreenHeader } from "@/components/system/parts";
import { Hl, Rule, SystemWindow } from "@/components/system/SystemWindow";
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
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">

      <ScreenHeader
        eyebrow="Regular quest"
        title="Demon Castle"
        tiles={[
          { label: "Floor", value: `${castle.floor}/100`, tone: "text-sys-gold" },
          { label: "Keys", value: keys },
          { label: "Next boss", value: castle.floor >= 100 ? "—" : `F${Math.ceil((castle.floor + 1) / 10) * 10}`, tone: "text-penalty" },
        ]}
      />

      <SystemWindow title="Next floor" icon="none">
        <div className="space-y-3 text-left">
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
            <Gauge value={castle.floor / 100} label="Floors cleared" />
            <p className="opacity-90">{castle.unlocked ? `Highest floor cleared: ${castle.floor}.` : "Entering uses your Demon Castle Key."}</p>
            <Rule />
            <div>
              <p className="text-sys-green">Floor {next.floor} requirements:</p>
              <p>
                -{EXERCISE_NAME[next.exercise]} ×{next.reps} within {formatDuration(next.seconds)}
              </p>
              {next.boss && <p className="text-penalty">-Boss: {next.boss}</p>}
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
        </div>
      </SystemWindow>

      <SystemWindow title="Floors" icon="none">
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
                    ? "border-[var(--sys-line-peak)]/70 bg-[var(--bar-selected)] text-white"
                    : nextFloor
                      ? "border-[#9fe6ff] text-white shadow-[0_0_8px_rgb(95_208_240/0.6)]"
                      : "border-[var(--bar-rim)] bg-[var(--slot-fill)] text-white/35"
                } ${boss ? "font-bold text-penalty" : ""}`}
              >
                {boss ? "◆" : f}
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[0.8em] opacity-80">
          <span className="text-penalty">◆</span> Boss floor: its shadow joins your army.
        </p>
      </SystemWindow>
      {notices.overlay}
    </main>
  );
}
