"use client";

import { useState } from "react";

import gearCatalog from "@/data/gear.json";
import { GEAR_BY_ID, GearCard } from "@/components/hunter/GearCard";
import { HunterGate } from "@/components/hunter/HunterGate";
import { ScreenHeader } from "@/components/system/parts";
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
  const [groupId, setGroupId] = useState<string | null>(null);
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

  const shown = groups.filter((g) => g.items.length > 0);
  const current = shown.find((g) => g.id === groupId) ?? shown[0];

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <ScreenHeader
        eyebrow="Equipment"
        title="Gear"
        sub="Suggestions from your Status Checks"
        tiles={[
          { label: "Suggested", value: suggested.length, tone: suggested.length > 0 ? "text-sys-green" : undefined },
          { label: "Catalogue", value: gearCatalog.items.length },
        ]}
      />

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
        <div role="tablist" aria-label="Sort gear" className="mb-4 flex justify-center gap-2">
          {(["category", "class"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                setGroupId(null);
              }}
              className="sys-tab min-h-11 px-4 text-xs tracking-wider uppercase"
            >
              By {v}
            </button>
          ))}
        </div>
        {/* One group at a time, picked from a chip row, instead of one long list. */}
        <div className="mb-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Group">
          {shown.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === current.id}
              onClick={() => setGroupId(g.id)}
              className="sys-tab min-h-11 px-3 text-[0.7em] tracking-wider uppercase"
            >
              {g.label} · {g.items.length}
            </button>
          ))}
        </div>
        <ul className="space-y-2">
          {current.items.map((item) => (
            <GearCard key={item.id} item={item} source="gear-page" />
          ))}
        </ul>
      </SystemWindow>
    </main>
  );
}
