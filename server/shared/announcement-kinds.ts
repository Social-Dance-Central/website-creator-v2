/**
 * @file server/shared/announcement-kinds.ts
 * @description The announcement types of the Notifications plugin (festival app
 * backend schema 10, `announcements.kind`): `info` (the default, and what every row
 * written before schema 10 reads as), `schedule` (a change to the programme) and
 * `urgent`. One list for every half:
 *
 * - the festival project's CHECK (`supabase-app/migrations/0010_announcement_kinds.sql`,
 *   kept equal by `src/lib/public/__tests__/announcement-kinds.sql-parity.test.ts`);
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

/** Every announcement type, in the order the composer offers them. */
export const ANNOUNCEMENT_KINDS = ["info", "schedule", "urgent"] as const;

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
 * `notifyKindUrgent` ARE these tables, and the push title prefix reads them too.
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
};

/** The type's name for `lang`: exact, then base subtag ("pt-BR" → "pt"), then English — like ui-strings' `t()`. */
export function announcementKindLabel(kind: AnnouncementKind, lang: string | undefined): string {
  const table = ANNOUNCEMENT_KIND_LABELS[kind];
  if (!lang) return table.en;
  return table[lang] ?? table[lang.split("-")[0] ?? ""] ?? table.en;
}

/**
 * The push title prefixes sw.js bakes for `lang`: every kind but `info`, which shows
 * the announcement's own title unchanged.
 */
export function pushKindPrefixes(lang: string | undefined): Partial<Record<AnnouncementKind, string>> {
  const out: Partial<Record<AnnouncementKind, string>> = {};
  for (const kind of ANNOUNCEMENT_KINDS) {
    if (kind !== DEFAULT_ANNOUNCEMENT_KIND) out[kind] = announcementKindLabel(kind, lang);
  }
  return out;
}
