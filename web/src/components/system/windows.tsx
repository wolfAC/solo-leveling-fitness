"use client";

import type { ReactNode } from "react";

import { Stopwatch } from "./ornaments";
import { Hl, Rule, SystemButton, SystemWindow, type Era } from "./SystemWindow";

export interface QuestGoal {
  label: string;
  done: number;
  target: number;
  unit?: string;
}

/** Green with plenty of time, yellow past half, red in the last quarter. */
function clockColor(fractionLeft: number): string {
  if (fractionLeft > 0.5) return "var(--sys-green)";
  if (fractionLeft > 0.25) return "#e8d35a";
  return "var(--penalty-red-bright)";
}

function GoalRow({ goal }: { goal: QuestGoal }) {
  const value = `[${goal.done}/${goal.target}${goal.unit ?? ""}]`;
  const complete = goal.done >= goal.target;
  return (
    <li className="flex justify-between gap-4">
      <span>-{goal.label}</span>
      <span className={complete ? "text-sys-green" : undefined}>{value}</span>
    </li>
  );
}

/** QUEST INFO window for the daily quest (crop: daily-quest, ch 11). */
export function DailyQuestWindow({
  name,
  goals,
  fractionLeft,
  era,
}: {
  name: string;
  goals: QuestGoal[];
  fractionLeft: number;
  era?: Era;
}) {
  return (
    <SystemWindow title="Quest Info" era={era}>
      <p className="mb-[8%]">Daily Quest - {name}</p>
      <p className="mb-3 text-sys-green">Goals</p>
      <ul className="mb-[9%] space-y-1.5 text-left">
        {goals.map((goal) => (
          <GoalRow key={goal.label} goal={goal} />
        ))}
      </ul>
      <p>
        <Hl tone="red">Caution!</Hl> - If the daily quest remains incomplete, penalties will be given
        accordingly.
      </p>
      <Stopwatch className="mx-auto mt-[8%] size-12" color={clockColor(fractionLeft)} />
    </SystemWindow>
  );
}

/** Smallest notice: "LEVEL UP!" with LEVEL in green. */
export function LevelUpWindow({ level, era }: { level?: number; era?: Era }) {
  return (
    <SystemWindow title="Notice" era={era}>
      <p className="text-[1.3em]">
        <Hl tone="green">Level</Hl> up!
      </p>
      {level !== undefined && <p className="mt-2 opacity-80">[Level {level}]</p>}
    </SystemWindow>
  );
}

function formatLeft(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h} hours, ${m} minutes, ${s} seconds`;
}

/** Penalty quest window: same chrome, red only on the keywords and timer. */
export function PenaltyQuestWindow({
  task,
  allottedHours,
  msLeft,
  era,
}: {
  task: string;
  allottedHours: number;
  msLeft: number;
  era?: Era;
}) {
  return (
    <SystemWindow title="Quest Info" era={era}>
      <p className="mb-[7%]">
        [Penalty Quest: <Hl tone="red">Survival</Hl>]
      </p>
      <p className="mb-2 text-sys-green">Goal</p>
      <p className="mb-[8%]">{task}</p>
      <p>Allotted time: {allottedHours} hours</p>
      <p>
        Time left: <Hl tone="red">{formatLeft(msLeft)}</Hl>
      </p>
    </SystemWindow>
  );
}

/** Quest-acceptance notice with Accept / Decline (crop: quest-notice, ch 10–11). */
export function QuestNoticeWindow({
  children,
  onAccept,
  onDecline,
  era,
}: {
  children: ReactNode;
  onAccept?: () => void;
  onDecline?: () => void;
  era?: Era;
}) {
  return (
    <SystemWindow title="Notice" era={era}>
      <div className="mb-[8%]">{children}</div>
      <div className="flex justify-center gap-4">
        <SystemButton primary onClick={onAccept}>
          Accept
        </SystemButton>
        <SystemButton onClick={onDecline}>Decline</SystemButton>
      </div>
    </SystemWindow>
  );
}

export interface HunterStats {
  name: string;
  job: string;
  title: string;
  level: number;
  fatigue: number;
  hp: number;
  mp: number;
  strength: number;
  agility: number;
  sense: number;
  vitality: number;
  intelligence: number;
  freePoints: number;
}

function StatCell({
  label,
  value,
  onAdd,
}: {
  label: string;
  value: number;
  onAdd?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>
        {label}: {value}
      </span>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add a point to ${label}`}
          className="grid size-6 place-items-center border border-white/70 text-xs leading-none"
        >
          +
        </button>
      )}
    </div>
  );
}

