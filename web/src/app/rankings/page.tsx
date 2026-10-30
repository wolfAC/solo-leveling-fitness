"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";

import { PublicAvatar } from "@/components/hunter/HunterAvatar";
import { HunterGate } from "@/components/hunter/HunterGate";
import { useNoticeQueue } from "@/components/hunter/NoticeQueue";
import { ScreenHeader, StatTile } from "@/components/system/parts";
import { Hl, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { devRefreshBoards, getMyRank, type BoardEntry } from "@/lib/api";
import { usingEmulators } from "@/lib/auth";
import { cosmeticById, COSMETICS, TIERS, type Tier } from "@/lib/cosmetics";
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
  const unit = tab === "weekly" ? "XP" : "PW";
  const myPosition = mine.data ? (tab === "global" ? mine.data.global : tab === "country" ? mine.data.country : mine.data.weekly) : null;
  const myIndex = entries.findIndex((e) => e.uid === uid);
  // The gap to the hunter one place above, when both are on the board.
  const ahead = myIndex > 0 ? entries[myIndex - 1][metric] - entries[myIndex][metric] + 1 : null;
  const myValue = myIndex >= 0 ? entries[myIndex][metric] : null;
  const tabs = [
    ["global", "Global"],
    ["country", hunter.country ? countryName(hunter.country) : "Country"],
    ["weekly", "This week"],
  ] as const;
  const tabIndex = tabs.findIndex(([id]) => id === tab);

  return (
    <main className="flex flex-1 flex-col gap-6 px-4 pb-40">
      <ScreenHeader
        eyebrow="Hunter Association"
        title="Hunter rankings"
        tiles={[
          { label: "Position", value: myPosition ? `#${myPosition.toLocaleString()}` : "–", tone: "text-sys-gold" },
          // Mirrors functions/src/program/ranking.ts → power().
          { label: "Power", value: (Math.floor((hunter.ranked?.xp ?? 0) / 10) + (hunter.shadowPower ?? 0)).toLocaleString() },
          { label: "Week XP", value: (hunter.ranked?.week.xp ?? 0).toLocaleString() },
        ]}
      />

      <SystemWindow title="Leaderboard" icon="none">
        <div className="-mx-[7%] space-y-5">
          {/* Segmented tabs with a sliding highlight. */}
          <div role="tablist" aria-label="Board" className="relative grid grid-cols-3 border border-[var(--bar-rim)] bg-[var(--slot-fill)] p-1">
            <span
              aria-hidden="true"
              className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] border border-[#9fe6ff] bg-[var(--bar-selected)] shadow-[0_0_10px_rgb(95_208_240/0.45)] transition-transform duration-300 ease-out"
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            {tabs.map(([id, label]) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`relative min-h-10 cursor-pointer truncate px-2 text-[0.68rem] tracking-[0.15em] uppercase transition-opacity ${tab === id ? "" : "opacity-65 hover:opacity-100"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "country" && !hunter.country ? (
            <Empty>[Set your country on the Program page to join a country board.]</Empty>
          ) : board.isPending ? (
            <p className="py-6 text-center text-sm opacity-70">Loading the board…</p>
          ) : entries.length === 0 ? (
            <Empty>[No ranked hunters yet. Only camera-, sensor- and GPS-verified training counts toward the rankings.]</Empty>
          ) : (
            <>
              <Podium entries={entries.slice(0, 3)} metric={metric} unit={unit} me={uid} onOpen={setProfile} />
              {entries.length > 3 && (
                <ol className="divide-y divide-white/[0.07] border border-[var(--bar-rim)]/60 bg-[rgb(5_12_28/0.45)]" aria-label="Positions 4 and below">
                  {entries.slice(3).map((e, i) => (
                    <Row key={e.uid} position={i + 4} entry={e} metric={metric} unit={unit} me={e.uid === uid} onOpen={() => setProfile(e)} />
                  ))}
                </ol>
              )}
              <div className="flex items-center justify-center gap-3 text-[0.65rem] tracking-wider uppercase opacity-60">
                {board.data && <span>Updated {new Date(board.data.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
                {usingEmulators && (
                  <button type="button" className="min-h-8 cursor-pointer underline underline-offset-2" onClick={() => !refresh.isPending && refresh.mutate()}>
                    Dev: refresh
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </SystemWindow>

      {/* Your standing, pinned just above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-30 px-4">
        <div
          className="mx-auto flex min-h-14 max-w-[30rem] items-center gap-3 border border-[#9fe6ff]/80 bg-[#071a33]/95 px-3 py-2 uppercase backdrop-blur"
          style={{ boxShadow: "0 0 14px var(--win-halo)" }}
        >
          <span className="min-w-12 font-mono text-xl font-semibold text-sys-gold" style={{ textShadow: "0 0 8px rgb(240 200 90 / 0.45)" }}>
            {mine.data?.flagged ? "–" : myPosition ? `#${myPosition.toLocaleString()}` : tab === "country" && !hunter.country ? "–" : "…"}
          </span>
          <RankGem rank={hunter.rank} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[0.8rem] tracking-wide">{hunter.displayName}</span>
            <span className="block truncate text-[0.62rem] tracking-wider opacity-70">
              {mine.data?.flagged ? (
                <span className="text-penalty">Under review</span>
              ) : ahead !== null ? (
                <>
                  <span className="text-sys-green">+{ahead.toLocaleString()} {unit}</span> to pass #{myIndex}
                </>
              ) : myIndex === 0 ? (
                "Top of the board"
              ) : (
                "Your standing"
              )}
            </span>
          </span>
          {myValue !== null && (
            <span className="font-mono text-sm">
              {myValue.toLocaleString()} <span className="text-[0.6rem] opacity-60">{unit}</span>
            </span>
          )}
        </div>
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

/** Podium medal colours: gold, silver, bronze. */
const MEDAL = ["#f3c95a", "#cfd8e6", "#d48a55"];

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-2 py-4 text-center text-[0.85em] opacity-80">{children}</p>;
}

/** Hunter rank letter in a small glowing diamond, coloured by rank. */
function RankGem({ rank, size = "size-8" }: { rank: string; size?: string }) {
  const color = RANK_COLOR[rank];
  return (
    <span className={`relative grid shrink-0 place-items-center ${size}`} aria-label={`Rank ${rank}`}>
      <span aria-hidden="true" className="absolute inset-[14%] rotate-45 border bg-[var(--slot-fill)]" style={{ borderColor: color, boxShadow: `0 0 6px ${color}` }} />
      <span className="relative text-[0.7rem] font-bold" style={{ color }}>
        {rank}
      </span>
    </span>
  );
}

function Change({ change }: { change: number | null }) {
  if (change === null) return <span className="text-[0.6rem] tracking-wider text-sys-gold">NEW</span>;
  if (change === 0) return <span className="text-[0.65rem] opacity-50" aria-label="No change">–</span>;
  return change > 0 ? (
    <span className="text-[0.65rem] text-sys-green" aria-label={`Up ${change}`}>
      ▲{change}
    </span>
  ) : (
    <span className="text-[0.65rem] text-penalty" aria-label={`Down ${-change}`}>
      ▼{-change}
    </span>
  );
}

/** Top three on stepped pedestals: 2 · 1 · 3, the winner tallest and crowned. */
function Podium({
  entries,
  metric,
  unit,
  me,
  onOpen,
}: {
  entries: BoardEntry[];
  metric: "power" | "weeklyXp";
  unit: string;
  me: string;
  onOpen: (e: BoardEntry) => void;
}) {
  const STEP = ["h-24", "h-16", "h-12"];
  return (
    <ol className="grid grid-cols-3 items-end gap-1.5 pt-2" aria-label="Top three">
      {entries.map((e, i) => {
        const medal = MEDAL[i];
        const isMe = e.uid === me;
        return (
          <li key={e.uid} className={i === 0 ? "order-2" : i === 1 ? "order-1" : "order-3"}>
            <button
              type="button"
              onClick={() => onOpen(e)}
              aria-label={`Number ${i + 1}, ${e.displayName}, ${e.rank}-rank, ${e[metric].toLocaleString()} ${unit}`}
              className="group flex w-full cursor-pointer flex-col items-center"
            >
              {i === 0 && (
                <svg viewBox="0 0 24 14" className="mb-0.5 w-7" fill={medal} aria-hidden="true" style={{ filter: `drop-shadow(0 0 4px ${medal})` }}>
                  <path d="M2 13 1 3l6 4 5-6 5 6 6-4-1 10H2Z" />
                </svg>
              )}
              <div className="relative">
                <span aria-hidden="true" className="absolute inset-x-1 bottom-0 h-3 rounded-[50%] blur-md" style={{ background: medal, opacity: 0.45 }} />
                <PublicAvatar entry={e} className={`relative w-24 transition-transform group-hover:-translate-y-0.5 ${i === 0 ? "h-40" : "h-32"}`} />
              </div>
              <span className={`mt-1 w-full truncate px-0.5 text-center text-[0.72rem] leading-tight tracking-wide uppercase ${isMe ? "text-sys-green" : ""}`}>
                {e.displayName}
              </span>
              <span className="mt-0.5 font-mono text-[0.72rem]">
                {e[metric].toLocaleString()} <span className="text-[0.55rem] opacity-60">{unit}</span>
              </span>
              {/* Pedestal */}
              <div
                className={`relative mt-1.5 flex w-full flex-col items-center justify-start gap-1 border-x border-t pt-1.5 ${STEP[i]}`}
                style={{
                  borderColor: medal,
                  background: `linear-gradient(180deg, color-mix(in srgb, ${medal} 28%, transparent), transparent)`,
                  boxShadow: `0 -4px 14px -6px ${medal}`,
                }}
              >
                <span className="font-mono text-2xl leading-none font-bold" style={{ color: medal, textShadow: `0 0 8px ${medal}` }}>
                  {i + 1}
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-[0.6rem] font-bold" style={{ color: RANK_COLOR[e.rank] }}>
                    {e.rank}
                  </span>
                  <Change change={e.change} />
                </span>
              </div>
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
  unit,
  me,
  onOpen,
}: {
  position: number;
  entry: BoardEntry;
  metric: "power" | "weeklyXp";
  unit: string;
  me: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-h-14 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-white/5 ${
          me ? "bg-[var(--bar-selected)] shadow-[inset_3px_0_0_var(--sys-line-peak)]" : ""
        }`}
      >
        <span className="w-7 shrink-0 text-center font-mono text-sm opacity-75">{position}</span>
        <RankGem rank={entry.rank} />
        <span className="min-w-0 flex-1 uppercase">
          <span className={`block truncate text-[0.8rem] tracking-wide ${me ? "text-sys-green" : ""}`}>
            {entry.displayName}
            {me && <span className="ml-1.5 text-[0.6rem] opacity-80">(you)</span>}
          </span>
          <span className="block truncate text-[0.62rem] tracking-wider opacity-60">
            {entry.title ?? `Lv ${entry.level}`}
          </span>
        </span>
        <span className="shrink-0 text-right leading-tight">
          <span className="block font-mono text-sm">
            {entry[metric].toLocaleString()} <span className="text-[0.55rem] opacity-60">{unit}</span>
          </span>
          <Change change={entry.change} />
        </span>
      </button>
    </li>
  );
}

/** Public title tiers by name; hidden-quest titles aren't named in the catalog, so they read as legendary. */
const TITLE_TIER = new Map<string, Tier>(COSMETICS.filter((c) => c.slot === "title" && c.name).map((c) => [c.name!, c.tier]));

const STAT_LABEL: Record<string, string> = {
  strength: "STR",
  agility: "AGI",
  sense: "SEN",
  vitality: "VIT",
  intelligence: "INT",
};

/** A hunter's public profile (§7): only what the public ranking copy holds. */
function Profile({ entry, onClose }: { entry: BoardEntry; onClose: () => void }) {
  // Their signature emote plays when the profile opens; tap the avatar's button to replay.
  const signature = entry.look?.emote ?? null;
  const [emote, setEmote] = useState<{ id: string; at: number } | null>(signature ? { id: signature, at: 1 } : null);
  const titleColor = entry.title ? TIERS[entry.titleTier ?? TITLE_TIER.get(entry.title) ?? "legendary"].color : undefined;
  return (
    <div
      className="fixed inset-0 z-50 flex animate-[sys-fade_200ms_ease-out] items-center justify-center bg-black/90 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={entry.displayName}
      onClick={onClose}
    >
      <div className="w-full max-w-[30rem]" onClick={(e) => e.stopPropagation()}>
        <SystemWindow title="Hunter" icon="none">
          <div className="relative">
            <PublicAvatar entry={entry} interactive emote={emote} className="mx-auto h-52 w-full" />
            {signature && (
              <button
                type="button"
                onClick={() => setEmote((p) => ({ id: signature, at: (p?.at ?? 0) + 1 }))}
                className="absolute right-0 bottom-0 min-h-9 cursor-pointer border border-[var(--bar-rim)] bg-black/40 px-2 text-[0.6rem] tracking-wider uppercase hover:border-[var(--sys-line-peak)]"
              >
                ▶ {cosmeticById(signature)?.name ?? "Emote"}
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-center gap-2">
            <RankGem rank={entry.rank} size="size-9" />
            <p className="text-lg font-semibold tracking-wide uppercase">{entry.displayName}</p>
          </div>
          {entry.title && (
            <p className="text-[0.75em] tracking-wider uppercase" style={{ color: titleColor, textShadow: `0 0 8px ${titleColor}` }}>
              [{entry.title}]
            </p>
          )}
          {entry.country && <p className="mt-0.5 text-[0.7em] tracking-wider uppercase opacity-70">{countryName(entry.country)}</p>}
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            <StatTile label="Level" value={entry.level} />
            <StatTile label="Power" value={entry.power.toLocaleString()} />
            <StatTile label="Shadows" value={entry.shadowCount} tone="text-sys-purple" />
          </dl>
          <dl className="mt-2 grid grid-cols-5 gap-1.5 text-center">
            {Object.entries(STAT_LABEL).map(([key, label]) => (
              <StatTile key={key} label={label} value={entry.stats[key as keyof typeof entry.stats]} />
            ))}
          </dl>
          <div className="mt-5 flex justify-center">
            <SystemButton primary onClick={onClose}>
              Close
            </SystemButton>
          </div>
        </SystemWindow>
      </div>
    </div>
  );
}
