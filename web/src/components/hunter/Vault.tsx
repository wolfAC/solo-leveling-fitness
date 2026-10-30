"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { BOX_NAME, LootList } from "@/components/hunter/RewardNotices";
import { Bar } from "@/components/system/parts";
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
      <ul className="space-y-1.5 text-[0.9em]">
        {(["random", "blessed"] as const).map((type) => (
          <li key={type}>
            <Bar
              icon={<BoxIcon blessed={type === "blessed"} waiting={boxes[type] > 0} />}
              label={<Hl tone={type === "blessed" ? "gold" : "purple"}>{BOX_NAME[type]}</Hl>}
              sub={`×${boxes[type]}`}
              value={
                boxes[type] > 0 ? (
                  <SystemButton small primary disabled={busy} onClick={() => open.mutate(type)}>
                    Open
                  </SystemButton>
                ) : undefined
              }
              state={boxes[type] > 0 ? "normal" : "locked"}
            />
          </li>
        ))}
        <li>
          <Bar label="Demon Castle Key" value={`×${items.castleKeys}`} state={items.castleKeys > 0 ? "normal" : "locked"} />
        </li>
        <li>
          <Bar
            label="Elixir of Life ingredient"
            sub={`×${items.elixirParts} · 3 make an Elixir`}
            value={
              items.elixirParts >= 3 ? (
                <SystemButton small primary disabled={busy} onClick={() => craft.mutate()}>
                  Craft
                </SystemButton>
              ) : undefined
            }
            state={items.elixirParts > 0 ? "normal" : "locked"}
          />
        </li>
        <li>
          <Bar label="Elixir of Life" value={`×${items.elixirs}`} state={items.elixirs > 0 ? "normal" : "locked"}>
            {items.elixirs > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <SystemButton small disabled={busy} onClick={() => drink.mutate("streak")}>
                  Protect streak
                </SystemButton>
                <SystemButton small disabled={busy} onClick={() => drink.mutate("penalty")}>
                  {hunter.penalty ? "Lift penalty" : "Ward off penalty"}
                </SystemButton>
              </div>
            )}
          </Bar>
        </li>
        {(shields.streak > 0 || shields.penalty > 0) && (
          <li className="pt-1 text-left text-[0.85em] text-sys-green">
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

/** Loot box glyph (SL11/012 reward window icon). */
function BoxIcon({ blessed, waiting }: { blessed: boolean; waiting: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`size-6 ${waiting ? "icon-wobble" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" aria-hidden style={{ color: blessed ? "var(--rank-gold)" : "var(--sys-purple-hl)" }}>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z M4 7.5 12 12l8-4.5 M12 12v9" />
    </svg>
  );
}
