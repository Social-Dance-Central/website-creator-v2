// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: legacy button style "primary" -> canonical "solid".
//
// WHY a migration (not manual editing): a button stored as `"primary"` already
// renders as "solid" (normalizeButtonStyle, src/schemas/button.ts:63), and the
// editor displays it as "Solid" — so clicking "Solid" is a no-op and a plain Save
// writes `content` jsonb back verbatim. The only durable fix is to rewrite the
// stored value.
//
// DURABILITY / CRDT: `page_ydoc` (the authoritative Y.Doc) is fenced against direct
// writes, and while a page's ydoc row is `active` it is served verbatim (its stale
// "primary" would revert a bare sections rewrite on the next projection). BUT
// `deactivate_page_collaboration(page_id)` bumps the authority epoch, drains live
// sockets, and forces the NEXT open to re-hydrate a fresh doc FROM `sections.content`
// (server/collab/document-persistence.ts). So the safe recipe is:
//   1. deactivate collab for affected pages that have an active ydoc row, then
//   2. rewrite "primary" -> "solid" in `sections.content` (normalized source of truth).
// Next open rebuilds the corrected doc; the stale bytes are discarded. Publish/export
// read the normalized rows, so they see the fix immediately.
//
// SAFETY: dry-run by default (prints what WOULD change). `--apply` runs one atomic
// transaction that deactivates, rewrites the 3 known shapes (top-level buttonStyle,
// links[].style, pricing tiers[].ctaStyle), then RAISEs+rolls back if ANY "primary"
// token remains (recursive check identical to scan-legacy-content.mjs) — so an
// uncovered shape can never half-migrate. Idempotent: re-running finds nothing.
//
// Usage:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node scripts/archive/2026-09-legacy-content-migrations/migrate-primary-to-solid.mjs local            # dry-run
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-primary-to-solid.mjs local --apply
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-primary-to-solid.mjs prod --apply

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

// Recursive predicate — byte-identical to scan-legacy-content.mjs so "0 remaining"
// here means the same thing the inventory scan reports.
const PRED =
  '$.** ? (@.buttonStyle == "primary" || @.style == "primary" || @.ctaStyle == "primary")';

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

// ── Dry-run report (always printed first) ─────────────────────────────────────
const DRY_SQL = `
SELECT json_build_object(
  'recursive_total',       (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '${PRED}')),
  'buttonStyle_toplevel',  (SELECT count(*) FROM sections WHERE content->>'buttonStyle' = 'primary'),
  'links_style',           (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.links[*] ? (@.style == "primary")')),
  'tiers_ctaStyle',        (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '$.tiers[*] ? (@.ctaStyle == "primary")')),
  'affected_pages',        (SELECT count(DISTINCT page_id) FROM sections WHERE jsonb_path_exists(content, '${PRED}')),
  'active_ydoc_to_drain',  (SELECT count(*) FROM page_ydoc y WHERE y.active AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE jsonb_path_exists(content, '${PRED}'))),
  'coverage_gap',          (
     (SELECT count(*) FROM sections WHERE jsonb_path_exists(content, '${PRED}'))
   - (SELECT count(*) FROM sections WHERE content->>'buttonStyle' = 'primary'
         OR jsonb_path_exists(content, '$.links[*] ? (@.style == "primary")')
         OR jsonb_path_exists(content, '$.tiers[*] ? (@.ctaStyle == "primary")'))
  )
)`;

const dry = JSON.parse(psql(DRY_SQL));
console.log(`\nprimary→solid migration — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  recursive "primary" tokens : ${dry.recursive_total}`);
console.log(`    · top-level buttonStyle  : ${dry.buttonStyle_toplevel}`);
console.log(`    · links[].style          : ${dry.links_style}`);
console.log(`    · tiers[].ctaStyle       : ${dry.tiers_ctaStyle}`);
console.log(`  affected pages             : ${dry.affected_pages}`);
console.log(`  active ydoc rows to drain  : ${dry.active_ydoc_to_drain}`);
console.log(`  coverage gap (must be 0)   : ${dry.coverage_gap}`);

if (dry.coverage_gap !== 0) {
  console.error(
    `\n✗ ${dry.coverage_gap} "primary" token(s) sit in a shape the 3 rewrites don't cover.` +
      ` Aborting — inspect these before applying (the --apply post-check would roll back anyway).`,
  );
  process.exit(2);
}
if (dry.recursive_total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 "primary" tokens.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Re-run with --apply to migrate (atomic; rolls back if any remain).`);
  process.exit(0);
}

// ── Apply: one atomic transaction (deactivate → rewrite → verify-or-rollback) ──
const APPLY_SQL = `
BEGIN;

-- 1. Drain collab for affected pages with an active ydoc row: bumps the authority
--    epoch and forces the next open to re-hydrate from the (about-to-be-fixed)
--    sections.content. Returns the new epoch per page.
CREATE TEMP TABLE _drained ON COMMIT DROP AS
SELECT y.page_id, public.deactivate_page_collaboration(y.page_id) AS new_epoch
FROM page_ydoc y
WHERE y.active
  AND y.page_id IN (SELECT DISTINCT page_id FROM sections WHERE jsonb_path_exists(content, '${PRED}'));

-- 2. Rewrite the three known shapes.
UPDATE sections
SET content = jsonb_set(content, '{buttonStyle}', '"solid"'::jsonb)
WHERE content->>'buttonStyle' = 'primary';

UPDATE sections
SET content = jsonb_set(content, '{links}', (
  SELECT jsonb_agg(CASE WHEN e->>'style' = 'primary' THEN jsonb_set(e, '{style}', '"solid"'::jsonb) ELSE e END)
  FROM jsonb_array_elements(content->'links') e
))
WHERE jsonb_path_exists(content, '$.links[*] ? (@.style == "primary")');

UPDATE sections
SET content = jsonb_set(content, '{tiers}', (
  SELECT jsonb_agg(CASE WHEN e->>'ctaStyle' = 'primary' THEN jsonb_set(e, '{ctaStyle}', '"solid"'::jsonb) ELSE e END)
  FROM jsonb_array_elements(content->'tiers') e
))
WHERE jsonb_path_exists(content, '$.tiers[*] ? (@.ctaStyle == "primary")');

-- 3. Verify-or-rollback: ON_ERROR_STOP aborts the whole txn (no COMMIT) if any remain.
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM sections WHERE jsonb_path_exists(content, '${PRED}');
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % "primary" token(s) remain', n; END IF;
END $$;

SELECT 'drained_pages=' || count(*) FROM _drained;
COMMIT;
`;

const out = psql(APPLY_SQL).trim();
console.log(`\n✓ Applied. ${out}`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (button_primary_style → 0)`);
