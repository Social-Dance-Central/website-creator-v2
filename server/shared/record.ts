/**
 * @file server/shared/record.ts
 * @description The one "plain object" check: an object that is not null and not an array (a
 * parsed JSON record, a content bag). Pure and dependency-free so the editor, the worker, the
 * collab server and the exported site's `src/lib/public/*` code share it (browser/export-safe:
 * allow-listed in `eslint.config.js`, listed in `EXPORT_MANIFEST.sharedRegistryFiles`).
 *
 * Not the same as `typeof v === "object" && v !== null`, which also accepts arrays: the section
 * readers in `src/lib/public/section-fields.ts` and `section-items.ts` keep that looser local
 * check on purpose.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
