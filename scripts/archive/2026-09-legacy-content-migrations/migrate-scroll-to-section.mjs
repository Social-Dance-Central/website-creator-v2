// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: legacy action token "scroll" -> canonical "scroll-to-section".
//
// Sibling of migrate-primary-to-solid.mjs — same rationale and same CRDT-safe recipe
// (a "scroll" button already renders as scroll-to-section via normalizeActionType,
// src/schemas/button.ts:73; the editor shows the canonical option and a plain Save
// rewrites nothing, so only a stored-value rewrite is durable).
//
// Recipe: deactivate_page_collaboration() on affected pages with an active page_ydoc
// row (bump epoch, drain sockets, force re-hydrate from sections.content), then
// rewrite "scroll" -> "scroll-to-section" in sections.content, then RAISE+rollback if
// any token remains. Idempotent; dry-run by default.
//
// Predicate is byte-identical to scan-legacy-content.mjs's legacy_scroll_token check
// (buttonType/linkType/ctaType == "scroll"). NOTE: Links-section items store the
// action under `type` (not `linkType`), which that scanner check does NOT count, so
// it is intentionally out of scope here too — keeping "0 remaining" consistent with
// the inventory. Covered shapes: top-level buttonType/linkType/ctaType + nested
// pricing tiers[].ctaType (the only recursive location the predicate reaches).
//
// Usage:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node scripts/archive/2026-09-legacy-content-migrations/migrate-scroll-to-section.mjs local            # dry-run
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-scroll-to-section.mjs local --apply
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-scroll-to-section.mjs prod --apply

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

// Recursive predicate — byte-identical to scan-legacy-content.mjs's legacy_scroll_token.
const PRED =
  '$.** ? (@.buttonType == "scroll" || @.linkType == "scroll" || @.ctaType == "scroll")';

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
  'recursive_total',      (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '${PRED}')),
  'buttonType_toplevel',  (SELECT count(*) FROM sections WHERE content->>'buttonType' = 'scroll'),
  'linkType_toplevel',    (SELECT count(*) FROM sections WHERE content->>'linkType' = 'scroll'),
  'ctaType_toplevel',     (SELECT count(*) FROM sections WHERE content->>'ctaType' = 'scroll'),
  'tiers_ctaType',        (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.tiers[*] ? (@.ctaType == "scroll")')),
  'affected_pages',       (SELECT count(DISTINCT page_id) FROM sections WHERE jsonb_path_exists(content, '${PRED}')),
  'active_ydoc_to_drain', (SELECT count(*) FROM page_ydoc y WHERE y.active AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE jsonb_path_exists(content, '${PRED}'))),
  'coverage_gap',         (
     (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '${PRED}'))
   - (SELECT count(*) FROM sections WHERE content->>'buttonType' = 'scroll'
         OR content->>'linkType' = 'scroll'
         OR content->>'ctaType' = 'scroll'
         OR jsonb_path_exists(content, '$.tiers[*] ? (@.ctaType == "scroll")'))
  )
)`;

const dry = JSON.parse(psql(DRY_SQL));
console.log(`\nscroll→scroll-to-section migration — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  recursive "scroll" tokens  : ${dry.recursive_total}`);
console.log(`    · top-level buttonType   : ${dry.buttonType_toplevel}`);
console.log(`    · top-level linkType     : ${dry.linkType_toplevel}`);
console.log(`    · top-level ctaType      : ${dry.ctaType_toplevel}`);
console.log(`    · tiers[].ctaType        : ${dry.tiers_ctaType}`);
console.log(`  affected pages             : ${dry.affected_pages}`);
console.log(`  active ydoc rows to drain  : ${dry.active_ydoc_to_drain}`);
console.log(`  coverage gap (must be 0)   : ${dry.coverage_gap}`);

if (dry.coverage_gap !== 0) {
  console.error(
    `\n✗ ${dry.coverage_gap} "scroll" token(s) sit in a shape the rewrites don't cover.` +
      ` Aborting — inspect before applying (the --apply post-check would roll back anyway).`,
  );
  process.exit(2);
}
if (dry.recursive_total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 "scroll" tokens.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Re-run with --apply to migrate (atomic; rolls back if any remain).`);
  process.exit(0);
}

const APPLY_SQL = `
BEGIN;

CREATE TEMP TABLE _drained ON COMMIT DROP AS
SELECT y.page_id, public.deactivate_page_collaboration(y.page_id) AS new_epoch
FROM page_ydoc y
WHERE y.active
  AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE jsonb_path_exists(content, '${PRED}'));

UPDATE sections SET content = jsonb_set(content, '{buttonType}', '"scroll-to-section"'::jsonb)
WHERE content->>'buttonType' = 'scroll';

UPDATE sections SET content = jsonb_set(content, '{linkType}', '"scroll-to-section"'::jsonb)
WHERE content->>'linkType' = 'scroll';

UPDATE sections SET content = jsonb_set(content, '{ctaType}', '"scroll-to-section"'::jsonb)
WHERE content->>'ctaType' = 'scroll';

UPDATE sections
SET content = jsonb_set(content, '{tiers}', (
  SELECT jsonb_agg(CASE WHEN e->>'ctaType' = 'scroll' THEN jsonb_set(e, '{ctaType}', '"scroll-to-section"'::jsonb) ELSE e END)
  FROM jsonb_array_elements(content->'tiers') e
))
WHERE jsonb_path_exists(content, '$.tiers[*] ? (@.ctaType == "scroll")');

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM sections WHERE jsonb_path_exists(content, '${PRED}');
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % "scroll" token(s) remain', n; END IF;
END $$;

SELECT 'drained_pages=' || count(*) FROM _drained;
COMMIT;
`;

const out = psql(APPLY_SQL).trim();
console.log(`\n✓ Applied. ${out}`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (scroll_action → 0)`);
