/**
 * Single source of truth for source files that need special treatment in static exports.
 *
 * The bulk of the export is convention-based: file-collector.ts recursively scans a
 * fixed set of directories (src/components/public, src/components/ui,
 * src/components/shared, src/lib/public, src/constants, src/hooks/public, src/types,
 * public/fonts). This module holds only the EXCEPTIONS to that convention —
 * individually allowlisted files outside those directories, files that must be
 * excluded, and per-file swaps/renames.
 *
 * Every path below names a real file in THIS repository. That is a hard invariant:
 * the collector throws when a configured swap/exclusion target is missing, and
 * {@link manifestPathProblems} (exercised by
 * server/worker/services/__tests__/file-collector.test.ts) fails CI on the first
 * stale entry. The lists used to fail open — components that had been deleted were
 * still listed as swap sources, so the "swap" silently did nothing and nobody
 * noticed for months.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

/** A hook whose exported copy is replaced by a static-safe implementation. */
export interface HookSwap {
  /** Path of the hook relative to `src/` (as produced by the recursive scan). */
  sourceRelative: string;
  /** Repo-relative path of the replacement implementation. */
  replacement: string;
  /** Path the replacement is emitted at in the export. */
  output: string;
  /** Optional identifier rename applied to the replacement's source. */
  renameFrom?: string;
  renameTo?: string;
}

export const EXPORT_MANIFEST = {
  // NOTE: the root `/favicon.ico` is NOT listed here. It used to be a verbatim copy
  // of the non-square sdc-favicon.png for every site, which mismatched the per-site
  // `<link rel="icon">`. It is now built per-site from the page's actual favicon by
  // buildFaviconIcoFile (server/worker/services/favicon-asset.ts), which falls back to
  // sdc-favicon.png below. Keep sdc-favicon.png here — it is that last-resort source
  // and the default `<link rel="icon">` target for unbranded sites.
  staticAssets: [
    { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
    { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
  ] as readonly { source: string; output: string }[],
  /** Components outside src/components/public that must still be exported. */
  rootComponentFiles: [] as readonly string[],
  /**
   * UI components (by bare filename, as found under src/components/ui) that must
   * never be exported. Empty today: the static-only variants that used to be
   * listed here (sonner-static.tsx, calendar-export.tsx) were deleted along with
   * the components they replaced.
   */
  excludedUiComponents: [] as readonly string[],
  /**
   * `<bare filename under src/components/ui>` → repo-relative replacement source.
   * The replacement is emitted at the ORIGINAL path so importers do not change.
   * Empty today (see excludedUiComponents).
   */
  uiSwaps: {} as Record<string, string>,
  rootLibFiles: [
    "src/lib/utils.ts",
    "src/lib/colors.ts",
    "src/lib/logger.ts",
    "src/lib/storage.ts",
    "src/lib/slug.ts",
    "src/lib/cookie-consent.ts",
    "src/lib/meta-pixel.ts",
    "src/lib/google-tags.ts",
    "src/lib/sanitize.ts",
    "src/lib/section-layout-matrix.ts",
    // Imported by the exported section-loaders.ts (React.lazy chunk-reload wrapper).
    "src/lib/lazy-with-reload.ts",
  ] as readonly string[],
  rootSchemaFiles: ["src/schemas/button.ts"] as readonly string[],
  // app-plugins / app-identity: the plugin contract and app identity public code reads
  // (app-config.ts); app-identity imports css-color + plain-text relatively, and
  // rich-text.ts re-exports plain-text. app-backend: the one backend / push-key
  // validator the published app's client checks with (organizer-api.ts, app-config.ts).
  // announcement-kinds: the announcement types the inbox shows; reminder-plan: the
  // reminder plan the app rebuilds for its in-app reminder fallback (imports
  // session-reminders, app-plugins and app-identity relatively); localized: the one
  // language-table lookup + placeholder fill (ui-strings, manage-strings, the kinds, the reminder line);
  // sw-messages: the message types sw.js posts to the page (the popup and the push hook match on them);
  // record: the one plain-object check (reminder-plan imports it relatively).
  // website-url: the hand-typed business website as an absolute URL (schema-org.ts JSON-LD).
  // bueno-classes: the Weekly classes section's timetable reader (imports record and session-reminders relatively).
  // base64url: the one base64url codec (app-backend imports it relatively; push keys, JWT claims).
  sharedRegistryFiles: [
    "color-tokens.ts", "image-variants.ts", "session-reminders.ts",
    "app-plugins.ts", "app-identity.ts", "css-color.ts", "plain-text.ts", "app-backend.ts", "html-escape.ts", "uuid.ts",
    "announcement-kinds.ts", "reminder-plan.ts", "localized.ts", "sw-messages.ts", "record.ts",
    "base64url.ts", "store-catalog.ts", "page-visibility.ts", "website-url.ts", "bueno-classes.ts",
  ] as readonly string[],
  /**
   * Empty today: the two swapped hooks (useFormSubmit, use-mobile) and the whole
   * src/hooks/export-swaps/ directory no longer exist.
   */
  hookSwaps: [] as readonly HookSwap[],
  /**
   * Paths that must never end up in an export even if some collector produces
   * them. A hook barrel would drag editor-only hooks into the exported tree.
   */
  blockedFiles: ["src/hooks/index.tsx", "src/hooks/index.ts"] as readonly string[],
} as const;

/**
 * Every manifest path that no longer resolves under `projectRoot`.
 *
 * Returns an empty array when the manifest is clean. Each entry is a
 * human-readable `<field>: <path>` string naming the stale configuration, so a
 * failing assertion points straight at the line to delete.
 * @internal checked by the file-collector tests against the real tree, not called at runtime.
 */
export function manifestPathProblems(projectRoot: string): string[] {
  const problems: string[] = [];
  const mustExist = (field: string, repoRelative: string) => {
    if (!existsSync(join(projectRoot, repoRelative))) {
      problems.push(`${field}: ${repoRelative}`);
    }
  };

  for (const asset of EXPORT_MANIFEST.staticAssets) mustExist("staticAssets.source", asset.source);
  for (const file of EXPORT_MANIFEST.rootComponentFiles) mustExist("rootComponentFiles", file);
  for (const file of EXPORT_MANIFEST.rootLibFiles) mustExist("rootLibFiles", file);
  for (const file of EXPORT_MANIFEST.rootSchemaFiles) mustExist("rootSchemaFiles", file);
  for (const name of EXPORT_MANIFEST.sharedRegistryFiles) {
    mustExist("sharedRegistryFiles", `server/shared/${name}`);
  }
  for (const name of EXPORT_MANIFEST.excludedUiComponents) {
    mustExist("excludedUiComponents", `src/components/ui/${name}`);
  }
  for (const [name, replacement] of Object.entries(EXPORT_MANIFEST.uiSwaps)) {
    mustExist("uiSwaps.target", `src/components/ui/${name}`);
    mustExist("uiSwaps.replacement", replacement);
  }
  for (const swap of EXPORT_MANIFEST.hookSwaps) {
    mustExist("hookSwaps.sourceRelative", `src/${swap.sourceRelative}`);
    mustExist("hookSwaps.replacement", swap.replacement);
  }

  return problems;
}
