/**
 * @file in-app-reminders.ts
 * @description The in-app fallback of bookmark reminders (Notifications + My schedule):
 * a device whose push is NOT on still gets "<session> · Starts at 18:00 · Room 1" while
 * the app is open, at the same moment server.js would push it. Pure rules, so they are
 * tested on their own:
 *
 * - **Same plan.** The sessions, keys, instants and text come from the one reminder
 *   plan (`buildReminderPlan`, @shared/reminder-plan) built from the same page the
 *   export bakes into server.js, gated by the same `remindersReady` rule; only the
 *   language is the visitor's.
 * - **Same window.** A bookmarked session is due while it starts within the plan's
 *   lead time and has not started (server.js `dueReminderSessions`: `at > now` and
 *   `at - now <= lead`), so opening the app 4 minutes before a session still reminds,
 *   and after it started never does.
 * - **No double notification** ({@link inAppReminderMode}). The gate is THIS VISIT's
 *   push registration (use-push-notifications `registration`), not the browser
 *   permission: "registered" (confirmed in the festival project, so the bookmarks are
 *   mirrored and server.js pushes) → no in-app copy; "pending" (an attempt is running)
 *   → hold a due reminder, but never past {@link PENDING_HOLD_MS} after its reminder
 *   moment, so a slow or hanging registration cannot swallow it; "failed" or "off"
 *   (no permission, opted out, unsupported, iPhone Safari) → show it in the app.
 *   Accepted rare duplicate: when this visit's re-registration failed but a
 *   registration from an EARLIER visit is still in the project, server.js may push
 *   the reminder too and the app also shows it — better twice than never.
 * - **Once per session per device.** Every reminder shown is recorded in localStorage
 *   per festival project ({@link remindersShownKey}); entries of sessions that started
 *   more than a day ago are dropped. Export-safe.
 */
import type { ReminderEntry, ReminderPlan } from "@shared/reminder-plan";
import type { AppBackendPublic } from "./app-backend-client";
import { readStorageString, writeStorageString } from "../storage";

/** Longest wait between two checks (a moved clock or a sleeping phone is caught by the next one). */
export const REMINDER_CHECK_MAX_MS = 5 * 60 * 1000;
/** Shortest wait between two checks. */
export const REMINDER_CHECK_MIN_MS = 1000;
/** Recorded reminders are forgotten this long after their session started. */
const SHOWN_KEEP_MS = 24 * 60 * 60 * 1000;
/** At most this many recorded reminders are kept per festival. */
const SHOWN_MAX = 500;

/** A due reminder is held at most this long after its reminder moment while this visit's registration is pending. */
export const PENDING_HOLD_MS = 60 * 1000;

/** What the in-app fallback does: nothing, hold due reminders (registration pending), or show them. */
export type InAppReminderMode = "off" | "hold" | "on";

/**
 * The fallback's mode from the reminders rule (`resolveAppConfig().reminders`, the shared
 * `remindersReady`) and this visit's push registration (see the file header).
 */
export function inAppReminderMode(remindersOn: boolean, registration: "off" | "pending" | "registered" | "failed"): InAppReminderMode {
  if (!remindersOn || registration === "registered") return "off";
  return registration === "pending" ? "hold" : "on";
}

/**
 * Of `due`, the reminders to show now: all of them, or — while holding (registration
 * pending) — only those whose reminder moment (`at - lead`) passed more than
 * {@link PENDING_HOLD_MS} ago.
 */
export function releasedReminders(due: readonly ReminderEntry[], plan: ReminderPlan, now: number, hold: boolean): ReminderEntry[] {
  if (!hold) return [...due];
  const lead = plan.leadMinutes * 60 * 1000;
  return due.filter((s) => now >= s.at - lead + PENDING_HOLD_MS);
}

/** While holding: ms until the first held reminder is released (null when nothing is held). */
export function nextHeldRelease(due: readonly ReminderEntry[], plan: ReminderPlan, now: number): number | null {
  const lead = plan.leadMinutes * 60 * 1000;
  let next: number | null = null;
  for (const s of due) {
    const at = s.at - lead + PENDING_HOLD_MS - now;
    if (at > 0 && (next === null || at < next)) next = at;
  }
  return next;
}

export function remindersShownKey(backend: AppBackendPublic): string {
  let host = backend.url;
  try {
    host = new URL(backend.url).host;
  } catch {
    /* keep the raw value */
  }
  return `sdc-reminders-shown:${host}`;
}

/** The reminders this device already showed (bookmark key → session start), without the old ones. */
export function readShownReminders(key: string, now: number): Map<string, number> {
  const out = new Map<string, number>();
  try {
    const parsed: unknown = JSON.parse(readStorageString(key) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return out;
    for (const [k, at] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof at === "number" && Number.isFinite(at) && at > now - SHOWN_KEEP_MS) out.set(k, at);
    }
  } catch {
    /* unreadable: start over */
  }
  return out;
}

/** Record `entries` as shown (storage unavailable: they may show once more on the next visit). */
export function recordShownReminders(key: string, shown: Map<string, number>, entries: readonly ReminderEntry[]): Map<string, number> {
  const next = new Map(shown);
  for (const entry of entries) next.set(entry.key, entry.at);
  const kept = [...next.entries()].sort((a, b) => b[1] - a[1]).slice(0, SHOWN_MAX);
  writeStorageString(key, JSON.stringify(Object.fromEntries(kept)));
  return new Map(kept);
}

/** server.js's window: starts within the lead time and has not started yet. */
function isDue(entry: ReminderEntry, lead: number, now: number): boolean {
  return entry.at > now && entry.at - now <= lead;
}

/** The bookmarked sessions to remind about now that this device has not shown yet, soonest first. */
export function dueReminders(
  plan: ReminderPlan,
  bookmarks: ReadonlySet<string>,
  shown: ReadonlyMap<string, number>,
  now: number,
): ReminderEntry[] {
  const lead = plan.leadMinutes * 60 * 1000;
  if (!(lead > 0)) return [];
  return plan.sessions.filter((s) => bookmarks.has(s.key) && !shown.has(s.key) && isDue(s, lead, now));
}

/**
 * How long until the next check: when the next bookmarked, unshown session enters its
 * window, bounded by {@link REMINDER_CHECK_MIN_MS} and {@link REMINDER_CHECK_MAX_MS};
 * null when no bookmarked session is still ahead.
 */
export function nextReminderCheck(
  plan: ReminderPlan,
  bookmarks: ReadonlySet<string>,
  shown: ReadonlyMap<string, number>,
  now: number,
): number | null {
  const lead = plan.leadMinutes * 60 * 1000;
  if (!(lead > 0)) return null;
  let next: number | null = null;
  for (const s of plan.sessions) {
    if (!bookmarks.has(s.key) || shown.has(s.key) || s.at <= now) continue;
    const opens = s.at - lead;
    if (next === null || opens < next) next = opens;
  }
  if (next === null) return null;
  return Math.min(REMINDER_CHECK_MAX_MS, Math.max(REMINDER_CHECK_MIN_MS, next - now));
}
