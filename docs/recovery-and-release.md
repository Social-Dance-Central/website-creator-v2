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

This writes a full custom-format pg_dump plus a SHA-256 manifest. Only managed snapshots older than 30 days are removed, after a new snapshot succeeds. Store the directory on encrypted durable backup storage with access independent of application credentials. Browser draft backups are separate and do not replace database snapshots.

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

Local verification performed during remediation: a database snapshot restored 11 pages into a scratch database; a separate local S3 source/backup/restore test recovered matching bytes and verified the checksum. Hosted schedules, storage durability, permissions, alerting, and restoration remain deployment verification.

## Migration preflight and release

1. Freeze new publishing briefly, let active exports drain, and take verified database/media snapshots. Record the deployed application commit and current migration baseline. Notify active editors to save/download drafts before the save-protocol transition.
2. With `DATABASE_URL` set securely, run `node scripts/migration-preflight.mjs /private/release/migrations-before.json`. Supply `MIGRATION_BASELINE=/private/previous-release/migrations.json` on subsequent releases. The check rejects unknown database versions, duplicate local versions, and changes/missing versions relative to the previous release's migration checksums. With no baseline, historical content drift is explicitly unverified. This checks migration history, not arbitrary out-of-band DDL.
3. Review pending SQL and existing invalid status/navigation values. Before the collaboration schema-write-fence migration, stop/drain every old collaboration replica; that migration intentionally revokes the direct table writes used by old binaries. Apply pending migrations with the normal Supabase migration workflow, then deploy only the matching collaboration build—do not run old and new collaboration servers concurrently across this boundary. Apply all other pending migrations **before** deploying the new editor/worker. Do not merely mark unapplied migrations as applied. The local workspace's manually tested migrations have been registered in local history; that does not apply them to hosted environments.
4. Deploy all three services from the Node 24 Dockerfile: web, worker and collaboration as defined in `.railway/railway.ts` (per-service `start` command and healthcheck: `npm run start:web` / `start:worker` / `start:collab`; preview with `railway config plan`, apply with `railway config apply`). Keep the collaboration service at exactly one replica until a shared Hocuspocus coordination backend exists. Supply `VITE_YJS_EDITOR=true` and the browser-reachable `VITE_COLLAB_URL=wss://<collab-host>` as **web image build arguments**; Vite values set only at runtime do not alter the browser bundle. Keep service-role, R2, database and GitHub credentials runtime-only. The collaboration runtime requires `SUPABASE_URL` (or `VITE_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY`, the canonical web origin in `COLLAB_ALLOWED_ORIGINS`, and an explicit `COLLAB_OPERATION_TIMEOUT_MS` appropriate for the database latency budget. Keep `src/`, `public/`, shared renderer source, and `server/worker/export-package/` in the worker image for the source collector.
5. Route websocket upgrades to the collaboration service and preserve `Authorization`/`Origin` headers. Configure the edge to rate-limit websocket handshakes plus `POST /api/session` and `POST /api/flush` per source/user without interrupting established websocket traffic. Verify the collab readiness endpoint `GET /health/ready` returns 200 before enabling the editor flag; unlike `/`, it proves the service can reach `page_ydoc`. Confirm the collab service runs `npm run start:collab` (per `.railway/railway.ts`) and reports one healthy replica.
6. Activate collaboration as a coordinated change: after the schema-fence migration, deploy the matching collab service first, deploy the web image built with the two Vite arguments, then enable traffic. Do not use a rolling collab deployment across a Y.Doc schema change; the database fence makes an old instance fail writes rather than downgrade data. Open a test page in two authenticated browsers, verify mutual presence and edits, disconnect/reconnect one browser, and publish only after the editor reports durable sync. A missing/unhealthy collaboration service is a release stop, not a reason to let flag-on clients fall back to legacy writes.
7. Check `/api/v1/health`, collaboration `/health/ready`, authenticated readiness, sign-in, owner/editor/admin writes, viewer denial, permission revocation on an already-open socket, concurrent-save conflicts, offline-edit replay, SVG uploads, a partial upload retry, and a complete publish. Check Sentry with a controlled error in the hosted environment. Keep the agreed PR CI budget; run the full suite before release.
8. Run preflight again and save the resulting applied checksum baseline with the release. Verify no pending migrations. After reviewing/repairing legacy values, validate the three `NOT VALID` checks: `pages_v2_status_check`, `sections_navigation_mode_check`, and `sections_hidden_location_check`.

The versioned save RPC accepts required expected revisions and explicit deletion tombstones. The old save entrypoint returns a reload-required error; it must never regain destructive omission-based deletion. Existing open clients need a reload after preserving their draft. Existing inline export jobs remain compatible; old media jobs without authorization identity are skipped and can be regenerated by the operator tooling.

## Editable blog landing

Apply `20260911010000_allow_blog_landing_page.sql` to restore saving for sites with an
existing `blog` page route. It replaces the navigation validator without deleting, renaming,
or rewriting any page, section, SEO field, or article. Other reserved routes and duplicate-route,
parent, depth, authorization, and revision checks remain enforced.

Deploy the editor/worker changes and republish exported sites to activate the editable landing.
In **Pages**, open or create the Blog page and set **Page URL** to `blog`. Configure its title and
description under **Advanced SEO**. Click **Preview** on that page, then **Sections → Add section →
Blog** to place the listing on it and control its title, grid/list/featured layout, and post count. Articles are managed and
published in the **Blog** tab and retain their `/blog/<article-slug>` URLs. The editor's Blog tab
links to Pages and the `blog` page settings explain this relationship.

An existing Blog page without an assigned Blog section retains a default article list after its
editable content. Adding a Blog section replaces that default; hiding that section deliberately
hides the list. A site without an editable Blog page retains the native index. The sitemap emits
`/blog` once, or omits it when the editable landing opts out of indexing, while retaining articles.

The disposable database suite seeds a legacy Blog page before installing navigation constraints,
verifies the old save failure, then proves the new migration permits an unrelated save without
losing the page, attached content, or SEO. Generated-project tests build and prerender both native
and editable Blog sites, including article links and per-page SEO.

## Forward recovery

Prefer an additive corrective migration and redeploy the compatible application. Do not reverse enum additions or drop recovered customer data. The old editor cannot write safely against the new save protocol; an emergency code rollback must retain the new save client or pause writes and provide draft recovery. Use an isolated restored database to inspect/extract lost records before any production replacement. Restore missing media into a separate bucket, verify counts/hashes, then deliberately switch or copy references. Keep original shared media until all referring customer sites have been republished and verified.

### Collaboration rollback

The legacy authenticated writer (`save_full_page_v2`) has been removed, so there is
no second write path to fence off against an active `page_ydoc`: the service-role
collab projection (`save_full_page_service`) is the only writer, and edit
authorization lives at the collab connection boundary (`user_can_edit_page`). For a
rollback, stop/drain the single collab replica,
force-flush every open page, then call the service-role-only
`deactivate_page_collaboration(page_id)` RPC for each affected page so the normalized
rows are the durable source of truth. A later collaboration open rehydrates from normalized rows and
advances `authority_epoch`; stale service processes cannot write across that boundary.

## Customer-site republishing

```sh
node scripts/republish-inventory.mjs /private/release/republish-inventory.json
```

The inventory lists published or repository-linked pages, canonical URLs, forms and trusted widgets. Review it, republish a representative site first, and then process the remaining sites in bounded batches. For each site, record the generated commit, successful lockfile/Docker build, canonical redirect, security headers, gallery count/order, expected form recipient, and working widgets. Existing deployed sites receive template/dependency/form fixes only after republishing. The inventory command is read-only; it never pushes to GitHub.

## Deliberate policy exceptions

- A-7 retains main's owner-approved cost policy: lint, tests and coverage run on main/prod pushes only; lightweight checks and database security remain on PRs. Run the full suite locally before handoff.
- A-40 permits arbitrary HTTP(S) iframe hosts and trusted scripts from authorized owners/editors/admins. Non-script markup and uploaded SVGs are sanitized. Script execution shares the page origin; this is not a sandboxed multi-tenant embed policy.
- The moderate security gate checks both manifests. Two exact advisories currently have documented exceptions through **2026-10-09** in `security-audit-exceptions.json`: the Sentry/OpenTelemetry major migration and Tiptap 2-to-3 migration. Expired exceptions or any new moderate/high/critical advisory fail the gate. The exceptions do not mean these dependencies are vulnerability-free.
- `custom_domain` and `custom_head_html` are deprecated database fields preserved for recovery. They do not provide domain provisioning or head injection. Use hosting configuration and the supported authorized script section where appropriate. `password_hash` was the same kind of deprecated, unused field, but `20260916000000_security_hardening_followup.sql` dropped the column outright (it was never written or read by app code); a recovery attempt that still references `password_hash` will fail with a column-does-not-exist error, not silently no-op.


## Migration history after merging main

The remediation tenant-permission migration is now `20260910000002_tenant_write_permissions.sql`: main already owns version `20260910000000` for section scoping and `20260910000001` for service RPC permissions. Apply the complete ordered history; the versioned RPC also retains main's concurrent foreign-insert rejection. Disposable database validation covers the combined migrations and both security regression suites.

The earlier 22-migration local verification predates this merge. If a local test stack already recorded the old tenant-permission version, compare its stored migration SQL with both files before repairing that local history and applying main's missing migrations; do not mark the new main migration applied merely because its number already exists. Hosted environments that have not applied this PR should use the new unique version normally.
