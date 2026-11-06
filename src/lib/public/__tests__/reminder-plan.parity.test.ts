// @vitest-environment node
/**
 * Parity of the export's reminder plan with the app's public schedule model (ARCH-SCHED-4):
 * the same content must give the same session keys (the bookmark keys the app stores),
 * the same start instants, the same place and the same stock all-rooms label, in every
 * language. The ids, the place rule and the label table live in `@shared/session-reminders`
 * and are used by both sides; this test runs the two implementations side by side so a
 * one-sided change fails.
 */
import { describe, expect, it } from "vitest";
import { bookmarkKey, sessionStartInstant } from "@shared/session-reminders";
import { FESTIVAL_SCHEDULE_CONTENT } from "@/test/fixtures/festival-schedule";
import { buildReminderPlan, startsAtTemplate } from "@shared/reminder-plan";
import { sessionPlace, sortMinutes, toSchedule, type ScheduleContentInput } from "../schedule";
import { t } from "../ui-strings";

const SECTION = "9b2f8f0e-1c1d-4d39-9d0a-6b0d7c1e2f3a";
const TIME_ZONE = "Europe/Madrid";
const CTX = { backendOk: true, pushKeyOk: true };

/** The festival fixture plus the malformed items that old or hand-made content has. */
function content(over: Record<string, unknown> = {}): Record<string, unknown> {
  const base = FESTIVAL_SCHEDULE_CONTENT as { sessions: unknown[]; rooms: unknown[] };
  return {
    ...FESTIVAL_SCHEDULE_CONTENT,
    all_rooms_label: undefined,
    rooms: [...base.rooms, null, { name: "No id room" }, { id: "blank", name: "   " }, { id: "padded", name: " Padded Hall " }],
    sessions: [
      ...base.sessions,
      "not a record",
      { dayId: "fri", title: "Positional id", start: "11:11", roomId: "r1" },
      { id: "  ", dayId: "sat", title: "Blank id", start: "12:12", roomId: "gone" },
      { id: " spaced ", dayId: "sat", title: "Spaced id", start: "13:13", roomId: "all" },
      { id: "padded-room", dayId: "sat", title: "Padded room", start: "14:14", roomId: "padded" },
      { id: "blank-room", dayId: "sat", title: "Blank room name", start: "15:15", roomId: "blank" },
      { id: "unknown-room", dayId: "sat", title: "Unknown room", start: "16:16", roomId: "room-99" },
      { id: "loc-ws", dayId: "sat", title: "Located", start: "17:17", roomId: "r2", location: "  Rooftop  " },
      { id: "late", dayId: "sat", title: "After midnight", start: "01:30", roomId: "all" },
      { id: "past-midnight", dayId: "sat", title: "Written past midnight", start: "24:30", roomId: "all" },
      { id: "no-clock", dayId: "sat", title: "Not a clock time", start: "30:00", roomId: "all" },
    ],
    ...over,
  };
}

function pageOf(sectionContent: Record<string, unknown>, language: string) {
  return {
    title: "Fest",
    app_name: "Fest",
    app_mode: true,
    app_notifications: true,
    app_timezone: TIME_ZONE,
    default_language: language,
    sections: [{ id: SECTION, type: "schedule", sort_order: 1, content: sectionContent }],
  };
}

/** What the app expects for each remindable session: its bookmark key, start instant and reminder body. */
function expectedFromPublicModel(sectionContent: Record<string, unknown>, language: string) {
  const model = toSchedule(sectionContent as ScheduleContentInput, language);
  const template = startsAtTemplate(language);
  return model.sessions.flatMap((session) => {
    const key = bookmarkKey(SECTION, session.id);
    const date = model.days.find((d) => d.id === session.dayId)?.date;
    const at = key ? sessionStartInstant(date, session.start, TIME_ZONE) : null;
    if (!key || at === null || !session.start) return [];
    const when = template.replace("{time}", session.start);
    const place = sessionPlace(session, model);
    return [{ key, at, body: place ? `${when} · ${place}` : when }];
  });
}

const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);

describe.each(["en", "es", "ca", "fr", "de", "it", "pt", "pt-BR", "nl", "ja"])("reminder plan vs public model (%s)", (language) => {
  for (const label of [undefined, "Gran Salon"]) {
    it(`gives the same keys, instants and places with ${label ? "an explicit" : "the stock"} all-rooms label`, () => {
      const sectionContent = content(label ? { all_rooms_label: label } : {});
      const expected = expectedFromPublicModel(sectionContent, language);
      const plan = buildReminderPlan(pageOf(sectionContent, language), CTX);
      expect(expected.length).toBeGreaterThan(20);
      expect(plan.sessions.map(({ key, at, body }) => ({ key, at, body })).sort(byKey)).toEqual([...expected].sort(byKey));
    });
  }

  it("reminds every session the app shows at a time, past-midnight spellings included (ARCH-SCHED-12)", () => {
    const sectionContent = content();
    const model = toSchedule(sectionContent as ScheduleContentInput, language);
    const dated = new Set(model.days.filter((d) => d.date).map((d) => d.id));
    const timed = model.sessions
      .filter((s) => dated.has(s.dayId) && sortMinutes(s.start) !== undefined)
      .map((s) => `${SECTION}/${s.id}`)
      .sort();
    const plan = buildReminderPlan(pageOf(sectionContent, language), CTX);
    expect(plan.sessions.map((s) => s.key).sort()).toEqual(timed);
    const at = (id: string) => plan.sessions.find((s) => s.key === `${SECTION}/${id}`)?.at;
    expect(at("past-midnight")).toBeDefined();
    expect(at("past-midnight")).toBe(sessionStartInstant(model.days.find((d) => d.id === "sat")?.date, "00:30", TIME_ZONE));
    expect(at("no-clock")).toBeUndefined();
  });

  it("writes the stock all-rooms label like the app's ui-strings", () => {
    const sectionContent = content();
    const plan = buildReminderPlan(pageOf(sectionContent, language), CTX);
    const allRooms = plan.sessions.find((s) => s.key === `${SECTION}/late`);
    expect(allRooms?.body.endsWith(` · ${t("scheduleAllRooms", language)}`)).toBe(true);
    expect(toSchedule(sectionContent as ScheduleContentInput, language).allRoomsLabel).toBe(t("scheduleAllRooms", language));
  });
});
