"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";

import { EquipmentIcon } from "@/components/hunter/EquipmentIcon";
import { ExerciseIcon, motionFor } from "@/components/hunter/ExerciseIcon";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { BOX_NAME, LootList } from "@/components/hunter/RewardNotices";
import { SystemWindow } from "@/components/system/SystemWindow";
import { rarityGlow } from "@/components/system/windows";
import { craftElixir, drinkElixir, openBox, updateOwnedEquipment, type BoxType, type Loot } from "@/lib/api";
import { ALL_EQUIPMENT, EXERCISE_LABEL, EXERCISES, type EquipmentItem, type Hunter, type Rarity } from "@/lib/game";

export default function InventoryPage() {
  return <HunterGate need="hunter">{({ hunter }) => <Inventory hunter={hunter!} />}</HunterGate>;
}

const CHAMFER = "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)";
const CARD: CSSProperties = {
  clipPath: CHAMFER,
  background: "radial-gradient(ellipse at 50% 0%, rgb(94 203 250 / 0.16), transparent 65%), linear-gradient(180deg, #0d2547, #071328)",
};

const ICON = {
  key: "M15 4a5 5 0 1 1-4.6 7L4 17.4V20h3v-2h2v-2h2l1.4-1.4A5 5 0 0 1 15 4zM16.5 7.5h.01",
  flask: "M9 3h6M10 3v6l-5.4 9.2A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.7-2.8L14 9V3M7 15h10",
  herb: "M12 21V11M12 11c0-4 3-7 7-7 0 4-3 7-7 7zM12 14c0-3-2.5-5.5-6-5.5 0 3.5 2.5 5.5 6 5.5",
  shield: "M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4",
  store: "M4 8h16l-1.5 12h-13zM9 8V6a3 3 0 0 1 6 0v2",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2",
  check: "M5 12.5 10 17l9-10",
};

/** Tile names that fit a quarter-width slot. */
const SHORT: Record<string, string> = { "resistance-bands": "Bands", "ab-wheel-parallettes": "Ab wheel", "adjustable-bench": "Bench", barbell: "Barbell" };

const RARITY_TEXT: Record<Rarity, string> = { ...rarityGlow, base: "rgb(255 255 255 / 0.6)" };

