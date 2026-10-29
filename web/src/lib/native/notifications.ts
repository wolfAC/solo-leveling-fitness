"use client";

import { useEffect } from "react";

import { cancelNotification, scheduleNotification } from "@/lib/native/capabilities";
import type { Hunter, Quest } from "@/lib/game";

const QUEST_WARNING = "daily-quest-warning";
const PENALTY_WARNING = "penalty-ending";
const EMERGENCY = "emergency-quest";
const QUEST_WARNING_LEAD_MS = 3 * 3_600_000;
const PENALTY_WARNING_LEAD_MS = 30 * 60_000;

/**
 * Keeps the shell's local notifications in step with the game state
 * (docs/PLAN.md → Phase 3): a warning 3 hours before the reset while the daily
 * quest is unfinished, and one 30 minutes before an active penalty runs out.
 * Outside the shell these calls do nothing.
 */
export function useQuestNotifications(hunter: Hunter, quest: Quest | null | undefined): void {
  const questOpen = quest?.status === "active";
  useEffect(() => {
    const at = hunter.nextResetAt - QUEST_WARNING_LEAD_MS;
    if (questOpen && at > Date.now()) {
      scheduleNotification({
        id: QUEST_WARNING,
        title: "[Daily Quest]",
        body: "The daily quest is incomplete. Failure to complete it will result in a penalty.",
        at,
      });
    } else {
      cancelNotification(QUEST_WARNING);
    }
  }, [questOpen, hunter.nextResetAt]);

  const penaltyEndsAt = hunter.penalty?.status === "active" ? hunter.penalty.endsAt : null;
  useEffect(() => {
    const at = penaltyEndsAt === null ? 0 : penaltyEndsAt - PENALTY_WARNING_LEAD_MS;
    if (at > Date.now()) {
      scheduleNotification({
        id: PENALTY_WARNING,
        title: "[Penalty Zone]",
        body: "30 minutes remain. Survive.",
        at,
      });
    } else {
      cancelNotification(PENALTY_WARNING);
    }
  }, [penaltyEndsAt]);

  // Emergency quests (§4d) are planned at the reset; the phone rings at the start.
  const emergencyAt = hunter.emergency?.status === "open" ? hunter.emergency.startsAt : null;
  useEffect(() => {
    if (emergencyAt !== null && emergencyAt > Date.now()) {
      scheduleNotification({
        id: EMERGENCY,
        title: "[Emergency Quest]",
        body: "An Emergency Quest has appeared. You have 15 minutes.",
        at: emergencyAt,
      });
    } else {
      cancelNotification(EMERGENCY);
    }
  }, [emergencyAt]);
}
