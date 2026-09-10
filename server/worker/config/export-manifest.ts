/**
 * Single source of truth for source files that need special treatment in static exports.
 * Recursive public directories remain convention-based; every exceptional allowlist and
 * static asset lives here.
 *
 * Every path listed here MUST exist: `assertManifestPaths()` runs at the start of every
 * generation and fails loudly, because a silently skipped explicit entry ships a customer
 * site with a missing module. There are deliberately no component/UI/hook "swap" entries:
 * the export renders the same public components the editor does (BlogSection takes its
 * posts as props; blog data is generated into src/data/). If a file ever needs an
 * export-only variant, add the mechanism together with the file and a real-tree test.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

export const EXPORT_MANIFEST = {
  staticAssets: [
    { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
    { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/favicon.ico" },
  ],
  /**
   * Root-level src/lib files that ship into exports. src/lib/ is NOT scanned
   * recursively (most of it is editor-only); prefer src/lib/public/ for new
   * export-safe code so nothing has to be listed here.
   */
  rootLibFiles: [
    "src/lib/utils.ts",
    "src/lib/colors.ts",
    "src/lib/logger.ts",
    // Imported by cookie-consent.ts (safe localStorage wrappers).
    "src/lib/storage.ts",
    "src/lib/cookie-consent.ts",
    "src/lib/meta-pixel.ts",
    "src/lib/google-tags.ts",
    "src/lib/sanitize.ts",
    "src/lib/section-layout-matrix.ts",
  ],
  /** src/schemas files with runtime helpers that exported renderers call. */
  rootSchemaFiles: ["src/schemas/button.ts"],
  /** Browser-safe server/shared modules, emitted under src/shared/ (see file-collector). */
  sharedRegistryFiles: ["color-tokens.ts", "image-variants.ts"],
} as const;

/** Every explicit manifest path, relative to the project root. */
export function manifestPaths(): string[] {
  return [
    ...EXPORT_MANIFEST.staticAssets.map((asset) => asset.source),
    ...EXPORT_MANIFEST.rootLibFiles,
    ...EXPORT_MANIFEST.rootSchemaFiles,
    ...EXPORT_MANIFEST.sharedRegistryFiles.map((name) => `server/shared/${name}`),
  ];
}

/**
 * Fail generation if any explicit manifest entry is missing. Explicit lists have
 * no legitimate "maybe absent" case, so a miss is a configuration error, not a
 * file to skip. `exists` is injectable for tests.
 */
export function assertManifestPaths(
  projectRoot: string,
  exists: (path: string) => boolean = existsSync,
): void {
  const missing = manifestPaths().filter((path) => !exists(join(projectRoot, path)));
  if (missing.length > 0) {
    throw new Error(
      `EXPORT_MANIFEST references files that do not exist under ${projectRoot}:\n  ` +
        missing.join("\n  "),
    );
  }
}
