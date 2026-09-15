# Production remediation progress

Updated 2026-09-10. The [original audit](history/2026-09-production-readiness-audit.md) is historical: 52 findings, comprising 7 critical, 27 major and 18 minor findings. This report tracks the agreed five-stage implementation plus the 1,000-image gallery requirement; it is not a claim that hosted production has been updated.

> Historical implementation report. See [the current backlog](improvement-plan.md) for remaining work confirmed after subsequent merges.

## Completion status

All five implementation stages are complete in this workspace. All 52 audit findings are accounted for: 50 have their agreed code, migration, tooling or documentation changes in place, and two retain explicitly accepted policies (A-7 and A-40). This includes implementation addressing all seven original critical findings. Eleven findings were already addressed before this remediation pass.

Production rollout remains outstanding. In particular, backup tooling is verified locally but is not a scheduled hosted backup service; migration history checks are not automatic schema synchronization; generated-site fixes do not update existing customer deployments until republished. Two dependency advisories retain temporary exceptions rather than completed major-version migrations.

## Finding-by-finding disposition

“Implemented” below means the agreed repository change is present and locally validated. Hosted configuration, migration application and customer-site verification are covered separately below.

| Findings | Repository status | Result |
| --- | --- | --- |
| A-1–6, A-9–12, B-4 | Previously addressed; retained | Export authorization, client-IP limits, error reporting/boundaries, worker readiness, structured logs, CORS/health/form routing, Node alignment and generated security headers. |
| A-7 | Accepted policy | Retain main's cost policy: lint/tests/coverage on main/prod pushes only; lightweight checks and database security on PRs. |
| A-8 | Implemented | Bounded polling with backoff; preserve job identity and offer Check again without starting another publish. |
| A-13 | Implemented with temporary exceptions | Moderate security gate checks editor and export dependencies. Two exact advisory exceptions expire 2026-10-09; new or expired moderate/high/critical findings fail. |
| A-14, B-2, B-3 | Implemented | Explicit export dependency allowlist, committed export manifest/lockfile, Node 24 Docker builds using npm ci, and worker source-collector inputs retained. |
| A-15–17, A-32 | Implemented | Page-scoped media authorization, server-derived prefixes, full-batch validation and worker permission rechecks. Legacy shared assets remain readable. |
| A-18, A-37 | Implemented | Public-address DNS validation and connection pinning, redirect revalidation, streamed byte/time bounds; migration batches cap at 200 with a total deadline. |
| A-19, A-20, A-22, A-33, A-44 | Implemented in migrations | Viewer writes denied, cross-page section mutations rejected, obsolete import/admin-email bootstrap removed, explicit admin permissions consistent. The A-22 tail (SECURITY DEFINER predicates left `EXECUTE TO PUBLIC` with an arbitrary uid — a boolean oracle for admin enumeration / cross-tenant page-access probing) is closed in `20260915130000_authz_definer_execute_hardening.sql`: the arbitrary-uid predicates are revoked from `PUBLIC`, RLS uses self-scoped `current_user_can_*_page(page_id)` wrappers, and every remaining definer function is granted only to the role that calls it. |
| A-21, A-26 | Implemented | Revision-checked transactional saves, explicit deletions, missing data preserved, malformed-load recovery and conflict handling. |
| A-27 | Implemented | Serialized autosave after 30 seconds idle or 60 seconds continuous editing, visible failures, draft download and navigation guards; manual Save retained. |
| A-23–25, A-36 | Implemented | Propagated worker errors, explicit retry/expiry/dead-letter policy, lifecycle metadata, durable artifact references and required-asset failure handling. |
| A-28–30 | Tooling/runbook implemented; hosted execution pending | Database/media snapshot and isolated restore tooling, migration-history/checksum preflight and additive forward-recovery release procedures. No automatic production migration or backup schedule is claimed. |
| A-31, A-34, A-35, A-38 | Implemented | Reused bounded clients, short successful-auth caching, consistent GitHub retries, installation-token caching and repository probe limits. |
| A-39, A-46 | Implemented | Trailing safe error middleware and visible data/provider failures instead of misleading empty results. |
| A-40 | Accepted policy, with hardening | Trusted scripts and arbitrary HTTP(S) iframe hosts remain supported. Non-script markup is sanitized and iframe schemes restricted; scripts are not sandboxed. |
| A-41, A-42 | Implemented | Enforced editing permissions, inert script extraction, sanitized surrounding markup and server-sanitized SVG uploads/storage. |
| A-43 | Implemented in migration | Four missing foreign-key indexes added. |
| A-45 | Implemented in migrations | Page status and navigation modes constrained; same-page parents, valid unique slugs, depth/cycle checks and immutable section page identity enforced. Existing legacy check violations require review before constraint validation. |
| A-47 | Implemented | Shared React Query cache for page/list/blog/repository reads, scoped identity and mutation invalidation; editable drafts remain in Zustand. |
| A-48 | Implemented | Unsupported database fields explicitly deprecated while preserving stored values. |
| B-1 | Implemented; customer republish pending | Saved page/form configuration determines recipients, subject and fields. Client values are validated and escaped in both editor API and generated-site handlers. |

