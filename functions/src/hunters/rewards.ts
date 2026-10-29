import { emptyCounters, newlyCleared, type HiddenCounters, type HiddenEvent } from "../program/hidden.js";
import { addXp, rankForLevel, xpToNext } from "../program/leveling.js";
import type { BoxType } from "../program/loot.js";
import { awakeningDayFor } from "../program/progression.js";
import { newlyUnlocked } from "../program/training.js";
import type { HunterDoc } from "./model.js";

/** Reward state read with defaults, so documents from earlier phases still work. */
export const countersOf = (h: HunterDoc): HiddenCounters => {
  const base = emptyCounters();
  return { ...base, ...(h.counters ?? {}), lifetime: { ...base.lifetime, ...(h.counters?.lifetime ?? {}) } };
};
export const boxesOf = (h: HunterDoc): Record<BoxType, number> => ({ random: 0, blessed: 0, ...(h.boxes ?? {}) });
export const walletOf = (h: HunterDoc) => ({ gold: 0, essence: 0, ...(h.wallet ?? {}) });
export const itemsOf = (h: HunterDoc) => ({ castleKeys: 0, elixirParts: 0, elixirs: 0, ...(h.items ?? {}) });
export const shieldsOf = (h: HunterDoc) => ({ streak: 0, penalty: 0, ...(h.shields ?? {}) });

export interface ClearedHidden {
  id: string;
  title: string;
  box: BoxType;
}

/**
 * Saves the counters and settles any hidden quest they (or `event`) now
 * satisfy (docs/PLAN.md → §4d): a title and a box each, exactly once. Writes
 * into `update`, merging with boxes another reward in the same call added.
 */
export function settleHidden(
  h: HunterDoc,
  counters: HiddenCounters,
  event: HiddenEvent,
  now: number,
  update: Record<string, unknown>,
): ClearedHidden[] {
  update.counters = counters;
  const cleared = newlyCleared(counters, event, h.hiddenCleared ?? {});
  if (cleared.length === 0) return [];

  const hiddenCleared = { ...(h.hiddenCleared ?? {}) };
  const titles = [...(h.titles ?? [])];
  const boxes = { ...((update.boxes as Record<BoxType, number> | undefined) ?? boxesOf(h)) };
  for (const q of cleared) {
    hiddenCleared[q.id] = { title: q.title, at: now };
    titles.push(q.title);
    boxes[q.reward.box] += 1;
  }
  update.hiddenCleared = hiddenCleared;
  update.titles = titles;
  update.boxes = boxes;
  return cleared.map((q) => ({ id: q.id, title: q.title, box: q.reward.box }));
}

/** XP from outside the daily quest (challenges, emergencies): the level-up fields to write. */
export function grantXp(h: HunterDoc, xp: number, now: number): { update: Record<string, unknown>; levelsGained: number } {
  const awakening = awakeningDayFor(h.awakeningStartedOn, h.currentQuestDate) !== null;
  const leveled = addXp(h.level, h.xp, xp, awakening);
  const unlockedEquipment = { ...(h.unlockedEquipment ?? {}) };
  for (const item of newlyUnlocked(h.level, leveled.level)) unlockedEquipment[item.id] = now;
  return {
    levelsGained: leveled.levelsGained,
    update: {
      level: leveled.level,
      xp: leveled.xp,
      nextLevelXp: xpToNext(leveled.level, awakening),
      freePoints: h.freePoints + leveled.freePointsGained,
      rank: rankForLevel(leveled.level),
      unlockedEquipment,
    },
  };
}
