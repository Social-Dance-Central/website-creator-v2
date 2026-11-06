# Recovery and release operations

These commands prepare and verify releases. They do not automatically deploy hosted changes or republish customer sites. Keep credentials and inventories outside Git.

## Backups and isolated restoration

Use daily database and media snapshots with 30-day retention. Run them from a separate scheduled backup service with restricted credentials and separate durable backup storage. Alert when a snapshot is missing for 26 hours, a command fails, or restoration verification fails. An example daily schedule is `0 2 * * *` in UTC; avoid overlapping runs.

Database backup:

```sh
# BACKUP_DATABASE_URL: database connection with dump privileges, supplied securely.
# BACKUP_DIRECTORY: private durable mount, outside the application container.
node scripts/database-recovery.mjs backup "$BACKUP_DIRECTORY"
```

This writes a full custom-format pg_dump plus a SHA-256 manifest. Only managed snapshots older than 30 days are removed, after a new snapshot succeeds. Store the directory on encrypted durable backup storage with access independent of application credentials.

Verify at least weekly and before a release that changes stored data:

```sh
# Point BACKUP_DATABASE_URL at a disposable LOCAL Supabase cluster.
# Its role definitions and PostgreSQL extensions must match the source stack.
RESTORE_DATABASE_USER=supabase_admin node scripts/database-recovery.mjs verify /private/backups/snapshot.dump
```

The verifier creates a uniquely named scratch database, verifies the checksum, restores, reads the page count, and drops only that scratch database. It refuses nonlocal hosts. It omits the ACL for Supabase's generated `graphql_public.graphql` wrapper, whose definition is provisioned by Supabase rather than included in pg_dump; application grants, RLS, data, and functions are restored. Production recovery must use a provisioned Supabase target and verify that platform wrapper separately. Keep the application database untouched while inspecting the restored copy.

Media backups use S3-compatible source, backup, and restore storage:

```sh
# Each prefix needs _ENDPOINT, _BUCKET, _ACCESS_KEY and _SECRET_KEY.
# SOURCE_MEDIA: read-only application media access.
# BACKUP_MEDIA: separate bucket/credentials with snapshot write and retention access.
node scripts/media-recovery.mjs backup --prune

# RESTORE_MEDIA: an empty isolated destination bucket; never the active customer bucket.
node scripts/media-recovery.mjs restore 2026-09-10T02-00-00.000Z
```

Objects stream through private temporary files, and completed snapshot manifests contain per-object SHA-256 hashes. Restore validates these before upload. A failed snapshot has no completion manifest and must not count toward the daily backup target. Keep backup storage separate from source; application object deletion must not delete snapshots. Lifecycle rules on the backup bucket may remove abandoned snapshots after 30 days. This is an independent snapshot scheme and does not assume R2 supports native object versioning.

Hosted schedules, storage durability, permissions, alerting, and restoration remain deployment verification.

## Migration preflight and release

