import type { ReactNode } from "react";

import { Hl, SystemWindow } from "@/components/system/SystemWindow";
import type { BoxType, ClearedHidden, Loot } from "@/lib/api";

export const BOX_NAME: Record<BoxType, string> = { random: "Random Box", blessed: "Blessed Random Box" };

/** "Hidden Quest cleared!" (docs/PLAN.md → §4d), one per quest. */
export function hiddenNotices(hidden: ClearedHidden[] | undefined): ReactNode[] {
  return (hidden ?? []).map((q) => (
    <SystemWindow key={q.id} title="Notice">
      <p>
        [<Hl tone="gold">Hidden Quest</Hl> cleared!]
      </p>
      <p className="mt-2">[{q.title}]</p>
      <p className="mt-2 text-[0.85em]">
        [Rewards: title &quot;{q.title}&quot;, {BOX_NAME[q.box]}]
      </p>
    </SystemWindow>
  ));
}

/** The manhwa's Overachievement reward notice (§4c). */
export function OverachievementNotice({ box }: { box: BoxType }) {
  return (
    <SystemWindow title="Notice">
      <p>[You have completed the daily quest beyond its requirements.]</p>
      <p className="mt-2">
        [Reward: <Hl tone={box === "blessed" ? "gold" : "green"}>{BOX_NAME[box]}</Hl>]
      </p>
      <p className="mt-2 text-[0.8em] opacity-80">[Open it in the inventory.]</p>
    </SystemWindow>
  );
}

/** What a box gave. */
export function LootList({ loot }: { loot: Loot }) {
  const lines = [
    loot.gold && `${loot.gold} gold`,
    loot.essence && `${loot.essence} shadow essence`,
    loot.statPoints && `${loot.statPoints} ability point`,
    loot.castleKeys && "Demon Castle Key",
    loot.elixirParts && "Elixir of Life ingredient",
    loot.cosmetic && `Cosmetic: ${loot.cosmetic.replace("-", " ")}`,
  ].filter(Boolean);
  return (
    <ul className="space-y-1">
      {lines.map((l) => (
        <li key={String(l)}>
          [<Hl tone="green">{l}</Hl>]
        </li>
      ))}
    </ul>
  );
}
