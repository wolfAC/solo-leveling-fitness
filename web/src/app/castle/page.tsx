"use client";

import Link from "next/link";

import { ChallengeRunner } from "@/components/hunter/ChallengeRunner";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { hiddenNotices } from "@/components/hunter/RewardNotices";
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
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>

      <SystemWindow title="Demon Castle" icon="none">
        {!canEnter ? (
          <p className="text-[0.85em]">
            [The gate is sealed. A <Hl tone="gold">Demon Castle Key</Hl> from a Blessed Random Box opens it.]
          </p>
        ) : castle.floor >= 100 ? (
          <p>[The Demon King has fallen. The castle is yours.]</p>
        ) : (
          <>
            <p className="text-[0.85em] opacity-85">
              {castle.unlocked ? `Highest floor cleared: ${castle.floor}` : "Entering uses your Demon Castle Key."}
            </p>
            <p className="mt-4 text-sys-green">[Floor {next.floor}]</p>
            {next.boss && <p className="text-[0.85em] text-penalty">[Boss: {next.boss}]</p>}
            <p className="mt-1 text-[0.85em]">
              -{EXERCISE_NAME[next.exercise]} ×{next.reps} within {formatDuration(next.seconds)}
            </p>
            <div className="mt-5 flex justify-center">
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
      </SystemWindow>

      <SystemWindow title="Floors" icon="none">
        <ol className="grid grid-cols-10 gap-1" aria-label="Castle floors">
          {FLOORS.map((f) => {
            const cleared = f <= castle.floor;
            const boss = f % 10 === 0;
            return (
              <li
                key={f}
                aria-label={`Floor ${f}${boss ? ", boss" : ""}${cleared ? ", cleared" : ""}`}
                className={`grid aspect-square place-items-center text-[0.55rem] ${
                  cleared ? "bg-shadow/60 text-white" : f === castle.floor + 1 ? "border border-sys-glow" : "bg-white/5 opacity-50"
                } ${boss ? "font-bold text-penalty" : ""}`}
              >
                {f}
              </li>
            );
          })}
        </ol>
      </SystemWindow>
      {notices.overlay}
    </main>
  );
}
