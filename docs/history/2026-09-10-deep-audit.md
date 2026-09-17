# Deep Repository Audit — 2026-09-10

- **Base SHA (pinned):** `349dd16f3fc1cfbcaa64f59e364a6e69fd2c48ad` (branch `rodriwp/deep-audit`, `#440`)
- **Method:** read-only, adversarial, 6 parallel deep-dive lanes (A–F) + a coordinator refutation pass. Findings re-confirmable at current line numbers before any fix (`main` may have advanced).
- **Ground-truth mode:** *static* — typecheck, madge, graph-gate, and metrics were run; the full test suite was **not executed** this pass (green/red is asserted statically, see Metrics).

---

## 1. Verdict

This is a **healthy, unusually well-engineered codebase**. Tenant isolation is sound (layered permissive + RESTRICTIVE RLS with `WITH CHECK`, every `SECURITY DEFINER` RPC re-checks `auth.uid()`), the server HTTP surface is defensively correct (SSRF-pinned downloads, ordered middleware, no IDOR/mass-assignment), the schema↔adapter↔store↔render↔export round-trip is single-sourced and guard-tested, and generated-artifact emission is context-escaped almost everywhere. **No CRITICAL blockers and no cross-tenant break were found.** Three systemic through-lines account for essentially every real finding:

