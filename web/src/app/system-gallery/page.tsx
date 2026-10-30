"use client";

import { notFound } from "next/navigation";

import { Avatar3D } from "@/components/avatar3d";
import { Avatar } from "@/components/hunter/Avatar";
import { DEFAULT_APPEARANCE } from "@/lib/avatar";
import { Hl, SystemWindow, type Era } from "@/components/system/SystemWindow";
import {
  DailyQuestWindow,
  ItemAcquiredWindow,
  LevelUpWindow,
  PenaltyQuestWindow,
  QuestNoticeWindow,
  StatusWindow,
} from "@/components/system/windows";

// Dev-only page for checking every System component against the reference
// crops (docs/PLAN.md → 7a). It is left out of production builds.
export default function SystemGalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-8 text-xl font-semibold">System gallery</h1>
      <div className="grid gap-12 md:grid-cols-2">
        <EraColumn era="awakened" label="Awakened (ranks E–C)" />
        <EraColumn era="monarch" label="Monarch (B rank and up)" />
      </div>

      <h2 className="mt-12 mb-4 text-sm tracking-widest text-sys-blue uppercase">Avatar stages</h2>
      <div className="flex flex-wrap gap-4">
        {(["E", "D", "C", "B", "A", "S"] as const).map((rank, i) => (
          <figure key={rank} className="text-center text-xs">
            <Avatar
              hunter={{ rank, stats: { strength: 10 + i * 30, agility: 10 + i * 30, sense: 10 + i * 20, vitality: 10 + i * 30, intelligence: 10 + i * 20 } }}
              className="w-28"
            />
            <figcaption>Rank {rank}</figcaption>
          </figure>
        ))}
      </div>

      <h2 className="mt-12 mb-4 text-sm tracking-widest text-sys-blue uppercase">3D avatar</h2>
      <div className="flex flex-wrap gap-4">
        {[
          { label: "E · BMI 16 · 160 cm", rank: "E", bmi: 16, heightCm: 160, muscle: 0 },
          { label: "C · BMI 22 · 175 cm", rank: "C", bmi: 22, heightCm: 175, muscle: 0.4 },
          { label: "B · BMI 27 · 182 cm", rank: "B", bmi: 27, heightCm: 182, muscle: 0.6 },
          { label: "S · BMI 34 · 190 cm", rank: "S", bmi: 34, heightCm: 190, muscle: 1 },
        ].map((c, i) => (
          <figure key={c.label} className="text-center text-xs">
            <Avatar3D
              appearance={{ ...DEFAULT_APPEARANCE, hairStyle: ["spiky", "short", "swept", "long"][i], facialHair: ["none", "stubble", "goatee", "short-beard"][i] }}
              heightCm={c.heightCm}
              bmi={c.bmi}
              muscle={c.muscle}
              rank={c.rank}
              interactive
              showGrid
              className="h-80 w-48"
              label={`Hunter avatar, ${c.label}`}
            />
            <figcaption>{c.label}</figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}

function EraColumn({ era, label }: { era: Era; label: string }) {
  return (
    <section data-era={era} className="space-y-10">
      <h2 className="text-sm tracking-widest text-sys-blue uppercase">{label}</h2>

      <QuestNoticeWindow era={era}>
        <p>
          [You have acquired the qualifications to be a <Hl tone="green">&quot;Player&quot;</Hl>. Will you
          accept?]
        </p>
      </QuestNoticeWindow>

      <DailyQuestWindow
        era={era}
        name="Train to become a formidable combatant"
        fractionLeft={era === "awakened" ? 0.8 : 0.2}
        goals={[
          { label: "Push-ups", done: 34, target: 100 },
          { label: "Sit-ups", done: 100, target: 100 },
          { label: "Squats", done: 0, target: 100 },
          { label: "Run", done: 3, target: 10, unit: "KM" },
        ]}
      />

      <LevelUpWindow era={era} level={12} />

      <PenaltyQuestWindow
        era={era}
        task="Walk 2,000 steps before the time runs out."
        allottedHours={4}
        msLeft={3 * 3600_000 + 59 * 60_000 + 57_000}
      />

      <StatusWindow
        era={era}
        stats={{
          name: "Hunter",
          job: "None",
          title: "Wolf Slayer",
          level: 12,
          fatigue: 0,
          hp: 560,
          mp: 120,
          strength: 24,
          agility: 18,
          sense: 12,
          vitality: 20,
          intelligence: 10,
          freePoints: 3,
        }}
        onAllocate={() => {}}
      />

      <ItemAcquiredWindow
        era={era}
        item="Dumbbells"
        rarity="uncommon"
        description="[Unlocks goblet squats, presses, rows and curls.]"
      />

      <SystemWindow era={era} bare>
        <p>[Shadow extraction successful.]</p>
        <p className="mt-2">
          <Hl tone="purple">Rank: Standard</Hl>
        </p>
      </SystemWindow>
    </section>
  );
}
