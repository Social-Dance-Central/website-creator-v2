# Current improvement backlog

This file contains only active architecture and developer-experience work. Completed work belongs
in Git history and merged PRs, not in a second status ledger. Generated counts belong in
`docs/codebase-graph/knowledge/graph.index.json` and `STALENESS.md`.

## AI and contributor experience

- [x] **DX1 — Agent-neutral entrypoint:** `AGENTS.md` is canonical; `CLAUDE.md` points to it and
  `.agents/skills` exposes the same repository skills.
- [x] **DX2 — Reliable section generator:** generate compatible components/tests and validate every
  typed registration point before writing.
- [ ] **DX4 — Quiet test harness:** remove the repeated Node localStorage warning and install a
  JSDOM `scrollTo` test shim so successful runs contain no error-looking output.

## Type and extension safety

- [x] **T1 — Typed section chunk registry:** preserve concrete lazy component prop types and require
  a public loader for every renderable section type.
- [x] **T2 — Typed editor registry:** require a compatible editor for every editable section type.
- [x] **T3 — Exhaustive layout policy:** every section type explicitly chooses allowed layouts.
- [ ] **T4 — Typed section content adapters:** incrementally replace generic content-record access in
  `SectionRenderer` with discriminated schema content without losing malformed-data fallbacks.
- [ ] **T5 — Domain type imports:** split the broad `src/types/index.ts` dependency hub into page,
  section, style, and editor domains while retaining a temporary compatibility barrel.

## Cognitive load

- [x] **C1 — Separate section loader/scaffolder responsibilities:** public chunk warming and
  validation-first scaffold planning no longer live in their dispatch/CLI files.
- [x] **C2 — Central export manifest:** exceptional export classifications have one owner.
- [ ] **C3 — Split export templates:** divide `server/worker/templates/scaffold.ts` into project
  config, generated server, document metadata, and generated page-template modules. The native
  prerender program is now separate and exercised by generated-project build tests.
- [ ] **C4 — Split editor panels:** separate list projection, sortable rows, detail groups, and
  commands in `SectionsPanel` and `PagesPanel` while preserving their public panel props.
- [ ] **C5 — Store selectors:** replace whole-store subscriptions in editor shell components with
  narrow Zustand selectors.

## Reuse and drift

- [ ] **R1 — CTA variants:** share configuration/style calculation between bottom and floating CTA
  implementations while keeping their distinct placement behavior.
- [ ] **R2 — Embed sections:** share the script/shortcode DOM injection implementation.
- [ ] **R3 — Background editors:** extract the common field model used by card and section
  background editors.
- [ ] **R4 — Public page shell:** continue consolidating the safe common subset of landing,
  preview, and section-page composition; do not force one shell across differing data lifecycles.

## Knowledge graph quality

- [x] **KG1 — Zero freshness debt:** stale and unreviewed allowances are zero.
- [x] **KG2 — Invalid semantic references fail:** orphaned symbols and unmatched overrides are hard
  graph errors.
- [x] **KG3 — Semantic-debt ratchets:** empty purposes and import cycles cannot increase unnoticed.
- [x] **KG4 — Remove navigation import cycle:** `NavItem` lives in a neutral types module.
- [ ] **KG5 — Generated fact blocks:** add generated, replaceable fact blocks if mutable metrics are
  ever needed in architecture prose; never hand-maintain counts.

## Production readiness

Findings from the 2026-09-09 production-readiness audit of commit `97b9b574`. Full evidence,
attack scenarios and example fixes are in
[`production-readiness-audit.md`](production-readiness-audit.md); the IDs below match that
document. **That document is a point-in-time snapshot and is not maintained — this section is the
current status.** Roughly half of its findings were remediated by PRs #372–#392; where the fix that
shipped differs from the fix the audit prescribed, the entry says so. Ordered by remediation
sequence, not by ID.

### Blockers — tenant isolation and abuse (must land before paying customers)

- [ ] **A-33 — Verify the bootstrap-admin path first:** `maybe_assign_initial_admin` grants global
  admin by hardcoded email string with no `email_confirmed_at` check. Confirm the hosted project's
  Auth "Confirm email" setting before anything else; if it is off, this is a global-admin backdoor
  and reorders the rest of this list.
