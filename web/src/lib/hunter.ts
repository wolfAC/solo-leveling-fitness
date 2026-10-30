"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect } from "react";

import { firebase } from "@/lib/firebase";
import type { BoardEntry } from "@/lib/api";
import type { Hunter, InboxItem, Party, Quest, Raid, Shadow, WeighIn } from "@/lib/game";

/**
 * Live Firestore document mirrored into the query cache. The listener is the
 * only writer, so screens read it like any other query; `null` means the
 * document does not exist.
 */
function useLiveDoc<T>(key: readonly unknown[], path: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!path) return;
    return onSnapshot(
      doc(firebase().db, path),
      (snap) => queryClient.setQueryData(key, snap.exists() ? (snap.data() as T) : null),
      (error) => {
        console.error(`Listening to ${path} failed`, error);
        queryClient.setQueryData(key, null);
      },
    );
    // `key` is derived from `path`, so `path` alone identifies the listener.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, queryClient]);

  return useQuery<T | null>({
    queryKey: key,
    queryFn: () => new Promise<T | null>(() => {}),
    enabled: path !== null,
    staleTime: Infinity,
  });
}

export function useHunter(uid: string | null) {
  return useLiveDoc<Hunter>(["hunter", uid], uid ? `hunters/${uid}` : null);
}

export function useQuest(uid: string | null, date: string | null) {
  return useLiveDoc<Quest>(["quest", uid, date], uid && date ? `hunters/${uid}/dailyQuests/${date}` : null);
}

/** Weigh-ins, newest first: a one-off read, refreshed after each new weigh-in. */
export function useWeighIns(uid: string | null) {
  return useQuery<WeighIn[]>({
    queryKey: ["weighIns", uid],
    enabled: uid !== null,
    queryFn: async () => {
      const q = query(collection(firebase().db, `hunters/${uid}/weighIns`), orderBy("date", "desc"), limit(26));
      return (await getDocs(q)).docs.map((d) => d.data() as WeighIn);
    },
  });
}

/** The last few weeks of daily quests, newest first, for the streak calendar. Refetched when today's status changes. */
export function useQuestHistory(uid: string | null, days: number, todayStatus: string | undefined) {
  return useQuery<Pick<Quest, "date" | "status">[]>({
    queryKey: ["questHistory", uid, days, todayStatus],
    enabled: uid !== null,
    queryFn: async () => {
      const q = query(collection(firebase().db, `hunters/${uid}/dailyQuests`), orderBy("date", "desc"), limit(days));
      return (await getDocs(q)).docs.map((d) => {
        const data = d.data() as Quest;
        return { date: data.date, status: data.status };
      });
    },
    staleTime: 5 * 60_000,
  });
}

/** A live Firestore query mirrored into the query cache, like useLiveDoc. */
function useLiveList<T>(key: readonly unknown[], build: (() => ReturnType<typeof query>) | null) {
  const queryClient = useQueryClient();
  const enabled = build !== null;

  useEffect(() => {
    if (!build) return;
    return onSnapshot(
      build(),
      (snap) => queryClient.setQueryData(key, snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T)),
      (error) => {
        console.error(`Listening to ${String(key)} failed`, error);
        queryClient.setQueryData(key, []);
      },
    );
    // `key` identifies the query; `build` is recreated every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, String(key), queryClient]);

  return useQuery<T[]>({
    queryKey: key,
    queryFn: () => new Promise<T[]>(() => {}),
    enabled,
    staleTime: Infinity,
  });
}

/** The shadow army (docs/PLAN.md → §6), strongest first. */
export function useShadows(uid: string | null) {
  return useLiveList<Shadow>(
    ["shadows", uid],
    uid ? () => query(collection(firebase().db, `hunters/${uid}/shadows`), orderBy("power", "desc")) : null,
  );
}

/** Raids still waiting to be claimed. */
export function useRaids(uid: string | null) {
  return useLiveList<Raid>(
    ["raids", uid],
    uid ? () => query(collection(firebase().db, `hunters/${uid}/raids`), where("status", "==", "active")) : null,
  );
}

export interface Board {
  board: string;
  weekId: string;
  entries: BoardEntry[];
  updatedAt: number;
}

/**
 * One saved leaderboard (docs/PLAN.md → Decision 5): a single document read,
 * refreshed on the server every 10 minutes, so it is cached for 5.
 */
export function useBoard(id: string | null) {
  return useQuery<Board | null>({
    queryKey: ["board", id],
    enabled: id !== null,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const snap = await getDoc(doc(firebase().db, "leaderboard", id!));
      return snap.exists() ? (snap.data() as Board) : null;
    },
  });
}

/** The hunter's party, live; members may read it (firestore.rules). */
export function useParty(partyId: string | null | undefined) {
  return useLiveDoc<Party>(["party", partyId], partyId ? `parties/${partyId}` : null);
}

/** Preset messages and party invites, newest first. */
export function useInbox(uid: string | null) {
  return useLiveList<InboxItem>(
    ["inbox", uid],
    uid ? () => query(collection(firebase().db, `hunters/${uid}/inbox`), orderBy("at", "desc"), limit(20)) : null,
  );
}
