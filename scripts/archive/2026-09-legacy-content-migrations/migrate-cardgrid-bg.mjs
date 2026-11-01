// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: persist the read-time legacy card-grid background migration.
//
// BACKGROUND: migrateCardGridBackground (server/shared/page-adapter.ts:328) runs at
// READ time only. For a card-grid section (card-half/third/quarter) that has a
// section-level "line" background (bg_type<>default) but no card_background_type, it
// MOVES the line background onto the card box and clears the line background. Because
// it's never persisted, the raw DB rows still carry the legacy shape, and the read-time
// code cannot be removed without restyling those sections. This migration writes the
// exact same result into the DB so the tolerance becomes removable.
//
// SCOPE GUARD: this script only handles bg_type='image' (the only shape present in prod
// — verified). If any affected row is solid/gradient/video it ABORTS and asks to extend,
// because those map to card_background_color/card_background_video (not covered here).
//
// Faithful mapping for the image case (mirrors migrateCardGridBackground exactly):
//   design.card_background_type  = bg_type ('image')
//   design.card_background_image = bg_value            (only if non-empty)
//   design.card_overlay_opacity  = design.overlay_opacity   (moved, if present)
//   design.card_gradient_start   = design.gradient_start    (moved, if present)
//   design.card_gradient_end     = design.gradient_end      (moved, if present)
//   drop design.overlay_opacity / gradient_start / gradient_end   (line bg cleared)
//   bg_type := 'default', bg_value := NULL                        (line bg cleared)
// (background_image_focal, if any, is intentionally left untouched — the read-time
//  migration doesn't move it either.)
//
// DURABLE + CRDT-safe: same recipe as migrate-primary-to-solid.mjs — deactivate collab
// on affected pages with an active page_ydoc row (bump epoch, drain, force re-hydrate
// from sections), rewrite, then RAISE+rollback if any legacy row remains. Dry-run by
// default and prints a per-row before→after preview. Idempotent.
//
// Usage:
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-cardgrid-bg.mjs local            # dry-run
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-cardgrid-bg.mjs prod --apply

import { spawnSync } from "node:child_process";

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
const url = new URL(dbUrl);
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith("--")) ?? url.hostname;
const apply = args.includes("--apply");

// Scan's legacy_cardgrid_bg_candidate predicate (byte-identical).
const PRED = `layout::text IN ('card-half','card-third','card-quarter')
  AND NOT (design ? 'card_background_type')
  AND bg_type IS NOT NULL AND bg_type::text <> 'default'`;

// The faithful design rewrite (image case). Reused by preview + apply.
const NEW_DESIGN = `(
  (design - 'gradient_start' - 'gradient_end' - 'overlay_opacity')
  || jsonb_build_object('card_background_type', bg_type::text)
  || (CASE WHEN coalesce(bg_value,'') <> '' THEN jsonb_build_object('card_background_image', bg_value) ELSE '{}'::jsonb END)
  || (CASE WHEN design ? 'overlay_opacity' THEN jsonb_build_object('card_overlay_opacity', design->'overlay_opacity') ELSE '{}'::jsonb END)
  || (CASE WHEN design ? 'gradient_start'  THEN jsonb_build_object('card_gradient_start', design->'gradient_start') ELSE '{}'::jsonb END)
  || (CASE WHEN design ? 'gradient_end'    THEN jsonb_build_object('card_gradient_end', design->'gradient_end') ELSE '{}'::jsonb END)
)`;

const pgEnv = {
  ...process.env,
  PGHOST: url.hostname,
  PGPORT: url.port || "5432",
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: url.pathname.slice(1),
  PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer",
};

function psql(sql) {
  const r = spawnSync("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: pgEnv,
  });
  if (r.status !== 0) {
    console.error(r.stderr || "psql failed");
    throw new Error("migration query failed");
  }
  return r.stdout;
}

const DRY_SQL = `
SELECT json_build_object(
  'total',                (SELECT count(*) FROM sections WHERE ${PRED}),
  'non_image',            (SELECT count(*) FROM sections WHERE ${PRED} AND bg_type::text <> 'image'),
  'affected_pages',       (SELECT count(DISTINCT page_id) FROM sections WHERE ${PRED}),
  'active_ydoc_to_drain', (SELECT count(*) FROM page_ydoc y WHERE y.active AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE ${PRED})),
  'preview', (SELECT coalesce(json_agg(json_build_object(
      'id', id, 'label', label, 'bg_type', bg_type::text,
      'bg_value', left(coalesce(bg_value,'(empty)'), 60),
      'new_card_keys', (SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(${NEW_DESIGN}) k WHERE k LIKE 'card_%')
    )), '[]'::json) FROM sections WHERE ${PRED})
)`;

const dry = JSON.parse(psql(DRY_SQL));
console.log(`\ncard-grid bg migration — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  legacy card-grid rows   : ${dry.total}`);
console.log(`  affected pages          : ${dry.affected_pages}`);
console.log(`  active ydoc to drain    : ${dry.active_ydoc_to_drain}`);
console.log(`  non-image (unsupported) : ${dry.non_image}`);
console.log(`  per-row preview (line bg → card bg):`);
for (const r of dry.preview) {
  console.log(
    `    · "${r.label || "(untitled)"}" [${r.id.slice(0, 8)}] ${r.bg_type} ${r.bg_value} → design +${JSON.stringify(r.new_card_keys)}`,
  );
}

if (dry.non_image > 0) {
  console.error(
    `\n✗ ${dry.non_image} affected row(s) are not bg_type='image' — this script only covers image.` +
      ` Extend NEW_DESIGN (card_background_color for solid/gradient, card_background_video for video) before applying.`,
  );
  process.exit(2);
}
if (dry.total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 legacy card-grid rows.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Eyeball the preview, then re-run with --apply (atomic; rolls back if any remain).`);
  process.exit(0);
}

const APPLY_SQL = `
BEGIN;

CREATE TEMP TABLE _drained ON COMMIT DROP AS
SELECT y.page_id, public.deactivate_page_collaboration(y.page_id) AS new_epoch
FROM page_ydoc y
WHERE y.active
  AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE ${PRED});

UPDATE sections
SET design = ${NEW_DESIGN},
    bg_type = 'default',
    bg_value = NULL
WHERE ${PRED} AND bg_type::text = 'image';

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM sections WHERE ${PRED};
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % legacy card-grid row(s) remain', n; END IF;
END $$;

SELECT 'drained_pages=' || count(*) FROM _drained;
COMMIT;
`;

const out = psql(APPLY_SQL).trim();
console.log(`\n✓ Applied. ${out}`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (cardgrid_bg → 0)`);
