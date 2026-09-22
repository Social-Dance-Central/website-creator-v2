# Deep Audit — Wired Code (2026-09-22)

**Commit:** `24cdbd37341018eabfcd2cc3ced6af1f01096d0d` ("Legacy-content cleanup…", #506)
**Branch:** `rodriwp/warsaw`
**Method:** 7 parallel specialist lanes (opus on data-integrity/security/export, sonnet on worker/collab/client/tests) + a 3-agent adversarial verification pass. Read-only; no source changed.
**Scope:** only code that is **wired and load-bearing**. One-shot migration scripts (`scripts/migrate-*.mjs`, `scan-legacy-content.mjs`, `list-legacy-occurrences.mjs`), already-deleted dead code, and the two tracked dependency-advisory exceptions were excluded. Load-bearing *legacy tolerance* (button `normalize*`, `"primary"`/`"scroll"` enum members, `migrateCardGridBackground`, focal-point legacy default, `SectionRenderer` `content.images` fallback, `v1-import.ts`) was audited for correctness, not deletion.

---

## Verdict

**No Critical, no live security or data-loss defect.** The security and export lanes came back clean, and all eight historical criticals from the 2026-09 production-readiness audit were re-confirmed closed against live code. Three **HIGH** correctness/availability defects and several **MEDIUM** reliability/coverage gaps were found and verified. One reported CRITICAL (client save no-op) and one reported HIGH (collaborator-authz) were **downgraded on verification** — the first because prod builds flag-ON, the second because the code is correct and only its test is missing.

This round did **not** converge to zero crit/high like rounds 3–5 — the three HIGHs (a save-wedge on legacy bilingual pages, an unthrottled collab connect flood, and an unrendered card-background image) are new/previously-unsurfaced and should be fixed before the next sign-off.

## Findings (severity-ranked, all verified)

| # | Sev | Area | File | Verified |
|---|-----|------|------|----------|
| H1 | HIGH | Save/data-integrity | `server/shared/save-full-page-payload.ts` + `20260917020000_save_full_page_service.sql` | CONFIRMED (data-conditional) |
| H2 | HIGH | Collab availability | `server/collab/collab-server.ts:567-581` | CONFIRMED |
| H3 | HIGH | Public render (Surface A+B) | `src/components/public/SectionWrapper.tsx:444-446` | CONFIRMED |
| M1 | MED | Client save landmine | `src/hooks/editor/use-page-crud.ts:274` | CONFIRMED (dev-only today) |
| M2 | MED | Test coverage | `supabase/tests/*.sql` (page_collaborators) | CONFIRMED (gap, code correct) |
| M3 | MED | Worker reliability | `server/worker/index.ts:239,276-284` | CONFIRMED |
| M4 | MED | Test coverage | export live-vs-static parity | CONFIRMED (gap) |
| M5 | MED* | Collab infra | compressed-frame vs proxy WS ceiling | Open question (infra) |
| M6 | MED* | Collab infra | `/api/flush` rate-limit key vs double-proxy | Open question (infra) |
| L1–L7 | LOW | assorted | see below | — |

`*` M5/M6 are low-confidence, infra-dependent — reported as operational checks, not confirmed code defects.

---

### H1 — Held-out section's translation override wedges the entire save (collab projection + publish)

- **Where:** `server/shared/save-full-page-payload.ts` — `buildSaveFullPagePayload` adds enum-/save-unsafe section ids to `heldOutIds` and excludes them from `p_sections` and from `deletions.sections` (`:436`), **but never filters their translation overrides** out of `payload.translations.sections` (`:400,455`; `liveSectionIds` at `:252-281` is built from *all* sections including held-out ones). The projection writer `server/collab/projection.ts:105,139` passes those translations to the RPC untouched.
- **Failure:** `save_full_page_service` (`supabase/migrations/20260917020000_…sql`) casts every translation's `section_id` to `uuid` at the foreign-section guard (`:98`) — a **non-UUID id raises 22P02 immediately** — and its translation loop `RAISE`s **22023 'Translation targets a missing section'** (`:232`) for a valid-UUID override whose section isn't in the upserted set. Either rolls back the whole transaction.
- **Blast radius:** Surface A — the continuous collab projection fails every store (normalized rows go permanently stale) and the publish force-flush gets a non-`written` result → **publish blocked**; Surface B — export reads the stale rows and serves outdated content. This is the same class as the "orphan section-translation → 22023 stuck save" incident, reopened via the *translation* leg for the exact legacy population `isSaveSafeDbSection` (see its doc comment at `:130-137`) exists to protect.
- **Reachability:** data-conditional, not clean-data reachable. `sections.id` is a `uuid` column, so a non-UUID id can only enter the authoritative Y.Doc via the client import / hand-authoring (JSON import) path, and it must also carry a translation override. On UUID-only pages it never fires.
- **Fix:** filter `translations.sections` by `!heldOutIds.has(String(t.section_id))` in `buildSaveFullPagePayload` (symmetric with the deletion diff). Belt-and-suspenders: make the RPC's foreign guard + translation loop `CONTINUE` past ids absent from `p_sections` instead of `RAISE`. Note the stale TS comment at `:245-249` claims the writer "SKIPS orphans" — the SQL does not; it raises.

### H2 — WebSocket `onAuthenticate` rate limiter runs *after* the Supabase auth calls it should bound

- **Where:** `server/collab/collab-server.ts:567-581` (`makeRateLimitedAuthorize`, the sole `onAuthenticate`, wired `:1493/:1581`): `await authorize(payload)` (which does `auth.getUser(token)` + `user_can_edit_page` RPC) runs at `:570` **before** `limiter.consume(...)` at `:571`.
- **Failure:** any connection with a garbage/expired token throws inside `authorize()` before the limiter counts it, so **unauthenticated** connect attempts are unthrottled. Each costs a network-bound `auth.getUser` to the shared Supabase GoTrue instance (bounded only by the 30s operation timeout). Hocuspocus has no built-in max-connections cap (`Server` config `:1564-1620` sets none), and WS upgrades bypass the HTTP `makeOnRequest` throttle.
- **Blast radius:** availability/DoS (not an authz bypass — auth still fails closed). A sustained flood can exhaust/slow the shared Auth API used by every tenant's login, and pin the single-replica collab event loop, taking down collaboration for all pages. The HTTP paths get this right — `makeOnRequest` (`~:1283-1315`) consumes the limiter *before* `authorizePage`.
- **Fix nuance:** the current limiter key is `${userId}:${pageId}`, which by design needs an authenticated identity — so this is **not** a simple statement reorder. Add a cheap **IP-keyed (or global) throttle on the upgrade/pre-auth path** before `authorize()`, mirroring the HTTP ordering. Severity HIGH as defense-in-depth; defensibly MEDIUM if Cloudflare/Railway edge WS connection-limiting is confirmed in prod.

### H3 — Card background image never renders on the default `"card"` layout

- **Where:** `src/components/public/SectionWrapper.tsx`. `cardBgMediaEl` (`:336-337`, renders when `cardBackgroundType === "image" && cardBackgroundImage`) is rendered in the card-**grid** branch (`:398`) but is **absent from the default non-grid `"card"` branch** (`:444-446`), which renders `editButton`, `cardVideoEl`, then `children` — no `cardBgMediaEl`. `DEFAULT_SECTION_LAYOUT = "card"` (`src/constants/defaults.ts:24`).
- **Failure:** a `card`-layout section with card background type "Image" falls through to `cardFillStyle`'s `case "image"` (`:163-169`, a solid/fallback fill) and the `<img>` is never mounted; text is also forced white (`cardHasImageBg`, `:433`) over that non-image fill, risking invisible text. Introduced by #497 ("focal point for background images"), which wired the new element into the grid path only.
- **Blast radius:** Surface A (editor preview) **and** Surface B (published/exported sites) — shared component. Opt-in config (not the default fill), so bounded, but silently broken on shipped exports.
- **Fix:** add `{!isBorderless && cardBgMediaEl}` to the non-grid branch after `:445` (mirror `:398`). Add a `SectionWrapper` test for `cardBackgroundType="image"` (currently only solid/transparent are covered).

---

### M1 — `savePage()` is an unconditional no-op; flag-off editor build silently discards all edits

`src/hooks/editor/use-page-crud.ts:274` — `savePage = () => Promise.resolve(true)`. In the flag-**off** (`VITE_YJS_EDITOR !== "true"`) Immer path, `use-autosave.ts` is live and `EditorLayout.handleSave` still expects a real write, but `save_full_page_v2` was dropped server-side — so edits vanish with no error and a never-clearing "unsaved" state. **Verified not live in prod:** `.railway/railway.ts:43` bakes `VITE_YJS_EDITOR: "true"`, `docker-compose.yml:20` sets it, and live collab proves the shipped bundle is flag-ON. Reachable only via local `npm run dev` or a future misconfigured build → **MEDIUM latent landmine.** Fix: guard `savePage`/`handleSave` to throw or log loudly when the flag is off, or delete the dead flag-off store path so misconfiguration fails loudly.

### M2 — `page_collaborators` write-path authz has zero regression test under a restricted role

RLS policies ("Owners can manage collaborators", "Explicit admins manage") **and** the `add_collaborator` in-body `42501` check are both correct today (`20260523000000`, `20260910000002`, `20260917000000`) — defense-in-depth, **not exploitable now**. But no test in `supabase/tests/*.sql` attempts a `page_collaborators` INSERT/UPDATE/DELETE under `SET ROLE authenticated` as a non-owner (rows are bootstrap fixtures only), and `collaborators.test.ts` fully mocks the client. A future migration touching these policies (this table has 5+ edits already) would ship a self-escalation regression green. **MEDIUM (test-gap).** Fix: add a non-owner write-denial block to `security.sql`/`remediation.sql` wired into `test-db-security.sh`.

### M3 — Dead-letter handler's terminal status write is unguarded; DLQ has no explicit retry policy

`server/worker/index.ts:239` creates `DEAD_LETTER_QUEUE` with bare `createQueue` (no `applyQueuePolicy`, so retryLimit falls back to pg-boss default 2 vs the app's 3). The handler (`:276-284`) `await updateJobStatus(...)` with no try/catch, and `updateJobStatus` (`server/worker/services/job-status.ts:46,50`) re-throws on Supabase error. A Supabase blip during dead-lettering leaves the `export_jobs` row stuck non-terminal; the retry-exhaustion Sentry event fires (`:281`) but the **secondary** write failure has no distinct signal. **MEDIUM.** Fix: wrap the call in try/catch with a distinctly-tagged `Sentry.captureException` and `return` (don't rethrow); pass an explicit policy to `createQueue(DEAD_LETTER_QUEUE)`.

### M4 — Export "live-vs-static parity" is tested only at the route-table level, not content

`export-route-parity.test.ts` only diffs `<Route path=…>` strings. A section/field/i18n divergence between the live renderer (`src/`) and the export scaffold (`server/worker/templates/scaffold.ts`) — the exact class behind #452 and the per-route-head incidents — would ship untested. **MEDIUM.** Fix: a fixture-based content-parity assertion (or at minimum a mechanical check that every `SECTION_DESIGN_FIELDS`/`HERO_CONTENT_FIELDS` key appears in both code paths, like the save-payload parity test).

### M5 / M6 — Collab infra open questions (operational checks, not confirmed code defects)

- **M5:** `COLLAB_MAX_WEBSOCKET_PAYLOAD_BYTES` defaults 16MB with `perMessageDeflate` on, sized for an assumed ~5–10× compression ratio under an upstream proxy WS message ceiling. If Cloudflare's actual per-message ceiling is below ~3.2MB, a large initial-sync frame could still be silently dropped (the "section-import 5MB-cap" class). Verify the largest real page's compressed sync frame vs the CF plan's WS ceiling.
- **M6:** `/api/flush` + `/api/session` trust `x-real-ip` only under the Railway marker. If Cloudflare fronts Railway and Railway treats CF's IP as peer, all users could collapse to one rate-limit key. Verify what `x-real-ip` actually contains for the collab service in prod.

### LOW

- **L1** `clone_page` copies possibly-stale normalized rows of a collab-active source (no ydoc flush before clone) — stale duplicate, no leak (`20260921020000_…sql:38-132`).
- **L2** `clone_page_remap_ids` blind text-replace is case-sensitive; a non-canonical-case (uppercase) UUID reference wouldn't remap (`20260918000000_clone_page.sql:43-48`) — only reachable via hand-authored/imported uppercase ids.
- **L3** Inline push path (`generate-export.ts:208-219`) base64s all embedded media with no cumulative memory cap (the R2 path has a 256MB budget) — Surface A no-R2 dev only; unreachable in prod.
- **L4** Orphan thumbnail + unrewritten gallery URL when a full image download fails mid-embed (`media-embedder.ts:386-407,482-488`) — no-R2 dev only.
- **L5** `scaffold.ts:330-331` comment overstates `getRoutes`/sitemap parity (behavior is correct — noindex pages are prerendered but excluded from sitemap; only the comment is imprecise).
- **L6** Global (not per-file) 85% coverage floor can mask a new 0%-coverage security-relevant file (`vitest.config.ts`; accepted/documented, flagged per charter).

## Historical criticals — re-confirmed CLOSED (live evidence)

| Finding | Live evidence |
|---|---|
| A-1 IDOR on exports | `export_jobs` RLS `WITH CHECK (user_id = auth.uid() AND user_can_edit_page(...))` (`20260915000000` → rebound `20260915130000:101`) + route `authorizeOwnership`. |
| A-15/16/17 media bucket delete/prefix/transcode-overwrite | `media.ts`: server-derived prefixes (`mediaUploadPathForPage`), `isPageMediaKey` gate, `requireAdmin` on delete/cleanup/migrate, `VIDEO_KEY_PATTERN` on in-place transcode. |
| A-19 viewer write via RLS gap | RESTRICTIVE editor policies via `current_user_can_edit_page` (role IN owner/editor), `20260917000000:41-44`, `20260910000002:20-34`. |
| A-20/21 save_full_page cross-page / unfloored delete | `save_full_page_service` foreign-section guards `:95-102` + per-upsert `WHERE page_id = p_page_id`; A-21 wipe-floor `projection.ts:109-115`. |
| A-18/37 SSRF export/favicon | `safe-download.ts` (DNS-pin + redirect revalidation + byte/time caps); `favicon-asset.ts` via `safeFetch`. |
| Favicon path traversal (#454) | `favicon-asset.ts:76-83` `readContained` + `scaffold.ts:611-631` allowlist; `data:` size-capped. |
| A-22 SECURITY DEFINER boolean oracle | arbitrary-uid predicates REVOKEd from PUBLIC/anon/authenticated; self-scoped `current_user_can_*` wrappers; `search_path` pinned (`20260915130000`, `20260917000000`). |
| A-33 bootstrap-admin hardcoded emails | `maybe_assign_initial_admin`/`is_bootstrap_admin`/`import_full_page` DROPped (`20260910000002:4-10`); no live reference. |
| A-44 asymmetric admin RLS | uniform `Explicit admins manage` FOR ALL `is_admin()` across all child tables + `page_collaborators`. |
| B-1 open email relay on exported sites | recipient resolved from baked `notificationEmail` in `FORM_CONFIGS`, re-checked against `ALLOWED_RECIPIENTS`; client-supplied recipient impossible (`express-server.mjs:96,146-180`). |

## Lane verdicts at a glance

1. **Data-integrity** — 1 HIGH (H1), 2 LOW. Authority-epoch fencing, cross-page guards, ydoc migration CAS all sound.
2. **Security & tenant isolation** — **0 findings**; all historical criticals re-confirmed closed.
3. **Publish/export** — 0 crit/high/med; 3 LOW confined to the no-R2 dev fallback. Extensive hardening confirmed correct.
4. **Worker reliability/perf** — 1 MED (M3). Connection budget, retry timing, R2 gating, sharp/jemalloc memory all verified sound.
5. **Collab server** — 1 HIGH (H2), 2 infra open-questions (M5/M6). Reauth, debounce durability, awareness sanitization, flush barrier all sound.
6. **Client editor** — 1 CRITICAL→MEDIUM (M1), 1 HIGH (H3). (Charter note: `use-autosave` is only a no-op in collab mode; there is no `react-i18next` — i18n is a compile-checked `t()` key lookup.)
7. **Test/CI adequacy** — 1 HIGH→MEDIUM (M2), 2 MED/LOW. Suite is rigorous on the hot seams; the collaborator-authz write path is the one material hole.

## Recommended fix order

1. **H1** (translation hold-out) — small shared-builder filter; unblocks publish for affected bilingual/imported pages.
2. **H3** (card-bg image) — one-line JSX + a test; fixes a silently-broken shipped feature.
3. **H2** (collab connect throttle) — add pre-auth IP-keyed limiter on the WS upgrade.
4. **M1–M4** — save-flag guard, collaborator-authz test, dead-letter guard, export content-parity test.
5. **M5/M6** — operational checks (measure CF WS ceiling; inspect prod `x-real-ip`).
