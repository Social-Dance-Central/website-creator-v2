import { beforeEach, describe, expect, it } from "vitest";
import { buildReminderPlan, type ReminderPlan } from "@shared/reminder-plan";
import { REMINDER_LEAD_MINUTES } from "@shared/session-reminders";
import {
  REMINDER_CHECK_MAX_MS,
  REMINDER_CHECK_MIN_MS,
  dueReminders,
  PENDING_HOLD_MS,
  inAppReminderMode,
  nextHeldRelease,
  releasedReminders,
  nextReminderCheck,
  readShownReminders,
  recordShownReminders,
  remindersShownKey,
} from "../in-app-reminders";

const MIN = 60_000;
const START = Date.parse("2026-11-06T18:00:00Z");
const plan: ReminderPlan = {
  leadMinutes: REMINDER_LEAD_MINUTES,
  sessions: [
    { key: "sec/s1", at: START, title: "Bachata basics", body: "Starts at 19:00 · Room 1", url: "/workshops" },
    { key: "sec/s2", at: START + 30 * MIN, title: "Salsa", body: "Starts at 19:30 · Room 2", url: "/workshops" },
    { key: "sec/s3", at: START, title: "Not bookmarked", body: "", url: "/" },
  ],
};
const bookmarks = new Set(["sec/s1", "sec/s2"]);
const none = new Map<string, number>();

beforeEach(() => {
  localStorage.clear();
});

describe("in-app reminder fallback rules", () => {
  it("gates on THIS VISIT's registration: registered → none, pending → hold, failed / off → in the app", () => {
    expect(inAppReminderMode(true, "registered")).toBe("off");
    expect(inAppReminderMode(true, "pending")).toBe("hold");
    expect(inAppReminderMode(true, "failed")).toBe("on");
    expect(inAppReminderMode(true, "off")).toBe("on");
    expect(inAppReminderMode(false, "failed")).toBe("off");
  });

  it("holds a due reminder while the registration is pending, never past PENDING_HOLD_MS after its moment", () => {
    const opens = START - REMINDER_LEAD_MINUTES * MIN;
    const due = dueReminders(plan, bookmarks, none, opens + 1000);
    expect(due.map((d) => d.key)).toEqual(["sec/s1"]);
    expect(releasedReminders(due, plan, opens + 1000, false)).toEqual(due);
    expect(releasedReminders(due, plan, opens + 1000, true)).toEqual([]);
    expect(nextHeldRelease(due, plan, opens + 1000)).toBe(PENDING_HOLD_MS - 1000);
    expect(releasedReminders(due, plan, opens + PENDING_HOLD_MS, true)).toEqual(due);
    expect(nextHeldRelease(due, plan, opens + PENDING_HOLD_MS)).toBeNull();
  });

  it("uses server.js's window: within the lead time and not started; bookmarked and not shown only", () => {
    expect(dueReminders(plan, bookmarks, none, START - 11 * MIN)).toEqual([]);
    expect(dueReminders(plan, bookmarks, none, START - 10 * MIN).map((s) => s.key)).toEqual(["sec/s1"]);
    expect(dueReminders(plan, bookmarks, none, START - 1).map((s) => s.key)).toEqual(["sec/s1"]);
    expect(dueReminders(plan, bookmarks, none, START)).toEqual([]);
    expect(dueReminders(plan, bookmarks, new Map([["sec/s1", START]]), START - 5 * MIN)).toEqual([]);
    expect(dueReminders({ ...plan, leadMinutes: 0 }, bookmarks, none, START - 5 * MIN)).toEqual([]);
  });

  it("wakes when the next bookmarked session's window opens, within bounds", () => {
    expect(nextReminderCheck(plan, bookmarks, none, START - 15 * MIN)).toBe(5 * MIN);
    expect(nextReminderCheck(plan, bookmarks, none, START - 3 * 60 * MIN)).toBe(REMINDER_CHECK_MAX_MS);
    // s1's window is open (shown): the next is s2's.
    expect(nextReminderCheck(plan, bookmarks, new Map([["sec/s1", START]]), START - 5 * MIN)).toBe(REMINDER_CHECK_MAX_MS);
    expect(nextReminderCheck(plan, bookmarks, new Map([["sec/s1", START]]), START + 17 * MIN)).toBe(3 * MIN);
    expect(nextReminderCheck(plan, bookmarks, none, START - 5 * MIN)).toBe(REMINDER_CHECK_MIN_MS);
    expect(nextReminderCheck(plan, new Set(), none, START - 15 * MIN)).toBeNull();
    expect(nextReminderCheck(plan, bookmarks, none, START + 31 * MIN)).toBeNull();
  });

  it("records shown reminders per festival project and forgets them a day after the session", () => {
    const key = remindersShownKey({ url: "https://abc.supabase.co", anonKey: "k" });
    expect(key).toBe("sdc-reminders-shown:abc.supabase.co");
    const shown = recordShownReminders(key, readShownReminders(key, START), [plan.sessions[0]!]);
    expect([...shown.keys()]).toEqual(["sec/s1"]);
    expect([...readShownReminders(key, START + 60 * MIN).keys()]).toEqual(["sec/s1"]);
    expect([...readShownReminders(key, START + 25 * 60 * MIN).keys()]).toEqual([]);
    localStorage.setItem(key, "not json");
    expect(readShownReminders(key, START).size).toBe(0);
    localStorage.setItem(key, JSON.stringify({ "sec/x": "soon", "sec/y": START }));
    expect([...readShownReminders(key, START).keys()]).toEqual(["sec/y"]);
  });

  it("reminds from the same plan as server.js (same keys and instants in any language)", () => {
    const page = {
      title: "Fest", app_mode: true, app_notifications: true, app_timezone: "Europe/Madrid",
      sections: [{ id: "sec", type: "schedule", content: { days: [{ id: "fri", date: "2026-11-06" }], rooms: [{ id: "r1", name: "Room 1" }], sessions: [{ id: "s1", dayId: "fri", title: "Bachata basics", start: "19:00", roomId: "r1" }] } }],
    };
    const ctx = { backendOk: true, pushKeyOk: true };
    const server = buildReminderPlan({ ...page, default_language: "en" }, ctx);
    const app = buildReminderPlan({ ...page, default_language: "de" }, ctx);
    expect(app.sessions.map((s) => [s.key, s.at])).toEqual(server.sessions.map((s) => [s.key, s.at]));
    expect(server.sessions[0]?.at).toBe(START);
    expect(app.sessions[0]?.body).toBe("Beginnt um 19:00 · Room 1");
  });
});
