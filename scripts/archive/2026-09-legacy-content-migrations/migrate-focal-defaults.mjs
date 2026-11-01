// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: backfill an EXPLICIT default focal point ({x:0.5,y:0.5} = center)
// onto backgrounds that have an image but no stored focal.
//
// WHY a migration: an absent focal already renders dead-center
// (focalToObjectPosition, src/lib/public/focal-point.ts), so this is visually a
// no-op. The point is to stop "center" being an IMPLICIT legacy state: the
// legacy-content scan (scripts/list-legacy-occurrences.mjs) flags every
// image-without-focal as an open action item. Persisting the default the editor
// now writes on add (DEFAULT_FOCAL) clears those rows for good. Three categories,
// byte-identical to the lister's arms 4/5/6:
//   · card_focal        sections.design.card_background_image (no *_focal)
//   · hero_focal         pages_v2.hero_content.hero_image (no hero_image_focal)
//   · hero_focal_mobile  pages_v2.hero_content.hero_image_mobile (no *_focal)
//
// DURABILITY / CRDT: `page_ydoc` (the authoritative Y.Doc) is fenced against
// direct writes, and while a page's ydoc row is `active` it is served verbatim —
// so a bare rewrite of sections.design / pages_v2.hero_content would revert on the
// next projection. `deactivate_page_collaboration(page_id)` bumps the authority
// epoch, drains live sockets, and forces the NEXT open to re-hydrate from the
// (about-to-be-fixed) rows (server/collab/document-persistence.ts). Both
// sections.design and pages_v2.hero_content are part of that projected doc, so the
// recipe is the same as migrate-primary-to-solid.mjs:
//   1. deactivate collab for affected pages that have an active ydoc row, then
//   2. jsonb_set the missing *_focal keys.
// Next open rebuilds the corrected doc; publish/export read the normalized rows.
//
// SAFETY: dry-run by default (prints what WOULD change). `--apply` runs one atomic
// transaction that deactivates, writes the three keys, then RAISEs+rolls back if
// ANY of the three predicates still matches (identical to the lister/scanner) — so
// it can never half-migrate. Idempotent: re-running finds nothing.
//
// Usage:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node scripts/archive/2026-09-legacy-content-migrations/migrate-focal-defaults.mjs local            # dry-run
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-focal-defaults.mjs local --apply
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-focal-defaults.mjs prod --apply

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

// The explicit center focal written into each gap. Matches DEFAULT_FOCAL /
// focalPointSchema ({x,y} in 0–1). Center renders identically to an absent focal.
const CENTER = `'{"x":0.5,"y":0.5}'::jsonb`;

// Per-category WHERE predicates — kept byte-identical to arms 4/5/6 of
// scripts/list-legacy-occurrences.mjs so "0 remaining" means the same thing the
// inventory scan reports.
const CARD_WHERE = `s.design ? 'card_background_image' AND NOT s.design ? 'card_background_image_focal'`;
const HERO_WHERE = `p.hero_content ? 'hero_image' AND NOT p.hero_content ? 'hero_image_focal'`;
const HERO_MOBILE_WHERE = `p.hero_content ? 'hero_image_mobile' AND NOT p.hero_content ? 'hero_image_mobile_focal'`;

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

// The set of pages that need a collab drain: any page owning a card-focal section
// OR a page whose hero is missing either focal.
const AFFECTED_PAGES = `
  SELECT DISTINCT s.page_id FROM sections s WHERE ${CARD_WHERE}
  UNION
  SELECT p.id FROM pages_v2 p WHERE (${HERO_WHERE}) OR (${HERO_MOBILE_WHERE})`;

// ── Dry-run report (always printed first) ─────────────────────────────────────
const DRY_SQL = `
SELECT json_build_object(
  'card_focal',           (SELECT count(*) FROM sections s WHERE ${CARD_WHERE}),
  'hero_focal',           (SELECT count(*) FROM pages_v2 p WHERE ${HERO_WHERE}),
  'hero_focal_mobile',    (SELECT count(*) FROM pages_v2 p WHERE ${HERO_MOBILE_WHERE}),
  'affected_pages',       (SELECT count(*) FROM (${AFFECTED_PAGES}) t),
  'active_ydoc_to_drain', (SELECT count(*) FROM page_ydoc y WHERE y.active AND y.page_id IN (${AFFECTED_PAGES}))
)`;

const dry = JSON.parse(psql(DRY_SQL));
const total = dry.card_focal + dry.hero_focal + dry.hero_focal_mobile;
console.log(`\nfocal-default backfill — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  card_focal (card_background_image_focal) : ${dry.card_focal}`);
console.log(`  hero_focal (hero_image_focal)            : ${dry.hero_focal}`);
console.log(`  hero_focal_mobile (…_mobile_focal)       : ${dry.hero_focal_mobile}`);
console.log(`  total focal gaps                         : ${total}`);
console.log(`  affected pages                           : ${dry.affected_pages}`);
console.log(`  active ydoc rows to drain                : ${dry.active_ydoc_to_drain}`);

if (total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 focal gaps.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Re-run with --apply to migrate (atomic; rolls back if any remain).`);
  process.exit(0);
}

// ── Apply: one atomic transaction (deactivate → write → verify-or-rollback) ────
const APPLY_SQL = `
BEGIN;

-- 1. Drain collab for affected pages with an active ydoc row: bumps the authority
--    epoch and forces the next open to re-hydrate from the (about-to-be-fixed)
--    sections.design / pages_v2.hero_content. Returns the new epoch per page.
CREATE TEMP TABLE _drained ON COMMIT DROP AS
SELECT y.page_id, public.deactivate_page_collaboration(y.page_id) AS new_epoch
FROM page_ydoc y
WHERE y.active AND y.page_id IN (${AFFECTED_PAGES});

-- 2. Write the explicit center focal into each gap (jsonb_set adds the key).
UPDATE sections s
SET design = jsonb_set(s.design, '{card_background_image_focal}', ${CENTER})
WHERE ${CARD_WHERE};

UPDATE pages_v2 p
SET hero_content = jsonb_set(p.hero_content, '{hero_image_focal}', ${CENTER})
WHERE ${HERO_WHERE};

UPDATE pages_v2 p
SET hero_content = jsonb_set(p.hero_content, '{hero_image_mobile_focal}', ${CENTER})
WHERE ${HERO_MOBILE_WHERE};

-- 3. Verify-or-rollback: ON_ERROR_STOP aborts the whole txn (no COMMIT) if any remain.
DO $$
DECLARE n int;
BEGIN
  SELECT (SELECT count(*) FROM sections s WHERE ${CARD_WHERE})
       + (SELECT count(*) FROM pages_v2 p WHERE ${HERO_WHERE})
       + (SELECT count(*) FROM pages_v2 p WHERE ${HERO_MOBILE_WHERE})
    INTO n;
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % focal gap(s) remain', n; END IF;
END $$;

SELECT 'drained_pages=' || count(*) FROM _drained;
COMMIT;
`;

const out = psql(APPLY_SQL).trim();
console.log(`\n✓ Applied. ${out}`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (card_focal / hero_focal / hero_focal_mobile → 0)`);
