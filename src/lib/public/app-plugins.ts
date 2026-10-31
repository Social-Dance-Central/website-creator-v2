/**
 * @file app-plugins.ts
 * @description Registry of app-mode plugins: optional features an SDC admin
 * switches on per site in Admin → App mode → Plugins (Teams & scores, My
 * schedule, …). Plugins only exist in app mode — with `app_mode` off every
 * plugin resolves to off, whatever its stored flag says, but the flag and the
 * plugin's data are kept so turning app mode back on restores them.
 *
 * Each plugin is one optional boolean Page field (stored in
 * `page_settings.settings`, see SETTINGS_JSONB_FIELDS). Unset resolves to the
 * plugin's `defaultOn`, which is how a plugin that formalises an existing
 * always-on behaviour (My schedule bookmarks) keeps live sites unchanged.
 *
 * Every gate — section pickers, the Schedule tab, the public renderers and the
 * export — reads through `isPluginEnabled` / `enabledPlugins`, never the raw
 * field. Editor copy (label, help, icon) lives with the Admin UI in
 * `plugins-group.tsx`. Export-safe and import-free on purpose: the section-type
 * registry (which `@/types` builds on) imports `AppPluginId` from here.
 */

export type AppPluginId = "teams" | "my_schedule" | "notifications" | "wristbands";

/** The Page fields that hold a plugin's on/off switch. */
export type AppPluginField = "app_teams" | "app_my_schedule" | "app_notifications" | "app_wristbands";

export interface AppPluginDef {
  id: AppPluginId;
  field: AppPluginField;
  /** Value of an unset field. */
  defaultOn: boolean;
  /**
   * The plugin stores its data in the festival's own app backend (Admin → App
   * backend), so it can only be switched on — and only ships — with a valid
   * backend configured. The Admin switch and the export both read this.
   */
  needsBackend?: boolean;
}

export const APP_PLUGINS: readonly AppPluginDef[] = [
  /** Teams in the Schedule tab, team-styled sessions, the Teams section and the home scoreboard. */
  { id: "teams", field: "app_teams", defaultOn: false },
  /** Session bookmarks ("my schedule") and the share-to-Instagram story image. On by default: bookmarks predate the plugin. */
  { id: "my_schedule", field: "app_my_schedule", defaultOn: true },
  /** Announcements inbox, push notifications and bookmark reminders, backed by the festival's own app backend (Admin → App backend). Off by default. */
  { id: "notifications", field: "app_notifications", defaultOn: false, needsBackend: true },
  /** QR code wristbands: the organizer management screen (/manage) with the camera scanner, the attendee list and the public /<wristband id> profile page. Off by default. */
  { id: "wristbands", field: "app_wristbands", defaultOn: false, needsBackend: true },
];

const BY_ID = new Map(APP_PLUGINS.map((p) => [p.id, p]));

export function appPlugin(id: AppPluginId): AppPluginDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown app plugin: ${id}`);
  return def;
}

/** The slice of a Page the plugin gates read (structurally a `Partial<Page>`). */
type PluginPage = { app_mode?: boolean } & Partial<Record<AppPluginField, boolean>>;

/** The stored switch, ignoring app mode — what the Admin toggle shows. */
export function pluginSwitch(page: PluginPage, id: AppPluginId): boolean {
  const def = appPlugin(id);
  const stored = page[def.field];
  return typeof stored === "boolean" ? stored : def.defaultOn;
}

/** Whether the plugin is live: app mode on and the plugin's switch on. */
export function isPluginEnabled(page: PluginPage, id: AppPluginId): boolean {
  return page.app_mode === true && pluginSwitch(page, id);
}

/** Every live plugin for the page (empty outside app mode). */
export function enabledPlugins(page: PluginPage): ReadonlySet<AppPluginId> {
  return new Set(APP_PLUGINS.filter((p) => isPluginEnabled(page, p.id)).map((p) => p.id));
}
