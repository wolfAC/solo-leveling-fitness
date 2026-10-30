"use client";

import { BossEmblem, hasBossEmblem } from "@/components/hunter/BossEmblem";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import type { AriseResult } from "@/lib/api";
import { GRADES } from "@/lib/game";

/**
 * The extraction moment (docs/PLAN.md → §7 Shadow army): "ARISE" rises out of
 * black smoke, then the System reports the result.
 */
export function AriseSequence({
  bossId,
  bossName,
  result,
  onClose,
}: {
  bossId: string;
  bossName: string;
  result: AriseResult | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 overflow-hidden bg-void px-4">
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-2/3 animate-[aura-rise_2.4s_ease-in-out_infinite]"
        style={{ background: "radial-gradient(ellipse at 50% 100%, rgb(135 100 166 / 0.55), transparent 70%)" }}
      />
      {/* The boss's emblem rises out of the smoke before the word. */}
      {hasBossEmblem(bossId) && <BossEmblem id={bossId} className="relative size-36 animate-[sys-open_1.2s_ease-out]" />}
      <p
        className="relative text-6xl font-bold tracking-[0.3em] text-sys-purple animate-[sys-open_0.9s_ease-out]"
        style={{ textShadow: "0 0 18px var(--shadow-purple-hl)" }}
      >
        ARISE
      </p>
      {result && (
        <div className="relative w-full">
          <SystemWindow title="Notice">
            {result.success && result.shadow ? (
              <>
                <p>[Extraction successful.]</p>
                <p className="mt-2">
                  [<Hl tone="green">{result.shadow.name}</Hl> has joined your army as a {GRADES[result.shadow.grade].label}-grade
                  shadow.]
                </p>
              </>
            ) : result.attemptsLeft > 0 ? (
              <p>
                [Extraction failed. {result.attemptsLeft} attempt{result.attemptsLeft === 1 ? "" : "s"} left on {bossName}.]
              </p>
            ) : (
              <p>
                [Extraction failed. The shadow of {bossName} has <Hl tone="red">dissipated</Hl>.]
              </p>
            )}
            <div className="mt-6 flex justify-center">
              <SystemButton primary onClick={onClose}>
                Continue
              </SystemButton>
            </div>
          </SystemWindow>
        </div>
      )}
    </div>
  );
}
