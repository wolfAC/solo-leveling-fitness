"use client";

import { useSyncExternalStore } from "react";

import { readMuted, writeMuted } from "@/lib/penaltySound";

/**
 * This device's preferences (Settings, Phase 12): reminders, haptics and
 * the 3D avatar's quality. Kept in localStorage, since they are about the
 * phone, not the hunter; the game works the same if storage is blocked.
 */
export interface Prefs {
  /** Daily quest warning, and how many hours before the reset it rings. */
  questReminder: boolean;
  questLeadHours: 1 | 3 | 6;
  penaltyReminder: boolean;
  emergencyReminder: boolean;
  bodyCheckReminder: boolean;
  haptics: boolean;
  /** "saver" renders the 3D avatar at 1× density and 20 fps. */
  avatarQuality: "high" | "saver";
  /** The slow turntable spin on avatars you aren't dragging. */
  avatarSpin: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  questReminder: true,
  questLeadHours: 3,
  penaltyReminder: true,
  emergencyReminder: true,
  bodyCheckReminder: true,
  haptics: true,
  avatarQuality: "high",
  avatarSpin: true,
};

const KEY = "hunter-prefs";
const listeners = new Set<() => void>();
let cached: Prefs | null = null;

function load(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Current preferences, readable outside React (haptics, notifications). */
export function getPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  cached ??= load();
  return cached;
}

export function setPrefs(patch: Partial<Prefs>): void {
  cached = { ...getPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    // Blocked storage: the change lasts until the page closes.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cached = load();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS);
}

/* The Penalty Zone's sound has its own key (penaltySound.ts); exposed here for Settings. */
const soundListeners = new Set<() => void>();
export function setPenaltySound(on: boolean): void {
  writeMuted(!on);
  soundListeners.forEach((l) => l());
}
export function usePenaltySound(): boolean {
  return useSyncExternalStore(
    (l) => {
      soundListeners.add(l);
      return () => soundListeners.delete(l);
    },
    () => !readMuted(),
    () => true,
  );
}
