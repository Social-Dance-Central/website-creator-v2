/**
 * @file server/shared/reminder-plan.ts
 * @description The bookmark-reminder plan (Notifications plugin): every session of the
 * page's Schedule sections as the bookmark key, the start instant, and the notification
 * text. ONE plan for both channels:
 *
 * - the export bakes it into server.js (the APP_REMINDERS scaffold marker,
 *   server/worker/services/webapp-generator.ts) in the site's default language, and
 *   server.js pushes each bookmarked session {@link REMINDER_LEAD_MINUTES} minutes before
 *   it starts;
 * - the published app builds the same plan from the same page in the visitor's language
 *   for its in-app fallback (src/lib/public/in-app-reminders.ts): a device whose push is
 *   not on still sees the reminder while the app is open.
 *
 * The start instant comes from the session's festival day date + start time in the
 * page's festival time zone (`app_timezone`, Settings → App → Time zone), with the
 * schedule's 06:00 rollover (a 01:30 party on Friday is Saturday 01:30) and the DST
 * rules of `@shared/session-reminders`.
 *
 * Reminders are OFF (empty plan) unless the page is an app with the Notifications
 * plugin and the My schedule plugin (bookmarks) `ready` — a valid app backend and push
 * key included — and a valid time zone (`remindersReady`, the app's own rule). A session is
 * skipped without a start time, a day with a date, a valid bookmark key, or a page it
 * renders on. The ids, the place rule and the stock all-rooms label come from
 * `@shared/session-reminders` — the SAME functions the app's `toSchedule` / `sessionPlace`
 * call, and `reminder-plan.parity.test.ts` runs both over the festival fixture.
 *
 * Pure and browser-safe (no Node globals): on the `@shared/*` allow-list and collected
 * into exported sites (`EXPORT_MANIFEST.sharedRegistryFiles`).
 */
import {
  REMINDER_LEAD_MINUTES,
  bookmarkKey,
  defaultAllRoomsLabel,
  remindersReady,
  scheduleItemId,
  sessionPlaceOf,
  sessionStartInstant,
} from "./session-reminders.js";
import { resolveAppPlugins, type AppPluginContext } from "./app-plugins.js";
import { resolveAppIdentity } from "./app-identity.js";

/** One remindable session, as server.js reads it. */
export interface ReminderEntry {
  /** Bookmark key (`<section id>/<session id>`). */
  key: string;
  /** Start instant, epoch ms. */
  at: number;
  title: string;
  body: string;
  /** Same-origin path of the page that shows the schedule. */
  url: string;
}

export interface ReminderPlan {
  leadMinutes: number;
  sessions: ReminderEntry[];
}

/** Bounds what one publish bakes into server.js. */
const MAX_REMINDER_SESSIONS = 2000;
const TITLE_MAX = 120;
const PLACE_MAX = 80;
// Mirror of PAGE_SLUG_PATTERN (src/lib/slug.ts; the worker never imports src/).
// eslint-disable-next-line security/detect-unsafe-regex -- linear: every repeat starts with a literal "-", so there is no ambiguous split.
const PAGE_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** "Starts at {time}" (+ " · {place}") in the languages of the Notifications strings (src/lib/public/ui-strings.ts). */
const STARTS_AT: Record<string, string> = {
  en: "Starts at {time}",
  es: "Empieza a las {time}",
  ca: "Comença a les {time}",
  fr: "Commence à {time}",
  de: "Beginnt um {time}",
  it: "Inizia alle {time}",
  pt: "Começa às {time}",
  nl: "Begint om {time}",
};

/** The reminder line for `lang`: exact, then base subtag ("pt-BR" → "pt"), then English — like ui-strings' `t()`. */
export function startsAtTemplate(lang: string | undefined): string {
  if (!lang) return STARTS_AT.en ?? "";
  return STARTS_AT[lang] ?? STARTS_AT[lang.split("-")[0] ?? ""] ?? STARTS_AT.en ?? "";
}

type Rec = Record<string, unknown>;
const isRecord = (value: unknown): value is Rec => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const trimmed = (value: unknown): string => str(value).trim();
const cut = (value: string, max: number): string => {
  const chars = Array.from(value);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : value;
};
/** toSchedule's ids: the stored id, else positional (`session-3`) — the shared rule. */
const itemId = scheduleItemId;

