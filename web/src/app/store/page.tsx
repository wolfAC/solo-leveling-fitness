"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { loadOutfitThumbnail } from "@/components/avatar3d";
import { EmoteIcon } from "@/components/hunter/ExerciseIcon";
import { HunterGate } from "@/components/hunter/HunterGate";
import { MyAvatar } from "@/components/hunter/HunterAvatar";
import { SystemButton } from "@/components/system/SystemWindow";
import { buyCosmetic, equipCosmetic } from "@/lib/api";
import { DEFAULT_APPEARANCE, muscleFor } from "@/lib/avatar";
import {
  buyBlocker,
  cosmeticsOf,
  outfitLook,
  owns,
  shownTitle,
  TIER_ORDER,
  TIERS,
  titleName,
  unlockText,
  type AuraItem,
  type Cosmetic,
  type OutfitItem,
  type Slot,
  type Tier,
} from "@/lib/cosmetics";
import type { Hunter } from "@/lib/game";

export default function StorePage() {
  return <HunterGate need="hunter">{({ hunter }) => <Store hunter={hunter!} />}</HunterGate>;
}

const CHAMFER = "polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%, 0 12px)";

const TAB_ICON: Record<Slot, string> = {
  outfit: "M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.7-2 3-4 3S8.5 4.7 8 3z",
  aura: "M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5.5.8 1.2 1.5 2 2.5 2C11 7.5 11 5 12 3z",
  emote: "M12 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM6 6l4 4h4l4-4M12 10v5M12 15l-3 6M12 15l3 6",
  title: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
};

const TABS: { id: Slot; label: string }[] = [
  { id: "outfit", label: "Outfits" },
  { id: "aura", label: "Auras" },
  { id: "emote", label: "Emotes" },
  { id: "title", label: "Titles" },
];

/** One row of the store: a catalog item, or an earned title the catalog doesn't list. */
interface Entry {
  key: string;
  item: Cosmetic | null;
  name: string;
  about?: string;
  tier: Tier;
  owned: boolean;
}

const byTier = (a: Entry, b: Entry) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier);

function entriesFor(slot: Slot, hunter: Hunter): Entry[] {
  const items = cosmeticsOf(slot).map<Entry>((c) => ({
    key: c.id,
    item: c,
    name: slot === "title" ? titleName(hunter, c) : (c.name ?? c.id),
    about: (c as OutfitItem).about,
    tier: c.tier,
    owned: owns(hunter, c),
  }));
  if (slot !== "title") return items.sort(byTier);
  // Earned titles outside the catalog (weekly country titles) are legendary.
  const known = new Set(items.map((e) => e.name));
  const extra = (hunter.titles ?? [])
    .filter((t) => !known.has(t))
    .map<Entry>((t) => ({ key: `special:${t}`, item: null, name: t, tier: "legendary", owned: true }));
  // Titles: the ones you hold first, so the wearable list isn't buried under locked rows.
  return [...items, ...extra].sort((a, b) => Number(b.owned) - Number(a.owned) || byTier(a, b));
}

/**
 * The store and wardrobe (docs/PLAN.md → Phase 11). Tapping an item tries
 * it on the pinned 3D preview (emotes play); the bar at the bottom buys it
 * with gold or equips it. Locked items say how to earn them.
 */