1. **Client-side optimistic-concurrency recovery is the weak spot** — **already being reworked.** The 40001 save-conflict auto-reload (PR #437) is non-functional in two independent ways (H-1). Per owner: this whole load/save subsystem is under an active ground-up rebuild (the never-drop / non-blocking / explicit-deletion redesign, heading toward Yjs live collaboration), which subsumes both H-1 and the cross-role lost-update L-7. **No separate fix needed here — track it in the redesign.**
2. **"Escape for HTML" applied to non-HTML sink grammars.** The same `escapeHtml` (which handles `& < > " '`) is used where the destination is CSS (`color_background` in the exported `<style>`, `background_image_mobile` in a scoped `<style>`). All are author-controlled (self-injection, not cross-visitor XSS), but each is a place where the escaper does not match the sink. **This is the highest-value remaining work.**
3. **Public-renderer robustness against out-of-enum / imported data.** A handful of values that the editor's own pickers constrain (countdown timezone, arbitrary color strings, heading level) can arrive via v1-import/API and produce a coarse failure — contained by an app-level `ErrorBoundary`, but coarsely (one bad value → whole-page fallback).

> **Owner decisions (2026-09-15):** (a) **CSP is a deliberate non-goal** for this product — the editor and published sites intentionally run without a Content-Security-Policy so owner/collaborator embeds and external resources work; the former M-1 CSP finding is **withdrawn, not a defect.** (b) H-1 / L-7 are **covered by the in-progress load/save rebuild**, not tracked as standalone fixes here.

---

## 2. Metrics snapshot

| Metric | Result |
|---|---|
| `tsc -b` typecheck | ✅ pass |
| `madge --circular` (762 files, ts/tsx) | ✅ **no import cycles** |
| `graph:check` staleness gate | ✅ green — 454 verified / **0 stale** / 0 unreviewed / 327 untracked (tests) |
| Source LOC | ~47k `src` + ~10k `server` |
| Test LOC / files | ~71k / 655 files |
| `as any` / `as unknown as` | 39 / 21 |
| bare `any` type annotations | 8 |
| `@ts-ignore` / `@ts-expect-error` | 0 / 0 |
| `eslint-disable` | 21 (every one carries a justifying comment) |
| TODO/FIXME/HACK | 10 |
| Migrations | 33 (no duplicate 14-digit version prefixes) |
| Secrets in `VITE_`-prefixed vars | none (service-role/R2/GitHub-key/DATABASE_URL are worker-schema only) |
| **Test suite executed?** | **No** — static-only run. Suite status not empirically confirmed here; per project context two known flakes exist (`server/web/**/index.test.ts` quota/rate-limit tests, shared limiter not reset). |

Suppression/cast counts are low and localized; the eslint-disables are legitimate (control-byte regexes, documented linear-time regex false-positives, console in the logger shim). No metrics-level rot.

---

## 3. Findings by pillar & severity

### [HIGH] — Correctness & data integrity

> **Status: COVERED by the in-progress load/save rebuild — no standalone fix.** H-1 (and L-7) live inside the subsystem being rewritten ground-up (never-drop / non-blocking / explicit-deletion → Yjs). Kept here for the record and so the rebuild's acceptance tests explicitly cover the conflict-reload path.

**H-1. Save-conflict auto-reload never applies fresh data → editor wedged at "saving", unable to save (PR #437's headline feature is dead).**
`src/hooks/editor/use-page-crud.ts:196-203` (conflict branch), `:53-65` (`loadPageIntoStore` guard), `src/lib/editor/server-state.ts:9-11` (staleTime).
Two compounding defects, **either alone** breaks the reload:
- **Dirty-guard blocks the apply (robust, cache-independent).** `markSaving()` (line 184) sets `saveStatus="saving"`. The conflict branch calls `void loadPageById(page.id)` but never resets the save lifecycle. `loadPageIntoStore` early-returns on `state.page?.id === page.id && state.saveStatus !== "clean"` (line 56) — same id + `"saving"` ≠ `"clean"` → the fresh page is **never set**, `temporal.clear()`/`setPreviewSlug(null)` skipped.
- **Stale cache (narrower window).** The `try` body's `void invalidateEditorData()` (line 188) is skipped on throw, so `loadPageById → fetchEditorPage → queryClient.fetchQuery({..., staleTime: 30_000})` returns the **cached page from load** when the conflict occurs within 30 s of the last (uninvalidated) fetch — never hitting the server.

**Failure scenario (verified by static trace):** owner and editor edit page P; editor's save is rejected `40001` (owner is higher priority). Toast says *"Reloaded — this page was updated in another session"* (line 197) but nothing reloads: `saveStatus` stays `"saving"` forever, `persistedPage`/`version` never advance, autosave (needs `"dirty"`) won't fire, and the next save re-sends the same stale `expected_version` → `40001` again → wedge/loop until a manual F5. **The "Reloaded" toast is dishonest — it fires unconditionally before any reload is known to have applied.** The existing test (`use-page-crud.test.ts:156-175`) mocks `fetchPage → null` so it never exercises `loadPageIntoStore`, and asserts only the toast + `saveConflict===false` — the broken path is untested.
**Verification:** CONFIRMED (independently re-read; defect via the line-56 guard does not depend on the cache window). **Scope:** production. No silent overwrite (local edits stay in memory, `useBeforeUnload` still prompts), but the collaboration-recovery feature is non-functional and the editor cannot persist.
**Fix:** in the conflict branch — (a) force-refetch bypassing cache (`await queryClient.invalidateQueries({ queryKey: editorQueryKey("page", page.id) })` before reload, or a `refresh` param like `fetchEditorPages` has); (b) reset the save lifecycle and give `loadPageById`/`loadPageIntoStore` a `force` flag that bypasses the same-id dirty-guard for conflict reloads; (c) adopt the reloaded `version`/`persistedPage` so the next save doesn't loop; (d) move the toast to after a confirmed apply. Add a test that mocks `fetchPage → a different page` and asserts `store.getState().page` actually changed and `saveStatus` left `"saving"`.

### [MEDIUM]

> **M-1 (editor-origin CSP) — WITHDRAWN.** CSP is a deliberate product non-goal (owner decision 2026-09-15); running without it is intentional so embeds/external resources work. Not a defect. Left here only as a pointer so it isn't "re-discovered" in a future audit.

**M-2. CSS-context injection: `color_background` is HTML-escaped, not CSS-validated, in the exported `<style>` block.** `server/worker/templates/scaffold.ts:959` (sink), `:890-895` (`toCssColor`), `:421-428` (`escapeHtml`).
`<style>html,body{background-color:${escapeHtml(cssBg)};}</style>` where `cssBg = toCssColor(color_background)`. `toCssColor` returns any value matching `/^(#|rgb|hsl|[a-z]+$)/i` verbatim, and `escapeHtml` escapes `& < > " '` but **not** `; { } ( )`.
**Failure scenario (verified against source):** `color_background = "#fff;}body{background:url(https://evil/?x)}"` → leading `#` passes `toCssColor` → `;{}()` survive `escapeHtml` → emitted CSS closes the intended rule and injects an attacker-authored `body{…}` rule (defacement / `url()` fetch to an arbitrary origin) into the published site; a merely malformed color likewise breaks styling while the job still reports success. It **cannot** break out to script (`</style>` needs `<`, which *is* escaped).
**Verification:** CONFIRMED. **Scope:** production; author-controlled (self-injection / editor-collaborator scope-escalation), corrupts artifact, not cross-visitor XSS. **Fix:** validate `cssBg` against a strict color grammar before emission (reuse `sanitizeHex`; accept only `#hex`, `rgb()/hsl()` with numeric interior, or a named color) or reject any value containing `;{}()`.

**M-3. Per-image variant encode fan-out is unbounded → OOM under raised concurrency.** `server/worker/jobs/generate-image-variants.ts:212-219`, `server/worker/index.ts:373-400`.
Each job `Promise.all`s **all** rung encodes at once (up to 21: 9 widths × {webp,avif} + 3 near-lossless), each from a `base.clone()` of a full-resolution decode; `VARIANT_WORKER_CONCURRENCY∈[1,16]` multiplies it. `sharp.concurrency(1)`/`cache(false)` bound libvips *threads*, not the count of concurrent decoded buffers. A gallery of 3840px images at concurrency 8–16 → multi-GB RSS spike → container OOM-kill mid-job → in-flight jobs re-queued (retry storm) — consistent with the observed worker-memory pressure on per-image gallery jobs.
**Verification:** proven-by-reasoning; **mitigated at default** (concurrency 1, idempotent skip-of-present rungs). **Scope:** production, misconfiguration/large-image-reachable, availability. **Fix:** bound per-image encode parallelism with a small pool (`p-limit(3–4)` over `encodeParams`) and/or derive the clamp from an RSS budget rather than a fixed 16.

### [AI READABILITY IMPROVEMENTS]

- **R-1.** `supabase/README.md:66` — the generated function-ownership index — is **stale for `save_full_page`**: it lists the current owner as `20260910000000_scope_section_upserts.sql` and enumerates 6 definitions, but a *later* migration, `20260910010000_versioned_page_saves.sql:215`, redefines `public.save_full_page(...)` as the legacy RAISE stub (7 definitions total, and the stub — not `scope_section_upserts` — is the live owner). Fix: regenerate/repair the README row so the current owner is `20260910010000` and the stub is counted. **NB — this corrects an audit-lane false positive:** `AGENTS.md:164`'s "`save_full_page` has **seven** definitions" is *correct* (verified: `rg 'CREATE OR REPLACE FUNCTION (public\.)?save_full_page\(' supabase/migrations` → 7, incl. the schema-qualified stub the narrower lane regex missed); `get_full_page` "three" is also correct. No change to AGENTS.md.
- **R-2.** `docs/improvement-plan.md:8-16` pins verification to `74d9889c` and discloses trailing `origin/main` "by ~18 commits (#431)"; audit SHA is `#440` — 9 commits further ahead than the disclosure (incl. #436–#440). No specific backlog row proven wrong. Fix: bump the freshness pin when convenient (low urgency — the doc is honest about being a moving target).
- **R-3.** `server/worker/jobs/generate-export.ts:146` derives Content-Type from `file.diskPath` (temp path) rather than the logical `file.path`; works only by extension coincidence. Fix: key off `file.path`.
- **R-4.** `server/worker/services/media-embedder.ts:33-34,401-402` `.test()`s a `/gi` regex then resets `lastIndex` with no `await` between — atomic today, latent footgun if a future `await` is inserted. Fix: non-global regex / fresh `RegExp` per call. (Path is self-contained-zip/dev only — inert when R2 is configured, i.e. all prod.)
- **R-5.** `server/shared/github-auth.ts:128,172` logs/echoes the PEM `-----BEGIN … PRIVATE KEY-----` header *label* (not key material; downstream 503 is redacted). Drop the interpolation to keep PEM fragments out of error-level logs.

**Parallel-list health (all currently IN SYNC, most machine-enforced):** `HERO_CONTENT_FIELDS`/`SETTINGS_JSONB_FIELDS` (single array, two consumers, guarded by `adapters.roundtrip.test.ts`); `COLOR_TOKENS`↔`SDC_DEFAULTS.colors` (TS-enforced index); `EXPORT_MANIFEST` (existence check + `export-import-resolution.test.ts`); section-type registries (`Record<SectionType,…>` exhaustiveness + `new:section` scaffold); zod-enum ⊆ SQL (`section-type-sql-parity.test.ts`); slug rules vs trigger (`page-route-sql-parity.test.ts`). This is a genuine strength — no hand-maintained list is currently drifted.

### [NICE-TO-HAVE REFACTORING / LOW]

- **L-1 (downgraded from MEDIUM after refutation).** Invalid countdown timezone throws `RangeError`. `src/components/public/sections/CountdownSection.tsx:17` — `toLocaleString("en-US",{timeZone})` throws on a non-IANA value (e.g. a v1-imported `"Eastern Standard Time"`); the `Number.isNaN` guard (line 16) only covers bad dates. The first `calculateTimeLeft()` runs synchronously in the mount effect (line 68), so the throw **is caught by the app-level `<ErrorBoundary>`** in the exported `App` (`scaffold.ts:1156`) — the page shows the generic "Something went wrong / Refresh" fallback, **not** a blank/root-unmount as first suspected. Still a real robustness gap: one out-of-enum value takes the *whole* published page to the fallback. Prerender/SEO HTML unaffected. **Fix (cheap, correct):** wrap `resolveTargetMoment`'s offset computation in `try/catch`, fall back to `new Date(\`${date}T${time}:00\`)`; optionally validate against `Intl.supportedValuesOf("timeZone")`.
- **L-2.** CSS injection via `background_image_mobile` into a scoped `<style>`. `src/lib/public/responsive-image-css.ts:39` → `src/components/public/SectionWrapper.tsx:395`. Raw URL in `url(${mobileImage})`; `)}` closes the rule → author-scoped CSS injection (self-XSS class, CSS-only). Fix: run through `normalizeUrl`/reject non-`http(s)` or CSS-escape.
- **L-3.** `toCSS` (`src/lib/colors.ts:8-12`) wraps any non-`#` string as `hsl(${color})`; `red`/`#zzz` → invalid CSS → element falls back to inherited color. Cosmetic. Fix: validate + fall back to token default.
- **L-4.** `export_jobs` INSERT policy has no page-ownership `WITH CHECK`. `supabase/migrations/20260419000000_greenfield_schema.sql:416-417` — `FOR ALL USING (user_id = auth.uid())`. **Not exploitable** (a raw PostgREST insert creates an orphan row; jobs run only when `routes/exports.ts` enqueues to pg-boss behind `authorizeOwnership` + repo-name match). Defense-in-depth fix: add `WITH CHECK (user_id = auth.uid() AND public.user_can_edit_page(page_id, auth.uid()))`.
- **L-5.** Deprecated `page_settings.password_hash` is returned by a direct `GET /rest/v1/page_settings` to a viewer collaborator (the RPC read path strips it via `to_jsonb(ps.*) - 'password_hash'`, but the table policy doesn't). Hash, not plaintext; column documented dead. Fix: drop the column or `REVOKE SELECT (password_hash)`.
- **L-6.** Any authenticated user can insert a global `is_system=true` theme with arbitrary `custom_css` (`themes` policy `WITH CHECK` only constrains `owner_id`). **Latent** — the `themes` table is dormant (zero reads in `src`/`server`). Fix: `WITH CHECK (owner_id = auth.uid() AND is_system = false)`.
- **L-7. (COVERED by the load/save rebuild.)** `save_full_page_v2` allows a higher-priority caller with a stale `expected_version` to overwrite a concurrent lower-priority editor's save (`20260911070000:75-78`). Intra-tenant collaboration lost-update, **by design** (priority owner>editor>admin); subsumed by the in-progress redesign alongside H-1 — no standalone fix.
- **L-8.** `has_role`/`is_admin` set `search_path = public` (omit `pg_temp`) vs the codebase norm `public, pg_temp` (`20260602000000:44,58`). Hardening consistency nit; not exploitable absent `CREATE` on `public`.
- **L-9.** `site.zip` skipped-because-too-large (>200 MB) is logged but not surfaced in `manifest.errors`, unlike a zip *failure* — the owner sees no download and no reason (`generate-export.ts:347-361`). Fix: record a `zipSkippedReason`.
- **L-10.** `transcode-video` buffers the whole input and output video in memory (`transcode-video.ts:83-84,131-132`); and a CDN-purge failure (last step, `:135`) forces a full re-transcode on retry. Fix: stream download→ffmpeg→upload; treat purge failure as non-fatal.
- **L-11 (server/HTTP LOWs).** `/api/v1/readiness` returns 403 once `CLOUDFLARE_ORIGIN_SECRET` is set (only `/health` is exempt; Railway's healthcheck uses `/health`, so pods aren't killed); a verified-token cache lets a revoked identity pass `requireAuth` for ≤30 s (admin/role checks are *not* cached, so role revocation is immediate); `errorHandler` would forward a 4xx-tagged Error message to the client (no current call site attaches a 4xx `statusCode` to a wrapped upstream error → latent; gate on an explicit `err.expose` marker).

---

## 4. Prioritization (most severe first)

- **[CRITICAL BLOCKERS]** — none.
- **[COVERED / WON'T-FIX]** — H-1 + L-7 (owned by the in-progress load/save rebuild) · M-1 CSP (deliberate product non-goal, withdrawn).
- **[HIGH — open]** — none.
- **[MEDIUM — open]** — M-2 CSS injection via `color_background` in exported `<style>` · M-3 image-variant OOM fan-out under raised concurrency.
- **[AI READABILITY IMPROVEMENTS]** — R-1 stale `save_full_page` owner row in `supabase/README.md` (AGENTS.md's "seven" is correct) · R-2 improvement-plan freshness pin · R-3 export Content-Type source · R-4 global-regex footgun · R-5 PEM header logging.
- **[NICE-TO-HAVE REFACTORING / LOW]** — L-1…L-6, L-8…L-11 (renderer robustness, defense-in-depth RLS `WITH CHECK`s on dormant/unreachable paths, worker memory/honesty edges, server LOWs).

---

## 5. Dismissed-suspects appendix (checked and cleared)

**Security / tenancy (Lane E, all CLEARED with evidence):** privilege-escalation via `user_roles` (non-admin has SELECT-self only; all writes `is_admin()`-gated); client-forged `owner_id`/`user_id` (`pages_v2` INSERT `WITH CHECK (auth.uid()=owner_id)`; `save_full_page_v2` never writes `owner_id`; export route sets `user_id` from `req.user.id`); cross-page section smuggling (`20260911070000:84-91` preflight `s.page_id <> p_page_id` + scoped upsert + `IF NOT FOUND RAISE 42501` + `protect_section_page_identity` trigger); superseded `save_full_page` bodies (current non-v2 is the RAISE stub; latest-wins); `get_full_page` admin/`password_hash` (current def has `OR is_admin()`, strips the hash; `_service` variant is `REVOKE ALL FROM PUBLIC`); viewer writing via PostgREST (RESTRICTIVE editor policies AND'd with permissives; `user_can_edit_page` excludes viewers); `add_collaborator`/`transfer_page_ownership` abuse (owner-or-admin re-gated, role clamped, `is_admin()` for transfer); secrets in client bundle/logs (all sensitive keys worker-schema only; every `VITE_` var non-sensitive).

**Server / HTTP (Lane A):** SSRF/DNS-rebinding/cloud-metadata (`safe-download.ts` validates every DNS answer, pins the socket, revalidates per redirect hop, blocks IPv4-mapped IPv6 + link-local); path traversal via migrate filename (`sanitizeFilename` + `{hash}-{basename}` keys under `pages/{pageId}/media/`); IDOR on delete/transcode/variants (`authorizeOwnership` + `isPageMediaKey` re-check); CSRF (Bearer-only, no cookies, prod CORS = `APP_ORIGIN`, no `credentials`); JWT alg-confusion (`jose` only *signs* GitHub App RS256 JWTs; user tokens verified by Supabase); per-request pg-boss pool exhaustion (single instance, `max:2`, shutdown-guarded); unbounded body (`express.json({limit:'10mb'})` after the limiter + per-schema caps); email header/HTML injection in `submit-form` (recipient/subject from stored config, values `escapeHtml`-escaped, Resend structured fields).

**Worker / export (Lane B):** `app.get('*')` `sendFile` traversal (`send` rejects escapes; always `/index.html`; `root=dist/`); push-to-github double-commit on retry (`git status --porcelain` guard skips identical-content commit); `server.js` marker injection (`JSON.stringify` into a standalone `.js`, function-replacers neutralize `$`); exported `<head>` XSS (`serializeHead` escapes every attr/text, `<`-escapes JSON-LD); ffmpeg command injection (`execFile`, fixed argv, constant `-vf`, `mkdtemp` paths, `key` validated by `isPageMediaKey`); artifact-manifest path traversal (`safePath` rejects `/`/`\`/NUL/`.`/`..` + byte caps + cross-job refusal).

**Data / render (Lane D):** field-drop round-trip (all four registries symmetric vs `pageSchema`/`section.ts`, `adapters.roundtrip.test.ts`); SSR/hydration parity (deterministic first-render language; shared `useEffectiveColors`/`SectionRenderer` across preview/publish/export); XSS via rich-text/markdown/labels (HTML-escape → `sanitizeStrict`/DOMPurify); inline color/style injection (React style *object*, single-property); CTA/URL resolution (`normalizeUrl`/`resolveCtaLink` block dangerous schemes); loosely-typed section content crashes (normalizers guard with `isRecord`/`typeof`/`(input ?? [])`; no unguarded `.map`/index in the public tree). **Refuted during coordinator verification:** the countdown "blanks the whole page via root unmount" mechanism — the exported `App` wraps the route tree in `<ErrorBoundary>` (`scaffold.ts:1156`), so the throw is contained (see L-1).

**Client / editor (Lane C):** stale-closure translation writes (every panel uses the `updatePage((live)=>…)` recipe); `markSaved` marking a superseded save clean (`original(state.page) === snapshot` keeps `"dirty"`); backup-restore resurrecting deleted sections (`replacePage` preserves `version`/`persistedPage` baseline); `useBeforeUnload` listener leak (idempotent, cleaned on unmount); autosave stale payload (`save()` reads `store.getState().page` fresh); `activeSaves` dedupe dropping edits (coalesced call returns in-flight promise; leftover `"dirty"` re-fires).

---

*Audit lane notes retained at `.context/analysis/deep-audit-lanes/` (gitignored).*
