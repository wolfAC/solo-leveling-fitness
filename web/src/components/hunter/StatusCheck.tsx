"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import feedbackCatalog from "@/data/feedback.json";
import { GEAR_BY_ID, GearCard } from "@/components/hunter/GearCard";
import { Hl, Rule, SystemButton, SystemWindow } from "@/components/system/SystemWindow";
import { submitFeedback, type FeedbackResult, type Severity } from "@/lib/api";
import { trainedAreas, type Quest } from "@/lib/game";

const SEVERITIES: Severity[] = ["mild", "moderate", "sharp"];
const CHIP_LABEL = new Map(feedbackCatalog.chips.map((c) => [c.id, c.label]));
const RECOVERY = new Map(feedbackCatalog.recovery.map((r) => [r.id, r]));
const TASK_LABEL: Record<string, string> = { cardio: "Cardio", upper: "Push-ups", core: "Sit-ups", lower: "Squats" };

/**
 * Daily Status Check (docs/PLAN.md → §4b): chips for each area trained today
 * plus General. Tapping a chip cycles mild → moderate → sharp → off.
 */
export function StatusCheck({ quest }: { quest: Quest }) {
  const [picked, setPicked] = useState<Record<string, Severity>>({});
  const send = useMutation({
    mutationFn: (answers: { chipId: string; severity: Severity }[]) => submitFeedback({ date: quest.date, answers }),
  });

  if (send.data) return <StatusCheckResult result={send.data} />;

  const trained = trainedAreas(quest.tasks);
  const groups = feedbackCatalog.categories
    .filter((c) => trained.has(c.id))
    .map((c) => ({ ...c, chips: feedbackCatalog.chips.filter((chip) => chip.category === c.id) }));

  const cycle = (id: string) =>
    setPicked((p) => {
      const next = { ...p };
      const at = p[id] ? SEVERITIES.indexOf(p[id]) + 1 : 0;
      if (at >= SEVERITIES.length) delete next[id];
      else next[id] = SEVERITIES[at];
      return next;
    });

  const answers = Object.entries(picked).map(([chipId, severity]) => ({ chipId, severity }));

  return (
    <SystemWindow title="Status check">
      <p className="mb-5">[Report your condition, Player.]</p>
      <p className="mb-4 text-[0.75em] opacity-75">Tap once for mild, again for moderate, a third time for sharp.</p>
      <div className="space-y-5 text-left">
        {groups.map((group) => (
          <fieldset key={group.id}>
            <legend className="mb-2 text-[0.8em] text-sys-green">{group.label}</legend>
            <div className="flex flex-wrap gap-2">
              {group.chips.map((chip) => {
                const severity = picked[chip.id];
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={!!severity}
                    onClick={() => cycle(chip.id)}
                    className={`min-h-11 border px-3 py-1.5 text-[0.75em] uppercase ${severityClass(severity)}`}
                  >
                    {chip.label}
                    {severity && <span className="ml-1.5 opacity-80">· {severity}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      {send.isError && (
        <p role="alert" className="mt-4 text-[0.8em] text-penalty normal-case">
          {send.error instanceof Error ? send.error.message : "Could not send the report."}
        </p>
      )}
      <div className="mt-7 flex justify-center gap-3">
        <SystemButton onClick={() => !send.isPending && send.mutate([])}>Skip</SystemButton>
        <SystemButton primary onClick={() => !send.isPending && send.mutate(answers)}>
          {send.isPending ? "Sending…" : "Report"}
        </SystemButton>
      </div>
    </SystemWindow>
  );
}

function severityClass(severity: Severity | undefined): string {
  // Filled with white text so the severity reads on the blue panel.
  if (severity === "sharp") return "border-penalty bg-penalty/55 text-white";
  if (severity === "moderate") return "border-sys-gold bg-sys-gold/45 text-white";
  if (severity === "mild") return "border-sys-green bg-sys-green/40 text-white";
  return "border-[var(--bar-rim)] bg-[var(--bar-fill)] hover:bg-[var(--bar-selected)]";
}

function StatusCheckResult({ result }: { result: FeedbackResult }) {
  if (result.stop) {
    return (
      <SystemWindow title="Warning">
        <p>
          [<Hl tone="red">Rest</Hl> and consult a doctor.]
        </p>
        <p className="mt-3 text-[0.85em]">
          {result.stop.reason === "repeated-pain"
            ? `[${result.stop.chipIds.map((id) => CHIP_LABEL.get(id)).join(", ")} reported three days in a row.]`
            : `[${result.stop.chipIds.map((id) => CHIP_LABEL.get(id)).join(", ")} reported.]`}
        </p>
        <p className="mt-3 text-[0.85em]">[Tomorrow is a rest day. Any Penalty Zone is suspended.]</p>
        <p className="mt-3 text-[0.75em] normal-case opacity-80">
          If you have chest pain, trouble breathing or feel faint, seek medical help now.
        </p>
      </SystemWindow>
    );
  }

  const changes = describeChanges(result.adjustments);
  const gear = result.gear.map((id) => GEAR_BY_ID.get(id)).filter((g) => g !== undefined);

  return (
    <SystemWindow title="Status updated">
      {changes.length === 0 ? (
        <p>[Condition stable. Tomorrow&apos;s quest is unchanged.]</p>
      ) : (
        <>
          <p className="mb-2 text-sys-green">Tomorrow</p>
          <ul className="space-y-1 text-left text-[0.85em]">
            {changes.map((c) => (
              <li key={c}>-{c}</li>
            ))}
          </ul>
        </>
      )}

      {result.tips.length > 0 && (
        <>
          <Rule className="my-5" />
          <p className="mb-2 text-sys-green">Recovery skill</p>
          <ul className="space-y-2 text-left text-[0.8em]">
            {result.tips.map((id) => {
              const tip = RECOVERY.get(id);
              return tip ? (
                <li key={id}>
                  <span className="text-sys-gold">[{tip.name}]</span>{" "}
                  <span className="normal-case opacity-90">{tip.text}</span>
                </li>
              ) : null;
            })}
          </ul>
        </>
      )}

      {result.hidden.map((q) => (
        <p key={q.id} className="mt-4">
          [<Hl tone="gold">Hidden Quest</Hl> cleared: {q.title}]
        </p>
      ))}

      {gear.length > 0 && (
        <>
          <Rule className="my-5" />
          <p className="mb-3 text-sys-green">Recommended gear</p>
          <ul className="space-y-2">
            {gear.map((item) => (
              <GearCard key={item.id} item={item} source="status-check" />
            ))}
          </ul>
        </>
      )}
    </SystemWindow>
  );
}

function describeChanges(adjustments: FeedbackResult["adjustments"]): string[] {
  if (!adjustments) return [];
  const lines: string[] = [];
  for (const [category, factor] of Object.entries(adjustments.factors)) {
    if (factor < 1) lines.push(`${TASK_LABEL[category]} −${Math.round((1 - factor) * 100)}%`);
  }
  if (adjustments.forceWalk) lines.push("Cardio switched to walking");
  for (const label of Object.values(adjustments.swaps)) lines.push(`Swap to ${label.toLowerCase()}`);
  return lines;
}
