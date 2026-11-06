# Improvement backlog (frozen 2026-09-10 snapshot)

> **Status (2026-11-06):** this file is a frozen snapshot, kept because task IDs (A-/B-/C-/D-/KG-/T-)
> are cited from code comments, graph prompts and audit reports. It is **not** re-reconciled: rows that
> are not marked here may be done, superseded or still open. Current findings and their order live in the
> dated audit reports under [`history/`](history/); the newest one is
> [`2026-11-06-reaudit-round6.md`](history/2026-11-06-reaudit-round6.md), and any later report in that
> folder supersedes it. New work is tracked in pull request descriptions and GitHub issues, not by adding
> rows here.

Reconciled against the merged source on 2026-09-10. This file tracks remaining work; completed
implementation belongs in Git history. The [production audit](history/2026-09-production-readiness-audit.md)
and [remediation report](remediation-progress.md) are historical evidence, not current task lists.
Generated graph counts live in `codebase-graph/knowledge/graph.index.json` and `STALENESS.md`.

Last verified against `349dd16f3fc1cfbcaa64f59e364a6e69fd2c48ad` (#440) on 2026-09-10: every remaining
row below was re-checked against that commit's source (not just trusted from a prior pass).

Freshness note (2026-09-10): this pin is now verified through `origin/main` #440 / `349dd16f`; the
rows below have not been re-reconciled against commits after that. One thing worth flagging so a reader doesn't
chase a stale scare: PR #421/#426 added a collaborators feature that broke all 67 `AdvancedPanel`
tests (missing `listCollaborators` mock, slipped past PR CI, only caught on push-to-main); that was
already fixed same-day by #431 (mocks extended) — the suite is green again as of current `main`, not
"currently broken."

IDs retain their original meaning. Deep-audit IDs are prefixed with **deep/** below to distinguish
that audit's C/S/P namespace from the architecture backlog. Priorities describe the next work to
schedule; they do not claim that hosted production has been inspected.

## Recently resolved

These shipped after the previous reconciliation pass but were still listed as remaining; verified
against source and removed from the tables below.

- **deep/S3** — the public readiness endpoint now runs behind a dedicated `readinessLimiter`
  (`server/web/routes/diagnostics.ts:30`; `GET /readiness` moved out of `health.ts`). Landed in #405.
- **A-17 / deep/S1** — `POST /transcode-video` rejects a non-video key with 400 before enqueueing
  (`server/web/routes/media.ts`, `VIDEO_KEY_PATTERN` check). Landed in #405.
- **deep/validated** — `validated(schema, handler)` in `server/web/middleware/validate.ts` replaced
  every `req.body as z.infer<...>` cast. Landed in #405.
- **deep/createApp** — `createApp()` now lives in `server/web/app.ts`; `server/web/index.ts` only
  bootstraps (listen/shutdown). Landed in #405.
- **C4** — `SectionsPanel.tsx`, `PagesPanel.tsx` and `AdvancedPanel.tsx` were split into
  `panels/sections/`, `panels/pages/` and `panels/advanced/` responsibility modules. Landed in #412.
- **T5** — `src/types/index.ts` is now a re-export barrel over `section.ts`, `page.ts`, `common.ts`,
  `style.ts` (and, until 2026-11, `section-content.ts`, whose unused aliases were removed); existing `@/types` imports are unaffected. Landed in #413.

## Priority 1 — operational and runtime follow-ups

| ID | Confirmed remaining work | Evidence and acceptance criteria |
|---|---|---|
| A-13 | Retire the temporary dependency exceptions. | `scripts/audit-security.mjs` already gates both manifests at moderate severity. The OpenTelemetry and Tiptap exceptions this row named are gone (2026-10). `docs/security-audit-exceptions.json` now holds three entries (glob and minimatch, reached only through the dev tooling since the Sentry 11.11.0 bump took them out of the production tree) that expire 2027-01-31; re-check for bumped dependents before then and remove them. |
| A-24 / deep/C7 | Verify active-job overlap and stale-job recovery. | `server/shared/queue-policy.ts` has retries, dead letters, expiry and queued push deduplication; its `short` policy only prevents duplicate queued jobs. Prove a slow/expired push cannot race a replacement for the same export, add recovery for stale application job rows, and exercise concurrent and expired-job scenarios against pg-boss. `started_at`/`completed_at` already exist. |

### Deployment checks requiring operator evidence

The runbooks and scripts exist; applying them to hosted services is a separate operation. These
items remain open until release records supply evidence:

- **A-29 / A-30 — Migration rollout and recovery:** follow [recovery-and-release.md](recovery-and-release.md)
  and [supabase/README.md](../supabase/README.md). Compare hosted migration history with the ordered
  repository history, rehearse forward recovery, and verify revision-aware saves and tenant policies
  on the deployed schema. Do not reintroduce the legacy full-replace save client.
- **A-28 — Backup operation:** schedule independent database/media snapshots, retention and failure
  alerts; record a successful isolated restore. The runbook uses separate media snapshots, so do
  not assume bucket versioning has been enabled.
- **A-5 / A-24 — Monitoring:** verify worker readiness and alert delivery for stalled exports and
  dead-letter jobs, including a deliberately induced failure in a disposable environment.
- **A-33 — Bootstrap-admin removal rollout:** the tenant-permission migration removes the bootstrap
  trigger/function. Confirm that migration is applied and inspect existing admin membership; source
  code cannot establish the hosted state.
- **B-1–B-4 — Republish existing customer sites:** use the read-only inventory script from the release
  runbook, then record bounded republishing and smoke checks. Old deployments do not automatically
  receive the current form handler, dependency lockfile or security headers.

## Priority 2 — architecture and contributor experience

| ID | Remaining change | Evidence and acceptance criteria |
|---|---|---|
| C3 | Split export template responsibilities. | `server/worker/templates/scaffold.ts` still owns generated server, metadata and page templates (see `docs/codebase-graph` for current line count). #409 extracted only the Express server template (now the typed modules in `server/worker/templates/server/`, assembled into one server.js); the metadata and page template generators remain in `scaffold.ts`. Extract along the remaining boundaries; retain the existing export-package allowlist/lockfile and standalone prerender program. Generated-project build, route parity and form/security tests must pass. |
| C5 / deep/P2 | Finish narrowing editor subscriptions where useful. | `EditorLayout` already selects page/save/history state, but it and `EditorSidebar` still call `useUIStore()` without selectors. Narrow those subscriptions and profile the dirty-state calculation over full/temporal stores; preserve dirty/save semantics. Keep intentional autosave/unload effect subscriptions. |
| DX4 | Quiet the test environment. | `src/test/setup.ts` probes Node's localStorage global and lacks a shared `scrollTo` shim. Install controlled DOM shims and remove the stale Node-version commentary; successful DOM tests should produce no localStorage/scrollTo environment warnings without suppressing real failures. |
| DIR1 | Make public/editor directory ownership clearer. | The export manifest still lists safe root lib/schema exceptions; `src/pages/` mixes editor and public routes. Move only verified safe modules into explicit public domains, then update callers and collectors. Preserve route URLs, public context lifecycles and export parity; dead constants/schema barrels already removed on main must stay removed. |
| deep/client-factory | Consolidate Supabase client construction on the worker side. | #405 already made `server/web/services/supabase.ts` the single factory for the web process (memoized service-role/anon/per-token clients; `authorize.ts` now imports `createUserScopedClient` from it). `server/worker/jobs/generate-export.ts`, `server/worker/services/media-job-access.ts` and `server/worker/services/job-status.ts` still each call `createClient(...)` independently. Share a worker-side factory while preserving caller JWT versus service-role isolation; authorization and worker tests must prove credentials do not cross requests. |
| deep/env | Consolidate remaining service configuration reads. | #411 routed ~13 production `process.env` reads through `server/web/config/env.ts` / `server/worker/config/env.ts` / `server/shared/env.ts`. Direct reads remain in `server/shared/sentry.ts`, `server/shared/logger.ts`, `server/worker/index.ts` (`PORT`) and `server/worker/services/local-fs-sink.ts` (`EXPORT_LOCAL_DIR`). Classify intentional early-start/operator reads, consolidate the rest into the validated schemas, and test missing/invalid configuration without changing export behavior. |

## Priority 3 — shared behavior and graph maintenance

| ID | Remaining change | Evidence and acceptance criteria |
|---|---|---|
| R1 | Share CTA style and animation calculations. | `BottomCTA.tsx` and `FloatingCTA.tsx` duplicate these helpers. Share calculations while preserving placement, link behavior, gradient/glow tokens and existing CTA tests. |
| R2 | Share trusted embed injection. | `ScriptSection.tsx` and `ShortcodeSection.tsx` duplicate DOM parsing, script recreation and cleanup. Extract the common lifecycle; test rerenders/unmounts and widget execution, preserving the authorized-author script policy. |
| R3 | Share background-editor field modeling. | `CardBackgroundEditor.tsx` and `SectionBackgroundEditor.tsx` expose parallel background fields. Extract the common model while retaining their distinct defaults and controls; verify persistence and editor accessibility. |
| R4 | Consolidate the safe common public page composition. | `SectionPage.tsx`, preview and landing composition still have separate shells/data lifecycles. Extract only shared rendering behavior; preserve navigation, metadata, fonts, analytics and export route parity. |
| KG8 | Retire the one-shot hash migration machinery after this change lands on main. | Remove `--restamp-all` and `ScanResult.legacyHashes` only after the committed graph uses the AST hash. Keep normal stamping, deterministic regeneration and zero debt allowances. |
| KG5 | Generate architecture metrics only if prose needs mutable facts. | Counts already have generated owners. If another document needs them, add replaceable generated fact blocks rather than manually copied counts. No implementation is needed until a consumer exists. |

## Intentional constraints

- Lint, tests and coverage run on main/prod pushes only; pull requests keep lightweight checks,
  the independent security audit and database-security validation. This owner-approved CI policy
  resolves **A-7**; run the full suite locally before handoff.
- **A-40 / A-41:** authorized authors can embed trusted scripts and arbitrary HTTP(S) iframe hosts.
  This is an explicit product policy, documented in the recovery runbook, not a pending sandbox
  migration. Viewer write restrictions and non-script/SVG sanitization must remain enforced.
- **A-48:** `custom_domain` and `custom_head_html` remain deprecated database fields for recovery and
  do not imply supported domain-provisioning or head-injection features; any future removal needs a
  data migration. `password_hash` was the same kind of deprecated field but was already dropped
  outright in `20260916000000_security_hardening_followup.sql` (unused, never written or read by app
  code), so it no longer applies here.
- Similar-looking UI is not sufficient reason to extract an abstraction; share behavior expected
  to evolve together. Larger refactors above are follow-ups to the current tooling branch.
