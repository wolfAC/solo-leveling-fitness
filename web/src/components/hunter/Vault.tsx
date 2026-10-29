"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { BOX_NAME, LootList } from "@/components/hunter/RewardNotices";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { craftElixir, drinkElixir, openBox, type BoxType, type Loot } from "@/lib/api";
import type { Hunter } from "@/lib/game";

/**
 * Rewards on hand (docs/PLAN.md → §4c): unopened boxes, Demon Castle keys,
 * Elixir of Life ingredients and Elixirs, and cosmetics. Every roll and
 * effect happens on the server.
 */
export function Vault({ hunter, onNotice }: { hunter: Hunter; onNotice: (...n: React.ReactNode[]) => void }) {
  const [error, setError] = useState<string | null>(null);
  const boxes = hunter.boxes ?? { random: 0, blessed: 0 };
  const items = hunter.items ?? { castleKeys: 0, elixirParts: 0, elixirs: 0 };
  const shields = hunter.shields ?? { streak: 0, penalty: 0 };
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "That didn't work.");

  const open = useMutation({
    mutationFn: (type: BoxType) => openBox({ type }),
    onSuccess: (loot: Loot, type) => {
      setError(null);
      onNotice(
        <SystemWindow title="Notice">
          <p className="mb-3">[{BOX_NAME[type]} opened.]</p>
          <LootList loot={loot} />
        </SystemWindow>,
      );
    },
    onError: fail,
  });
  const craft = useMutation({ mutationFn: () => craftElixir({}), onSuccess: () => setError(null), onError: fail });
  const drink = useMutation({
    mutationFn: (kind: "streak" | "penalty") => drinkElixir({ kind }),
    onSuccess: (r) => {
      setError(null);
      const text = {
        "streak-shield": "Your streak will survive the next missed day.",
        "penalty-lifted": "The Penalty Zone has been lifted.",
        "penalty-shield": "The next Penalty Zone will not open.",
      }[r.applied];
      onNotice(
        <SystemWindow title="Notice">
          <p>[Elixir of Life consumed.]</p>
          <p className="mt-2">[{text}]</p>
        </SystemWindow>,
      );
    },
    onError: fail,
  });

  const busy = open.isPending || craft.isPending || drink.isPending;

  return (
    <SystemWindow title="Items" icon="none">
      <ul className="space-y-3 text-left text-[0.85em]">
        {(["random", "blessed"] as const).map((type) => (
          <li key={type} className="flex items-center justify-between gap-3">
            <span>
              [<Hl tone={type === "blessed" ? "gold" : "green"}>{BOX_NAME[type]}</Hl>] ×{boxes[type]}
            </span>
            {boxes[type] > 0 && (
              <SystemButton primary onClick={() => !busy && open.mutate(type)}>
                Open
              </SystemButton>
            )}
          </li>
        ))}
        <li>[Demon Castle Key] ×{items.castleKeys}</li>
        <li className="flex items-center justify-between gap-3">
          <span>[Elixir of Life ingredient] ×{items.elixirParts}</span>
          {items.elixirParts >= 3 && (
            <SystemButton onClick={() => !busy && craft.mutate()}>Craft</SystemButton>
          )}
        </li>
        <li>
          [Elixir of Life] ×{items.elixirs}
          {items.elixirs > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              <SystemButton onClick={() => !busy && drink.mutate("streak")}>Protect streak</SystemButton>
              <SystemButton onClick={() => !busy && drink.mutate("penalty")}>
                {hunter.penalty ? "Lift the penalty" : "Ward off a penalty"}
              </SystemButton>
            </div>
          )}
        </li>
        {(shields.streak > 0 || shields.penalty > 0) && (
          <li className="text-[0.85em] text-sys-green">
            [Active: {shields.streak > 0 && `streak protection ×${shields.streak}`}
            {shields.streak > 0 && shields.penalty > 0 && ", "}
            {shields.penalty > 0 && `penalty ward ×${shields.penalty}`}]
          </li>
        )}
      </ul>
      {(hunter.cosmetics ?? []).length > 0 && (
        <>
          <Rule className="my-4" />
          <p className="text-[0.8em]">Cosmetics: {hunter.cosmetics!.map((c) => c.replace("-", " ")).join(", ")}</p>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[0.8em] text-penalty normal-case">
          {error}
        </p>
      )}
    </SystemWindow>
  );
}
