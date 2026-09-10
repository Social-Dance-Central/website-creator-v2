# Current improvement backlog

Reconciled against the merged source on 2026-09-10. This file tracks remaining work; completed
implementation belongs in Git history. The [production audit](history/2026-09-production-readiness-audit.md)
and [remediation report](remediation-progress.md) are historical evidence, not current task lists.
Generated graph counts live in `codebase-graph/knowledge/graph.index.json` and `STALENESS.md`.

IDs retain their original meaning. Deep-audit IDs are prefixed with **deep/** below to distinguish
that audit's C/S/P namespace from the architecture backlog. Priorities describe the next work to
schedule; they do not claim that hosted production has been inspected.

## Priority 1 — operational and runtime follow-ups

| ID | Confirmed remaining work | Evidence and acceptance criteria |
|---|---|---|
| deep/S3 | Bound the public readiness endpoint's resource use. | `server/web/routes/health.ts` registers `/readiness` without a dedicated limiter, and `server/web/index.ts` mounts health routes before the global limiter. Add a dedicated probe limit or bounded cached result; preserve cheap `/health` liveness and test that repeated readiness requests cannot launch unlimited dependency probes. |
| A-17 / deep/S1 | Reject non-video media before enqueueing a transcode. | `server/web/routes/media.ts` checks the page prefix, and `server/worker/services/media-job-access.ts` rechecks authorization, but neither verifies a video extension. Add a shared video-key guard at the route and worker boundary; test authorized image/PDF keys are rejected and supported videos still enqueue. The cross-tenant overwrite is already guarded. |
| A-13 | Retire the temporary dependency exceptions. | `scripts/audit-security.mjs` already gates both manifests at moderate severity. `docs/security-audit-exceptions.json` permits specific OpenTelemetry and Tiptap advisories until 2026-10-09. Upgrade the affected dependency families, verify instrumentation and rich-text compatibility, remove the exceptions, and pass `npm run audit:security`. |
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
| T5 | Split domain types while retaining a temporary compatibility barrel. | `src/types/index.ts` still combines page, section, style and editor types. Introduce narrow domain imports without changing runtime output; typecheck and export-import-resolution tests must pass. |
| C3 | Split export template responsibilities. | `server/worker/templates/scaffold.ts` still owns generated server, metadata and page templates. Extract along these boundaries; retain the existing export-package allowlist/lockfile and standalone prerender program. Generated-project build, route parity and form/security tests must pass. |
| C4 | Split the large editor panels. | `SectionsPanel.tsx` and `PagesPanel.tsx` retain row, detail, projection and command logic together. Extract those responsibilities without changing public props; retain keyboard, sorting and navigation behavior and visually verify both chrome themes. |
| C5 / deep/P2 | Finish narrowing editor subscriptions where useful. | `EditorLayout` already selects page/save/history state, but it and `EditorSidebar` still call `useUIStore()` without selectors. Narrow those subscriptions and profile the dirty-state calculation over full/temporal stores; preserve dirty/save semantics. Keep intentional autosave/unload effect subscriptions. |
| DX4 | Quiet the test environment. | `src/test/setup.ts` probes Node's localStorage global and lacks a shared `scrollTo` shim. Install controlled DOM shims and remove the stale Node-version commentary; successful DOM tests should produce no localStorage/scrollTo environment warnings without suppressing real failures. |
| DIR1 | Make public/editor directory ownership clearer. | The export manifest still lists safe root lib/schema exceptions; `src/pages/` mixes editor and public routes. Move only verified safe modules into explicit public domains, then update callers and collectors. Preserve route URLs, public context lifecycles and export parity; dead constants/schema barrels already removed on main must stay removed. |
| deep/validated | Type validated request bodies. | `server/web/middleware/validate.ts` validates at runtime while route handlers repeat `req.body as z.infer<...>` assertions. Introduce a typed handler/accessor contract and migrate callers; malformed input must still return the same validation response. |
| deep/createApp | Separate app construction from listening. | `server/web/index.ts` still creates the app at module scope and immediately calls `start()`. Expose construction for tests without opening a listener; preserve middleware ordering and graceful shutdown. The prior error-handler-ordering defect is already fixed. |
| deep/client-factory | Consolidate Supabase client construction. | Authorization middleware and worker services create clients independently. Share factories within appropriate server domains while preserving caller JWT versus service-role isolation; authorization and worker tests must prove credentials do not cross requests. |
| deep/env | Consolidate remaining service configuration reads. | Direct environment reads remain in local sink, startup instrumentation and operational helpers alongside validated service schemas. Classify intentional early-start/operator reads, consolidate runtime service settings, and test missing/invalid configuration without changing export behavior. |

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
- **A-48:** deprecated database fields remain for recovery and do not imply supported password,
  domain-provisioning or head-injection features. Any future removal needs a data migration.
- Similar-looking UI is not sufficient reason to extract an abstraction; share behavior expected
  to evolve together. Larger refactors above are follow-ups to the current tooling branch.
