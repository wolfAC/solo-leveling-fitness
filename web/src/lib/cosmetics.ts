import catalog from "@/data/cosmetics.json";

/**
 * Cosmetics (docs/PLAN.md → Phase 11): outfits, auras, emotes and titles,
 * each with a tier and one way to unlock it. Ownership is worked out from
 * the hunter's own state (level, rank, hidden quests, bosses, titles), plus
 * `cosmetics` for what was bought or dropped from a box. Gold only; nothing
 * is sold for real money. Mirrors functions/src/program/cosmetics.ts.
 */

export type Tier = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic";
export type Slot = "outfit" | "aura" | "emote" | "title";
export type Rank = "E" | "D" | "C" | "B" | "A" | "S";

export type Unlock =
  | { type: "default" }
  | { type: "level"; level: number }
  | { type: "rank"; rank: Rank }
  | { type: "store"; gold: number; minLevel?: number }
  | { type: "hidden"; quest: string }
  | { type: "boss"; boss: string }
  | { type: "box" }
  | { type: "weekly"; title: string };

export interface Cosmetic {
  id: string;
  slot: Slot;
  /** Absent for hidden-quest titles: the name is the quest's, revealed when cleared. */
  name?: string;
  tier: Tier;
  unlock: Unlock;
}

/** What ownership depends on; a subset of HunterDoc. */
export interface Owner {
  level: number;
  rank: string;
  cosmetics?: string[];
  titles?: string[];
  hiddenCleared?: Record<string, { title: string; at: number }>;
  bosses?: { finished: string[]; defeated: Record<string, unknown> };
}

/** Equipped looks; null or absent means the default. `emote` is the signature emote others see. */
export interface Equipped {
  outfit?: string | null;
  aura?: string | null;
  emote?: string | null;
  title?: string | null;
}

const RANKS: Rank[] = ["E", "D", "C", "B", "A", "S"];

/**
 * One-way key for a hidden quest id (32-bit FNV-1a, hex), so the public
 * catalog never names hidden quests; matched against the quests a hunter
 * has cleared.
 */
export function questKey(id: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(id)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The cleared hidden quest behind a key, if this hunter cleared it. */
const clearedFor = (h: Owner, key: string) => Object.entries(h.hiddenCleared ?? {}).find(([id]) => questKey(id) === key)?.[1] ?? null;
const SLOT_KEYS: Record<Slot, "outfits" | "auras" | "emotes" | "titles"> = {
  outfit: "outfits",
  aura: "auras",
  emote: "emotes",
  title: "titles",
};

export const COSMETICS_CATALOG = catalog;

export const COSMETICS: Cosmetic[] = (Object.keys(SLOT_KEYS) as Slot[]).flatMap((slot) =>
  (catalog[SLOT_KEYS[slot]] as Omit<Cosmetic, "slot">[]).map((c) => ({ ...c, slot })),
);
const BY_ID = new Map(COSMETICS.map((c) => [c.id, c]));

export const cosmeticById = (id: string) => BY_ID.get(id) ?? null;

/** Ids that Blessed Boxes can drop (loot.ts). */
export const BOX_COSMETICS = COSMETICS.filter((c) => c.unlock.type === "box").map((c) => c.id);

const bossBeaten = (h: Owner, boss: string) => {
  const done = [...(h.bosses?.finished ?? []), ...Object.keys(h.bosses?.defeated ?? {})];
  return boss === "any" ? done.length > 0 : done.includes(boss);
};

/** Whether the hunter has this item, by its unlock rule. */
export function owns(h: Owner, c: Cosmetic): boolean {
  const u = c.unlock;
  switch (u.type) {
    case "default":
      return true;
    case "level":
      return h.level >= u.level;
    case "rank":
      return RANKS.indexOf(h.rank as Rank) >= RANKS.indexOf(u.rank);
    case "store":
    case "box":
      return (h.cosmetics ?? []).includes(c.id);
    case "hidden":
      return clearedFor(h, u.quest) !== null;
    case "boss":
      return bossBeaten(h, u.boss);
    case "weekly":
      return (h.titles ?? []).includes(u.title);
  }
}

/**
 * Titles the hunter can wear: catalog titles they own, by display name, plus
 * any earned title the catalog doesn't list (such as "Top Hunter of IN").
 */
export function ownedTitleNames(h: Owner): string[] {
  const names = new Set<string>();
  for (const c of COSMETICS) {
    if (c.slot !== "title" || !owns(h, c)) continue;
    const name = c.unlock.type === "hidden" ? clearedFor(h, c.unlock.quest)?.title : c.name;
    if (name) names.add(name);
  }
  for (const t of h.titles ?? []) names.add(t);
  return [...names];
}

/** Why the hunter can't buy this, or null if they can. */
export function buyBlocker(h: Owner & { wallet?: { gold: number } }, c: Cosmetic): string | null {
  if (c.unlock.type !== "store") return "This item isn't sold. Earn it instead.";
  if (owns(h, c)) return "You already own this.";
  if (c.unlock.minLevel && h.level < c.unlock.minLevel) return `Reach level ${c.unlock.minLevel} to buy this.`;
  if ((h.wallet?.gold ?? 0) < c.unlock.gold) return "Not enough gold.";
  return null;
}

/** The public title: the one the hunter chose if they still hold it, else their latest. */
export function shownTitle(h: Owner & { equipped?: Equipped }): string | null {
  const chosen = h.equipped?.title;
  if (chosen && ownedTitleNames(h).includes(chosen)) return chosen;
  return h.titles?.length ? h.titles[h.titles.length - 1] : null;
}

/** Tier of a title this hunter holds, by name; earned titles outside the catalog are legendary. */
export function titleTierOf(h: Owner, name: string): Tier {
  for (const c of COSMETICS) {
    if (c.slot !== "title") continue;
    const n = c.unlock.type === "hidden" ? clearedFor(h, c.unlock.quest)?.title : c.name;
    if (n === name) return c.tier;
  }
  return "legendary";
}

/* ------------------------------------------------------------- web only */

export const TIERS = catalog.tiers as Record<Tier, { label: string; color: string }>;
export const TIER_ORDER: Tier[] = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];

