/**
 * @file admin-only-fields.ts
 * @description Server-side enforcement for the page fields only an SDC admin may
 * change: app mode, the app-mode plugin switches (Admin → App mode →
 * Plugins) and the app backend's public settings (Admin → App backend). The editor hides those switches from non-admins, but that is
 * convenience only — the collab connection is the sole write path and the
 * projection writes with the service role, so no database trigger can see who
 * made a change. Instead every loaded document gets an observer on its page-meta
 * map: a change to an admin-only field arriving from a non-admin connection is
 * reverted on the server (and the revert syncs back to every client).
 *
 * Keep ADMIN_ONLY_PAGE_FIELDS in step with `src/lib/public/app-plugins.ts`
 * (`app_mode`, its Admin settings such as `app_install_banner`, and every plugin
 * `field`) and with the app-backend public settings (`app_backend_url`,
 * `app_backend_anon_key`, `app_push_public_key`);
 * `src/lib/public/__tests__/app-plugins.test.ts` fails when one is missing.
 */
import type * as Y from "yjs";
import { META_KEY } from "../shared/page-ydoc.js";
import { getLogger } from "../shared/logger.js";

export const ADMIN_ONLY_PAGE_FIELDS: ReadonlySet<string> = new Set([
  // App mode and its own Admin setting.
  "app_mode", "app_install_banner",
  // Plugin switches (one per APP_PLUGINS entry).
  "app_teams", "app_my_schedule", "app_notifications", "app_wristbands",
  // App backend public settings (Admin → App backend): which festival project the
  // published app talks to and its push public key. A site owner changing these
  // could point attendees' data at another project.
  "app_backend_url", "app_backend_anon_key", "app_push_public_key",
]);

/** Transaction origin of the server's own reverts (persisted like any other change). */
export const ADMIN_FIELD_REVERT_ORIGIN = { source: "local", context: { adminFieldRevert: true } } as const;

interface ConnectionOrigin {
  source: "connection";
  connection: { context?: { isAdmin?: unknown; userId?: unknown; pageId?: unknown } };
}

function connectionOrigin(origin: unknown): ConnectionOrigin | null {
  if (typeof origin !== "object" || origin === null) return null;
  const o = origin as { source?: unknown; connection?: unknown };
  return o.source === "connection" && typeof o.connection === "object" && o.connection !== null
    ? (origin as ConnectionOrigin)
    : null;
}

/**
 * Observe `document`'s page-meta map and revert admin-only field changes made by
 * non-admin connections. Fails closed: a connection without `isAdmin === true`
 * (including one whose role lookup failed) is treated as a non-admin. Changes
 * from the server itself (load, repair, reverts) are never touched.
 */
export function guardAdminOnlyFields(document: Y.Doc): void {
  const meta = document.getMap(META_KEY);
  meta.observe((event, transaction) => {
    const origin = connectionOrigin(transaction.origin);
    if (!origin || origin.connection.context?.isAdmin === true) return;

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
        pageId: origin.connection.context?.pageId,
        userId: origin.connection.context?.userId,
        fields: reverts.map((r) => r.key),
      },
      "collab non-admin changed admin-only page fields; reverted",
    );
  });
}
