/**
 * @file use-in-app-reminders.ts
 * @description Runs the in-app reminder fallback (rules in
 * src/lib/public/in-app-reminders.ts) while the app is open: builds the SAME reminder
 * plan server.js reminds from (`buildReminderPlan`, @shared/reminder-plan) from the page
 * in the visitor's language, and — by `mode` (`inAppReminderMode`: off while this visit's
 * push registration is confirmed, hold while it is pending, on otherwise) — shows each
 * bookmarked session once, when it enters its reminder window (while holding, at most
 * PENDING_HOLD_MS late).
 * It checks on mount, when the next session's window opens (one timer, at most
 * {@link REMINDER_CHECK_MAX_MS} away), when the app returns to the foreground and when
 * a bookmark changes (this tab or another). Nothing runs before mount (hydration-safe)
 * and nothing leaves the device. Export-safe.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildReminderPlan, type ReminderEntry } from "@shared/reminder-plan";
import { BOOKMARKS_CHANGED_EVENT, SCHEDULE_BOOKMARKS_PREFIX, collectLocalBookmarkKeys } from "@/lib/public/bookmark-sync";
import {
  REMINDER_CHECK_MAX_MS,
  nextHeldRelease,
  releasedReminders,
  type InAppReminderMode,
  REMINDER_CHECK_MIN_MS,
  dueReminders,
  nextReminderCheck,
  readShownReminders,
  recordShownReminders,
  remindersShownKey,
} from "@/lib/public/in-app-reminders";
import type { AppBackendPublic } from "@/lib/public/app-backend-public";
import { browserStorage } from "@/lib/storage";
import type { Page } from "@/types";

export interface UseInAppRemindersOptions {
  page: Partial<Page>;
  /** The visitor's language (the reminder text; the plan's keys and instants do not depend on it). */
  lang: string;
  backend: AppBackendPublic;
  /** `inAppReminderMode(...)`: off (push registered this visit, or no reminders), hold (registration pending), on. */
  mode: InAppReminderMode;
  /** Test seam. */
  now?: () => number;
}

export interface InAppReminders {
  /** Reminders on screen, soonest session first. */
  visible: ReminderEntry[];
  dismiss: (key: string) => void;
}

export function useInAppReminders({ page, lang, backend, mode, now = Date.now }: UseInAppRemindersOptions): InAppReminders {
  const active = mode !== "off";
  const hold = mode === "hold";
  // The plugin context is already checked by the caller (`active` implies a valid backend and push key).
  const plan = useMemo(
    () => (active ? buildReminderPlan({ ...(page as Record<string, unknown>), default_language: lang }, { backendOk: true, pushKeyOk: true }) : null),
    [active, page, lang],
  );
  const [visible, setVisible] = useState<ReminderEntry[]>([]);
  const key = remindersShownKey(backend);
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  });

  useEffect(() => {
    if (!plan || plan.sessions.length === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const check = () => {
      clearTimeout(timer);
      if (cancelled) return;
      const at = nowRef.current();
      const bookmarks = new Set(collectLocalBookmarkKeys(browserStorage()));
      let shown = readShownReminders(key, at);
      const pending = dueReminders(plan, bookmarks, shown, at);
      // Registration pending: hold what is due, at most PENDING_HOLD_MS past its reminder moment.
      const due = releasedReminders(pending, plan, at, hold);
      if (due.length > 0) {
        shown = recordShownReminders(key, shown, due);
        setVisible((current) => [...current, ...due.filter((d) => !current.some((c) => c.key === d.key))].sort((a, b) => a.at - b.at));
      }
      const ahead = nextReminderCheck(plan, bookmarks, shown, at);
      const held = hold ? nextHeldRelease(pending.filter((p) => !due.includes(p)), plan, at) : null;
      const wait = ahead === null ? held : held === null ? ahead : Math.min(ahead, held);
      // Nothing bookmarked ahead: a bookmark change or the next foreground checks again.
      if (wait !== null) timer = setTimeout(check, Math.min(wait, REMINDER_CHECK_MAX_MS));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") check();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(SCHEDULE_BOOKMARKS_PREFIX)) check();
    };
    check();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(BOOKMARKS_CHANGED_EVENT, check);
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(BOOKMARKS_CHANGED_EVENT, check);
      window.removeEventListener("storage", onStorage);
    };
  }, [plan, key, hold]);

  // A reminder whose session has started is no longer useful on screen.
  useEffect(() => {
    if (visible.length === 0) return;
    const first = Math.min(...visible.map((v) => v.at));
    const timer = setTimeout(() => {
      const at = nowRef.current();
      setVisible((current) => current.filter((v) => v.at > at));
    }, Math.max(REMINDER_CHECK_MIN_MS, first - nowRef.current()));
    return () => { clearTimeout(timer); };
  }, [visible]);

  const dismiss = useCallback((reminderKey: string) => {
    setVisible((current) => current.filter((v) => v.key !== reminderKey));
  }, []);

  return { visible, dismiss };
}

