/**
 * @file server/shared/uuid.ts
 * @description The one canonical-UUID check (`8-4-4-4-12` hex, any case). Pure and dependency-free so the
 * editor, the worker and the exported site's `src/lib/public/*` code share it (browser/export-safe:
 * allow-listed in `eslint.config.js`, listed in `EXPORT_MANIFEST.sharedRegistryFiles`).
 *
 * Deliberately NOT replaced by this module:
 * - `save-full-page-payload.ts` accepts braces and the 32-hex form too (it mirrors what Postgres' `uuid`
 *   type accepts on the write path), so it keeps its own, looser pattern.
 * - The exported site's server.js (`templates/server/reminders.mjs`) is a standalone program that cannot
 *   import this file, so it keeps one inline copy; `server/shared/__tests__/uuid.test.ts` pins it to `UUID_RE`.
 */

/** A canonical UUID such as an announcement or page id. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
