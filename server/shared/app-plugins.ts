/**
 * @file app-plugins.ts
 * @description The app-plugin contract: the ONE registry of app-mode plugins
 * (optional features an SDC admin switches on per site in Admin → Plugins: Teams &
 * scores, My schedule, Notifications, QR code wristbands, Accounts, Store, Ticket store) and the
 * ONE resolver every gate reads — the editor, the public renderers and the export.
 *
 * Each plugin is one optional boolean Page field (stored in `page_settings.settings`).
 * Three levels, from `resolveAppPlugins(page, { backendOk, pushKeyOk })`:
 *  - `switch`  — the stored flag, unset = the plugin's `defaultOn` (what the Admin
 *                toggle shows; survives app mode being off);
 *  - `enabled` — `switch` and `page.app_mode === true` (outside app mode every plugin
 *                is off, but its flag and data are kept) — except an `everywhere`
 *                plugin (Store, Ticket store), which works on websites too: `enabled` = `switch`;
 *  - `ready`   — `enabled` and the plugin's needs met: a valid festival app backend
 *                (`needsBackend`) and a valid push public key (`needsPushKey`).
 * `isPluginEnabled` / `enabledPlugins` are the `enabled` level for callers without a
 * backend context (it never depends on it).
 *
 * Derived from this registry (never hand-copied): the `AppPluginId` /
 * `AppPluginField` unions, the plugin entries of `SETTINGS_JSONB_FIELDS`
 * (page-adapter.ts), of `ADMIN_ONLY_PAGE_FIELDS` (server/collab/admin-only-fields.ts)
 * and the plugin booleans of `pageSchema` (src/schemas/page.ts). The admin-only SQL
 * trigger's key list cannot be derived: admin-only-fields-sql-parity.test.ts guards it.
 * Editor copy (label, help) lives in plugins-group.tsx as a Record<AppPluginId, …>.
 *
 * Pure, import-free and browser-safe: the editor and every exported site ship it
 * (`@shared/app-plugins`, EXPORT_MANIFEST.sharedRegistryFiles); import it from there everywhere.
 */

const PLUGIN_DEFS = [
  /** Teams in the Schedule tab, team-styled sessions, the Teams section and the home scoreboard. */
  { id: "teams", field: "app_teams", defaultOn: false },
  /** Session bookmarks ("my schedule") and the share-to-Instagram story image. On by default: bookmarks predate the plugin. */
  { id: "my_schedule", field: "app_my_schedule", defaultOn: true },
  /** Announcements inbox, push notifications and bookmark reminders, backed by the festival's own app backend (Admin → App backend) and its push keys. Off by default. */
  { id: "notifications", field: "app_notifications", defaultOn: false, needsBackend: true, needsPushKey: true },
  /** QR code wristbands: the organizer management screen (/manage) with the camera scanner, the attendee list and the public /<wristband id> profile page. Off by default. */
  { id: "wristbands", field: "app_wristbands", defaultOn: false, needsBackend: true },
  /** Attendee accounts: optional sign-in with an emailed code or link, so notifications and bookmarks follow the attendee to every device. Off by default. */
  { id: "accounts", field: "app_accounts", defaultOn: false, needsBackend: true },
  /** The Store section: products imported from The Role Rotation Store, a basket and one checkout link. Websites and apps alike. Off by default. */
  { id: "store", field: "app_store", defaultOn: false, everywhere: true },
  /** The Ticket store section: our own ticketing, paid with Stripe's embedded checkout, orders and tickets in the site's own Turso database (Admin → Ticket store). Websites and apps alike. Off by default. */
  { id: "tickets", field: "app_tickets", defaultOn: false, everywhere: true },
] as const satisfies readonly {
  id: string;
  field: `app_${string}`;
  defaultOn: boolean;
  needsBackend?: true;
  needsPushKey?: true;
  everywhere?: true;
}[];

export type AppPluginId = (typeof PLUGIN_DEFS)[number]["id"];

/** The Page fields that hold a plugin's on/off switch. */
export type AppPluginField = (typeof PLUGIN_DEFS)[number]["field"];