/**
 * The inventory (docs/PLAN.md → §7 Inventory): loot on hand (boxes, keys and
 * the Elixir of Life, every roll and effect on the server), then the home-gym
 * grid. Locked items show their unlock level; tapping an item shows its
 * exercises and the owned switch, which shapes tomorrow's quest.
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
  const has = (e: EquipmentItem) => !!e.ownedByDefault || owned.has(e.id);
  const item = ALL_EQUIPMENT.find((e) => e.id === selected)!;
  const toggle = (id: string) => {
    const next = new Set(owned);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    save.mutate([...next]);
  };
  const gold = hunter.wallet?.gold ?? 0;

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6">
      <header className="flex items-end justify-between gap-3 pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] uppercase">
        <div>
          <p className="text-[0.65rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Player</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-wide" style={{ textShadow: "0 0 10px rgb(94 203 250 / 0.35)" }}>
            Inventory
          </h1>
        </div>
        <p className="flex items-center gap-1.5 border border-sys-gold/50 bg-black/40 px-2.5 py-1 font-mono text-sm text-sys-gold" aria-label={`${gold} gold`}>
          <CoinIcon />
          {gold.toLocaleString()}
        </p>
      </header>

      <GymCard hunter={hunter} has={has} />

      <LootGroup hunter={hunter} onNotice={notices.push} onError={setError} />

      <section>
        <h2 className="mb-2 px-1 text-[0.62rem] tracking-[0.25em] text-[var(--sys-line-peak)] uppercase">Home gym</h2>
        <ul className="grid grid-cols-4 gap-2" aria-label="Equipment">
          {ALL_EQUIPMENT.map((e) => (
            <li key={e.id}>
              <GearTile item={e} unlocked={hunter.level >= e.unlockLevel} owned={has(e)} selected={selected === e.id} onSelect={() => setSelected(e.id)} />
            </li>
          ))}
        </ul>
        <ItemDetail item={item} hunter={hunter} owned={has(item)} busy={save.isPending} onToggle={toggle} />
        {error && (
          <p role="alert" className="mt-2 px-1 text-[0.72rem] text-[var(--color-penalty)]">
            {error}
          </p>
        )}
      </section>
      {notices.overlay}
    </main>
  );
}

/** Home-gym progress: unlocked and owned counts, a rarity strip, and the next unlock. */
function GymCard({ hunter, has }: { hunter: Hunter; has: (e: EquipmentItem) => boolean }) {
  const unlocked = ALL_EQUIPMENT.filter((e) => hunter.level >= e.unlockLevel);
  const inUse = unlocked.filter(has).length;
  const next = ALL_EQUIPMENT.find((e) => hunter.level < e.unlockLevel);
  const from = unlocked.at(-1)?.unlockLevel ?? 1;
  const pct = next ? Math.min(1, (hunter.level - from) / (next.unlockLevel - from)) : 1;

  return (
    <section className="relative overflow-hidden border border-[var(--bar-rim)] p-4 uppercase" style={CARD}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[0.6rem] tracking-[0.25em] opacity-60">Equipment unlocked</p>
          <p className="mt-1 font-mono text-3xl leading-none font-semibold">
            {unlocked.length}
            <span className="text-base opacity-50">/{ALL_EQUIPMENT.length}</span>
          </p>
          <p className="mt-2 text-[0.66rem] tracking-wider text-sys-green">{inUse} in your quests</p>
        </div>
        {next ? (
          <div className="flex items-center gap-3 text-right">
            <div>
              <p className="text-[0.55rem] tracking-[0.2em] opacity-60">Next unlock</p>
              <p className="mt-0.5 max-w-28 text-[0.75rem] leading-tight tracking-wide">{next.label}</p>
              <p className="mt-0.5 font-mono text-[0.7rem] text-sys-gold">Lv {next.unlockLevel}</p>
            </div>
            <div className="relative grid size-14 shrink-0 place-items-center">
              <span
                aria-hidden="true"
                className="absolute inset-[14%] rotate-45 border bg-[var(--slot-fill)]"
                style={{ borderColor: RARITY_TEXT[next.rarity], boxShadow: `0 0 12px ${rarityGlow[next.rarity]}` }}
              />
              <EquipmentIcon id={next.id} still className="relative size-6 text-white/45" />
            </div>
          </div>
        ) : (
          <p className="text-[0.7rem] tracking-wider text-sys-gold">[Home gym complete]</p>
        )}
      </div>

      {next && (
        <div className="mt-4">
          <div className="flex justify-between text-[0.58rem] tracking-[0.2em] opacity-60">
            <span>Lv {hunter.level}</span>
            <span>{next.unlockLevel - hunter.level} levels to go</span>
          </div>
          <div className="mt-1 h-1.5 border border-white/10 bg-black/40">
            <div className="h-full bg-[var(--sys-line-peak)]" style={{ width: `${pct * 100}%`, boxShadow: "0 0 8px var(--sys-line-peak)" }} />
          </div>
        </div>
      )}

      <ol className="mt-4 flex gap-1" aria-label="Unlock path">
        {ALL_EQUIPMENT.map((e) => {
          const open = hunter.level >= e.unlockLevel;
          return (
            <li
              key={e.id}
              title={`${e.label} · Lv ${e.unlockLevel}`}
              className="h-1 flex-1 -skew-x-[30deg]"
              style={{ background: open ? RARITY_TEXT[e.rarity] : "rgb(255 255 255 / 0.1)", boxShadow: open ? `0 0 6px ${rarityGlow[e.rarity]}` : undefined }}
            />
          );
        })}
      </ol>
    </section>
  );
}

