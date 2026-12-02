/**
 * @file admin-only-fields.ts
 * @description Server-side enforcement for the page fields only an SDC admin may
 * change: app mode, the app-mode plugin switches (Admin → App mode →
 * Plugins) and the app backend's public settings (Admin → App backend). The editor hides those switches from non-admins, but that is
 * convenience only. Edits made in the editor travel through the collab
 * connection and the projection writes them with the service role, so no
 * database trigger can see who made THAT change. Instead every loaded document
 * gets an observer on its page-meta map: a change to an admin-only field that
 * does not come from the server itself or from an admin connection is reverted
 * on the server (and the revert syncs back to every client).
 *
 * Second layer: a site owner or editor can also write `page_settings` directly
 * over PostgREST, so the same keys are guarded in the database by the
 * `protect_page_settings_admin_fields` trigger
 * (supabase/migrations/20261031100000_page_settings_admin_only_fields.sql; latest
 * definition: 20261108090000_app_manage_url_admin_only.sql).
 * `__tests__/admin-only-fields-sql-parity.test.ts` fails when that trigger's key
 * list and ADMIN_ONLY_PAGE_FIELDS differ — change both together.
 *
 * The plugin switches are derived from the plugin registry
 * (`APP_PLUGIN_FIELDS`, server/shared/app-plugins.ts), so a new plugin is admin-only
 * here automatically; the other keys (`app_mode`, its Admin setting
 * `app_install_banner`, and the app-backend settings `app_backend_url`,
 * `app_backend_anon_key`, `app_push_public_key`, `app_published_url`, `app_manage_url`) stay explicit.
 * `src/lib/public/__tests__/app-plugins.test.ts` pins the full list.
 */
import type * as Y from "yjs";
import { META_KEY } from "../shared/page-ydoc.js";
import { APP_PLUGIN_FIELDS } from "../shared/app-plugins.js";
import { getLogger } from "../shared/logger.js";

// `app_wristband_url` and `app_timezone` are intentionally NOT admin-only (owner
// decision 2026-10-31): the wristband address is also the public-profile URL and
// editors may set it; the time zone is an ordinary Settings → App field.
export const ADMIN_ONLY_PAGE_FIELDS: ReadonlySet<string> = new Set([
  // App mode and its own Admin setting.
  "app_mode", "app_install_banner",
  // Plugin switches: one per APP_PLUGINS entry, derived from the registry.
  ...APP_PLUGIN_FIELDS,
  // App backend public settings (Admin → App backend): which festival project the
  // published app talks to and its push public key. A site owner changing these
  // could point attendees' data at another project.
  "app_backend_url", "app_backend_anon_key", "app_push_public_key",
  // The published app's address (Admin → App backend): the ONLY place the editor
  // sends the organizer's festival access token ("Send now" / "Clean"). A page
  // editor changing it could collect organizers' sign-ins.
  "app_published_url",
  // The staff app's address (Admin → App backend): server.js sends /manage there, so a
  // page editor changing it could send organizers to sign in somewhere else.
  "app_manage_url",
  // The site's Ticket store database (Admin → Ticket store): server.js keeps orders and
  // tickets there, so a page editor changing it could send buyers' data elsewhere.
  "ticket_db_url",
  // Who takes the Ticket store's money (Admin → Ticket store → Payments): the Stripe money
  // model, publishable key, connected account and platform fee. A page editor changing them
  // could send buyers' payments to another Stripe account.
  "ticket_stripe_mode", "ticket_stripe_publishable_key", "ticket_stripe_account", "ticket_fee_percent", "ticket_fee_fixed",
]);

/** Transaction origin of the server's own reverts (persisted like any other change). */
export const ADMIN_FIELD_REVERT_ORIGIN = { source: "local", context: { adminFieldRevert: true } } as const;

/** Transaction origin of collab-server.ts's repair of the server-owned authority map. */
export const AUTHORITY_REPAIR_ORIGIN = "server-authority-repair";

interface ConnectionContext { isAdmin?: unknown; userId?: unknown; pageId?: unknown }

/**
 * Whether a transaction origin is the server itself. A live room's document is
 * written only by: client sync messages (`{ source: "connection", connection }`,
 * Hocuspocus), Hocuspocus's own non-connection writes and direct connections
 * (`{ source: "local", … }`, which includes ADMIN_FIELD_REVERT_ORIGIN), and the
 * authority-map repair (AUTHORITY_REPAIR_ORIGIN). The initial load is applied
 * before the guard is installed (afterLoadDocument), so it never reaches here.
 */
function isServerOrigin(origin: unknown): boolean {
  if (origin === AUTHORITY_REPAIR_ORIGIN) return true;
  return typeof origin === "object" && origin !== null && (origin as { source?: unknown }).source === "local";
}

/** The connection context of a Hocuspocus client origin; null for any other shape. */
function connectionContext(origin: unknown): ConnectionContext | null {
  if (typeof origin !== "object" || origin === null) return null;
  const o = origin as { source?: unknown; connection?: unknown };
  if (o.source !== "connection" || typeof o.connection !== "object" || o.connection === null) return null;
  const context = (o.connection as { context?: unknown }).context;
  return typeof context === "object" && context !== null ? (context as ConnectionContext) : {};
}

/**
 * Observe `document`'s page-meta map and revert admin-only field changes that are
 * not provably allowed. Fails closed twice over: only a known server origin
 * (`isServerOrigin`) or a client connection whose context has `isAdmin === true`
 * may change these fields. A connection whose role lookup failed, and ANY
 * unrecognised origin (e.g. a Hocuspocus release that reshapes its transaction
 * origins), is reverted rather than trusted.
 */
export function guardAdminOnlyFields(document: Y.Doc): void {
  const meta = document.getMap(META_KEY);
  meta.observe((event, transaction) => {
    if (isServerOrigin(transaction.origin)) return;
    const context = connectionContext(transaction.origin);
    if (context?.isAdmin === true) return;

    const reverts: { key: string; action: "add" | "update" | "delete"; oldValue: unknown }[] = [];
    for (const [key, change] of event.changes.keys) {
      if (ADMIN_ONLY_PAGE_FIELDS.has(key)) reverts.push({ key, action: change.action, oldValue: change.oldValue });
    }
    if (reverts.length === 0) return;

    // Yjs runs this after the client's transaction; the revert is its own
    // transaction, broadcast to every client like any server change.
    document.transact(() => {
      for (const { key, action, oldValue } of reverts) {
        if (action === "add") meta.delete(key);
        else meta.set(key, oldValue);
      }
    }, ADMIN_FIELD_REVERT_ORIGIN);

    getLogger().warn(
      {
        pageId: context?.pageId,
        userId: context?.userId,
        // Anything but a connection here is an unrecognised writer (see isServerOrigin).
        origin: context ? "connection" : "unrecognised",
        fields: reverts.map((r) => r.key),
      },
      "collab non-admin changed admin-only page fields; reverted",
    );
  });
}