1. Freeze new publishing briefly, let active exports drain, and take verified database/media snapshots. Record the deployed application commit and current migration baseline. Editors do not need to save or export anything first: edits live in the collaboration service, which persists them shortly after they settle (`COLLAB_STORE_DEBOUNCE_MS`, default 2000 ms) and, on a graceful stop, finishes the in-flight persist (see `COLLAB_SHUTDOWN_GRACE_MS` in step 4). Still, avoid restarting collab while editors are mid-session.
2. With `DATABASE_URL` set securely, run `node scripts/migration-preflight.mjs /private/release/migrations-before.json`. Supply `MIGRATION_BASELINE=/private/previous-release/migrations.json` on subsequent releases. The check rejects unknown database versions, duplicate local versions, and changes/missing versions relative to the previous release's migration checksums. With no baseline, historical content drift is explicitly unverified. This checks migration history, not arbitrary out-of-band DDL.
3. Review pending SQL and existing invalid status/navigation values. Apply pending migrations with the normal Supabase migration workflow, and do not merely mark unapplied migrations as applied. Apply all migrations **before** deploying the new editor/worker. If the release changes the Y.Doc schema (`COLLAB_YDOC_SCHEMA_VERSION` in `server/shared/page-ydoc.ts`) or touches the collaboration RPCs, stop/drain the old collaboration replica first and deploy only the matching collaboration build. `page_ydoc` is written only through `SECURITY DEFINER` RPCs that record the schema version and the authority epoch, so an old binary fails its writes instead of downgrading data, but old and new collaboration servers must still not run concurrently across that boundary.
4. Deploy all three services from the Node 24 Dockerfile: web, worker and collaboration as defined in `.railway/railway.ts` (per-service `start` command and healthcheck: `npm run start:web` / `start:worker` / `start:collab`; preview with `railway config plan`, apply with `railway config apply`). Keep the collaboration service at exactly one replica until a shared Hocuspocus coordination backend exists. The Dockerfile takes these public values as build arguments for the web image: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SENTRY_DSN`, `VITE_EDITOR_CANONICAL_ORIGIN` and `VITE_COLLAB_URL=wss://<collab-host>`; Vite values set only at runtime do not alter the browser bundle. Keep service-role, R2, database and GitHub credentials runtime-only. The collaboration runtime requires `SUPABASE_URL` (or `VITE_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY` and the canonical editor origin in `COLLAB_ALLOWED_ORIGINS` (a comma-separated CORS allow-list for `/api/session` and `/api/flush`; the default is only the local dev origin). `COLLAB_OPERATION_TIMEOUT_MS` defaults to 30000 ms; the editor's 60 s publish-flush budget assumes that default (see `docs/publish-export-pipeline.md`). Set `COLLAB_SHUTDOWN_GRACE_MS` to the platform's SIGTERM stop-grace period, which must be at least the shutdown durability budget the collab service logs at boot, or a redeploy can kill the process in the middle of the final persist (Railway's stop-grace period cannot be expressed in `.railway/railway.ts`). The worker image must keep `src/`, `public/`, `server/shared/` and `server/worker/export-package/`: the export source collector reads them at runtime, and the Dockerfile copies them.
5. Route websocket upgrades to the collaboration service and preserve `Authorization`/`Origin` headers. `POST /api/session` and `POST /api/flush` are limited inside the service, per visitor address before authentication and per user after it; unauthenticated websocket floods still have to be rate-limited at the edge (Cloudflare), without interrupting established websocket traffic. Setting the same `CLOUDFLARE_ORIGIN_SECRET` on web and collab, with a Cloudflare rule that writes `X-SDC-Origin-Verify`, makes the pre-auth limits per real visitor (`server/shared/client-ip.ts`). Verify the collab readiness endpoint `GET /health/ready` returns 200 before sending editor traffic to it; unlike `/`, it proves the service can reach `page_ydoc`. Confirm the collab service runs `npm run start:collab` (per `.railway/railway.ts`) and reports one healthy replica.
6. Activate collaboration as a coordinated change: apply migrations, deploy the matching collab service first, then the web image, then enable traffic. Do not use a rolling collab deployment across a Y.Doc schema change. Open a test page in two authenticated browsers, verify mutual presence and edits, disconnect/reconnect one browser, and publish only after the editor reports durable sync. A missing or unhealthy collaboration service is a release stop: nothing in the editor can write without it.
7. Check `/api/v1/health`, collaboration `/health/ready`, authenticated readiness, sign-in, owner/editor/admin edits, viewer denial, permission revocation on an already-open socket, concurrent edits from two browsers, offline-edit replay after reconnect, SVG uploads, a partial upload retry, and a complete publish. Check Sentry with a controlled error in the hosted environment. Run the full test suite locally before release (see the CI cost policy below).
8. Run preflight again and save the resulting applied checksum baseline with the release. Verify no pending migrations. After reviewing/repairing legacy values, validate the three `NOT VALID` checks: `pages_v2_status_check`, `sections_navigation_mode_check`, and `sections_hidden_location_check`.

## Editable blog landing

