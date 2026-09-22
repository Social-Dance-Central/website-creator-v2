# Deep Audit Round 7 — Independent, concern-based (2026-09-22)

**Commit:** `60af75a8d11d66c3a52528e357564382c416d408` (main, post-#512 audit fixes + #506/#507/#508 legacy removal)
**Branch:** `rodriwp/deep-audit-round7`
**Method:** Deliberately **independent** of round 6. Decomposed by cross-cutting quality attribute (not by subsystem), and lanes ran **blind** — instructed not to read the prior audit reports / remediation docs, reasoning from code only, to avoid anchoring. 6 lanes + a 2-agent adversarial verification pass. Read-only.

Lanes: A concurrency/races (opus), B failure-handling/idempotency (sonnet), C input-validation/injection (opus), D authz/tenant-isolation (opus), E resource-exhaustion/DoS (sonnet), F data-integrity/lifecycle (opus).

---

## Verdict

**No Critical survives verification.** The one reported CRITICAL (media-object OOM) was downgraded to HIGH on adversarial review (availability-only, auth-gated). Two **HIGH** and one **MEDIUM** verified defects, plus LOW/INFO. Crucially, the independent lanes **reached round 6's security conclusions from scratch**: no cross-tenant IDOR (lane D) and no injection defect (lane C), each with a fresh, thorough cleared list — strong corroboration that those surfaces are genuinely solid, not just previously-blessed.

The two HIGHs are *new* classes that a per-subsystem split under-weights and a concern-based split surfaced: a resource-exhaustion DoS spanning upload→worker, and a lifecycle constant-mismatch spanning two files. That is the value of running an orthogonal decomposition.

## Findings (severity-ranked, all verified)

| # | Sev | Concern | File | Verified |
|---|-----|---------|------|----------|
| H1 | HIGH | Resource/DoS | `server/shared/r2-media.ts:382` + `server/worker/jobs/generate-image-variants.ts:106` | CONFIRMED (was reported CRITICAL → HIGH) |
| H2 | HIGH | Failure/lifecycle | `server/collab/index.ts:10` vs `server/collab/collab-server.ts:122` | CONFIRMED |
| M1 | MED | Data integrity | `supabase/migrations/20260921020000_clone_page_drop_password_hash.sql` | CONFIRMED |
| L1 | LOW | Failure/recovery | `server/web/routes/exports.ts:80` | CONFIRMED |
| L2 | LOW | Concurrency/DoS | `server/collab/collab-server.ts:166` | CONFIRMED |
| L3 | LOW | Lifecycle/docs | migration headers (`20260921030000` vs `…020000`/`20260918000000`) | CONFIRMED |
| I1 | INFO | AuthZ (by design) | `server/collab/collab-server.ts:639` (5s reauth lag) | CONFIRMED (accepted) |

---

### H1 — Uncapped media-object read enables auth-gated, cross-tenant worker OOM DoS

- **Chain (all links CONFIRMED):** (1) `generateMediaUploadUrl` (`r2-media.ts:196-200`) mints a presigned PUT binding only `ContentType` — the 10 MB `MAX_IMAGE_UPLOAD_SIZE` is enforced **browser-side only** (`src/lib/media-upload.ts`; `transcode-video.ts:49` even comments "size is only enforced client-side"). (2) `getMediaObject` (`r2-media.ts:382-402`) buffers the entire object with **no cap** (`transformToByteArray()` + `Buffer.from` ≈ 2× resident), unlike the embed (10 MB), migrate (25 MB), and transcode (200 MB) paths. (3) `handleGenerateImageVariants` (`generate-image-variants.ts:106`) calls `getMediaObject` before any size/dimension guard (`sharp(...).metadata()` only at `:133`).
- **Reachability:** the route is `requireAuth + authorizeOwnership` (any editor on their **own** page — not admin). `isPageMediaKey`/raster-extension checks don't bound size. An editor uploads a multi-GB blob named `x.png` via curl to their own prefix, then POSTs its URL to `/generate-image-variants` → worker OOM.
- **Blast radius:** kills the Node worker → co-tenant `generate-export`/`transcode`/`variants` jobs on that replica die. Crash cadence is throttled (stalled reclaim after `expireInSeconds=3600`, `retryLimit=3`), **but bypassable**: 200 URLs/request + repeated requests queue many poison objects so each of the 2 worker replicas picks up a fresh one on restart → sustained cross-tenant degradation. Availability-only, auth-gated → **HIGH** (not CRITICAL: no data breach; not MEDIUM: low-privilege sustained cross-tenant DoS).
- **Fix:** in `handleGenerateImageVariants`, HEAD the key (reuse the `HeadObjectCommand` at `r2-media.ts:441`) before `getMediaObject` and **permanently skip** (log + `return`, no throw, mirroring the missing-object path at `:108-114`) when `ContentLength` exceeds a ceiling. Defense-in-depth: add an optional `maxBytes` to `getMediaObject` (matching the `migrateUrlsToR2` 25 MB precedent). A presign `content-length-range` POST-policy is the root-cause fix but reworks the browser PUT flow — the HEAD pre-check closes reachability at minimal risk.

### H2 — Collab shutdown budget is shorter than one persist attempt → edit loss on redeploy during a DB slowdown

- **Confirmed:** `SHUTDOWN_DURABILITY_TIMEOUT_MS = 25_000` (`index.ts:10`) races `server.destroy()`; on expiry `shutdown()` logs and calls `process.exit()` unconditionally (`index.ts:44-63`). But `onStoreDocument` wraps each persist in `withServerDeadline(..., operationTimeoutMs=30_000, ...)` with retries `[250,1000]` (`collab-server.ts:120-122,970-990`) — one attempt (30s) already exceeds the 25s budget; worst case ≈ 91s. Verified via Hocuspocus internals that `runDestroy()` genuinely blocks on `flushPendingStores()`/`afterUnloadDocument` until all docs persist — exactly what the 25s timer races.
- **No rescue path:** the recovery scheduler is an in-memory `Map`+`setInterval` (dies with the process); the client provider has no `y-indexeddb`/local persistence, so a reloaded/closed tab during the gap loses edits permanently. `COLLAB_STORE_DEBOUNCE_MS=2000` doesn't shrink an in-flight slow persist.
- **Open variable:** Railway's SIGTERM grace period isn't set in-repo (`.railway/railway.ts`, `Dockerfile`); if it's <25s the race is moot (process dies even earlier — worse). The code-level mismatch alone justifies HIGH.
- **Fix:** derive the two timeouts from one source so they can't drift — set `SHUTDOWN_DURABILITY_TIMEOUT_MS` to strictly exceed `operationTimeoutMs × (retries+1) + ΣretryDelays + margin`, and align the platform SIGTERM grace accordingly.

### M1 — `clone_page` silently drops translated section `label`/`description`

- **Confirmed:** `section_translations` has `content`, `label`, `description` (added `20260731000000`; written by `save_full_page` `20260921010000:221`; read by `page-adapter.ts:439-443`). `clone_page` (`20260921020000_clone_page_drop_password_hash.sql`) copies `(section_id, locale, content)` only — `label`/`description` omitted. The base `sections` INSERT **does** copy `label`/`description`, so only per-locale translated overrides vanish (silently, no error) in the clone. Admin-feature-scoped, non-corrupting → **MEDIUM**.
- **Fix (one line):** add `label`/`description` to the `section_translations` INSERT column list and SELECT in `clone_page`.

### LOW / INFO

- **L1** `POST /exports` (`routes/exports.ts:80-101`) INSERTs the `export_jobs` row then enqueues; if the web process dies in the window between commit and enqueue, the row is stuck `queued` forever (no reconciliation sweep). Fix: age-out `queued` rows (>5 min → `failed`) in a sweep or the GET handler.
- **L2** `createFixedWindowRateLimiter` (`collab-server.ts:166-178`) evicts the oldest bucket by insertion order when full (`maxKeys=10000`), regardless of expiry — a >10k-distinct-IP flood can evict a live bucket and grant it a fresh quota, softening the pre-auth/session/flush limiters (interacts with H1's abuse). Fix: reject the new key when full rather than evicting a live one, or track by activity (LRU).
- **L3** Migration headers contradict each other on deploy convention (`20260921030000` says "auto-deploys on merge"; `…020000`/`20260918000000` say "apply manually") — a lifecycle hazard if an operator trusts one for all. All are idempotent (worst case: a skipped drop, not corruption). Fix: state the real mechanism identically everywhere.
- **I1** Live-socket reauthorization lag: after a collaborator is removed, an already-connected editor can keep applying edits for up to `reauthorizeMs=5s` (`collab-server.ts:639`). Deliberate DB-round-trip-cost tradeoff, bounded to a session that already had edit rights — **accepted, not a defect**.

## Independently cleared (fresh, blind of prior reports)

- **AuthZ / tenant isolation (D):** 0 IDOR/priv-esc. Every page-scoped mutation binds to the caller's token via `current_user_can_edit_page`; media keys re-confined per authorized page; export re-authorizes and derives repo from stored column; collab `onAuthenticate` + per-message reauth fail closed; service-role RPCs revoked from client roles; collaborator add can't self-escalate (owner/admin only, role ≠ owner); DEFINER oracle closed + `search_path` pinned; clone/transfer admin-only.
- **Injection (C):** 0 findings. SQL bound-params, SVG DOMPurify (XXE/script/href stripped), media-key path confinement, SSRF DNS-pin+blocklist, exported-site HTML/JSON-LD escaping, `execFile` (no shell) for ffmpeg/git with `GIT_ASKPASS` token, marker-substitution safe. Accepted risks (owner `<script>`/shortcode, no-CSP on single-tenant sites, open iframe hosts) correctly by-design.
- **Concurrency (A):** 0 reachable crit/high/med. Per-page serializer, `FOR UPDATE`, authority-epoch CAS, `short`-policy singleton keys, idempotent derivable-key writes, full regeneration on retry.
- **Failure/idempotency (B):** GitHub push idempotent (`git status` pre-check), export re-authorizes+regenerates per attempt, pg-boss lifecycle bounded, transcode/variant re-runnable, Resend degrades gracefully.
- **Data integrity (F):** save-boundary pack/unpack symmetry via one field registry; enum/structural hold-out never stricter than the RPC casts; held-out sections excluded symmetrically incl. translation overrides (round-6 H1 fix confirmed live); orphan-translation wedge resolved (RPC SKIPs); ydoc schema/epoch fencing coherent; no duplicate 14-digit migration prefixes.

## Recommended fix order

1. **H1** — HEAD pre-check + permanent-skip in `generate-image-variants` (+ optional `getMediaObject` `maxBytes`). Closes the worker-DoS.
2. **H2** — derive `SHUTDOWN_DURABILITY_TIMEOUT_MS` from the persist budget; align Railway SIGTERM grace.
3. **M1** — one-line `clone_page` SQL fix (add `label`/`description`).
4. **L1/L2/L3** — export-job reconciliation sweep; limiter eviction policy; migration-header wording.
