// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildReminderPlan as buildPlan, remindersEnabled as enabledWith, startsAtTemplate } from "../reminder-plan.js";
import type { AppPluginContext } from "../../../shared/app-plugins.js";

/** A valid app backend and push key (what the generator's plugin context says for a good page). */
const READY: AppPluginContext = { backendOk: true, pushKeyOk: true };
const remindersEnabled = (p: Record<string, unknown>) => enabledWith(p, READY);
const buildReminderPlan = (p: Record<string, unknown>) => buildPlan(p, READY);

const SECTION = "9b2f8f0e-1c1d-4d39-9d0a-6b0d7c1e2f3a";
const iso = (ms: number) => new Date(ms).toISOString();

function schedule(over: Record<string, unknown> = {}, sectionOver: Record<string, unknown> = {}) {
  return {
    id: SECTION,
    type: "schedule",
    sort_order: 1,
    content: {
      days: [
        { id: "fri", label: "Friday", date: "2026-03-27" },
        { id: "sat", label: "Saturday", date: "2026-03-28" },
        { id: "tba", label: "Sunday" },
      ],
      rooms: [{ id: "r1", name: "Sala Salsa" }],
      all_rooms_label: "Main hall",
      sessions: [
        { id: "s-fri", dayId: "fri", title: "Bachata basics", start: "18:00", roomId: "r1" },
        { id: "s-party", dayId: "sat", title: "Pool party", start: "02:30", roomId: "all" },
        { id: "s-loc", dayId: "sat", title: "Outdoor class", start: "12:00", roomId: "r1", location: "Beach" },
        { id: "s-notime", dayId: "fri", title: "After show", roomId: "r1" },
        { id: "s-nodate", dayId: "tba", title: "Closing", start: "20:00" },
        { id: "bad id!", dayId: "fri", title: "Unkeyable", start: "19:00" },
        { dayId: "fri", title: "", start: "21:00", roomId: "gone" },
      ],
      ...over,
    },
    ...sectionOver,
  };
}

function page(over: Record<string, unknown> = {}) {
  return {
    title: "Fest",
    app_name: "Fest 26",
    app_mode: true,
    app_notifications: true,
    app_timezone: "Europe/Madrid",
    default_language: "en",
    sections: [schedule()],
    ...over,
  };
}

describe("remindersEnabled", () => {
  it("needs app mode, Notifications, My schedule and a real time zone", () => {
    expect(remindersEnabled(page())).toBe(true);
    expect(remindersEnabled(page({ app_my_schedule: true }))).toBe(true);
    expect(remindersEnabled(page({ app_mode: false }))).toBe(false);
    expect(remindersEnabled(page({ app_notifications: undefined }))).toBe(false);
    expect(remindersEnabled(page({ app_my_schedule: false }))).toBe(false);
    expect(remindersEnabled(page({ app_timezone: undefined }))).toBe(false);
    expect(remindersEnabled(page({ app_timezone: "" }))).toBe(false);
    expect(remindersEnabled(page({ app_timezone: "Mars/Olympus" }))).toBe(false);
  });

  it("an off page bakes an empty plan", () => {
    expect(buildReminderPlan(page({ app_timezone: undefined }))).toEqual({ leadMinutes: 10, sessions: [] });
  });

  it("needs Notifications `ready`: a valid app backend AND a valid push key (same rule as the app, Q3)", () => {
    expect(enabledWith(page(), { backendOk: false, pushKeyOk: true })).toBe(false);
    expect(enabledWith(page(), { backendOk: true, pushKeyOk: false })).toBe(false);
    expect(buildPlan(page(), { backendOk: true, pushKeyOk: false })).toEqual({ leadMinutes: 10, sessions: [] });
    expect(buildPlan(page(), { backendOk: false, pushKeyOk: false })).toEqual({ leadMinutes: 10, sessions: [] });
  });
});

describe("reminder fallback title (the app identity rule)", () => {
  const untitled = (over: Record<string, unknown>) =>
    buildReminderPlan(page({ ...over, sections: [schedule({ sessions: [{ id: "s", dayId: "fri", title: "  ", start: "18:00" }] })] })).sessions[0]?.title;

  it("is the app's name: app_name, else the title as plain text, else \"App\"", () => {
    expect(untitled({ app_name: "  Fest 26  " })).toBe("Fest 26");
    expect(untitled({ app_name: "   ", title: "<b>Bachata</b> **Beyond**" })).toBe("Bachata Beyond");
    expect(untitled({ app_name: undefined, title: undefined })).toBe("App");
  });
});

describe("buildReminderPlan: the stock all-rooms label (ARCH-SCHED-2)", () => {
  const unlabeled = (language: string, label?: string) =>
    page({ default_language: language, sections: [schedule(label === undefined ? { all_rooms_label: undefined } : { all_rooms_label: label })] });
  const partyBody = (p: Record<string, unknown>) => buildReminderPlan(p).sessions.find((s) => s.key.endsWith("/s-party"))?.body;

  it("is written in the site language, English when it has no translation", () => {
    expect(partyBody(unlabeled("en"))).toBe("Starts at 02:30 · Main Room");
    expect(partyBody(unlabeled("es"))).toBe("Empieza a las 02:30 · Sala principal");
    expect(partyBody(unlabeled("pt-BR"))).toBe("Começa às 02:30 · Sala principal");
    expect(partyBody(unlabeled("nl"))).toBe("Begint om 02:30 · Hoofdzaal");
    expect(partyBody(unlabeled("ja"))).toBe("Starts at 02:30 · Main Room");
  });

  it("keeps an explicitly set label as written", () => {
    expect(partyBody(unlabeled("es", "Main hall"))).toBe("Empieza a las 02:30 · Main hall");
    expect(partyBody(unlabeled("es", "   "))).toBe("Empieza a las 02:30 · Sala principal");
  });
});