export interface OutfitItem extends Cosmetic {
  slot: "outfit";
  about: string;
  /** 0 follows the rank; 1–5 is the rig's outfit cut. */
  style: number;
  palette?: Record<string, string>;
}
export interface AuraItem extends Cosmetic {
  slot: "aura";
  about: string;
  /** Mote colour A, mote colour B, ground and shell colour. */
  colors?: [string, string, string];
}

export const cosmeticsOf = <S extends Slot>(slot: S) => COSMETICS.filter((c) => c.slot === slot);

/** How to get an item the hunter doesn't have yet, in a few words. */
export function unlockText(c: Cosmetic): string {
  const u = c.unlock;
  switch (u.type) {
    case "default":
      return "Free";
    case "level":
      return `Reach level ${u.level}`;
    case "rank":
      return `Reach ${u.rank} rank`;
    case "store":
      return u.minLevel ? `${u.gold.toLocaleString()} gold · Lv ${u.minLevel}+` : `${u.gold.toLocaleString()} gold`;
    case "hidden":
      return "Clear a hidden quest";
    case "boss":
      return u.boss === "any" ? "Defeat any boss" : `Defeat ${bossName(u.boss)}`;
    case "box":
      return "Blessed Box drop";
    case "weekly":
      return "Top 10 of the week";
  }
}

const BOSS_NAMES: Record<string, string> = { igris: "Igris", beru: "Beru", kasaka: "Kasaka", tusk: "Tusk", kaisel: "Kaisel", iron: "Iron", tank: "Tank" };
const bossName = (id: string) => BOSS_NAMES[id] ?? id;

/** A title's display name for this hunter: hidden ones read "???" until cleared. */
export function titleName(h: Owner, c: Cosmetic): string {
  if (c.unlock.type === "hidden") return clearedFor(h, c.unlock.quest)?.title ?? "???";
  return c.name ?? "???";
}


/** The rig's outfit for an outfit id (null = follow the rank). */
export function outfitLook(id: string | null | undefined): { style: number; palette?: Record<string, string> } | null {
  const c = id ? (cosmeticById(id) as OutfitItem | null) : null;
  if (!c || c.slot !== "outfit" || !c.style) return null;
  return { style: c.style, palette: c.palette };
}

/** An aura cosmetic's colours (null = the rank's own). */
export function auraColors(id: string | null | undefined): [string, string, string] | null {
  const c = id ? (cosmeticById(id) as AuraItem | null) : null;
  return c && c.slot === "aura" && c.colors ? c.colors : null;
}