/** Rewards on hand (docs/PLAN.md → §4c): boxes, Demon Castle keys and the Elixir of Life. */
function LootGroup({ hunter, onNotice, onError }: { hunter: Hunter; onNotice: (...n: ReactNode[]) => void; onError: (msg: string | null) => void }) {
  const boxes = hunter.boxes ?? { random: 0, blessed: 0 };
  const items = hunter.items ?? { castleKeys: 0, elixirParts: 0, elixirs: 0 };
  const shields = hunter.shields ?? { streak: 0, penalty: 0 };
  const fail = (e: unknown) => onError(e instanceof Error ? e.message : "That didn't work.");

  const open = useMutation({
    mutationFn: (type: BoxType) => openBox({ type }),
    onSuccess: (loot: Loot, type) => {
      onError(null);
      onNotice(
        <SystemWindow title="Notice">
          <p className="mb-3">[{BOX_NAME[type]} opened.]</p>
          <LootList loot={loot} />
        </SystemWindow>,
      );
    },
    onError: fail,
  });
  const craft = useMutation({ mutationFn: () => craftElixir({}), onSuccess: () => onError(null), onError: fail });
  const drink = useMutation({
    mutationFn: (kind: "streak" | "penalty") => drinkElixir({ kind }),
    onSuccess: (r) => {
      onError(null);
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
    <section>
      <h2 className="mb-2 px-1 text-[0.62rem] tracking-[0.25em] text-[var(--sys-line-peak)] uppercase">Loot</h2>
      <div className="grid grid-cols-2 gap-2">
        {(["random", "blessed"] as const).map((type) => (
          <BoxCard key={type} type={type} count={boxes[type]} busy={busy} onOpen={() => open.mutate(type)} />
        ))}
      </div>

      <div className="mt-2 divide-y divide-white/[0.07] border border-[var(--bar-rim)]/60 bg-[rgb(8_20_40/0.72)] uppercase">
        <Row icon={ICON.key} label="Demon Castle Key" sub="Opens the next castle floor" count={items.castleKeys} />
        <Row
          icon={ICON.herb}
          label="Elixir ingredients"
          sub={<Pips have={items.elixirParts} need={3} />}
          count={items.elixirParts}
          action={
            items.elixirParts >= 3 ? (
              <RowButton disabled={busy} onClick={() => craft.mutate()}>
                Craft
              </RowButton>
            ) : undefined
          }
        />
        <Row icon={ICON.flask} label="Elixir of Life" sub="Protects your streak or wards off a penalty" count={items.elixirs} tone="gold">
          {items.elixirs > 0 && (
            <div className="grid grid-cols-2 gap-2 px-3 pb-3">
              <RowButton wide disabled={busy} onClick={() => drink.mutate("streak")}>
                Protect streak
              </RowButton>
              <RowButton wide disabled={busy} onClick={() => drink.mutate("penalty")}>
                {hunter.penalty ? "Lift penalty" : "Ward off penalty"}
              </RowButton>
            </div>
          )}
        </Row>
        {(shields.streak > 0 || shields.penalty > 0) && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
            <span className="text-[0.6rem] tracking-[0.2em] opacity-60">Active</span>
            {shields.streak > 0 && <ShieldChip label={`Streak guard ×${shields.streak}`} />}
            {shields.penalty > 0 && <ShieldChip label={`Penalty ward ×${shields.penalty}`} />}
          </div>
        )}
        <Link href="/store/" className="flex min-h-12 items-center gap-3 px-3 py-2 transition-colors hover:bg-white/[0.04]">
          <IconBox d={ICON.store} tone="border-sys-gold/35 bg-sys-gold/10 text-sys-gold" />
          <span className="min-w-0 flex-1">
            <span className="block text-[0.8rem] tracking-wide">Outfits, emotes & titles</span>
            <span className="block text-[0.64rem] normal-case opacity-60">In the Store</span>
          </span>
          <Glyph d="M9 6l6 6-6 6" className="size-4 opacity-50" />
        </Link>
      </div>
    </section>
  );
}

function BoxCard({ type, count, busy, onOpen }: { type: BoxType; count: number; busy: boolean; onOpen: () => void }) {
  const blessed = type === "blessed";
  const color = blessed ? "var(--rank-gold)" : "var(--sys-purple-hl)";
  const tint = blessed ? "rgb(240 200 90 / 0.18)" : "rgb(180 120 255 / 0.2)";
  return (
    <div
      className="relative flex flex-col items-center border px-2 pt-3 pb-2 text-center uppercase"
      style={{
        clipPath: CHAMFER,
        borderColor: count > 0 ? color : "rgb(255 255 255 / 0.12)",
        background: `radial-gradient(ellipse at 50% 30%, ${count > 0 ? tint : "transparent"}, transparent 70%), linear-gradient(180deg, #0d2547, #071328)`,
      }}
    >
      <span className="absolute top-2 right-2.5 font-mono text-sm" style={{ color: count > 0 ? color : undefined, opacity: count > 0 ? 1 : 0.4 }}>
        ×{count}
      </span>
      <BoxIcon blessed={blessed} waiting={count > 0} />
      <p className="mt-1 text-[0.7rem] leading-tight tracking-wider" style={{ color: count > 0 ? color : undefined, opacity: count > 0 ? 1 : 0.5 }}>
        {BOX_NAME[type]}
      </p>
      <button
        type="button"
        disabled={busy || count === 0}
        onClick={onOpen}
        className="mt-2.5 min-h-10 w-full cursor-pointer border text-[0.7rem] tracking-[0.2em] uppercase transition-colors disabled:cursor-default disabled:opacity-35"
        style={{ borderColor: color, color, background: count > 0 ? tint : "transparent" }}
      >
        {count > 0 ? "Open" : "None yet"}
      </button>
    </div>
  );
}

/** Loot box glyph (SL11/012 reward window icon). */
function BoxIcon({ blessed, waiting }: { blessed: boolean; waiting: boolean }) {
  const color = blessed ? "var(--rank-gold)" : "var(--sys-purple-hl)";
  return (
    <svg
      viewBox="0 0 24 24"
      className={`size-12 ${waiting ? "icon-wobble" : "opacity-35"}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinejoin="round"
      aria-hidden
      style={{ color, filter: waiting ? `drop-shadow(0 0 6px ${color})` : undefined }}
    >
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z M4 7.5 12 12l8-4.5 M12 12v9" />
      {blessed && <path d="M12 5.2v3.2M10.4 6.8h3.2" />}
    </svg>
  );
}

function Row({
  icon,
  label,
  sub,
  count,
  action,
  tone,
  children,
}: {
  icon: string;
  label: string;
  sub?: ReactNode;
  count: number;
  action?: ReactNode;
  tone?: "gold";
  children?: ReactNode;
}) {
  const empty = count === 0;
  return (
    <div>
      <div className={`flex min-h-14 items-center gap-3 px-3 py-2 ${empty ? "opacity-55" : ""}`}>
        <IconBox d={icon} tone={tone === "gold" && !empty ? "border-sys-gold/35 bg-sys-gold/10 text-sys-gold" : undefined} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.8rem] tracking-wide">{label}</span>
          {sub && <span className="mt-0.5 block text-[0.64rem] normal-case opacity-70">{sub}</span>}
        </span>
        {action}
        <span className="w-8 text-right font-mono text-sm">×{count}</span>
      </div>
      {children}
    </div>
  );
}

function RowButton({ children, onClick, disabled, wide = false }: { children: ReactNode; onClick: () => void; disabled?: boolean; wide?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-10 cursor-pointer border border-[var(--sys-line-peak)]/45 bg-[var(--sys-line-peak)]/10 text-[0.68rem] tracking-[0.15em] text-[var(--sys-line-peak)] uppercase transition-colors hover:bg-[var(--sys-line-peak)]/20 disabled:opacity-40 ${
        wide ? "w-full" : "px-3"
      }`}
    >
      {children}
    </button>
  );
}

/** Ingredient progress toward the next Elixir. */
function Pips({ have, need }: { have: number; need: number }) {
  const shown = have % need === 0 && have > 0 ? need : have % need;
  return (
    <span className="flex items-center gap-1.5">
      {Array.from({ length: need }, (_, i) => (
        <span key={i} className={`size-2 rotate-45 border ${i < shown ? "border-sys-green bg-sys-green" : "border-white/30"}`} />
      ))}
      <span className="ml-1">{have >= need ? "Ready to craft" : `${need - shown} more for an Elixir`}</span>
    </span>
  );
}

function ShieldChip({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1 border border-sys-green/40 bg-sys-green/10 px-2 py-0.5 text-[0.62rem] tracking-wider text-sys-green">
      <Glyph d={ICON.shield} className="size-3.5" />
      {label}
    </span>
  );
}

/** One home-gym slot: the item, a rarity strip, and its state in the corner. */
function GearTile({ item, unlocked, owned, selected, onSelect }: { item: EquipmentItem; unlocked: boolean; owned: boolean; selected: boolean; onSelect: () => void }) {
  const color = RARITY_TEXT[item.rarity];
  const lit = unlocked && owned;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${item.label}, ${item.rarity}${!unlocked ? `, unlocks at level ${item.unlockLevel}` : owned ? ", in use" : ", not owned"}`}
      className={`relative flex w-full cursor-pointer flex-col border bg-[rgb(8_20_40/0.72)] transition-colors ${selected ? "border-white" : "border-[var(--bar-rim)]/60 hover:border-[var(--bar-rim)]"}`}
      style={selected ? { boxShadow: `0 0 0 1px ${color}, 0 0 14px ${rarityGlow[item.rarity]}` } : undefined}
    >
      <span className="relative grid aspect-square w-full place-items-center">
        {lit && <span aria-hidden="true" className="absolute inset-0 opacity-45" style={{ background: `radial-gradient(circle at 50% 50%, ${rarityGlow[item.rarity]}, transparent 55%)` }} />}
        <EquipmentIcon id={item.id} still={!unlocked} className={`relative size-8 ${!unlocked ? "text-white/20" : owned ? "" : "text-white/55"}`} />
        <span className="absolute top-1 right-1">
          {!unlocked ? (
            <span className="flex items-center gap-0.5 bg-black/55 px-1 font-mono text-[0.58rem] text-white/70">
              <Glyph d={ICON.lock} className="size-2.5" />
              {item.unlockLevel}
            </span>
          ) : owned ? (
            <span className="grid size-4 place-items-center bg-sys-green/85 text-black">
              <Glyph d={ICON.check} className="size-3" />
            </span>
          ) : null}
        </span>
      </span>
      <span className="h-0.5 w-full" style={{ background: unlocked ? color : "rgb(255 255 255 / 0.08)" }} />
      <span className={`block truncate px-1 py-1 text-[0.56rem] tracking-wider uppercase ${unlocked ? "opacity-85" : "opacity-40"}`}>{SHORT[item.id] ?? item.label}</span>
    </button>
  );
}

function ItemDetail({ item, hunter, owned, busy, onToggle }: { item: EquipmentItem; hunter: Hunter; owned: boolean; busy: boolean; onToggle: (id: string) => void }) {
  const unlocked = hunter.level >= item.unlockLevel;
  const exercises = EXERCISES.filter((ex) => ex.equipment.includes(item.id));
  const color = RARITY_TEXT[item.rarity];
  const status = !unlocked ? "Locked" : owned ? "In use" : "Not owned";

  return (
    <div className="mt-3 divide-y divide-white/[0.07] border border-[var(--bar-rim)]/60 bg-[rgb(8_20_40/0.72)] uppercase" aria-live="polite">
      <div className="flex items-center gap-3 p-3" style={{ background: `linear-gradient(90deg, ${rarityGlow[item.rarity]}22, transparent 70%)` }}>
        <span className="grid size-14 shrink-0 place-items-center border bg-[var(--slot-fill)]" style={{ borderColor: color, boxShadow: unlocked ? `inset 0 0 12px ${rarityGlow[item.rarity]}` : undefined }}>
          <EquipmentIcon id={item.id} still={!unlocked} className={`size-9 ${unlocked ? "" : "text-white/30"}`} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.95rem] leading-tight font-semibold tracking-wide">{item.label}</p>
          <p className="mt-1 text-[0.62rem] tracking-[0.2em]">
            <span style={{ color }}>{item.rarity}</span>
            <span className="opacity-50"> · Lv {item.unlockLevel}</span>
          </p>
        </div>
        <span
          className={`shrink-0 border px-2 py-0.5 text-[0.6rem] tracking-[0.15em] ${
            !unlocked ? "border-white/20 text-white/55" : owned ? "border-sys-green/50 bg-sys-green/10 text-sys-green" : "border-sys-gold/45 text-sys-gold"
          }`}
        >
          {status}
        </span>
      </div>

      {!unlocked ? (
        <div className="flex min-h-14 items-center gap-3 px-3 py-2">
          <IconBox d={ICON.lock} tone="border-white/15 bg-white/5 text-white/60" />
          <span className="text-[0.72rem] normal-case opacity-75">
            Reach level {item.unlockLevel} to unlock · {item.unlockLevel - hunter.level} to go
          </span>
        </div>
      ) : item.ownedByDefault ? (
        <p className="px-3 py-3 text-[0.68rem] normal-case opacity-70">Always with you. These exercises are in your quests.</p>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={owned}
          disabled={busy}
          onClick={() => onToggle(item.id)}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-white/[0.04] disabled:opacity-60"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[0.8rem] tracking-wide uppercase">I own this</span>
            <span className="block text-[0.64rem] normal-case opacity-60">{owned ? "Its exercises join your quests from tomorrow" : "Bodyweight stand-ins are used until you have it"}</span>
          </span>
          <Switch on={owned} />
        </button>
      )}

      {exercises.length > 0 && (
        <div className="px-3 pt-2.5 pb-1">
          <p className="text-[0.58rem] tracking-[0.25em] opacity-55">Exercises · {exercises.length}</p>
          <ul className="divide-y divide-white/[0.05]">
            {exercises.map((ex) => {
              const load = hunter.loads?.[ex.id];
              return (
                <li key={ex.id} className={`flex min-h-12 items-center gap-3 py-1.5 ${unlocked ? "" : "opacity-45"}`}>
                  <ExerciseIcon motion={motionFor({ id: ex.id, label: ex.label, exerciseId: ex.id })} className="size-8 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.76rem] tracking-wide">{ex.label}</span>
                    {ex.alt && <span className="block truncate text-[0.62rem] normal-case opacity-55">Stand-in: {EXERCISE_LABEL.get(ex.alt)}</span>}
                  </span>
                  {load && <span className="font-mono text-[0.75rem] text-sys-gold">{load.kg} kg</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-block h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? "border-sys-green bg-sys-green/35" : "border-white/20 bg-white/5"}`}
      style={on ? { boxShadow: "0 0 8px rgb(80 220 140 / 0.35)" } : undefined}
    >
      <span className={`absolute top-[3px] size-4 rounded-full transition-[left,background-color] duration-200 ${on ? "left-[19px] bg-sys-green" : "left-[3px] bg-white/60"}`} />
    </span>
  );
}

function CoinIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.25" stroke="currentColor" />
      <circle cx="8" cy="8" r="3.5" fill="none" stroke="currentColor" />
    </svg>
  );
}

function Glyph({ d, className = "size-[18px]" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
function IconBox({ d, tone }: { d: string; tone?: string }) {
  return (
    <span className={`grid size-8 shrink-0 place-items-center border ${tone ?? "border-[var(--sys-line-peak)]/30 bg-[var(--sys-line-peak)]/10 text-[var(--sys-line-peak)]"}`}>
      <Glyph d={d} />
    </span>
  );
}
