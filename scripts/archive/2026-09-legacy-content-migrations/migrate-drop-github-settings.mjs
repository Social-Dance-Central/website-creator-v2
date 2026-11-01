// ARCHIVED one-off data migration (see scripts/archive/README.md).
// Applied 2026-09 (PR #506, legacy-content cleanup) to prod; the read-time tolerance it replaced is gone.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Not part of any CI or lint run.
// Data migration: drop the legacy `github_repo_name` copy from page_settings.settings.
//
// The canonical home is the admin-guarded pages_v2.github_repo_name COLUMN. The
// settings-jsonb copy is a vestigial duplicate: publish reads the column
// (server/web/routes/exports.ts), the editor reads the column
// (rpcResponseToAppPage → RpcPageRow.github_repo_name), and github_repo_name is
// PROTECTED_PAGE_FIELDS (never in the ydoc). Verified in prod: every copy equals the
// column, so dropping it loses nothing.
//
// ⚠️ ORDERING: run this ONLY AFTER the code change that removes "github_repo_name"
// from SETTINGS_JSONB_FIELDS has deployed to prod. Before that, the collab projection
// (save_full_page_service, driven by SETTINGS_JSONB_FIELDS) re-materializes the key on
// each page's next save, so the drop would not be durable. No collab drain is needed
// (the value isn't in the ydoc); post-deploy the projection simply never writes it again.
//
// Dry-run by default; atomic --apply with a verify-or-rollback post-check. Idempotent.
//
// Usage:
//   DATABASE_URL=... node scripts/archive/2026-09-legacy-content-migrations/migrate-drop-github-settings.mjs local            # dry-run
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d --environment \
//     production --service worker -- node scripts/archive/2026-09-legacy-content-migrations/migrate-drop-github-settings.mjs prod --apply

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
  'total',          (SELECT count(*) FROM page_settings WHERE settings ? 'github_repo_name'),
  'col_unset',      (SELECT count(*) FROM page_settings ps JOIN pages_v2 p ON p.id = ps.page_id
                       WHERE ps.settings ? 'github_repo_name' AND p.github_repo_name IS NULL
                         AND nullif(btrim(ps.settings->>'github_repo_name'), '') IS NOT NULL),
  'stale_discarded',(SELECT count(*) FROM page_settings ps JOIN pages_v2 p ON p.id = ps.page_id
                       WHERE ps.settings ? 'github_repo_name' AND p.github_repo_name IS NOT NULL
                         AND p.github_repo_name IS DISTINCT FROM ps.settings->>'github_repo_name')
)`;

const dry = JSON.parse(psql(DRY_SQL));
console.log(`\ndrop legacy settings.github_repo_name — ${label} (${apply ? "APPLY" : "dry-run"})`);
console.log(`  settings copies to drop          : ${dry.total}`);
console.log(`  column UNSET (would lose value)   : ${dry.col_unset}`);
console.log(`  stale copies discarded (col wins): ${dry.stale_discarded}`);

// The pages_v2.github_repo_name column is admin-only-writable (protect_advanced_fields
// trigger), so this script cannot backfill it from plain SQL. If any column is unset,
// abort — the value would be lost. (Prod: 0 such rows — every column is populated. Local
// dev data has the value only in settings and is intentionally left alone.)
if (dry.col_unset > 0) {
  console.error(
    `\n✗ ${dry.col_unset} row(s) carry github_repo_name ONLY in settings (column unset). Dropping would` +
      ` lose it, and the admin-guarded column can't be backfilled via SQL. Backfill via the` +
      ` set_page_github_repo_name admin path first, then re-run. Aborting.`,
  );
  process.exit(2);
}
if (dry.total === 0) {
  console.log(`\n✓ Nothing to migrate — 0 settings copies.`);
  process.exit(0);
}
if (!apply) {
  console.log(`\nDry-run only. Ensure the SETTINGS_JSONB_FIELDS code change is DEPLOYED, then re-run with --apply.`);
  process.exit(0);
}

const APPLY_SQL = `
BEGIN;

-- Re-assert the safety guard inside the transaction (closes the check→apply TOCTOU):
-- refuse if any row would lose a settings-only value (column NULL, non-blank settings).
DO $$
DECLARE unsafe int;
BEGIN
  SELECT count(*) INTO unsafe
  FROM page_settings ps JOIN pages_v2 p ON p.id = ps.page_id
  WHERE ps.settings ? 'github_repo_name' AND p.github_repo_name IS NULL
    AND nullif(btrim(ps.settings->>'github_repo_name'), '') IS NOT NULL;
  IF unsafe <> 0 THEN RAISE EXCEPTION 'aborting: % row(s) carry github_repo_name only in settings', unsafe; END IF;
END $$;

UPDATE page_settings SET settings = settings - 'github_repo_name'
WHERE settings ? 'github_repo_name';

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM page_settings WHERE settings ? 'github_repo_name';
  IF n <> 0 THEN RAISE EXCEPTION 'migration incomplete: % settings copies remain', n; END IF;
END $$;

COMMIT;
`;

psql(APPLY_SQL);
console.log(`\n✓ Applied — dropped ${dry.total} settings copies (columns already authoritative).`);
console.log(`  Verify with: node scripts/list-legacy-occurrences.mjs ${label}  (github_repo_settings_jsonb → 0)`);