- [x] **A-1 — Authorize `pageId` on `POST /api/v1/exports`** (#374): the handler now calls the
  `user_can_edit_page` SECURITY DEFINER function with the caller's JWT before enqueuing, so the
  worker's service-role read can no longer be aimed at another tenant's page.
- [ ] **A-15 — Bound media cleanup:** the admin gate landed, so deletion is no longer reachable by
  ordinary editors. Still missing: a batch limit and an explicit per-page ownership model before
  object deletion is exposed to page editors.
- [ ] **A-16 — Derive the upload key prefix server-side:** unique server-generated object names
  prevent requests for an existing upload key, but the caller still chooses a shared-bucket prefix.
  *In flight:* the server/web lane is moving media-key construction behind shared server-side
  constants.
- [ ] **A-17 — Scope `POST /transcode-video`:** arbitrary keys are re-encoded and overwritten in
  place; add an ownership check, an `isVideoKey` guard, and queue concurrency.
- [ ] **A-32 — Wire up `authorizeOwnership`:** it is written and unit-tested with zero call sites.
  Extend it to collaborators and admins, then apply it uniformly rather than adding a fifth pattern.
  *In flight:* the server/web lane is introducing a single `authorizePage()` helper for exactly this.
- [x] **A-2 — Resolve editor client IPs across Cloudflare → Railway:** rate limiters use
  `CF-Connecting-IP` only behind a verified Cloudflare origin secret, fall back to Railway's
  edge-overwritten `X-Real-IP`, and never assume a fixed proxy-hop count.
- [x] **B-1 — Close the exported-site email relay** (#376): the recipient is baked at export time,
  every field is escaped, and a limiter is in place. `server/web/routes/forms.ts` was fixed in the
  same change.
- [ ] **A-19 — Split the collaborator RLS policies:** `FOR ALL USING (user_can_access_page(...))`
  lets `viewer` collaborators write every page table. Read tier uses access, write tier uses
  `user_can_edit_page`.
- [ ] **A-22 — Drop `import_full_page`:** `SECURITY DEFINER`, `PUBLIC`-executable, never dropped,
  and it bypasses the admin-only page-creation policy.
- [ ] **A-18 — Guard the export-pipeline SSRF:** `media-embedder`'s `streamToDisk` has no allow-list,
  and follows redirects; streaming size limits and deadlines now bound resource use. Reuse
  `ssrfBlockReason` and re-validate every hop.

### Observability — required to detect the above

- [x] **A-3 — Initialize Sentry** (#372): `server/shared/sentry.ts` plus a per-service
  `instrument.ts` that is preloaded via `node --import` before any application module, on both the
  web server and the worker.
- [x] **A-6 — Structured logging** (#380): `server/shared/logger.ts` emits pino JSON with a request
  id propagated through `AsyncLocalStorage`, and per-job correlation in the worker.
- [x] **A-5 — Split worker liveness from readiness** (#386, #377): the worker reports readiness
  separately from liveness and the web server exposes `GET /readiness`. Alerting on
  `export_jobs` stuck in `queued`/`generating` is still an ops-side task.
- [ ] **A-28 — Backup and restore runbook:** none exists in-repo. Enable R2 object versioning, which
  is what makes A-15/A-16 recoverable.

### Data integrity and durability

- [ ] **A-21 — Guard the full-replace save:** `save_full_page` deletes every section absent from
  `p_sections`, and the load path silently drops sections that fail even the lenient parse. The
  full-replace contract is now documented in [`../supabase/README.md`](../supabase/README.md) and
  `AGENTS.md` → "Change the database"; the runtime guard is still missing.
- [ ] **A-26 — Optimistic concurrency:** no version column and no `updated_at` comparison, so
  concurrent saves destroy each other's additions. Collaborator editing is a shipped feature.
  *Planned next.*
- [ ] **A-27 — Save UX:** add autosave and broader in-app navigation protection. Unload and page
  switching now protect dirty, saving and error states; saves acknowledge only their own snapshot.
  *In flight:* the editor lane is fixing the save read-modify-write window and the save toast.
- [x] **A-4 — Root and canvas error boundaries** (#389):
  `src/components/editor/EditorErrorBoundary.tsx` wraps the editor shell with a recoverable
  boundary; the panel-scoped boundary remains beneath it.
- [ ] **A-23 — Rethrow in the export handlers:** still open. `server/worker/index.ts` catches,
  logs and reports `generate-export` and `push-to-github` failures but does **not** rethrow, so
  pg-boss never retries them. Only `transcode-video` rethrows. (An earlier note claimed this was
  fixed; it is not — verify against `server/worker/index.ts` before re-closing it.)
- [ ] **A-24 — Explicit queue options at every `send()`:** instance defaults do not apply to three of
  four queues. Add dead-letter queues and write `started_at`/`completed_at` so a reaper is possible.
  *In flight:* the worker lane is introducing a shared queue-name constant, which is the
  prerequisite.
- [ ] **A-25 — Stop inlining media in the job payload:** `push-to-github` carries every file
  base64-encoded through a Postgres `jsonb` row. Pass the R2 artifact key instead, and clean up the
  leaked export tmpdir.

### Export surface — each fix needs a re-publish sweep of every live site

- [ ] **B-2 — Invert the export dependency denylist to an allowlist:** #378 removed the ffmpeg
  binaries and the build-time GitHub download from exports, so the size problem is gone. The
  structural finding stands: `EDITOR_ONLY_DEPENDENCIES` in `server/worker/templates/scaffold.ts` is
  still a **denylist**, so every new editor dependency ships to customers until someone remembers to
  deny it. *In flight:* the worker lane is adding a dependency ratchet test as an interim guard.
- [ ] **B-3 — Ship a lockfile in exports:** half done. #384 pins exact versions in the export
  scaffold (and repo-wide), so a rebuild no longer floats on direct dependencies. Transitive
  dependencies still float because exports install without a lockfile.
- [x] **B-4 — Security headers on exported sites** (#383) — **fixed differently from the audit's
  prescription.** Do not "add `helmet`": helmet stays in `EDITOR_ONLY_DEPENDENCIES` on purpose, so
  customer sites take no extra dependency. The generated `server.js` sets HSTS,
  `X-Content-Type-Options`, and the rest by hand in a small middleware instead.
- [x] **A-11 — Reconcile the `/api/submit-form` path** (#382): covered by the route-parity test.

### Build, CI and configuration

- [x] **A-14 — Pin build-critical deps exactly** (#384): every `package.json` dependency and the
  exported-site scaffold's dependency list are pinned, with `.npmrc save-exact` and a scaffold guard
  test, so Railway's lockfile-less `npm install` resolves the tree CI audited.
- [x] **A-12 — Align the Node version** (#381): `railpack.json`, `.nvmrc`, `engines`, and every CI
  job are on Node 24.
- [ ] **A-13 — Lower the `npm audit` gate to `moderate`** with a reviewed allowlist; 48 moderates are
  currently invisible, including a Tiptap `mergeAttributes` prototype-pollution advisory.
- [ ] **A-29 / A-30 — Migration application and rollback:** migrations apply manually with no drift
  check and there are no down-migrations. The migration inventory in
  [`../supabase/README.md`](../supabase/README.md) makes the current state readable; it does not
  make it reproducible.

### Remaining

- [ ] **A-8 to A-48 (unlisted) — 18 Minor findings** tracked in the audit document: CORS scope,
  health-endpoint disclosure, un-indexed FK columns, dead columns, SVG upload XSS primitive,
  unsandboxed iframes, `react-query` used once, and others. Two have since moved: the
  health-endpoint disclosure was gated to admins (#387) and readiness errors were redacted (#388).

## 2026-09 deep-audit backlog

A second audit (2026-09-09/10) covered the data model, the export worker, the editor store and
AI-readability of the codebase. **These IDs are that audit's own namespace.** Its `C…`, `S…`, `P…`
and `D…` numbers are *not* the `C1–C5` cognitive-load IDs earlier in this file. Where the audit
re-raised something that already has an ID here (`C3`, `C4`, `R1`, `R4`, `T4`, `T5`), the entry
points back rather than duplicating the item.

### Data model and schemas — landed

- [x] **C1 — `empty` section type had no SQL enum value** (#392): added the `ALTER TYPE … ADD VALUE`
  migration and the zod ⊆ SQL parity test (`src/schemas/__tests__/section-type-sql-parity.test.ts`).
- [x] **C2 — Item-level schema passthrough** (#392): repeated item schemas no longer silently drop
  unknown keys on round-trip.
- [x] **Page-adapter migration extraction** (#392): the legacy-shape migration logic moved out of the
  hot adapter path in `server/shared/page-adapter.ts`.
- [x] **Dead constants deleted** (#392).

### Web service — in flight (server/web lane)

- [ ] **S1 — `POST /transcode-video` cross-tenant overwrite** (A-17): `requireAuth` only, any R2 key
  accepted, and the job re-encodes and overwrites that key in place. Fix: `pageId` in the schema,
  `authorizePage()`, key must be owned by the page and match a video extension.
- [ ] **S2 — Error middleware registered before static/SPA:** `server/web/index.ts` mounts
  `Sentry.setupExpressErrorHandler` and `errorHandler` at module scope, but the Vite/static/SPA
  handlers are added later inside `start()`; Express dispatches error handlers in registration order,
  so those paths bypass both. Also no `res.headersSent` guard. Fix: register last, add `createApp()`.
- [ ] **S3 — `/readiness` unauthenticated and outside the rate limiter:** three live dependency
  round-trips per call on a 2-connection pool. Fix: only `GET /health` before the limiter; a
  dedicated `readinessLimiter`.
- [ ] **S4 — `/check-repo` echoes raw exception text** (messages from `github-auth.ts` include a PEM
  header fragment) and mints a GitHub App token per debounced keystroke. Fix: redacted 502 body,
  installation-token cache.
- [ ] **S5 — Five live authorization patterns plus one dead** (A-32): `authorizeOwnership` has tests
  and zero call sites and enforces owner-only. Fix: one `authorizePage()` built on
  `user_can_edit_page`, mounted on every page-scoped route; server-derived upload prefix (A-16).

### Export worker — in flight (worker lane)

- [ ] **C4 — Export reports `generated` on upload failure:** `generate-export.ts` logs and drops
  each R2 upload error, then writes success with a partial manifest; `exportDir` leaks; a failed
  status UPDATE in `job-status.ts` is swallowed (rows stuck in `generating`).
- [ ] **C5 — `prerender.mjs` exits 0 on total render failure,** shipping an empty CSR shell with the
  home `<head>` on every route (the regression #330 fixed).
- [ ] **C6 — Worker swallows handler errors** (A-23): the `boss.work` wrappers in
  `server/worker/index.ts` catch and log, so pg-boss never retries.
- [ ] **C7 — Duplicate concurrent pushes** (A-24): `expireInSeconds: 600` on the worker instance
  applies to `push-to-github`, whose worst case exceeds it; no `singletonKey`; `generate-export`
  (sent by web) has no policy at all. Fix: queue-level policy via `createQueue`, `singletonKey`,
  dead-letter queues.
- [ ] **S6 — Export manifest points at deleted files:** seven of the swap/exclusion targets in
  `server/worker/config/export-manifest.ts` do not exist and `file-collector.ts` fails open. Fix:
  remove dead entries, `manifestPathProblems()` test, throw on a missing swap target.
- [ ] **S7 — Denylist ships server-only deps:** `pino` reaches every customer site; four listed
  exclusions are not even in `package.json`. Fix: deps ⊆ imports ratchet test.
- [ ] **Shared `QUEUES` constant:** queue names are bare literals in eight files. One owner in
  `server/shared/queues.ts`.

### Editor — in flight (editor lane)

- [ ] **C8 — Lost updates from read-modify-write on stale render snapshots:** `AdvancedPanel`
  `handleApplyThemeColors` rewrites the whole sections array from the rendered prop; five
  `updatePage({ translations })` sites do the same. Fix: RMW inside the store `set`.
- [ ] **C9 — Green toast on total failure:** blog import reports "Imported 0 blog posts." as success
  because `saveBlogPost` resolves `false` instead of rejecting.
- [ ] **C10 — Silent failed save** (A-27): `queries.savePage` swallows the Postgres error and
  `EditorLayout.handleSave` ignores the boolean; no toast. Also the A-21 floor (refuse to save an
  empty serialized sections array for a page that has sections) and surfacing sections dropped by
  the lenient load.
- [ ] **P1 — Three full-page `JSON.stringify` per keystroke:** the zundo `equality` function
  serializes every top-level key twice, and `use-auto-backup` serializes before its debounce.
- [ ] **P2 — Hand-rolled store mirrors instead of selectors** (C5 above): ten raw `.subscribe()`
  sites; `useStore(storeApi, selector)` everywhere; memoize the keyboard-shortcut options.

### Renderer and page shell — in flight

- [ ] **T4** — see "Type and extension safety" above. *In flight:* renderer lane restores the
  discriminant (`Section | UnknownSection` collapses it, leaving 72 unchecked content reads).
- [ ] **R1 / R4 / C3** — see "Reuse and drift" and "Cognitive load" above, plus the audit's
  **C3 — `enhancedGalleryOverlayText`** string-vs-boolean mismatch (owner text never renders).
  *In flight:* the visual lane collapses `src/pages/SectionPage.tsx` (four divergences from the
  shell that actually publishes); that PR is held for visual review before merge.

### Documentation drift — landed (this change)

- [x] **D1 — `improvement-plan.md` production-readiness section was 97% stale.**
- [x] **D2 — `production-readiness-audit.md` had no supersession banner.**
- [x] **D3 — No database runbook / `supabase/README.md`;** `db:types` script added (generated types
  still to be adopted).
- [x] **D4 — `server/shared` dual-compilation rule was undocumented.**

### AI readability

- [ ] **Env-var consolidation:** ten variables are read from `process.env` but declared in neither
  zod env schema. They are now documented in `.env.example` (this change); moving them into
  `server/shared/env.ts` / `server/web/config/env.ts` is still pending.
- [ ] **Shared media-key constants:** one owner for R2 object-key prefixes (pairs with A-16).
- [ ] **Dead-file deletions:** remove modules with no remaining importers.
- [ ] **Typed `validated()` accessor:** route handlers still re-cast `req.body` after
  `server/web/middleware/validate.ts` has already parsed it; a typed accessor removes the cast.
- [ ] **Rename `isR2Available` → `shouldEmbedMedia`:** the flag in
  `server/worker/jobs/generate-export.ts` / `services/webapp-generator.ts` names its cause, not its
  effect.
- [ ] **Knowledge-graph trim:** `docs/codebase-graph/knowledge/` has grown past the point where an
  agent reads it end to end.
- [x] **`AGENTS.md` runbooks** (this change): added "Change the database" and "Add a page setting
  honored on exported sites", plus the `server/shared` dual-compilation rule.
- [ ] **File-header docs** for `server/web/routes/*` and for `src/store/`, `src/constants/`,
  `src/types/`, `src/contexts/`.
- [ ] **Supabase client factory dedupe:** several call sites build their own client instead of
  sharing one factory.
- [ ] **`createApp()`:** extract Express app construction from `server/web/index.ts` so tests build
  the app without booting a listener.
- [ ] **Scaffold split** — see `C3` in "Cognitive load" above.
- [ ] **Panel splits** — see `C4` in "Cognitive load" above.
- [ ] **`T5` types split** — see "Type and extension safety" above.

## Intentional constraints

- **Standing policy (owner-approved 2026-09-10) — do not revert:** pull-request CI intentionally
  excludes `lint`, `test`, and `coverage` to conserve GitHub Actions budget; those run on
  `main`/`prod` push only. PRs keep the lightweight gate (`checks` + `database-security`). Run the
  full validation suite locally before handoff. This is the resolution of audit finding A-7
  (Accepted / won't-fix), not an open gap. Canonical statement: `AGENTS.md` → "Continuous
  integration policy". Do not re-enable PR-time testing without explicit owner sign-off.
- Small visual clone groups are not automatically extraction candidates. Prefer abstractions only
  when behavior is expected to evolve together.
