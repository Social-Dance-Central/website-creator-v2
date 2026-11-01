// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: drop the dead legacy `content.images` key from sections.
//
// The `images` key predates the gallery key-rename. It is read in EXACTLY ONE place —
// the enhanced_gallery fallback at src/components/public/sections/SectionRenderer.tsx:302
// (`rawImages?.length ? rawImages : arr(readLegacy(c,"images"))`), i.e. ONLY when
// `enhancedGalleryImages` is empty. Verified in prod: every section carrying `images`
// either (a) is an enhanced_gallery whose `enhancedGalleryImages` is the live source
// (or is empty in both keys), or (b) is a downloads/links section that renders `files`/
// links and never reads `images`. So the key is unused everywhere → dropping it is a
// zero-visual-change cleanup (some are large stale arrays superseded by curated sets).
//
// DURABLE + CRDT-safe: same recipe as the other legacy migrations — deactivate collab
// on affected pages with an active page_ydoc row (bump epoch, drain, force re-hydrate
// from sections), drop the key, then RAISE+rollback if any remain. Dry-run by default.
//
// Usage:
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-drop-legacy-images.mjs local            # dry-run
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-drop-legacy-images.mjs prod --apply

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

// Scan's gallery_legacy_images_key predicate (byte-identical).
const PRED = `content ? 'images'`;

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
  'affected_pages',       (SELECT count(DISTINCT page_id) FROM sections WHERE ${PRED}),
  'active_ydoc_to_drain', (SELECT count(*) FROM page_ydoc y WHERE y.active AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE ${PRED})),
  'by_type', (SELECT coalesce(json_object_agg(t, c), '{}'::json) FROM (SELECT type::text t, count(*) c FROM sections WHERE ${PRED} GROUP BY 1) s),
  'preview', (SELECT coalesce(json_agg(json_build_object(
      'id', left(id::text,8), 'type', type::text, 'label', left(label,26),
      'images_len', coalesce(jsonb_array_length(content->'images'),-1),
      'enhanced_len', coalesce(jsonb_array_length(content->'enhancedGalleryImages'),-1)
    ) ORDER BY type), '[]'::json) FROM sections WHERE ${PRED})
)`;

const dry = JSON.parse(psql(DRY_SQL));
console.log(`\ndrop legacy content.images — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  sections with images key : ${dry.total}`);
console.log(`  affected pages           : ${dry.affected_pages}`);
console.log(`  active ydoc to drain     : ${dry.active_ydoc_to_drain}`);
console.log(`  by section type          : ${JSON.stringify(dry.by_type)}`);
console.log(`  preview (images_len / enhanced_len):`);
for (const r of dry.preview) {
  console.log(`    · ${r.type.padEnd(16)} "${r.label || "(untitled)"}" [${r.id}] images=${r.images_len} enhanced=${r.enhanced_len}`);
}

if (dry.total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 sections carry the legacy images key.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Re-run with --apply to drop the key (atomic; rolls back if any remain).`);
  process.exit(0);
}

const APPLY_SQL = `
BEGIN;

CREATE TEMP TABLE _drained ON COMMIT DROP AS
SELECT y.page_id, public.deactivate_page_collaboration(y.page_id) AS new_epoch
FROM page_ydoc y
WHERE y.active
  AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE ${PRED});

UPDATE sections SET content = content - 'images' WHERE ${PRED};

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM sections WHERE ${PRED};
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % section(s) still carry images', n; END IF;
END $$;

SELECT 'drained_pages=' || count(*) FROM _drained;
COMMIT;
`;

const out = psql(APPLY_SQL).trim();
console.log(`\n✓ Applied. ${out}`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (gallery_images → 0)`);