## Gallery acceptance

- One selection supports 1,000 images; the 200 cap is per processing API request.
- Four concurrent uploads, overall progress, individual failure continuation, and failed-file retry without uploading successful files again.
- Stable selection order and incremental editor updates/saves; 50-row editor pagination keeps large galleries manageable.
- Processing calls split automatically; upload quotas and authentication handling accommodate the larger selection.
- Live local integration uploaded 1,000 files with peak concurrency four, processed five batches of 200, saved/reloaded all 1,000 in order, and completed the real export worker in 124 seconds. This used local Supabase and S3-compatible storage, not hosted R2/GitHub.
- A generated gallery was built from its lockfile and scrolled in headless Chrome: all 1,000 entries rendered, the final image was present, and no browser errors were recorded. Failure/retry behavior is additionally covered by component and API tests.

## Validation completed

| Check | Result |
| --- | --- |
| Full tests and coverage | 309 test files, 4,138 tests passed; 87.52% line coverage exceeds the 85% threshold. |
| Final migration-download boundary tests | 46 tests passed, including two additional batch-count/deadline regressions added after the full-suite run. |
| Typecheck and lint | Passed; lint retains four warnings in unrelated existing files. |
| Application build and size budget | Passed; 595.42 kB gzip JavaScript and 26.19 kB CSS, within 750/50 kB budgets. |
| Security gate | Passed with the two documented, expiring advisory exceptions; this does not mean all dependencies are vulnerability-free. |
| Docker builds | Editor/worker image and generated-site image built successfully; Node/runtime inputs checked. |
| Real database regression script | Viewer denial, editor writes, missing/explicit deletions, stale revisions, foreign sections, complete gallery persistence and invalid navigation checked in rollback-only transactions. |
| Database backup/restore | Full snapshot restored into an isolated scratch database; 11 pages verified and original local data preserved. The Supabase-managed GraphQL wrapper ACL caveat is documented in the runbook. |
| Media backup/restore | Separate local source/backup/restore buckets recovered matching bytes with SHA-256 verification. |
| Local migration preflight | Before the main merge: 22 applied, zero pending, with previous checksum baseline verified; subsequent migration-history reconciliation is described in the runbook. |
| Republish inventory | Read-only tooling exercised; zero published/repository-linked pages in the local inventory. Hosted inventory has not been queried. |
| Knowledge graph | Updated source prompts and generated graph; the original full graph check passed after committing implementation. Main now owns graph freshness inside graphify itself. |

Local evidence is saved under the gitignored `.context/` directory, including `live-gallery-results.json`, `generated-gallery-browser.json`, coverage/build logs and recovery logs. These are local checks, not hosted deployment evidence.

## What remains before production completion

Follow [Recovery and release operations](recovery-and-release.md):

1. Take verified hosted backups, review legacy navigation/status data, and apply the pending migrations before deploying the new editor and worker. Preserve active drafts through the save-protocol transition.
2. Configure durable daily database/media backups with separate credentials, 30-day retention, missing-backup/failure alerts and recurring isolated restore verification.
3. Verify hosted health/readiness, Sentry delivery, permissions, concurrent saves, upload retries and publishing with the actual providers.
4. Build the hosted republish inventory and republish/verify existing customer sites so forms, dependencies, headers and renderer fixes take effect.
5. Complete the Sentry/OpenTelemetry and Tiptap major migrations before their two advisory exceptions expire on 2026-10-09.

Docker/Supabase were restarted for local testing. The editor is available at http://localhost:8080, with a local worker on port 8082 and local S3-compatible media storage. No production deployment or customer email was performed; repository publication is separate from hosted rollout.

## Main merge verification

Merged main through `fc42c922`, retaining its database-pool lifecycle, protected repository destinations, published-form lookup, editor recovery, schema fixes and owner-approved CI cost policy. The tenant-permission migration now uses unique version `20260910000002`; the versioned save also rejects concurrent foreign-section collisions atomically. All combined migrations and both SQL regression suites passed in a disposable database; the application build, typecheck and lint passed, and the graph has 707 verified files with no stale/unreviewed entries. The full application run passed 4,297 of 4,298 tests; its remaining authentication fixture was updated for the bounded RPC contract and all four tests in that file passed on rerun, while the 1,000-image export regression also passed.
