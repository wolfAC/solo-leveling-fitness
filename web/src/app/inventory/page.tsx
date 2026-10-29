"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";

import { EquipmentIcon } from "@/components/hunter/EquipmentIcon";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { Vault } from "@/components/hunter/Vault";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { rarityGlow } from "@/components/system/windows";
import { updateOwnedEquipment } from "@/lib/api";
import { ALL_EQUIPMENT, EXERCISE_LABEL, EXERCISES, type EquipmentItem, type Hunter } from "@/lib/game";

export default function InventoryPage() {
  return <HunterGate need="hunter">{({ hunter }) => <Inventory hunter={hunter!} />}</HunterGate>;
}

/**
 * The inventory (docs/PLAN.md → §7 Inventory): a manhwa-style item grid.
 * Locked items are silhouettes with their unlock level; tapping an item shows
 * its exercises and the owned toggle, which shapes tomorrow's quest.
 */
function Inventory({ hunter }: { hunter: Hunter }) {
  const notices = useNoticeQueue();
  const [selected, setSelected] = useState<string>(ALL_EQUIPMENT[0].id);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (owned: string[]) => updateOwnedEquipment({ owned }),
    onSuccess: () => setError(null),
    onError: (e) => setError(e instanceof Error ? e.message : "Could not save that."),
  });

  const owned = new Set(save.variables && save.isPending ? save.variables : hunter.ownedEquipment);
  const item = ALL_EQUIPMENT.find((e) => e.id === selected)!;
  const toggle = (id: string) => {
    const next = new Set(owned);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    save.mutate([...next]);
  };

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <Link href="/" className="mx-auto w-full max-w-[30rem] text-xs tracking-[0.2em] uppercase opacity-80 hover:opacity-100">
        ← Daily quest
      </Link>

      <Vault hunter={hunter} onNotice={notices.push} />

      <SystemWindow title="Inventory" icon="none">
        <ul className="grid grid-cols-4 gap-2" aria-label="Equipment">
          {ALL_EQUIPMENT.map((e) => {
            const unlocked = hunter.level >= e.unlockLevel;
            const has = e.ownedByDefault || owned.has(e.id);
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setSelected(e.id)}
                  aria-pressed={selected === e.id}
                  aria-label={`${e.label}${unlocked ? "" : `, unlocks at level ${e.unlockLevel}`}`}
                  className={`relative grid aspect-square w-full place-items-center bg-black/40 ${
                    selected === e.id ? "outline-2 outline-offset-2 outline-white" : ""
                  }`}
                  style={
                    unlocked
                      ? { border: `1px solid ${rarityGlow[e.rarity]}`, boxShadow: `inset 0 0 10px ${rarityGlow[e.rarity]}` }
                      : { border: "1px solid rgb(255 255 255 / 0.15)" }
                  }
                >
                  <EquipmentIcon id={e.id} className={`size-8 ${unlocked ? (has ? "" : "opacity-60") : "opacity-20"}`} />
                  {!unlocked && <span className="absolute bottom-0.5 text-[0.6rem] opacity-80">Lv {e.unlockLevel}</span>}
                  {unlocked && has && (
                    <span className="absolute right-1 top-1 size-1.5 rounded-full bg-sys-green" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </SystemWindow>

      <ItemDetail item={item} hunter={hunter} owned={item.ownedByDefault || owned.has(item.id)} busy={save.isPending} onToggle={toggle} />
      {error && (
        <p role="alert" className="text-center text-sm text-penalty">
          {error}
        </p>
      )}
      {notices.overlay}
    </main>
  );
}

function ItemDetail({
  item,
  hunter,
  owned,
  busy,
  onToggle,
}: {
  item: EquipmentItem;
  hunter: Hunter;
  owned: boolean;
  busy: boolean;
  onToggle: (id: string) => void;
}) {
  const unlocked = hunter.level >= item.unlockLevel;
  const exercises = EXERCISES.filter((ex) => ex.equipment.includes(item.id));

  return (
    <SystemWindow title="Item info" icon="none">
      <p className="text-sys-green">[Item: {item.label}]</p>
      <p className="mt-1 text-[0.75em] opacity-75">
        {item.rarity} · Unlocks at Lv {item.unlockLevel}
      </p>
      <p className="mt-3 text-[0.85em]">
        {!unlocked ? (
          <>[Locked. Reach level {item.unlockLevel}.]</>
        ) : owned ? (
          <>
            [<Hl tone="green">In use</Hl>: its exercises appear in your quests.]
          </>
        ) : (
          <>[Unlocked: acquire to use. Bodyweight stand-ins are used until then.]</>
        )}
      </p>
      {exercises.length > 0 && (
        <ul className="mt-4 space-y-1 text-left text-[0.8em]">
          {exercises.map((ex) => {
            const load = hunter.loads?.[ex.id];
            return (
              <li key={ex.id}>
                -{ex.label}
                {load && <span className="text-sys-gold"> · {load.kg} kg</span>}
                {ex.alt && <span className="block pl-2 text-[0.85em] normal-case opacity-70">Stand-in: {EXERCISE_LABEL.get(ex.alt)}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {!item.ownedByDefault && (
        <div className="mt-6 flex justify-center">
          <SystemButton primary={!owned} onClick={() => !busy && onToggle(item.id)}>
            {owned ? "I don't own this" : "I own this"}
          </SystemButton>
        </div>
      )}
      <p className="mt-3 text-[0.7em] normal-case opacity-70">Changes apply from tomorrow&apos;s quest.</p>
    </SystemWindow>
  );
}
