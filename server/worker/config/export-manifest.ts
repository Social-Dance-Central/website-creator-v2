/**
 * Single source of truth for source files that need special treatment in static exports.
 * Recursive public directories remain convention-based; every exceptional allowlist,
 * exclusion, path rewrite, and replacement lives here.
 */
export const EXPORT_MANIFEST = {
  staticAssets: [
    { source: "public/branding/sdc-symbol.png", output: "public/branding/sdc-symbol.png" },
    { source: "public/branding/sdc-logo.png", output: "public/branding/sdc-logo.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/branding/sdc-favicon.png" },
    { source: "public/branding/sdc-favicon.png", output: "public/favicon.ico" },
  ],
  rootComponentFiles: [],
  componentSwaps: {
    "src/components/public/sections/BlogSection.tsx":
      "src/components/public/sections/BlogSectionExport.tsx",
  } as Record<string, string>,
  excludedUiComponents: ["sonner-static.tsx", "calendar-export.tsx"],
  uiSwaps: {
    "sonner.tsx": "src/components/ui/sonner-static.tsx",
    "calendar.tsx": "src/components/ui/calendar-export.tsx",
  } as Record<string, string>,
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
  hookSwaps: [
    {
      sourceRelative: "hooks/public/useFormSubmit.ts",
      replacement: "src/hooks/export-swaps/useFormSubmitStatic.ts",
      output: "src/hooks/public/useFormSubmit.ts",
      renameFrom: "useFormSubmitStatic",
      renameTo: "useFormSubmit",
    },
    {
      sourceRelative: "hooks/public/use-mobile.tsx",
      replacement: "src/hooks/export-swaps/use-mobile-static.tsx",
      output: "src/hooks/public/use-mobile.tsx",
    },
  ],
} as const;
