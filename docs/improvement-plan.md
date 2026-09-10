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
- [x] **KG6 — Single graph layer:** the legacy structural artifacts (`graph.json`, `CODEMAP.md`) are
  retired; files, symbols, endpoints and imports/importedBy live only in the sharded knowledge graph
  and per-file prompts.
- [x] **KG7 — Format-insensitive freshness:** `reviewed_hash` covers the normalised source; test
  prompts are untracked (light template, never stale); prompts no longer echo META.purpose or the
  refactor-protocol boilerplate; `--stamp` refuses prompts that hold no knowledge.
- [ ] **KG8 — Retire `--restamp-all`:** delete the one-shot hash-migration flag and
  `ScanResult.legacyHashes` once the normalised-hash change is on `main` (it can no longer match
  anything after that).

## Production readiness

Findings from the 2026-09-09 production-readiness audit. Full evidence, attack scenarios and
example fixes for every item are in
[`docs/history/2026-09-production-readiness-audit.md`](history/2026-09-production-readiness-audit.md)
(historical — many items are already fixed, see the banner at the top of that file); the IDs below
match that document. Ordered by remediation sequence, not by ID.

### Blockers — tenant isolation and abuse (must land before paying customers)

- [ ] **A-33 — Verify the bootstrap-admin path first:** `maybe_assign_initial_admin` grants global
  admin by hardcoded email string with no `email_confirmed_at` check. Confirm the hosted project's
  Auth "Confirm email" setting before anything else; if it is off, this is a global-admin backdoor
  and reorders the rest of this list.
- [ ] **A-1 — Authorize `pageId` on `POST /api/v1/exports`:** the handler never checks page access,
  and the worker then reads the page with the service-role client (RLS bypassed).
- [ ] **A-15 — Bound media cleanup:** deletion now requires admin. Add batch limits and an explicit
  ownership model before exposing object deletion to page editors.
- [ ] **A-16 — Derive the upload key prefix server-side:** unique server-generated object names
  prevent requests for an existing upload key, but the caller still chooses a shared-bucket prefix.
- [ ] **A-17 — Scope `POST /transcode-video`:** arbitrary keys are re-encoded and overwritten in
  place; add an ownership check, an `isVideoKey` guard, and queue concurrency.
- [ ] **A-32 — Wire up `authorizeOwnership`:** it is written and unit-tested with zero call sites.
  Extend it to collaborators and admins, then apply it uniformly rather than adding a fifth pattern.
- [x] **A-2 — Resolve editor client IPs across Cloudflare → Railway:** rate limiters use
  `CF-Connecting-IP` only behind a verified Cloudflare origin secret, fall back to Railway's
  edge-overwritten `X-Real-IP`, and never assume a fixed proxy-hop count.
- [ ] **B-1 — Close the exported-site email relay:** bake the recipient at export time, escape every
  field, add a limiter. Fix `server/web/routes/forms.ts` in the same change — both are live.
- [ ] **A-19 — Split the collaborator RLS policies:** `FOR ALL USING (user_can_access_page(...))`
  lets `viewer` collaborators write every page table. Read tier uses access, write tier uses
  `user_can_edit_page`.
- [ ] **A-22 — Drop `import_full_page`:** `SECURITY DEFINER`, `PUBLIC`-executable, never dropped,
  and it bypasses the admin-only page-creation policy.
- [ ] **A-18 — Guard the export-pipeline SSRF:** `media-embedder`'s `streamToDisk` has no allow-list,
  and follows redirects; streaming size limits and deadlines now bound resource use. Reuse
  `ssrfBlockReason` and re-validate every hop.

### Observability — required to detect the above

- [ ] **A-3 — Initialize Sentry:** both SDKs are dependencies and `SENTRY_DSN` is in both env
  schemas, but `Sentry.init` is called nowhere.
- [ ] **A-6 — Structured logging:** emit JSON with `requestId`, `userId` and stacks; the request id
  is returned to clients but never reaches a log line.
- [ ] **A-5 — Split worker liveness from readiness:** stub mode reports healthy while processing
  zero jobs. Alert on readiness and on `export_jobs` stuck in `queued`/`generating`.
- [ ] **A-28 — Backup and restore runbook:** none exists in-repo. Enable R2 object versioning, which
  is what makes A-15/A-16 recoverable.

### Data integrity and durability

- [ ] **A-21 — Guard the full-replace save:** `save_full_page` deletes every section absent from
  `p_sections`, and the load path silently drops sections that fail even the lenient parse.
- [ ] **A-26 — Optimistic concurrency:** no version column and no `updated_at` comparison, so
  concurrent saves destroy each other's additions. Collaborator editing is a shipped feature.
- [ ] **A-27 — Save UX:** add autosave and broader in-app navigation protection. Unload and page
  switching now protect dirty, saving and error states; saves acknowledge only their own snapshot.
- [ ] **A-4 — Root and canvas error boundaries:** the only boundary is panel-scoped.
- [ ] **A-23 — Rethrow in the export handlers:** `generate-export` and `push-to-github` swallow
  exceptions, so publish has zero retries. The two media handlers already do this correctly.
- [ ] **A-24 — Explicit queue options at every `send()`:** instance defaults do not apply to three of
  four queues. Add dead-letter queues and write `started_at`/`completed_at` so a reaper is possible.
- [ ] **A-25 — Stop inlining media in the job payload:** `push-to-github` carries every file
  base64-encoded through a Postgres `jsonb` row. Pass the R2 artifact key instead, and clean up the
  leaked export tmpdir.

### Export surface — each fix needs a re-publish sweep of every live site

- [ ] **B-2 — Invert the export dependency denylist to an allowlist:** it currently ships 379 MB of
  unused ffmpeg binaries plus a build-time GitHub download into every customer site.
- [ ] **B-3 — Pin exact versions and ship a lockfile in exports:** they install lockfile-less, so
  every customer rebuild floats.
- [ ] **B-4 — Add `helmet` to the export scaffold:** customer sites send no security headers.
- [ ] **A-11 — Reconcile the `/api/submit-form` path:** the client posts to `/api/submit-form` while
  the editor mounts `/api/v1`; add it to the route-parity test.

### Build, CI and configuration

- [ ] **A-14 — Pin build-critical deps exactly:** Railway builds with `npm install` and no lockfile,
  so CI validates a tree that never deploys.
- [ ] **A-12 — Align the Node version:** `railpack.json` pins 24 while `.nvmrc` and CI use 22 and
  `engines` says `>=20`.
- [ ] **A-13 — Lower the `npm audit` gate to `moderate`** with a reviewed allowlist; 48 moderates are
  currently invisible, including a Tiptap `mergeAttributes` prototype-pollution advisory.
- [ ] **A-29 / A-30 — Migration application and rollback:** migrations apply manually with no drift
  check and there are no down-migrations.

### Remaining

- [ ] **A-8 to A-48 (unlisted) — 18 Minor findings** tracked in the audit document: CORS scope,
  health-endpoint disclosure, un-indexed FK columns, dead columns, SVG upload XSS primitive,
  unsandboxed iframes, `react-query` used once, and others.

## Intentional constraints

- Pull-request CI remains limited to conserve GitHub Actions budget; run the full validation suite
  locally before handoff.
- Small visual clone groups are not automatically extraction candidates. Prefer abstractions only
  when behavior is expected to evolve together.
