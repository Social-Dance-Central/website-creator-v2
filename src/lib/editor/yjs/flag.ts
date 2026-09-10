/**
 * @file flag.ts
 * @description Build-time seam that selects the Y.Doc-backed editor store (C1b).
 *
 * The editor store is created once per route mount (`src/pages/Edit.tsx`), so a
 * build-time `VITE_*` var is the only seam that can swap the store implementation
 * without any runtime branching cost. This mirrors the repo's existing
 * `VITE_*` conventions (see `src/lib/editor/canonical-origin.ts` and
 * `src/lib/public/image-cdn.ts`).
 *
 * DEFAULTS OFF: the flag is `true` ONLY when the env var is exactly the string
 * `"true"`. Unset / any other value ⇒ the current Immer+Zundo store is used, so a
 * default build is byte-identical to today.
 */

/** True only when `VITE_YJS_EDITOR === "true"`. OFF (Immer store) otherwise. */
export const YJS_EDITOR_ENABLED = import.meta.env.VITE_YJS_EDITOR === "true";
