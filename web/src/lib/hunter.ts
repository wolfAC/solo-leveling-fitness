"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect } from "react";

import { firebase } from "@/lib/firebase";
import type { Hunter, Quest, Raid, Shadow, WeighIn } from "@/lib/game";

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