function Store({ hunter }: { hunter: Hunter }) {
  const router = useRouter();
  const [tab, setTab] = useState<Slot>("outfit");
  const [selected, setSelected] = useState<string | null>(null);
  const [emote, setEmote] = useState<{ id: string; at: number } | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const gold = hunter.wallet?.gold ?? 0;

  const buy = useMutation({
    mutationFn: (id: string) => buyCosmetic({ id }),
    onSuccess: () => setMessage({ tone: "ok", text: "[Purchased. Equip it to wear it.]" }),
    onError: (e) => setMessage({ tone: "error", text: e instanceof Error ? e.message : "Could not buy that." }),
  });
  const equip = useMutation({
    mutationFn: (v: { slot: Slot; id: string | null }) => equipCosmetic(v),
    onSuccess: () => setMessage({ tone: "ok", text: "[Equipped.]" }),
    onError: (e) => setMessage({ tone: "error", text: e instanceof Error ? e.message : "Could not equip that." }),
  });

  const entries = entriesFor(tab, hunter);
  const current = entries.find((e) => e.key === selected) ?? null;
  const worn: Record<Slot, string | null> = {
    outfit: hunter.equipped?.outfit ?? "rank-attire",
    aura: hunter.equipped?.aura ?? "rank-aura",
    emote: hunter.equipped?.emote ?? null,
    title: shownTitle(hunter),
  };
  const isWorn = (e: Entry) => (tab === "title" ? worn.title === e.name : worn[tab] === e.key);

  // `at` only has to change to replay, so a counter will do.
  const play = (id: string) => setEmote((prev) => ({ id, at: (prev?.at ?? 0) + 1 }));
  const pick = (e: Entry) => {
    setSelected(e.key);
    setMessage(null);
    if (tab === "emote") play(e.key);
  };
  const switchTab = (t: Slot) => {
    setTab(t);
    setSelected(null);
    setMessage(null);
  };

  const look = {
    outfit: tab === "outfit" && current ? current.key : undefined,
    aura: tab === "aura" && current ? current.key : undefined,
  };
  const previewTitle = tab === "title" && current?.owned ? current.name : worn.title;

  const owned = entries.filter((e) => e.owned).length;
  const sections: { label: string; color?: string; items: Entry[] }[] =
    tab === "title"
      ? [
          { label: "Your titles", items: entries.filter((e) => e.owned) },
          { label: "To earn", items: entries.filter((e) => !e.owned) },
        ]
      : TIER_ORDER.map((t) => ({ label: TIERS[t].label, color: TIERS[t].color, items: entries.filter((e) => e.tier === t) }));

  return (
    <main className="mx-auto flex w-full max-w-[30rem] flex-1 flex-col gap-5 px-4 pb-48">
      {/* Pinned preview stage and section tabs. */}
      <div className="sticky top-0 z-20 -mx-4 bg-gradient-to-b from-[#05070d] from-90% to-transparent px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div style={{ filter: "drop-shadow(0 0 8px var(--win-halo))" }}>
          <div className="bg-[linear-gradient(90deg,rgb(84_178_220/0.35),var(--sys-line-peak)_50%,rgb(84_178_220/0.35))] p-px" style={{ clipPath: CHAMFER }}>
            <div
              className="relative"
              style={{ clipPath: CHAMFER, background: "radial-gradient(ellipse at 50% 85%, rgb(38 214 251 / 0.18), transparent 60%), linear-gradient(180deg, #0d2547, #050b18)" }}
            >
              <MyAvatar hunter={hunter} look={look} emote={emote} interactive className="h-[14rem] w-full" />
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-2.5 uppercase">
                <button
                  type="button"
                  aria-label="Back"
                  onClick={() => router.back()}
                  className="pointer-events-auto grid size-11 shrink-0 cursor-pointer place-items-center border border-[var(--bar-rim)] bg-[#081a33]/80 text-white/80 transition-colors hover:border-[var(--sys-line-peak)] hover:text-white"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="text-[0.58rem] tracking-[0.25em] text-[var(--sys-line-peak)]">Store</p>
                  <p className="truncate text-sm leading-tight font-semibold tracking-wide">{hunter.displayName}</p>
                  {previewTitle && <p className="truncate text-[0.6rem] tracking-wider text-sys-gold">[{previewTitle}]</p>}
                </div>
                <p className="flex shrink-0 items-center gap-1.5 border border-sys-gold/50 bg-black/50 px-2 py-1 font-mono text-sm text-sys-gold" aria-label={`${gold} gold`}>
                  <CoinIcon />
                  {gold.toLocaleString()}
                </p>
              </div>
            </div>
          </div>
        </div>
        <div role="tablist" aria-label="Store section" className="mt-2 grid grid-cols-4 border border-[var(--bar-rim)]/60 bg-[#081428] p-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={tab === t.id}
              onClick={() => switchTab(t.id)}
              className={`flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 text-[0.56rem] tracking-[0.15em] uppercase transition-colors ${
                tab === t.id
                  ? "bg-[var(--sys-line-peak)]/15 text-[var(--sys-line-peak)] shadow-[inset_0_-2px_0_var(--sys-line-peak)]"
                  : "text-white/55 hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={TAB_ICON[t.id]} />
              </svg>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <p className="-mt-2 flex items-center justify-between px-1 text-[0.6rem] tracking-[0.2em] uppercase opacity-60">
        <span>
          Owned {owned} / {entries.length}
        </span>
        <span>{tab === "emote" ? "Tap to play" : tab === "title" ? "Tap to select" : "Tap to try on"} · drag to turn</span>
      </p>

      {sections
        .filter((s) => s.items.length)
        .map((s) => (
          <section key={s.label}>
            <h2 className="mb-2 flex items-center gap-2 px-1 text-[0.6rem] tracking-[0.25em] uppercase" style={{ color: s.color ?? "var(--sys-line-peak)" }}>
              {s.color && <span aria-hidden="true" className="size-1.5 rotate-45" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />}
              {s.label}
              <span aria-hidden="true" className="h-px flex-1" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${s.color ?? "#5ecbfa"} 45%, transparent), transparent)` }} />
              <span className="font-mono tracking-normal opacity-70">{s.items.length}</span>
            </h2>
            {tab === "title" ? (
              <ul className="divide-y divide-white/[0.07] border border-[var(--bar-rim)]/60 bg-[rgb(8_20_40/0.72)]">
                {s.items.map((e) => (
                  <li key={e.key}>
                    <TitleRow entry={e} worn={isWorn(e)} selected={selected === e.key} onPick={() => pick(e)} />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {s.items.map((e) => (
                  <li key={e.key}>
                    <ItemCard entry={e} slot={tab} hunter={hunter} worn={isWorn(e)} selected={selected === e.key} onPick={() => pick(e)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

      {current && (
        <ActionBar
          entry={current}
          slot={tab}
          hunter={hunter}
          worn={isWorn(current)}
          busy={buy.isPending || equip.isPending}
          message={message}
          onBuy={() => current.item && buy.mutate(current.item.id)}
          onEquip={(id) => equip.mutate({ slot: tab, id })}
          onPlay={() => play(current.key)}
        />
      )}
    </main>
  );
}

function TierTag({ tier }: { tier: Tier }) {
  const t = TIERS[tier];
  return (
    <span className="text-[0.55rem] font-semibold tracking-[0.18em] uppercase" style={{ color: t.color }}>
      {t.label}
    </span>
  );
}

/** A short badge for a card: what it costs or what unlocks it (the action bar has the full text). */
function shortUnlock(c: Cosmetic): string {
  const u = c.unlock;
  switch (u.type) {
    case "default":
      return "Free";
    case "level":
      return `Lv ${u.level}`;
    case "rank":
      return `${u.rank} rank`;
    case "store":
      return u.gold.toLocaleString();
    case "hidden":
      return "Hidden";
    case "boss":
      return "Boss";
    case "box":
      return "Box";
    case "weekly":
      return "Top 10";
  }
}

/** Status line under an item: worn, owned, or how to get it. */
function Status({ entry, worn }: { entry: Entry; worn: boolean }) {
  if (worn) return <span className="text-sys-green">✓ Equipped</span>;
  if (entry.owned) return <span className="text-[var(--sys-line-peak)]">Owned</span>;
  const u = entry.item?.unlock;
  return (
    <span className={`flex items-center gap-1 ${u?.type === "store" ? "text-sys-gold" : "opacity-70"}`}>
      {u?.type === "store" ? <CoinIcon /> : <LockIcon />}
      {entry.item ? unlockText(entry.item) : ""}
    </span>
  );
}

function ItemCard({
  entry,
  slot,
  hunter,
  worn,
  selected,
  onPick,
}: {
  entry: Entry;
  slot: Slot;
  hunter: Hunter;
  worn: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  const color = TIERS[entry.tier].color;
  const forSale = entry.item?.unlock.type === "store";
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      aria-label={`${entry.name}, ${TIERS[entry.tier].label}, ${worn ? "equipped" : entry.owned ? "owned" : entry.item ? unlockText(entry.item) : ""}`}
      className="relative flex h-full w-full cursor-pointer flex-col border text-left uppercase transition-[box-shadow,border-color]"
      style={{
        borderColor: selected ? color : worn ? "var(--sys-green)" : `color-mix(in srgb, ${color} 30%, transparent)`,
        background: `linear-gradient(180deg, color-mix(in srgb, ${color} ${selected ? 20 : 9}%, transparent), rgb(5 10 20 / 0.7) 70%)`,
        boxShadow: selected ? `0 0 14px color-mix(in srgb, ${color} 55%, transparent)` : undefined,
      }}
    >
      <span className={`relative block ${entry.owned ? "" : "opacity-55 grayscale-[0.6]"}`}>
        <Swatch entry={entry} slot={slot} hunter={hunter} />
      </span>
      {/* Corner badge: equipped, owned or the price / lock. */}
      <span className="absolute top-1 right-1 flex items-center gap-1 bg-black/60 px-1 py-0.5 text-[0.52rem] tracking-wider">
        {worn ? (
          <span className="text-sys-green">✓</span>
        ) : entry.owned ? (
          <span aria-hidden="true" className="size-1.5 rotate-45 bg-[var(--sys-line-peak)]" />
        ) : forSale ? (
          <span className="flex items-center gap-0.5 font-mono text-sys-gold">
            <CoinIcon />
            {entry.item && shortUnlock(entry.item)}
          </span>
        ) : (
          <span className="flex items-center gap-0.5 opacity-80">
            <LockIcon />
            {entry.item && shortUnlock(entry.item)}
          </span>
        )}
      </span>
      <span className="block border-t px-1.5 pt-1 pb-1.5" style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}>
        <span className={`line-clamp-2 block min-h-[2.1em] text-[0.62rem] leading-tight font-semibold tracking-wide ${entry.owned ? "" : "opacity-70"}`}>{entry.name}</span>
      </span>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px]" style={{ background: color, boxShadow: `0 0 6px ${color}`, opacity: entry.owned ? 1 : 0.45 }} />
    </button>
  );
}

/** A small picture of the item: the real outfit on your avatar, the aura's glow, or the emote acted out. */
function Swatch({ entry, slot, hunter }: { entry: Entry; slot: Slot; hunter: Hunter }) {
  if (slot === "outfit") {
    const o = entry.item as OutfitItem;
    return (
      <span className="relative grid h-28 place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_90%,rgb(38_214_251/0.16),transparent_65%)]">
        <AvatarThumb hunter={hunter} style={o.style} palette={o.palette} name={entry.name} />
        {!o.style && <span className="absolute bottom-0.5 left-1 text-[0.45rem] tracking-[0.12em] opacity-70">Follows rank</span>}
      </span>
    );
  }
  if (slot === "aura") {
    const a = entry.item as AuraItem;
    const worn = outfitLook(hunter.equipped?.outfit);
    return (
      <span className="relative grid h-28 place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_90%,rgb(38_214_251/0.12),transparent_65%),rgb(0_0_0/0.3)]">
        <AvatarThumb hunter={hunter} style={worn?.style ?? 0} palette={worn?.palette} aura={a.colors ?? null} name={entry.name} />
        {!a.colors && <span className="absolute bottom-0.5 left-1 text-[0.45rem] tracking-[0.12em] opacity-70">Grows with rank</span>}
      </span>
    );
  }
  const worn = outfitLook(hunter.equipped?.outfit);
  return (
    <span className="relative grid h-28 place-items-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_90%,rgb(38_214_251/0.16),transparent_65%)]">
      <AvatarThumb hunter={hunter} style={worn?.style ?? 0} palette={worn?.palette} emote={entry.key} name={entry.name} />
      <EmoteIcon emote={entry.key} className="absolute bottom-0.5 left-0.5 size-6 text-[var(--sys-line-peak)] opacity-80" />
    </span>
  );
}

function TitleRow({ entry, worn, selected, onPick }: { entry: Entry; worn: boolean; selected: boolean; onPick: () => void }) {
  const color = TIERS[entry.tier].color;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left uppercase transition-colors hover:bg-white/[0.04]"
      style={{
        background: selected ? `linear-gradient(90deg, color-mix(in srgb, ${color} 20%, transparent), transparent 75%)` : undefined,
        boxShadow: selected ? `inset 2px 0 0 ${color}` : undefined,
      }}
    >
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rotate-45"
        style={{ background: entry.owned ? color : "transparent", border: `1px solid ${color}`, boxShadow: entry.owned ? `0 0 6px ${color}` : undefined }}
      />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[0.82rem] tracking-wide ${entry.owned ? "" : "opacity-60"}`} style={entry.owned ? { color } : undefined}>
          [{entry.name}]
        </span>
        <TierTag tier={entry.tier} />
      </span>
      <span className="shrink-0 text-right text-[0.6rem] tracking-wider">
        <Status entry={entry} worn={worn} />
      </span>
    </button>
  );
}

function ActionBar({
  entry,
  slot,
  hunter,
  worn,
  busy,
  message,
  onBuy,
  onEquip,
  onPlay,
}: {
  entry: Entry;
  slot: Slot;
  hunter: Hunter;
  worn: boolean;
  busy: boolean;
  message: { tone: "ok" | "error"; text: string } | null;
  onBuy: () => void;
  onEquip: (id: string | null) => void;
  onPlay: () => void;
}) {
  const color = TIERS[entry.tier].color;
  const item = entry.item;
  const forSale = item?.unlock.type === "store" && !entry.owned;
  const blocker = forSale && item ? buyBlocker({ ...hunter, wallet: { gold: hunter.wallet?.gold ?? 0 } }, item) : null;
  const equipId = slot === "title" ? entry.name : entry.key;

  let action: ReactNode;
  if (worn) {
    action =
      slot === "emote" || slot === "title" ? (
        <SystemButton small disabled={busy} onClick={() => onEquip(null)}>
          Remove
        </SystemButton>
      ) : (
        <span className="px-2 text-[0.7rem] tracking-[0.2em] text-sys-green uppercase">✓ Wearing</span>
      );
  } else if (entry.owned) {
    action = (
      <SystemButton small primary disabled={busy} onClick={() => onEquip(equipId)}>
        {slot === "emote" ? "Set signature" : "Equip"}
      </SystemButton>
    );
  } else if (forSale && item?.unlock.type === "store") {
    action = (
      <SystemButton small primary disabled={busy || !!blocker} onClick={onBuy}>
        <span className="flex items-center gap-1.5">
          Buy <CoinIcon /> {item.unlock.gold.toLocaleString()}
        </span>
      </SystemButton>
    );
  } else {
    action = (
      <span className="flex items-center gap-1.5 px-2 text-right text-[0.65rem] tracking-wider uppercase opacity-80">
        <LockIcon />
        {item ? unlockText(item) : ""}
      </span>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 animate-[sys-fade_200ms_ease-out] px-3">
      <div
        className="mx-auto max-w-[30rem] border bg-[#081a33]/95 px-3 py-2 backdrop-blur"
        style={{ borderColor: color, boxShadow: `0 0 14px color-mix(in srgb, ${color} 45%, transparent)` }}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 uppercase">
            <TierTag tier={entry.tier} />
            <p className="truncate text-[0.82rem] font-semibold tracking-wide">{slot === "title" ? `[${entry.name}]` : entry.name}</p>
            {entry.about && <p className="truncate text-[0.62rem] tracking-wide normal-case opacity-70">{entry.about}</p>}
          </div>
          {slot === "emote" && (
            <button
              type="button"
              aria-label={`Play ${entry.name}`}
              onClick={onPlay}
              className="grid size-11 shrink-0 cursor-pointer place-items-center border border-[var(--bar-rim)] bg-black/30 hover:border-[var(--sys-line-peak)]"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
                <path d="M7 4v16l13-8z" />
              </svg>
            </button>
          )}
          <div className="shrink-0">{action}</div>
        </div>
        {(blocker || message) && (
          <p role="status" className={`mt-1.5 text-[0.65rem] tracking-wider normal-case ${message?.tone === "ok" && !blocker ? "text-sys-green" : "text-penalty"}`}>
            {blocker ?? message?.text}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Your avatar drawn by the real 3D rig, in an outfit (and, for auras,
 * standing in the flame), so the card matches what you will wear. Drawn
 * once and cached; a soft glow until then.
 */
function AvatarThumb({
  hunter,
  style,
  palette,
  aura = null,
  emote,
  name,
}: {
  hunter: Hunter;
  style: number;
  palette?: Record<string, string>;
  aura?: readonly [string, string, string] | null;
  emote?: string;
  name: string;
}) {
  const appearance = hunter.appearance ?? DEFAULT_APPEARANCE;
  const muscle = muscleFor(hunter);
  const key = JSON.stringify([appearance, hunter.profile.bmi, muscle, hunter.rank, style, palette ?? null, aura, emote ?? null]);
  const [thumb, setThumb] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    let live = true;
    loadOutfitThumbnail()
      .then((draw) => draw({ appearance, bmi: hunter.profile.bmi, muscle, rank: hunter.rank, style, palette, aura, emote }))
      .then((url) => live && setThumb({ key, url }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` covers every input by value
  }, [key]);
  const url = thumb?.key === key ? thumb.url : null;
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing to optimise
    <img src={url} alt={emote ? `Your avatar doing ${name}` : aura ? `${name} around your avatar` : `${name} on your avatar`} className="h-full w-auto animate-[sys-fade_300ms_ease-out]" />
  ) : (
    <span aria-hidden="true" className="h-3/4 w-10 animate-pulse rounded-full bg-[radial-gradient(closest-side,rgb(94_203_250/0.3),transparent)]" />
  );
}

function CoinIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="#f3c95a" stroke="#8a6410" strokeWidth="1" />
      <path d="M8 4.5v7M6 6.2c0-.8.9-1.2 2-1.2s2 .5 2 1.3-1 1.1-2 1.2-2 .5-2 1.3.9 1.3 2 1.3 2-.4 2-1.2" fill="none" stroke="#8a6410" strokeWidth="0.9" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}
