/**
 * @file class-schedule-demo.ts
 * @description `?classes=manual|bueno` fixture for the dev editor harness: a Weekly classes
 * section with typed classes, or one that reads a made-up school from a fake Bueno
 * (`&classes_down=1`: the fake Bueno fails). The school, its teachers and its classes are
 * invented, in the shape of the real feed; tests read the same feed. Dev-only.
 */
import { addDays } from "@shared/session-reminders";
import type { Section } from "@/types";

export const DEMO_SCHOOL_ID = "999";

const WEEK = [
  { day: 0, start: "19:00", end: "20:00", style: "Salsa", level: "Beginners", order: 1, type: "COURSE", teachers: ["Ana Ejemplo", "Leo Muestra"], venue: "Studio North", room: "Blue room" },
  { day: 0, start: "20:05", end: "21:05", style: "Bachata", level: "Improvers", order: 2, type: "COURSE", teachers: ["Kim Sample"], venue: "Studio North", room: "Blue room" },
  { day: 1, start: "19:00", end: "20:00", style: "Bachata", level: "Beginners", order: 1, type: "TRY_OUT", teachers: ["Kim Sample", "Noa Prueba"], venue: "Harbour Hall", room: "" },
  { day: 2, start: "19:00", end: "20:00", style: "Salsa", level: "Intermediate", order: 3, type: "COURSE", teachers: ["Ana Ejemplo", "Leo Muestra"], venue: "Harbour Hall", room: "" },
  { day: 3, start: "20:05", end: "21:05", style: "Bachata", level: "Intermediate", order: 3, type: "COURSE", teachers: ["Noa Prueba"], venue: "Studio North", room: "Attic" },
  { day: 4, start: "21:00", end: "23:30", style: "Salsa", level: "", order: 0, type: "EVENT", teachers: [], venue: "Harbour Hall", room: "" },
] as const;

/** The fake feed's answer for the weeks from `monday`, shaped like Bueno's (private counters included). */
export function fakeBuenoFeed(monday: string, weeks = 1): { calendarEntries: Record<string, unknown>[] } {
  const at = (date: string, time: string) => `${date.split("-").reverse().join("-")} ${time}`;
  return {
    calendarEntries: Array.from({ length: weeks }, (_, w) => WEEK.map((c, i) => {
      const date = addDays(monday, w * 7 + c.day);
      return {
        calendarEntryId: Number(monday.replaceAll("-", "")) * 100 + w * 10 + i,
        formattedTitle: c.type === "EVENT" ? "Friday social" : `${c.style} ${c.level}`,
        description: "No partner needed: partners rotate.\n\nBring clean shoes with a smooth sole.",
        startDateTime: at(date, c.start),
        endDateTime: at(date, c.end),
        calendarEntryType: c.type,
        calendarEntryStatus: i === 3 ? "CANCELLED" : "ONLINE",
        totalRegistrations: 7,
        location: { address: "1 Example Quay", city: "Sampletown", locationName: c.venue },
        room: { title: c.room },
        genre: { genre: c.style },
        level: c.level ? { level: c.level, orderIndex: c.order } : null,
        employees: c.teachers.map((name) => {
          const [firstName, lastName] = name.split(" ");
          return { employeeId: 1, firstName, lastName, gender: "PRIVATE" };
        }),
      };
    })).flat(),
  };
}

function installFakeBueno(down: boolean): void {
  const real = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.hostname !== "api.bueno.nu") return real(input, init);
    if (down) return Promise.resolve(new Response("{}", { status: 503 }));
    const from = (url.searchParams.get("startDateTime") ?? "").split("-").reverse().join("-");
    return Promise.resolve(Response.json(fakeBuenoFeed(from)));
  };
}

export function buildClassScheduleSection(): Section | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const source = params.get("classes");
  if (source !== "manual" && source !== "bueno") return null;
  if (source === "bueno") installFakeBueno(params.get("classes_down") != null);
  return {
    id: "section-demo-classes",
    type: "class_schedule",
    label: "Weekly classes",
    show: true,
    sort_order: 0.6,
    layout: "card",
    content: {
      class_source: source,
      bueno_school_id: DEMO_SCHOOL_ID,
      classes: source === "bueno" ? undefined : WEEK.map((c, i) => ({
        id: `class-demo-${String(i)}`,
        weekday: c.day + 1,
        start: c.start,
        end: c.end,
        title: c.level ? `${c.style} ${c.level}` : "Friday social",
        style: c.style,
        level: c.level,
        type: c.type === "COURSE" ? "Six-week course" : "Drop-in class",
        teachers: c.teachers.join(", "),
        venue: c.venue,
        room: c.room,
        description: i === 0 ? "No partner needed: partners rotate." : "",
        url: i === 4 ? "" : "https://example.com/book",
      })),
    },
  } as unknown as Section;
}