describe("buildReminderPlan", () => {
  it("bakes every dated, timed session's start instant in the festival zone, soonest first", () => {
    const plan = buildReminderPlan(page());
    expect(plan.leadMinutes).toBe(10);
    expect(plan.sessions.map((s) => [s.key, iso(s.at)])).toEqual([
      [`${SECTION}/s-fri`, "2026-03-27T17:00:00.000Z"], // CET
      [`${SECTION}/session-6`, "2026-03-27T20:00:00.000Z"], // positional id, like toSchedule
      [`${SECTION}/s-loc`, "2026-03-28T11:00:00.000Z"],
      // Saturday's 02:30 is Sunday 02:30 (06:00 rollover), inside the spring-forward gap → 03:30 CEST.
      [`${SECTION}/s-party`, "2026-03-29T01:30:00.000Z"],
    ]);
  });

  it("writes the text in the site's default language: title, start time and place", () => {
    const en = buildReminderPlan(page()).sessions;
    expect(en.find((s) => s.key.endsWith("/s-fri"))).toMatchObject({ title: "Bachata basics", body: "Starts at 18:00 · Sala Salsa", url: "/" });
    expect(en.find((s) => s.key.endsWith("/s-loc"))?.body).toBe("Starts at 12:00 · Beach");
    expect(en.find((s) => s.key.endsWith("/s-party"))?.body).toBe("Starts at 02:30 · Main hall");
    // No title → the app name; unknown room → the all-rooms label.
    expect(en.find((s) => s.key.endsWith("/session-6"))).toMatchObject({ title: "Fest 26", body: "Starts at 21:00 · Main hall" });

    const es = buildReminderPlan(page({ default_language: "es" })).sessions;
    expect(es.find((s) => s.key.endsWith("/s-fri"))?.body).toBe("Empieza a las 18:00 · Sala Salsa");
    expect(startsAtTemplate("pt-BR")).toBe("Começa às {time}");
    expect(startsAtTemplate("ja")).toBe("Starts at {time}");
    expect(startsAtTemplate(undefined)).toBe("Starts at {time}");
  });

  it("caps long titles and places so the payload stays small", () => {
    const long = buildReminderPlan(page({
      sections: [schedule({ sessions: [{ id: "s1", dayId: "fri", title: "T".repeat(500), start: "18:00", location: "L".repeat(500) }] })],
    })).sessions[0];
    expect(Array.from(long?.title ?? "").length).toBe(120);
    expect(long?.title.endsWith("…")).toBe(true);
    expect((long?.body.length ?? 0)).toBeLessThan(120);
  });

  it("opens the page the schedule renders on, and skips schedules that render nowhere", () => {
    const node = { id: "node-1", type: "metadata", navigation_mode: "page", page_slug: "workshops" };
    const draft = { id: "node-2", type: "metadata", navigation_mode: "page", page_slug: "" };
    const onPage = schedule({}, { navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "node-1" });
    expect(buildReminderPlan(page({ sections: [node, onPage] })).sessions[0]?.url).toBe("/workshops");
    const ownPage = schedule({}, { navigation_mode: "page", page_slug: "schedule" });
    expect(buildReminderPlan(page({ sections: [ownPage] })).sessions[0]?.url).toBe("/schedule");
    const underDraft = schedule({}, { navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "node-2" });
    expect(buildReminderPlan(page({ sections: [draft, underDraft] })).sessions).toEqual([]);
    const hiddenPage = { ...node, show: false };
    expect(buildReminderPlan(page({ sections: [hiddenPage, onPage] })).sessions).toEqual([]);
  });

  it("skips hidden schedules and schedules without bookmarks", () => {
    expect(buildReminderPlan(page({ sections: [schedule({}, { show: false })] })).sessions).toEqual([]);
    expect(buildReminderPlan(page({ sections: [schedule({ enable_bookmarks: false })] })).sessions).toEqual([]);
    expect(buildReminderPlan(page({ sections: [{ id: "x", type: "text", content: {} }] })).sessions).toEqual([]);
  });

  it("keys sessions per schedule section, so equal session ids in two schedules never collide", () => {
    const other = { ...schedule(), id: "second-schedule" };
    const keys = buildReminderPlan(page({ sections: [schedule(), other] })).sessions.map((s) => s.key);
    expect(keys).toContain(`${SECTION}/s-fri`);
    expect(keys).toContain("second-schedule/s-fri");
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is safe on malformed content", () => {
    expect(buildReminderPlan(page({ sections: "nope" })).sessions).toEqual([]);
    expect(buildReminderPlan(page({ sections: [schedule({ days: "x", sessions: [null, 3, "s"] })] })).sessions).toEqual([]);
  });
});
