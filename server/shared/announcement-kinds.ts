/**
 * @file server/shared/announcement-kinds.ts
 * @description The announcement types of the Notifications plugin (festival app
 * backend schema 10, `announcements.kind`): `info` (the default, and what every row
 * written before schema 10 reads as), `schedule` (a change to the programme) and
 * `urgent`; schema 25 adds `team` (a house of the Teams & scores plugin: the house's name
 * and colour stand in for the type, and it may go to that house's members only). One list
 * for every half:
 *
 * - the festival project's CHECK (`supabase-app/migrations/0010_announcement_kinds.sql`,
 *   kept equal by `src/lib/public/__tests__/announcement-kinds.parity.test.ts`);
 * - the editor's composer type picker and history (Notifications tab);
 * - the published app's inbox, popup and unread banner (the labels below are the
 *   public ui-strings `notifyKind*`, so the app reads like the push);
 * - the push itself: the export bakes {@link announcementKindLabel} in the site's
 *   default language into sw.js, which prefixes the notification title with it
 *   ("Urgent: Room 2 is closed"). A title prefix is the one mark that shows on every
 *   platform: iOS ignores a notification's `icon` and `badge` (it always shows the app
 *   icon), and Android draws `badge` as a monochrome mask, so a per-type icon would not
 *   be seen reliably.
 *
 * Anything that is not a known kind (a missing column on a schema-9 project, a value
 * from a later schema) reads as `info`, so neither an older app nor an older project
 * ever breaks on it. Dependency-free and browser-safe: on the `@shared/*` allow-list
 * and collected into exported sites (`EXPORT_MANIFEST.sharedRegistryFiles`).
 */
import { pickLocalized } from "./localized.js";

/** Every announcement type, in the order the composer offers them. */
export const ANNOUNCEMENT_KINDS = ["info", "schedule", "urgent", "team"] as const;

export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

/** What a row without a (known) kind is. */
export const DEFAULT_ANNOUNCEMENT_KIND: AnnouncementKind = "info";

/** `raw` as a known kind; anything else (null, "", a later schema's value) is `info`. */
export function announcementKind(raw: unknown): AnnouncementKind {
  return typeof raw === "string" && (ANNOUNCEMENT_KINDS as readonly string[]).includes(raw) ? (raw as AnnouncementKind) : DEFAULT_ANNOUNCEMENT_KIND;
}

/**
 * The type's name per language (the Notifications languages; others fall back to
 * English). The app's ui-strings `notifyKindInfo` / `notifyKindSchedule` /
 * `notifyKindUrgent` / `notifyKindTeam` ARE these tables, and the push title prefix reads
 * them too (`team` only names the type in the composer, or a house announcement whose
 * house name is missing: the push and the app show the house's name).
 */
export const ANNOUNCEMENT_KIND_LABELS: Readonly<Record<AnnouncementKind, { readonly en: string } & Readonly<Record<string, string>>>> = {
  info: { en: "Info", es: "Información", ca: "Informació", fr: "Info", de: "Info", it: "Info", pt: "Informação", nl: "Info" },
  schedule: {
    en: "Schedule change",
    es: "Cambio de horario",
    ca: "Canvi d'horari",
    fr: "Changement de programme",
    de: "Programmänderung",
    it: "Cambio di programma",
    pt: "Mudança de horário",
    nl: "Programmawijziging",
  },
  urgent: { en: "Urgent", es: "Urgente", ca: "Urgent", fr: "Urgent", de: "Dringend", it: "Urgente", pt: "Urgente", nl: "Dringend" },
  team: { en: "House", es: "Casa", ca: "Casa", fr: "Maison", de: "Haus", it: "Casa", pt: "Casa", nl: "Huis" },
};

/** The type's name for `lang`: exact, then base subtag ("pt-BR" → "pt"), then English — like ui-strings' `t()`. */
export function announcementKindLabel(kind: AnnouncementKind, lang: string | undefined): string {
  return pickLocalized(ANNOUNCEMENT_KIND_LABELS[kind], lang);
}

/**
 * The push title prefixes sw.js bakes for `lang`: every kind but `info`, which shows
 * the announcement's own title unchanged. `team`'s is the fallback for a push without
 * its house name; the house name travels in the push itself.
 */
export function pushKindPrefixes(lang: string | undefined): Partial<Record<AnnouncementKind, string>> {
  const out: Partial<Record<AnnouncementKind, string>> = {};
  for (const kind of ANNOUNCEMENT_KINDS) {
    if (kind !== DEFAULT_ANNOUNCEMENT_KIND) out[kind] = announcementKindLabel(kind, lang);
  }
  return out;
}

/** The longest house name a house announcement keeps (the attendee's `team`, schema 15, is as long). */
export const ANNOUNCEMENT_TEAM_MAX = 80;

/** Hex, rgb() or hsl(): the festival project's announcements_team_color CHECK (0024) is the same pattern. */
const TEAM_COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([0-9a-z.,%/ +-]{1,60}\))$/i;

/**
 * A house colour the app may paint an announcement with: a hex colour or an rgb()/hsl()
 * value, as the Teams editor writes them (the festival project's announcements_team_color
 * CHECK is the same rule). Anything else (a name, a var(), a stray value) is undefined, and
 * the app falls back to the theme's accent.
 */
export function announcementTeamColor(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const color = raw.trim();
  return color.length <= 80 && TEAM_COLOR_RE.test(color) ? color : undefined;
}

/**
 * The names a house goes by, as the festival project matches an attendee's `team` against
 * them ("only this house"): its id, short name and full name, trimmed and lower-cased,
 * without blanks or repeats (at most 3, each at most ANNOUNCEMENT_TEAM_MAX characters).
 * The same rule as the app's findTeam (an attendee's team is any of the three).
 */
export function teamMatchKeys(team: { readonly id?: string; readonly name?: string; readonly fullName?: string }): string[] {
  const keys = [team.id, team.name, team.fullName]
    .map((v) => (typeof v === "string" ? v.trim().toLowerCase() : ""))
    .filter((v) => v.length > 0 && v.length <= ANNOUNCEMENT_TEAM_MAX);
  return [...new Set(keys)];
}
