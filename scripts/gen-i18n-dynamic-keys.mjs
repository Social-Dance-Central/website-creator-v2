/**
 * Generates src/i18n/dynamic-keys.ts — the registry of i18n keys referenced only
 * via dynamic `t(variable)` calls over enumerated constants (which i18next-parser
 * cannot statically extract). Extracts the exact literal values from each source
 * constant's specific field(s), so the keys are byte-accurate and never drift.
 *
 * Over-including a harmless extra key is fine (it just gets translated); a MISSING
 * key would silently render English in other locales, so we err toward inclusion.
 * Font-family names (which must stay untranslated) are the one thing excluded.
 *
 * Re-run after adding/renaming an enumerated option consumed via `t(var)`:
 *   node scripts/gen-i18n-dynamic-keys.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

// Font-family names — rendered via t(font.value/label) but must NOT be translated.
const FONT_DENYLIST = new Set([
  "Outfit", "Poppins", "Montserrat", "Playfair Display", "Raleway", "Oswald",
  "Dancing Script", "Bebas Neue", "Inter", "Open Sans", "Roboto", "Lato",
  "Source Sans Pro", "Nunito", "Work Sans", "DM Sans",
]);

// source file → object fields whose string literals are dynamic-t() keys.
const TARGETS = [
  // shared primitives
  ["src/components/editor/shared/RichTextEditor.tsx", ["label"]],
  ["src/components/editor/shared/ButtonConfigEditor.tsx", ["label"]],
  ["src/components/editor/shared/DividerSelector.tsx", ["label"]],
  // section-editors
  ["src/components/editor/section-editors/HeroSectionEditor.tsx", ["ordinal"]],
  // panels
  ["src/components/editor/panels/ButtonEffectsEditor.tsx", ["label"]],
  ["src/components/editor/panels/ContentPanel.tsx", ["label"]],
  ["src/components/editor/panels/LanguageSwitcherAppearance.tsx", ["label", "description"]],
  // style descriptors only — the `label` field here holds font-family names,
  // which must NOT be translated (the one non-font `label` is seeded below).
  ["src/components/editor/panels/TypographyEditor.tsx", ["style"]],
  ["src/components/editor/panels/advanced/collaborators-group.tsx", ["label"]],
  ["src/components/editor/panels/pages/page-node-presentation.ts", ["label"]],
  ["src/components/editor/panels/sections/detail-defs.ts", ["label"]],
  ["src/components/editor/panels/seo/SEOScorePanel.tsx", ["label", "hint"]],
  // external constant tables consumed via dynamic t()
  ["src/constants/editor-tabs.ts", ["label"]],
  ["src/constants/section-types.ts", ["label", "category", "description"]],
  ["src/components/public/hero/hero-scroll-icons.ts", ["label"]],
  ["src/lib/editor/color-presets.ts", ["name"]],
  ["src/lib/public/schema-org.ts", ["label"]],
];

// Values that look like data-field keys or slugs, not UI copy (e.g. cta3_label).
const isFieldKey = (s) => /^[a-z0-9]+(_[a-z0-9]+)+$/.test(s);

const keys = new Set([
  // ChromeSlider SPOKEN = Record<string,string> (not a field:"" shape) — literal.
  "percent", "pixels",
  // SEOScorePanel checklist hints embedded in ternaries (hint: cond ? "…" : …),
  // which the field:"" regex can't capture.
  "Title is too short", "Title is too long",
  "Description is too short", "Description is too long",
  "Set a focus keyword", "Add keyword to page title",
  "Add keyword to meta description",
  // Record<K,string> label maps consumed via t(MAP[key]) — irregular shape, not
  // field:"value": LivePreview SIZE_LABEL, RoleBadge ROLE_LABEL, SettingsPanel
  // SWITCHER_STYLE_LABEL.
  "Desktop — click for mobile", "Mobile — click for tablet", "Tablet — click for desktop",
  "Owner", "Admin", "Editor", "Viewer",
  "Dropdown", "Flags", "Names", "Compact",
  // TypographyEditor POPULAR_PAIRINGS label not also present as a `style` value.
  "Bold Impact",
  // DesignPanel.tsx summary functions consume these via i18nextEditor.t(var):
  // SECTION_ANIMATION_LABELS (Record) + navbar/footbar/card capitalized enums.
  "Fade Up", "Fade In", "Slide from Left", "Slide from Right", "Zoom In",
  "Static", "Sticky", "no progress", "Medium",
]);

for (const [file, fields] of TARGETS) {
  const src = readFileSync(file, "utf8");
  for (const field of fields) {
    const re = new RegExp(`\\b${field}:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g");
    for (const m of src.matchAll(re)) {
      const val = m[1];
      if (!val) continue;
      if (FONT_DENYLIST.has(val)) continue;
      if (isFieldKey(val)) continue;
      keys.add(val);
    }
  }
}

const sorted = [...keys].sort((a, b) => a.localeCompare(b));
const body = sorted.map((k) => `  t(${JSON.stringify(k)}),`).join("\n");

const out = `/**
 * @file dynamic-keys.ts
 * @description AUTO-GENERATED registry of i18n keys referenced only through a
 * dynamic \`t(variable)\` call over an enumerated constant. i18next-parser can only
 * extract static \`t("literal")\` calls and prunes keys it doesn't see, so these
 * would otherwise be missing from the catalog (rendering English even in Spanish).
 *
 * Do NOT edit by hand — regenerate with:  node scripts/gen-i18n-dynamic-keys.mjs
 * \`t\` here is a compile-time identity marker the parser recognises, never a real
 * lookup (that happens at the render site).
 */

/** Identity marker recognised by i18next-parser as a translation call. */
const t = (key: string): string => key;

export const DYNAMIC_I18N_KEYS: string[] = [
${body}
];
`;

writeFileSync("src/i18n/dynamic-keys.ts", out);
console.log(`Wrote src/i18n/dynamic-keys.ts with ${sorted.length} dynamic keys.`);
