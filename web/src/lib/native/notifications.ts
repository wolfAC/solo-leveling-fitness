"use client";

import { useEffect } from "react";

import { cancelNotification, scheduleNotification } from "@/lib/native/capabilities";
import { BODY_CHECK_DAYS, type Hunter, type Quest } from "@/lib/game";
import { usePrefs } from "@/lib/prefs";

const QUEST_WARNING = "daily-quest-warning";
const PENALTY_WARNING = "penalty-ending";
const EMERGENCY = "emergency-quest";
const BODY_CHECK = "monthly-body-check";
/** Monthly check reminders ring at 09:00 hunter-local, not at the exact moment it falls due. */
const MORNING_HOUR = 9;
const PENALTY_WARNING_LEAD_MS = 30 * 60_000;

/**
 * Keeps the shell's local notifications in step with the game state
 * (docs/PLAN.md → Phase 3): a warning 3 hours before the reset while the daily
 * quest is unfinished, one 30 minutes before an active penalty runs out, and
 * the monthly body check reminder (phase 10). Each can be turned off in
 * Settings, and the quest warning's lead time chosen (phase 12).
 * Outside the shell these calls do nothing.
 */
export function useQuestNotifications(hunter: Hunter, quest: Quest | null | undefined): void {
  const prefs = usePrefs();
  const questOpen = quest?.status === "active" && prefs.questReminder;
  const lead = prefs.questLeadHours * 3_600_000;
  useEffect(() => {
    const at = hunter.nextResetAt - lead;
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
  }, [questOpen, hunter.nextResetAt, lead]);

  const penaltyEndsAt = hunter.penalty?.status === "active" && prefs.penaltyReminder ? hunter.penalty.endsAt : null;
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
  const emergencyAt = hunter.emergency?.status === "open" && prefs.emergencyReminder ? hunter.emergency.startsAt : null;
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

  // Phase 10: the monthly height-and-weight check, on the morning it falls due.
  const lastCheck = prefs.bodyCheckReminder ? (hunter.lastBodyCheckAt ?? null) : null;
  useEffect(() => {
    if (lastCheck === null) return cancelNotification(BODY_CHECK);
    const due = new Date(lastCheck + BODY_CHECK_DAYS * 86_400_000);
    due.setHours(MORNING_HOUR, 0, 0, 0);
    if (due.getTime() > Date.now()) {
      scheduleNotification({
        id: BODY_CHECK,
        title: "[Status Check]",
        body: "Monthly status check: measure your height and weight, Player.",
        at: due.getTime(),
      });
    } else {
      cancelNotification(BODY_CHECK);
    }
  }, [lastCheck]);
}
