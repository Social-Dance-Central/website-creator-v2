# Deep Audit Round 8 — Fresh / blind (2026-09-22)

**Commit:** `0172dbe915d7747ad99b77781283adf1ca130b57` (main, after #512/#513/#514/#515)
**Branch:** `rodriwp/deep-audit-round8`
**Method:** A fresh, deliberately **blind** full audit — every lane reasoned only from the current code and was instructed NOT to read prior audit reports, remediation docs, or memory (to avoid anchoring on "what's already fixed"). 7 lanes + 3 dedicated security deep-dives (exported-site XSS, RLS/DEFINER isolation, media/SSRF/path-traversal). Read-only.

---

> **Remediation (2026-09-22, branch `rodriwp/deep-audit-round8`):** T1, T2, M2, M3, M4, L1, L2, L5, L7 all fixed + tested; M1 accepted by design; L6 deferred (needs presigned-POST/upload-flow rework). Separate code-review: all fixes APPROVE (one flaky test caught + de-flaked). See the per-row notes.

## Verdict

**No Critical, no High *defect* found.** The security surface (authz/tenant-isolation, injection, XSS, SSRF, path-traversal, secrets, subprocess) came back clean from three independent deep-dives reasoning from scratch. The two **HIGH** items are **test-coverage gaps**, not live bugs. The substantive actionable findings are **MEDIUM** reliability/UX/fidelity gaps.

**Convergent signal:** `clone_page` is the clear weak spot — independently flagged by three lanes (stale-snapshot fidelity loss, missing `pg_temp` in search_path, and zero test coverage having already regressed twice). It's the highest-value place to harden.

## Findings

| # | Sev | Area | Location | Note |
|---|-----|------|----------|------|
| T1 | HIGH (test) | Coverage | `supabase/migrations/*clone_page*` | Zero tests; regressed twice (password_hash, label/description) |
| T2 | HIGH (test) | Coverage | `src/lib/editor/yjs/offline-update-store.ts` | IndexedDB save/load/quarantine/timeout/legacy-decode untested |
| M1 | ~~MED~~ ACCEPTED | Data fidelity | `clone_page` migration + `use-clone-page.ts` | Copies saved/normalized rows, not in-flight Y.Doc — **by design** (owner decision 2026-09-22): clone the saved version, not unsaved live edits. No fix. |
| M2 | MED | Client UX | `SaveRecovery.tsx:16`, `use-before-unload.ts:16,24` | Ungated collab nav/unload guard → false "discard changes?" prompt |
| M3 | MED | Reliability | `server/web/routes/forms.ts:187` | Resend call has no timeout → stalled provider holds request ~300s |
| M4 | MED | Reliability | `generate-export.ts`, `job-status.ts` | Export Supabase calls lack timeouts → duplicate `generate-export` + status flap |
| L1 | LOW | SEO | `scaffold.ts:714` (sitemap/llms/robots) | Ignores site-wide `robots_index:false` → GSC noindex warnings |
| L2 | LOW | Data | `clone_page` | Clones `status` verbatim → published clone never exported |
| L3 | LOW | Data | `page-adapter.ts:435`, `save-full-page-payload.ts:280` | Section-only locale writes an empty `page_translations` row (idempotent write-amp) |
| L4 | LOW | Data | `clone_page_remap_ids` | Blind jsonb text-replace over-broad (accepted, documented) |
| L5 | LOW | Security (DiD) | `clone_page` / `clone_page_remap_ids` | `search_path` omits `pg_temp` (not exploitable — behind admin gate) |
| L6 | LOW | Security (cost) | `r2-media.ts:196` | Presigned PUT binds no size → storage/cost abuse (worker-OOM already mitigated) |
| L7 | LOW | Perf (latent) | `r2-media.ts:478,559` | `get/putMediaObjectStream` bypass the `withR2Slot` concurrency gate |
| L8 | LOW-MED | Test | `server/collab/index.ts` | `shutdown()` signal/timeout wiring untested (only the pure formula is) |

Plus INFO: `text/plain`/`text/csv` uploads rely on CDN `nosniff`; blog `og:type=website`; `__proto__` guard in deepClone (non-exploitable). Open questions (load-test, not code): large-page synchronous export event-loop stall; projection partial-materialization deletion-diff robustness floor.

---

### T1 — `clone_page` has zero test coverage (HIGH, silence × blast-radius)
A SECURITY DEFINER RPC with hand-maintained column-list INSERTs into `pages_v2`/`page_settings`/`sections`/`section_translations`/`page_translations`/`blog_posts` + a blind UUID text-remap. It has regressed twice (dropped `password_hash`; dropped translated `label`/`description` — the latter shipped untested in #513). No SQL/JS test exercises it: no non-admin `42501` test, no "columns not dropped" diff, no id-remap-correctness test. A future column added to any cloned table will silently drop data on every clone (nullable/defaulted) or 42703 (NOT NULL) with nothing failing. **Fix:** add `supabase/tests/clone-page.sql` (wired into `test-db-security.sh`): (a) admin clone re-maps cross-references to *new* ids; (b) a generic no-columns-dropped diff per cloned table; (c) non-admin → 42501.

### T2 — Offline-draft IndexedDB recovery untested (HIGH)
`offline-update-store.ts` I/O (`saveOfflineUpdate`/`loadOfflineUpdate`/`quarantineOfflineUpdate`/`loadLatestQuarantinedOfflineUpdate`, `openDatabase`/`transact` incl. the 3s timeout-abort race and legacy-vs-structured `parseOfflineRecord`) is fully `vi.mock`ed in its only caller's test; only the pure `planQuarantineRetention` is unit-tested. A regression here silently loses a user's offline edit. **Fix:** add `fake-indexeddb` dev dep + a dedicated round-trip test (save→load bytes+epoch; quarantine moves off live key + prunes per `planQuarantineRetention`; legacy raw-`Uint8Array` still decodes).

### M1 — `clone_page` clones the saved snapshot, not in-flight Y.Doc — ACCEPTED (by design)
The RPC reads `pages_v2`/`sections`/`*_translations` directly (the debounced-projection/saved state) rather than the live Y.Doc, and `use-clone-page.ts` does not force-flush first. **Owner decision (2026-09-22): this is intended — clone reproduces the last *saved* version, not unsaved live edits.** No fix; recorded so future audits don't re-flag it. (Note this does NOT change the other clone_page items below, which stand: T1 tests, L2 status, L5 search_path.)

### M2 — Collab nav/tab-close guard shows a false "discard" prompt (MEDIUM)
`SaveRecovery.tsx` `NavigationGuard` and `use-before-unload.ts` read `saveStatus !== "clean"` with **no `isCollabEditor()` gate**, unlike every other `saveStatus` consumer. In collab mode `saveStatus` sits at `"dirty"` during active editing (only clears seconds later on `sync-health`), so in-app page switches / tab close trigger `window.confirm("…Leave and discard them?")` near-continuously — with no Save action to resolve it (collab hides Save), and the message is false (the Y.Doc already streamed). **Fix:** gate both behind `isCollabEditor(store)` and, in collab mode, key off the precise signal (`getCollabStore(...).pendingChanges > 0 || saveHealth === "error"`, per `isCollabPublishReady`).

### M3 / M4 — Missing timeouts (MEDIUM ×2)
- **M3:** `forms.ts` `resend.emails.send(...)` passes no `signal`; no Express request timeout either → a stalled Resend response holds the request (and its rate-limit slot) for undici's ~300s default. Fix: `AbortSignal.timeout(10s)` (SDK accepts request options), or move send to the pg-boss queue.
- **M4:** the export worker's Supabase calls (`generate-export.ts`, `job-status.ts`) omit the `.abortSignal(DATA_PLANE_TIMEOUT_MS)` discipline the collab service uses everywhere. A stalled call never resolves; pg-boss's 3600s expiry then dispatches a *second* `generate-export` for the same jobId, and since push is now inline (not the old `short`-singleton queue), two handlers can both reach `pushToGitHub` → `export_jobs.status` flaps between `done` and `queued`/`failed` (GitHub content stays consistent via the diff-commit + `git status` no-op). Fix: apply the same 30s AbortSignal to every Supabase call in the export path.

## Cleared (independently, from scratch)
- **AuthZ / tenant isolation:** no cross-tenant read/write/delete, no collaborator self-escalation, no admin self-grant; self-scoped `current_user_can_*` wrappers + revoked arbitrary-uid oracles; RESTRICTIVE editor policies exclude viewers; `save_full_page_service`/`get_full_page_service`/clone/transfer service- or admin-gated; no duplicate migration prefixes.
- **Injection / XSS:** every exported-site sink escaped/validated (`escapeHtml`, JSON-LD `<`, `toCssColor` shape-validation, `normalizeSiteBaseUrl` URL re-serialization, analytics charset filters, function-replacer marker substitution); client head/schema hooks use DOM-safe APIs, never `innerHTML`; owner `<script>`/CSP-off is accepted single-tenant design.
- **Media/SSRF/traversal:** presign keys server-derived + prefix-confined (`isPageMediaKey`); SVG DOMPurify (XXE/script/href/url() covered); `safeFetch` DNS-pinned + rebinding-safe + redirect-revalidated at every external fetch; ffmpeg/git via `execFile` (no shell, `GIT_ASKPASS`); worker jobs re-authorize (`authorizeMediaJob`); favicon/export paths contained.
- **Data integrity:** save-boundary pack/unpack symmetry; held-out/orphan translations correctly skipped (no 22023/22P02 wedge); authority-epoch CAS + per-page serializer close write races; migrations scoped.
- **Worker/perf:** pg-boss connection budget (12 ≤ 15), sharp/jemalloc memory, R2 fan-out gate + byte caps, collab shutdown timeout derived-not-hardcoded, dead-letter guarded.
- **Failure/idempotency:** GitHub push idempotent (`git status` no-op), export retry regenerates from source, export-job stuck-`queued` age-out, R2/transcode partial-failure reporting.

## Recommended action order
1. **Harden `clone_page`** (addresses T1 + L2 + L5; M1 is accepted/by-design — do NOT add force-flush): add the test suite, force `status=draft`, pin `search_path = public, pg_temp`.
2. **T2** — offline-draft IndexedDB tests (`fake-indexeddb`).
3. **M2** — gate the collab nav/unload guard (small, user-visible).
4. **M3/M4** — add timeouts (Resend + export-pipeline Supabase calls).
5. LOWs (L1 sitemap noindex, L6 presign size via POST-policy or edge, L7 streaming gate) as backlog.