A page route with the page URL `blog` is the editable blog landing. In the exported site, the blog page renders that page when a visible section is routed at `blog` (as a page, or hidden under a page); otherwise it renders the default article list (`BLOG_PAGE` in `server/worker/templates/scaffold.ts`). The listing itself is a Blog section placed on that page, with its own title, layout and post count. Articles are managed and published in the editor's **Blog** tab and keep their `/blog/<article-slug>` URLs. The sitemap lists `/blog` once, unless the editable landing page already owns that URL (then its own indexing choice applies), and always lists the published articles. Sites with an existing `blog` page route can save because `supabase/migrations/20260911010000_allow_blog_landing_page.sql` relaxed the navigation validator; it did not rewrite any page, section or SEO data.

## Forward recovery

Prefer an additive corrective migration and redeploy the compatible application. Do not reverse enum additions or drop recovered customer data. Do not roll the web or collaboration image back across a Y.Doc schema change: pages already migrated by the newer collaboration build carry the newer schema version, and the database fence makes the older build fail its writes. Use an isolated restored database to inspect/extract lost records before any production replacement. Restore missing media into a separate bucket, verify counts/hashes, then deliberately switch or copy references. Keep original shared media until all referring customer sites have been republished and verified.

### Collaboration rollback

The service-role collab projection (`save_full_page_service`) is the only writer of the normalized page tables, and edit authorization lives at the collab connection boundary (`user_can_edit_page`). For a rollback, stop/drain the single collab replica,
force-flush every open page, then call the service-role-only
`deactivate_page_collaboration(page_id)` RPC for each affected page so the normalized
rows are the durable source of truth. The RPC raises an error when the page has no active collaboration document, so a silent success cannot be mistaken for a drain. A later collaboration open rehydrates from normalized rows and
advances `authority_epoch`; stale service processes cannot write across that boundary.

## Customer-site republishing

```sh
node scripts/republish-inventory.mjs /private/release/republish-inventory.json
```

The inventory lists published or repository-linked pages, canonical URLs, forms and trusted widgets. Review it, republish a representative site first, and then process the remaining sites in bounded batches. For each site, record the generated commit, successful lockfile/Docker build, canonical redirect, security headers, gallery count/order, expected form recipient, and working widgets. Existing deployed sites receive template/dependency/form fixes only after republishing. The inventory command is read-only; it never pushes to GitHub.

## Deliberate policy exceptions

- **CI cost policy.** Lint, tests and coverage run on pushes to `main`/`prod` only; the lightweight `checks`, `audit` and `database-security` jobs stay on pull requests (`.github/workflows/ci.yml`). This is an owner-approved money-saving decision, so do not add PR-time lint/test/coverage back; run the full suite locally before handoff.
- **Author scripts and iframes.** Authorized owners, editors and admins may embed arbitrary HTTP(S) iframe hosts and trusted scripts. Non-script markup and uploaded SVGs are sanitized. Author scripts never run in the editor (the preview and the editor-hosted public routes render an inert placeholder, see `src/components/public/AuthorScriptsContext.tsx`), and author iframes shown on the editor origin are sandboxed (`src/lib/sanitize.ts`); scripts run only on the published site, on the site's own origin. That origin is shared with the page, so this is not a sandboxed multi-tenant embed policy.
- **Moderate security gate.** `node scripts/audit-security.mjs` (`npm run audit:security`) audits the root and `server/worker/export-package/` manifests and fails on any moderate-or-higher advisory that is not listed in `docs/security-audit-exceptions.json`, or whose exception has expired. Three exact advisories are currently excepted until **2027-01-31**: `glob` GHSA-3g3m-2fjr-6pw4 and `minimatch` GHSA-g3hv-75wg-m249 in the root tree, and `minimatch` GHSA-g3hv-75wg-m249 in the export package. All three are reachable only through development tooling (i18next-parser, eslint, shadcn) that runs on repository-authored patterns, never on request data; the production dependency trees no longer contain them. The exceptions do not mean these dependencies are vulnerability-free. Re-check for updated dependents before they expire.
- `custom_domain` and `custom_head_html` are deprecated database fields preserved for recovery. They do not provide domain provisioning or head injection. Use hosting configuration and the supported authorized script section where appropriate. `password_hash` was the same kind of deprecated, unused field, but `supabase/migrations/20260916000000_security_hardening_followup.sql` dropped the column outright (it was never written or read by app code); a recovery attempt that still references `password_hash` will fail with a column-does-not-exist error, not silently no-op.
