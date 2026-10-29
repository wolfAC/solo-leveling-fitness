"use client";

import Link from "next/link";
import { useState } from "react";

import gearCatalog from "@/data/gear.json";
import { GEAR_BY_ID, GearCard } from "@/components/hunter/GearCard";
import { HunterGate } from "@/components/hunter/HunterGate";
import { SystemWindow } from "@/components/system/SystemWindow";
import type { Hunter } from "@/lib/game";

type View = "category" | "class";

const CATEGORY_LABEL: Record<string, string> = {
  shoes: "Shoes",
  support: "Support",
  grip: "Grip",
  recovery: "Recovery",
  apparel: "Apparel",
};

export default function GearPage() {
  return <HunterGate need="hunter">{({ hunter }) => <Gear hunter={hunter!} />}</HunterGate>;
}

function Gear({ hunter }: { hunter: Hunter }) {
  const [view, setView] = useState<View>("category");
  const suggested = (hunter.suggestedGear ?? []).map((id) => GEAR_BY_ID.get(id)).filter((g) => g !== undefined);

  const groups =
    view === "category"
      ? Object.entries(CATEGORY_LABEL).map(([id, label]) => ({
          id,
          label,
          items: gearCatalog.items.filter((g) => g.category === id),
        }))
      : gearCatalog.classes.map((c) => ({
          id: c.id,
          label: `${c.label} class`,
          items: gearCatalog.items.filter((g) => g.hunterClass === c.id),
        }));

  return (
    <main className="flex flex-1 flex-col gap-8 px-4 py-6">
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>

      {suggested.length > 0 && (
        <SystemWindow title="Suggested" icon="none">
          <p className="mb-4 text-[0.8em]">[From your recent status checks.]</p>
          <ul className="space-y-2">
            {suggested.map((item) => (
              <GearCard key={item.id} item={item} source="gear-page" />
            ))}
          </ul>
        </SystemWindow>
      )}

      <SystemWindow title="Shop" icon="none">
        <div role="tablist" aria-label="Sort gear" className="mb-6 flex justify-center gap-2">
          {(["category", "class"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`min-h-11 px-4 text-xs font-semibold tracking-wider uppercase ${
                view === v ? "bg-[#5fd0f0] text-[#05213f] [text-shadow:none]" : "border border-white/70"
              }`}
            >
              By {v}
            </button>
          ))}
        </div>
        <div className="space-y-6">
          {groups
            .filter((g) => g.items.length > 0)
            .map((group) => (
              <section key={group.id}>
                <h3 className="mb-2 text-left text-[0.8em] text-sys-green">{group.label}</h3>
                <ul className="space-y-2">
                  {group.items.map((item) => (
                    <GearCard key={item.id} item={item} source="gear-page" />
                  ))}
                </ul>
              </section>
            ))}
        </div>
      </SystemWindow>
    </main>
  );
}
