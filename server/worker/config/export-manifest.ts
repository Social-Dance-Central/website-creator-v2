/**
 * Single source of truth for source files that need special treatment in static exports.
 * Recursive public directories remain convention-based; every exceptional allowlist,
 * exclusion, path rewrite, and replacement lives here.
 *
 * INVARIANT: every filesystem path declared here must exist. `file-collector.ts`
 * throws (naming the manifest key and the path) rather than silently skipping a
 * missing entry, and `file-collector.test.ts` asserts the whole manifest resolves
 * on disk. Delete entries whose files are gone instead of leaving them dangling.
 */

/** A `src/hooks/public/*` module replaced by an export-only static variant. */
export interface HookSwap {
  /** Source path relative to `src/` (as produced by the recursive hook scan). */
  sourceRelative: string;
  /** Replacement file, relative to the project root. */
  replacement: string;
  /** Output path in the generated site. */
  output: string;
  /** Optional identifier rename applied to the replacement's content. */
  renameFrom?: string;
  renameTo?: string;
}

export const EXPORT_MANIFEST = {
  staticAssets: [
    { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
    { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/favicon.ico" },
  ],
  rootComponentFiles: [],
  /** `src/…` source path → export-only replacement path (both project-root relative). */
  componentSwaps: {} as Record<string, string>,
  /** Bare file names under `src/components/ui/` that must never be emitted. */
  excludedUiComponents: [],
  /** Bare `src/components/ui/` file name → replacement path (project-root relative). */
  uiSwaps: {} as Record<string, string>,
  rootLibFiles: [
    "src/lib/utils.ts",
    "src/lib/colors.ts",
    "src/lib/logger.ts",
    "src/lib/storage.ts",
    "src/lib/cookie-consent.ts",
    "src/lib/meta-pixel.ts",
    "src/lib/google-tags.ts",
    "src/lib/sanitize.ts",
    "src/lib/section-layout-matrix.ts",
  ],
  rootSchemaFiles: ["src/schemas/button.ts"],
  sharedRegistryFiles: ["color-tokens.ts", "image-variants.ts"],
  hookSwaps: [] as HookSwap[],
} as const;