/** STATS window; "+" buttons appear only while there are points to spend. */
export function StatusWindow({
  stats,
  onAllocate,
  era,
}: {
  stats: HunterStats;
  onAllocate?: (stat: "strength" | "agility" | "sense" | "vitality" | "intelligence") => void;
  era?: Era;
}) {
  const add = (stat: Parameters<NonNullable<typeof onAllocate>>[0]) =>
    stats.freePoints > 0 && onAllocate ? () => onAllocate(stat) : undefined;

  return (
    <SystemWindow title="Stats" icon="none" era={era}>
      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-left text-[0.85em]">
        <span>Name: {stats.name}</span>
        <span>Level: {stats.level}</span>
        <span>Job: {stats.job}</span>
        <span>Fatigue: {stats.fatigue}</span>
        <span className="col-span-2">Title: {stats.title}</span>
      </div>

      <div className="my-4 space-y-2 text-left font-serif normal-case">
        <p className="border-b border-white/80 pb-1 text-[1.15em]">HP : {stats.hp}</p>
        <p className="border-b border-white/80 pb-1 text-[1.15em]">MP : {stats.mp}</p>
      </div>
      <Rule className="mb-4" />

      <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-left text-[0.85em]">
        <StatCell label="Strength" value={stats.strength} onAdd={add("strength")} />
        <StatCell label="Vitality" value={stats.vitality} onAdd={add("vitality")} />
        <StatCell label="Agility" value={stats.agility} onAdd={add("agility")} />
        <StatCell label="Intelligence" value={stats.intelligence} onAdd={add("intelligence")} />
        <StatCell label="Sense" value={stats.sense} onAdd={add("sense")} />
      </div>

      <p className="mt-4 text-right text-[0.85em]">Available ability points: {stats.freePoints}</p>
    </SystemWindow>
  );
}

export type Rarity = "base" | "common" | "uncommon" | "rare" | "epic" | "legendary";

export const rarityGlow: Record<Rarity, string> = {
  base: "rgb(255 255 255 / 0.2)",
  common: "rgb(255 255 255 / 0.35)",
  uncommon: "var(--item-glow-green)",
  rare: "var(--sys-glow)",
  epic: "var(--sys-purple-hl)",
  legendary: "var(--rank-gold)",
};

/** "Item acquired" tooltip with an icon tile and the green [ITEM: …] name. */
export function ItemAcquiredWindow({
  item,
  rarity,
  description,
  icon,
  era,
}: {
  item: string;
  rarity: Rarity;
  description: string;
  icon?: ReactNode;
  era?: Era;
}) {
  return (
    <SystemWindow title="Notice" era={era}>
      <div className="flex items-center gap-4 text-left">
        <div
          className="grid size-16 shrink-0 place-items-center bg-black/40"
          style={{ boxShadow: `0 0 12px 2px ${rarityGlow[rarity]}`, border: `1px solid ${rarityGlow[rarity]}` }}
        >
          {icon}
        </div>
        <div>
          <p className="text-sys-green">[Item: {item}]</p>
          <p className="text-[0.75em] opacity-70">{rarity}</p>
        </div>
      </div>
      <p className="mt-4 text-[0.85em]">{description}</p>
    </SystemWindow>
  );
}