export interface AppPluginDef {
  id: AppPluginId;
  field: AppPluginField;
  /** Value of an unset field. */
  defaultOn: boolean;
  /**
   * The plugin stores its data in the festival's own app backend (Admin → App
   * backend): it can only be switched on — and is only `ready` — with a valid
   * backend configured.
   */
  needsBackend?: boolean;
  /** The plugin is only `ready` with a valid push (VAPID) public key. */
  needsPushKey?: boolean;
  /**
   * The plugin works on every site, not only in app mode (owner decision
   * 2026-11-08, Store): its `enabled` level ignores `app_mode` and the Admin
   * Plugins group offers it on websites too.
   */
  everywhere?: boolean;
}

export const APP_PLUGINS: readonly AppPluginDef[] = PLUGIN_DEFS;

/** Every plugin switch field, in registry order (feeds SETTINGS_JSONB_FIELDS, ADMIN_ONLY_PAGE_FIELDS, pageSchema). */
export const APP_PLUGIN_FIELDS: readonly AppPluginField[] = PLUGIN_DEFS.map((p) => p.field);

const BY_ID = new Map<AppPluginId, AppPluginDef>(APP_PLUGINS.map((p) => [p.id, p]));

export function appPlugin(id: AppPluginId): AppPluginDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`Unknown app plugin: ${id}`);
  return def;
}

/**
 * The slice of a page the plugin gates read: structurally a `Partial<Page>` or the
 * export's raw `Record<string, unknown>` page data (values are type-checked here).
 */
export type AppPluginPage = { readonly app_mode?: unknown } & { readonly [K in AppPluginField]?: unknown };

/** What the needs of a plugin are checked against (see `resolveAppPlugins`). */
export interface AppPluginContext {
  /** The festival app backend's public settings are valid (the caller's validator). */
  backendOk: boolean;
  /** The push (VAPID) public key is valid (the caller's validator). */
  pushKeyOk: boolean;
}

export interface AppPluginState {
  /** The stored switch (unset = `defaultOn`), ignoring app mode: what the Admin toggle shows. */
  switch: boolean;
  /** `switch` and app mode on. */
  enabled: boolean;
  /** `enabled` and every need (`needsBackend`, `needsPushKey`) met. */
  ready: boolean;
}

export type ResolvedAppPlugins = Readonly<Record<AppPluginId, AppPluginState>>;

/** The stored switch, ignoring app mode — what the Admin toggle shows. */
export function pluginSwitch(page: AppPluginPage, id: AppPluginId): boolean {
  const def = appPlugin(id);
  const stored = page[def.field];
  return typeof stored === "boolean" ? stored : def.defaultOn;
}

/**
 * Whether the plugin is live (`resolveAppPlugins(…)[id].enabled`): its switch on,
 * and app mode on unless the plugin works `everywhere`.
 */
export function isPluginEnabled(page: AppPluginPage, id: AppPluginId): boolean {
  return (appPlugin(id).everywhere === true || page.app_mode === true) && pluginSwitch(page, id);
}

/** Plugins the Admin Plugins group offers: every plugin in app mode, only the `everywhere` ones on a website. */
export function offeredPlugins(appMode: boolean): readonly AppPluginDef[] {
  return appMode ? APP_PLUGINS : APP_PLUGINS.filter((p) => p.everywhere === true);
}

/** Every live plugin for the page (outside app mode only the `everywhere` ones): the `enabled` level, which section types gate on. */
export function enabledPlugins(page: AppPluginPage): ReadonlySet<AppPluginId> {
  // `enabled`, not `ready`, on purpose (owner decision 2026-11-01, Q6): no plugin-owned section type needs a backend today.
  return new Set(APP_PLUGINS.filter((p) => isPluginEnabled(page, p.id)).map((p) => p.id));
}

/** Every plugin's `switch` / `enabled` / `ready` for the page (see the file header). */
export function resolveAppPlugins(page: AppPluginPage, ctx: AppPluginContext): ResolvedAppPlugins {
  const out = {} as Record<AppPluginId, AppPluginState>;
  for (const def of APP_PLUGINS) {
    const on = pluginSwitch(page, def.id);
    const enabled = isPluginEnabled(page, def.id);
    const ready = enabled && (def.needsBackend !== true || ctx.backendOk) && (def.needsPushKey !== true || ctx.pushKeyOk);
    out[def.id] = { switch: on, enabled, ready };
  }
  return out;
}
