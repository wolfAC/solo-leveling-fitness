"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/hunter/Avatar";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { Bar, NamePlate, ScreenHeader } from "@/components/system/parts";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { devRefreshBoards, getMyRank, type BoardEntry } from "@/lib/api";
import { usingEmulators } from "@/lib/auth";
import { countryName, type Hunter } from "@/lib/game";
import { useBoard } from "@/lib/hunter";

export default function RankingsPage() {
  return <HunterGate need="hunter">{({ user, hunter }) => <Rankings uid={user.uid} hunter={hunter!} />}</HunterGate>;
}

type Tab = "global" | "country" | "weekly";

/**
 * Hunter Rankings (docs/PLAN.md → §7), styled like the Hunter Association
 * board. Each tab reads one saved document (Decision 5); your own position
 * comes from getMyRank, cached for an hour on the server.
 */
function Rankings({ uid, hunter }: { uid: string; hunter: Hunter }) {
  const [tab, setTab] = useState<Tab>("global");
  const [profile, setProfile] = useState<BoardEntry | null>(null);
  const notices = useNoticeQueue();
  const queryClient = useQueryClient();
  const boardId = tab === "country" ? (hunter.country ? `country_${hunter.country}` : null) : tab;
  const board = useBoard(boardId);
  const mine = useQuery({ queryKey: ["myRank", uid], queryFn: () => getMyRank({}), staleTime: 10 * 60_000 });

  // "Your ranking has risen to #4,812." (§7), once per new position.
  const risen = mine.data && mine.data.global !== null && mine.data.previous !== null && mine.data.global < mine.data.previous;
  const push = notices.push;
  useEffect(() => {
    if (!risen || !mine.data) return;
    push(
      <SystemWindow title="Notice">
        <p>
          [Your ranking has risen to <Hl tone="gold">#{mine.data.global!.toLocaleString()}</Hl>.]
        </p>
      </SystemWindow>,
    );
  }, [risen, mine.data, push]);

  const refresh = useMutation({
    mutationFn: () => devRefreshBoards({}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["board"] }),
  });

  const entries = board.data?.entries ?? [];
  const metric = tab === "weekly" ? "weeklyXp" : "power";
  const myPosition = mine.data ? (tab === "global" ? mine.data.global : tab === "country" ? mine.data.country : mine.data.weekly) : null;

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 py-6 pb-28">
      <ScreenHeader
        eyebrow="Hunter Association"
        title="Hunter rankings"
        tiles={[
          { label: "Rank", value: hunter.rank, tone: "text-sys-gold" },
          // Mirrors functions/src/program/ranking.ts → power().
          { label: "Power", value: (Math.floor((hunter.ranked?.xp ?? 0) / 10) + (hunter.shadowPower ?? 0)).toLocaleString() },
          { label: "Week XP", value: (hunter.ranked?.week.xp ?? 0).toLocaleString() },
        ]}
      />

      <div role="tablist" aria-label="Board" className="mx-auto flex w-full max-w-[30rem] gap-2">
        {(
          [
            ["global", "Global"],
            ["country", hunter.country ? countryName(hunter.country) : "My country"],
            ["weekly", "This week"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 flex-1 truncate border px-2 text-xs tracking-wider uppercase ${
              tab === id ? "border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_8px_rgb(95_208_240/0.4)]" : "border-[var(--bar-rim)] bg-[var(--bar-fill)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "country" && !hunter.country ? (
        <SystemWindow title="Notice">
          <p>[Set your country on the Hunter page to join a country board.]</p>
        </SystemWindow>
      ) : board.isPending ? (
        <p className="text-center text-sm opacity-70">Loading the board…</p>
      ) : entries.length === 0 ? (
        <SystemWindow title="Notice">
          <p>[No ranked hunters yet. Only camera-, sensor- and GPS-verified training counts toward the rankings.]</p>
        </SystemWindow>
      ) : (
        <>
          <Podium entries={entries.slice(0, 3)} metric={metric} me={uid} onOpen={setProfile} />
          <ol className="mx-auto w-full max-w-[30rem] space-y-1.5" start={4} aria-label="Positions 4 and below">
            {entries.slice(3).map((e, i) => (
              <Row key={e.uid} position={i + 4} entry={e} metric={metric} me={e.uid === uid} onOpen={() => setProfile(e)} />
            ))}
          </ol>
          {board.data && (
            <p className="text-center text-[0.7rem] opacity-60">Updated {new Date(board.data.updatedAt).toLocaleTimeString()}</p>
          )}
        </>
      )}

      {usingEmulators && (
        <div className="flex justify-center">
          <SystemButton onClick={() => !refresh.isPending && refresh.mutate()}>Dev: refresh boards</SystemButton>
        </div>
      )}

      {/* Sits just above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 bg-void/90 px-4 py-2 backdrop-blur">
        <p className="mx-auto flex min-h-11 max-w-[30rem] items-center justify-between border border-[#9fe6ff] bg-[var(--bar-selected)] px-3 text-sm uppercase shadow-[0_0_10px_rgb(95_208_240/0.45)]">
          <span className="truncate">
            You · <span className="opacity-85">{hunter.displayName}</span>
          </span>
          <span className="font-mono">
            {mine.data?.flagged ? (
              <span className="text-penalty">Under review</span>
            ) : myPosition ? (
              `#${myPosition.toLocaleString()}`
            ) : tab === "country" && !hunter.country ? (
              "–"
            ) : (
              "…"
            )}
          </span>
        </p>
      </div>

      {profile && <Profile entry={profile} onClose={() => setProfile(null)} />}
      {notices.overlay}
    </main>
  );
}

const RANK_COLOR: Record<string, string> = {
  S: "var(--rank-gold)",
  A: "var(--shadow-purple-hl)",
  B: "var(--sys-glow)",
  C: "var(--gate-blue)",
  D: "var(--sys-border)",
  E: "var(--sys-border-dim)",
};

function Change({ change }: { change: number | null }) {
  if (change === null) return <span className="text-[0.65rem] text-sys-gold">NEW</span>;
  if (change === 0) return <span className="text-[0.7rem] opacity-50" aria-label="No change">–</span>;
  return change > 0 ? (
    <span className="text-[0.7rem] text-sys-green" aria-label={`Up ${change}`}>
      ▲{change}
    </span>
  ) : (
    <span className="text-[0.7rem] text-penalty" aria-label={`Down ${-change}`}>
      ▼{-change}
    </span>
  );
}

function Podium({
  entries,
  metric,
  me,
  onOpen,
}: {
  entries: BoardEntry[];
  metric: "power" | "weeklyXp";
  me: string;
  onOpen: (e: BoardEntry) => void;
}) {
  return (
    <ol className="mx-auto grid w-full max-w-[30rem] grid-cols-3 items-end gap-2" aria-label="Top three">
      {entries.map((e, i) => {
        const national = e.title === "National Level Hunter";
        return (
          <li key={e.uid} className={i === 0 ? "order-2" : i === 1 ? "order-1" : "order-3"}>
            <button type="button" onClick={() => onOpen(e)} className="block w-full">
              <NamePlate
                highlight={national ? "var(--shadow-purple-hl)" : e.uid === me ? "var(--sys-green)" : undefined}
                className={`flex flex-col items-center px-1.5 pb-2.5 ${i === 0 ? "pt-4" : "pt-2.5"}`}
              >
                <span className="font-mono text-sm text-[var(--plate-tan)]">No. {i + 1}</span>
                <Avatar hunter={{ rank: e.rank, stats: e.stats }} className={i === 0 ? "w-16" : "w-12"} />
                <span className="mt-1 w-full truncate text-[0.8rem] leading-tight">{e.displayName}</span>
                <span className="text-[0.7rem] leading-tight" style={{ color: RANK_COLOR[e.rank] }}>
                  {e.rank}-rank hunter
                </span>
                <span className="mt-1 font-mono text-xs font-normal opacity-90">{e[metric].toLocaleString()}</span>
                <Change change={e.change} />
              </NamePlate>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Row({
  position,
  entry,
  metric,
  me,
  onOpen,
}: {
  position: number;
  entry: BoardEntry;
  metric: "power" | "weeklyXp";
  me: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <Bar
        onClick={onOpen}
        state={me ? "selected" : "normal"}
        icon={
          <span className="text-xs font-bold" style={{ color: RANK_COLOR[entry.rank] }}>
            {entry.rank}
          </span>
        }
        label={
          <>
            <span className="mr-2 font-mono text-[0.85em] opacity-70">{position}</span>
            {entry.displayName}
          </>
        }
        sub={entry.title ?? undefined}
        value={
          <>
            <span className="block">{entry[metric].toLocaleString()}</span>
            <Change change={entry.change} />
          </>
        }
      />
    </li>
  );
}

const STAT_LABEL: Record<string, string> = {
  strength: "Strength",
  agility: "Agility",
  sense: "Sense",
  vitality: "Vitality",
  intelligence: "Intelligence",
};

/** A hunter's public profile (§7): only what the public ranking copy holds. */
function Profile({ entry, onClose }: { entry: BoardEntry; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4" role="dialog" aria-modal="true" aria-label={entry.displayName}>
      <div className="w-full">
        <SystemWindow title="Hunter" icon="none">
          <Avatar hunter={{ rank: entry.rank, stats: entry.stats }} className="mx-auto w-28" />
          <p className="mt-2 text-lg font-semibold">{entry.displayName}</p>
          {entry.title && <p className="text-[0.8em] text-sys-gold">[{entry.title}]</p>}
          <p className="mt-2 text-[0.85em]">
            Rank <Hl tone="green">{entry.rank}</Hl> · Lv {entry.level} · Power {entry.power.toLocaleString()}
            {entry.country && <> · {countryName(entry.country)}</>}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-[0.8em]">
            {Object.entries(STAT_LABEL).map(([key, label]) => (
              <div key={key} className="flex justify-between">
                <dt className="opacity-75">{label}</dt>
                <dd className="font-mono">{entry.stats[key as keyof typeof entry.stats]}</dd>
              </div>
            ))}
            <div className="flex justify-between">
              <dt className="opacity-75">Shadows</dt>
              <dd className="font-mono">{entry.shadowCount}</dd>
            </div>
          </dl>
          <div className="mt-6 flex justify-center">
            <SystemButton primary onClick={onClose}>
              Close
            </SystemButton>
          </div>
        </SystemWindow>
      </div>
    </div>
  );
}