function routeSlug(section: Rec): string | null {
  const owns = section.navigation_mode === "page" || (section.navigation_mode === "hidden" && section.hidden_location === "page");
  const slug = trimmed(section.page_slug);
  return owns && section.show !== false && PAGE_SLUG_RE.test(slug) ? slug : null;
}

/** The path a section renders on: its own page, its parent page, or the main page; null = nowhere. */
function sectionPath(section: Rec, byId: Map<string, Rec>): string | null {
  const own = routeSlug(section);
  if (own) return `/${own}`;
  const ownsRoute = section.navigation_mode === "page" || (section.navigation_mode === "hidden" && section.hidden_location === "page");
  if (ownsRoute) return null; // a page without a URL (or hidden) renders nowhere
  if (section.navigation_mode === "hidden" && section.hidden_location === "parent") {
    const parent = byId.get(trimmed(section.hidden_parent_id));
    const slug = parent ? routeSlug(parent) : null;
    return slug ? `/${slug}` : null;
  }
  return "/";
}

/**
 * Whether the page publishes reminders at all (see the file header): `remindersReady`
 * (@shared/session-reminders) over the plugin contract's `ready` levels, given the
 * export's validated app backend / push key (`ctx`, the generator's one plugin context)
 * — the same rule as the app's `resolveAppConfig().reminders`.
 */
export function remindersEnabled(page: Rec, ctx: AppPluginContext): boolean {
  return remindersReady(resolveAppPlugins(page, ctx), page.app_timezone);
}

/** Every remindable session of the page, soonest first; empty when reminders are off. */
export function buildReminderPlan(page: Rec, ctx: AppPluginContext): ReminderPlan {
  const plan: ReminderPlan = { leadMinutes: REMINDER_LEAD_MINUTES, sessions: [] };
  if (!remindersEnabled(page, ctx)) return plan;
  const timeZone = str(page.app_timezone);
  const language = trimmed(page.default_language) || undefined;
  const template = startsAtTemplate(language);
  // A session without a title is reminded under the app's name (the one identity rule).
  const fallbackTitle = resolveAppIdentity(page).name;
  const sections = (Array.isArray(page.sections) ? page.sections : []).filter(isRecord);
  const byId = new Map(sections.map((s) => [trimmed(s.id), s]));

  for (const section of sections) {
    if (section.type !== "schedule" || section.show === false) continue;
    const content = isRecord(section.content) ? section.content : {};
    if (content.enable_bookmarks === false) continue;
    const path = sectionPath(section, byId);
    if (!path) continue;
    const sectionId = trimmed(section.id);
    const dayDates = new Map<string, string>();
    (Array.isArray(content.days) ? content.days : []).forEach((day, i) => {
      if (isRecord(day)) dayDates.set(itemId(day, "day", i), trimmed(day.date));
    });
    const rooms: { id: string; name: string }[] = [];
    (Array.isArray(content.rooms) ? content.rooms : []).forEach((room, i) => {
      if (isRecord(room)) rooms.push({ id: itemId(room, "room", i), name: str(room.name) });
    });
    // An unset label reads like the app's: the stock one in the site language.
    const allRooms = trimmed(content.all_rooms_label) || defaultAllRoomsLabel(language);

    (Array.isArray(content.sessions) ? content.sessions : []).forEach((session, i) => {
      if (!isRecord(session)) return;
      const key = bookmarkKey(sectionId, itemId(session, "session", i));
      const start = trimmed(session.start);
      const at = key ? sessionStartInstant(dayDates.get(str(session.dayId)), start, timeZone) : null;
      if (!key || at === null) return;
      const place = sessionPlaceOf({ location: trimmed(session.location), roomId: str(session.roomId) }, rooms, allRooms);
      const when = template.replace("{time}", start);
      plan.sessions.push({
        key,
        at,
        title: cut(trimmed(session.title) || fallbackTitle, TITLE_MAX),
        body: place ? `${when} · ${cut(place, PLACE_MAX)}` : when,
        url: path,
      });
    });
  }
  plan.sessions.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
  plan.sessions = plan.sessions.slice(0, MAX_REMINDER_SESSIONS);
  return plan;
}
