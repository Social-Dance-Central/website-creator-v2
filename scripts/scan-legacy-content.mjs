// Read-only legacy-content scanner.
//
// Enumerates every stored page and counts legacy data shapes across all jsonb
// surfaces (pages_v2.hero_content, page_settings.settings + columns,
// sections.content/design/bg_*, *_translations.content). Purely SELECT — no write
// path exists in this script. Runs identically against local and prod: it reads
// DATABASE_URL and shells out to psql (same pattern as republish-inventory.mjs).
//
// Usage:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node scripts/scan-legacy-content.mjs local
//   # prod: railway run --service worker node scripts/scan-legacy-content.mjs prod
//
// The optional first arg is a label for the output file
// (.context/legacy-audit/inventory-<label>.json). Defaults to the DB host.
//
// password_hash is checked via `to_jsonb(ps.*) ? 'password_hash'` so the query
// never errors when the column has already been dropped (prod) — it reports both
// whether the column still exists AND whether any row carries a value.

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL is required (read-only scan).");
  process.exit(1);
}
const url = new URL(dbUrl);
const label = process.argv[2] ?? url.hostname;

// Single read-only aggregate. Every entry is a count; the C-category checks also
// return up to 10 sample page ids to make follow-up triage easy.
const QUERY = `
SELECT json_build_object(
  'generatedAt', now(),
  'db', json_build_object('host', inet_server_addr()::text, 'database', current_database()),
  'totals', json_build_object(
    'pages', (SELECT count(*) FROM pages_v2),
    'sections', (SELECT count(*) FROM sections),
    'page_settings', (SELECT count(*) FROM page_settings),
    'section_translations', (SELECT count(*) FROM section_translations),
    'page_translations', (SELECT count(*) FROM page_translations)
  ),
  'checks', json_build_object(
    -- SQL / column-level (only visible via direct DB, RPC strips password_hash)
    'password_hash_column_present', (SELECT count(*) FROM page_settings ps WHERE to_jsonb(ps.*) ? 'password_hash'),
    'password_hash_value_set',      (SELECT count(*) FROM page_settings ps WHERE (to_jsonb(ps.*)->>'password_hash') IS NOT NULL),
    'github_repo_in_settings_jsonb',(SELECT count(*) FROM page_settings WHERE settings ? 'github_repo_name'),

    -- gallery
    'gallery_legacy_images_key',    (SELECT count(*) FROM sections WHERE content ? 'images'),
    'gallery_images_plain_strings', (SELECT count(*) FROM sections WHERE jsonb_typeof(content->'images')='array' AND jsonb_typeof(content->'images'->0)='string'),
    'gallery_enhanced_key',         (SELECT count(*) FROM sections WHERE content ? 'enhancedGalleryImages'),

    -- button / cta legacy tokens (recursive scalar match; heuristic, may over-count)
    'button_animate_key',           (SELECT count(*) FROM sections WHERE content ? 'buttonAnimate'),
    'legacy_scroll_token',          (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.** ? (@.buttonType == "scroll" || @.linkType == "scroll" || @.ctaType == "scroll")')),
    'legacy_primary_style_token',   (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.** ? (@.buttonStyle == "primary" || @.style == "primary" || @.ctaStyle == "primary")')),

    -- section design
    'divider_type_key',             (SELECT count(*) FROM sections WHERE design ? 'divider_type'),

    -- focal points missing next to an image (legacy = pre-focal-point pages)
    'hero_image_missing_focal',        (SELECT count(*) FROM pages_v2 WHERE hero_content ? 'hero_image' AND NOT hero_content ? 'hero_image_focal'),
    'hero_mobile_missing_focal',       (SELECT count(*) FROM pages_v2 WHERE hero_content ? 'hero_image_mobile' AND NOT hero_content ? 'hero_image_mobile_focal'),
    'section_bg_image_missing_focal',  (SELECT count(*) FROM sections WHERE design ? 'background_image' AND NOT design ? 'background_image_focal'),
    'card_bg_image_missing_focal',     (SELECT count(*) FROM sections WHERE design ? 'card_background_image' AND NOT design ? 'card_background_image_focal'),

    -- legacy card-grid background: a section-level bg with no card_background_type
    -- (the migrateCardGridBackground read-time-only target — never persisted)
    'legacy_cardgrid_bg_candidate', (SELECT count(*) FROM sections WHERE layout::text IN ('card-half','card-third','card-quarter') AND NOT (design ? 'card_background_type') AND bg_type IS NOT NULL AND bg_type::text <> 'default'),

    -- testimonials stored with only the legacy author/photo keys (would not render)
    'testimonial_legacy_author', (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.testimonials[*] ? (exists(@.author) && !exists(@.authorName))')),
    'testimonial_legacy_photo',  (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.testimonials[*] ? (exists(@.photo) && !exists(@.authorImage))'))
  ),
  'samples', json_build_object(
    'gallery_legacy_images_key',    (SELECT coalesce((array_agg(DISTINCT page_id))[1:10], '{}') FROM sections WHERE content ? 'images'),
    'legacy_cardgrid_bg_candidate', (SELECT coalesce((array_agg(DISTINCT page_id))[1:10], '{}') FROM sections WHERE layout::text IN ('card-half','card-third','card-quarter') AND NOT (design ? 'card_background_type') AND bg_type IS NOT NULL AND bg_type::text <> 'default'),
    'testimonial_legacy_author',    (SELECT coalesce((array_agg(DISTINCT page_id))[1:10], '{}') FROM sections WHERE jsonb_path_exists(content, '$.testimonials[*] ? (exists(@.author) && !exists(@.authorName))')),
    'testimonial_legacy_photo',     (SELECT coalesce((array_agg(DISTINCT page_id))[1:10], '{}') FROM sections WHERE jsonb_path_exists(content, '$.testimonials[*] ? (exists(@.photo) && !exists(@.authorImage))'))
  )
)`;

const result = spawnSync(
  "psql",
  ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", QUERY],
  {
    encoding: "utf8",
    env: {
      ...process.env,
      PGHOST: url.hostname,
      PGPORT: url.port || "5432",
      PGUSER: decodeURIComponent(url.username),
      PGPASSWORD: decodeURIComponent(url.password),
      PGDATABASE: url.pathname.slice(1),
      PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer",
    },
  },
);
if (result.status !== 0) {
  console.error(result.stderr || "psql failed");
  throw new Error("Legacy-content scan query failed");
}

const report = JSON.parse(result.stdout);
const destination = `.context/legacy-audit/inventory-${label}.json`;
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, JSON.stringify(report, null, 2), { mode: 0o600 });

// Console summary.
console.log(`\nLegacy-content scan — ${label} (${report.db.host ?? "?"}/${report.db.database})`);
console.log(`  ${report.generatedAt}`);
console.log(
  `  totals: pages=${report.totals.pages} sections=${report.totals.sections} page_settings=${report.totals.page_settings}`,
);
console.log("  checks (count of matching rows):");
for (const [k, v] of Object.entries(report.checks)) {
  const flag = v > 0 ? "•" : " ";
  console.log(`   ${flag} ${k.padEnd(34)} ${v}`);
}
console.log(`\nWrote ${destination}`);
