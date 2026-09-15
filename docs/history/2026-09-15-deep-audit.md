# Deep Repository Audit (re-run) — 2026-09-15

- **Base SHA (pinned):** `e3e0f90309dbf6684d928af3e4bf2a4dcef3dccb` (`main` @ #458), 17 commits past the 2026-09-10 audit.
- **Method:** independent, fresh-eyes re-run — 6 parallel deep-dive lanes (A–F, Opus except F Sonnet) + coordinator refutation pass. Lanes were given **no prior findings**.
- **Explicit exclusions (owner-directed):** (1) absence of a Content-Security-Policy is a deliberate product decision — not audited/reported. (2) Save-conflict / optimistic-concurrency / expected-version lost-update / 40001-reload behavior is owned by the in-progress load/save rebuild — excluded. (Tenant-isolation/authz correctness of the save RPCs was still audited.)
- **Ground-truth mode:** static — typecheck + graph gate + metrics; full test suite not executed.

---

## 1. Verdict

The codebase remains **healthy and defensively engineered** — but this pass found **one CRITICAL that the first audit could not have seen because it lives in code added after it** (per-site favicon baking, PR #454). An authenticated page owner can bake an arbitrary worker file — including `SUPABASE_SERVICE_ROLE_KEY` — into their published site's `/favicon.ico` via a `../` path in the unvalidated `favicon`/`logo` field. Everything else is LOW/READABILITY: tenant isolation, RLS, the HTTP surface, and the schema↔render↔export round-trip are all sound and independently re-confirmed. Three through-lines:

1. **New worker/emission code doesn't inherit the guards the rest of the repo already has.** The favicon reader is the *one* filesystem-path sink missing the `..` containment that every sibling (`safeJoin`, `safePath`, `safeRouteDir`) enforces — the same shape as the CSS-escaper mismatch fixed last round. The established pattern exists; freshly-added code skips it.
2. **The "worker can't import `src/`" boundary keeps spawning unenforced duplicates.** CSR-shell JSON-LD re-implements the canonical `schema-org.ts` builder (and drifts from it), `BUSINESS_TYPE_TO_SCHEMA` is hand-copied with no parity test, and `toCSS` (client) is narrower than `toCssColor` (export). Each is in sync today but nothing keeps it that way.
3. **A few sinks still throw on externally-authored/imported data** (`social_links` non-array, `rgb()`/named colors, a bad stored `notificationEmail`) where the surrounding code is otherwise tolerant.

---

## 2. Metrics snapshot (@ `e3e0f903`)

| Metric | Result |
|---|---|
| `tsc -b` typecheck | ✅ pass |
| `madge --circular` (773 files) | ✅ no cycles |
| `graph:check` gate | ✅ green — 458 verified / 0 stale / 0 unreviewed |
| Source LOC | ~47.3k `src` + ~10.3k `server` |
| `as any` / `as unknown as` | 39 / 22 |
| `@ts-ignore` / `@ts-expect-error` | 0 / 0 |
| Migrations | 33 (no duplicate 14-digit prefixes) |
| Secrets in `VITE_` vars | none |
| Test suite executed? | No (static-only) |

---

## 3. Findings

### [CRITICAL BLOCKERS]

**C-1. Path traversal in the favicon builder → arbitrary worker file read → secret exfiltration into the published site.** `server/worker/services/favicon-asset.ts:103-113` (readFileSync sinks), `server/worker/templates/scaffold.ts:588-598` (`normalizeFaviconPath`), `:581-586` (`resolveRawFavicon`), `src/schemas/page.ts:31-32` (unvalidated `logo`/`favicon`).

Chain (each link re-read and confirmed):
- `favicon` and `logo` are `z.string().optional()` — **no URL/path validation** — and round-trip verbatim through `pages_v2.hero_content` JSONB (`HERO_CONTENT_FIELDS`, `page-adapter.ts:156`). A page owner can set either to any string via a direct `save_full_page_v2` payload.
- `normalizeFaviconPath` rejects nothing: a value that isn't `http(s):`/`data:` and doesn't start with `/` just gets a `/` prepended (`scaffold.ts:596`). `../` survives.
- `resolveFaviconBytes` then reads it off disk with no containment:
  ```ts
  // favicon-asset.ts:112
  return readFileSync(join(input.projectRoot, "public", resolved.replace(/^\//, "")));
  ```
  `join("/app","public","../../../../proc/self/environ")` → `/proc/self/environ`. The `/media/` branch (line 108) is equally exposed. Only the `http(s):` branch is `safeFetch`-guarded; the traversal branches bypass it.
- The bytes are base64-baked into `public/favicon.ico` of the exported site (`toInMemory`, `webapp-generator.ts:462`), and a read failure silently falls back to the default (`:125`), so probing is free and silent.

**Failure scenario (proven by static trace + `path.join` resolution check):** an authenticated owner saves `favicon = "../../../../../../proc/self/environ"`, publishes, then fetches `https://their-published-site/favicon.ico` and base64-decodes it to read the worker's entire environment — `SUPABASE_SERVICE_ROLE_KEY` (full cross-tenant DB access / RLS bypass), `GITHUB_APP_PRIVATE_KEY`, `R2_SECRET_KEY`, `RESEND_API_KEY`. Any readable file (`/etc/passwd`, app source) works identically. Because the service-role key is exfiltrable, this escalates to a **full multi-tenant compromise**.

**Verification:** CONFIRMED. Self-refutation considered and rejected: (a) "favicon is always an R2 URL" — not enforced anywhere, and a `../` value is not a URL so media-embedder's `isExcludedUrl` skips rewriting it and it reaches the reader on both the prod-R2 and no-R2 paths; (b) "`/proc/self/environ` unreadable" — readable by the owning process on Linux by default; (c) "requires a non-UI save" — `hero_content` is unvalidated owner input and export is self-triggerable, so any user can do it for their own page. The favicon unit test has no traversal case. **Scope:** production (R2 and export paths), worker process. Regression introduced by the #454 favicon-baking work — postdates the 2026-09-10 audit.

**Fix (small, surgical):** contain both `readFileSync` branches, e.g.
```ts
import { resolve, sep } from "node:path";
function containedRead(base: string, rel: string): Buffer {
  const abs = resolve(base, rel);
  if (abs !== resolve(base) && !abs.startsWith(resolve(base) + sep)) {
    throw new Error("favicon path escapes its root");
  }
  return readFileSync(abs);
}
```
apply to `join(projectRoot,"public",…)` and the `/media/` (`exportDir`) branch; and in `normalizeFaviconPath` reject any value whose segments include `..`. Prefer additionally constraining accepted favicon/logo to `data:` / `http(s):` / `/media/` / `/branding/` shapes and treating anything else as "use default." Add a `../`/`environ` traversal test to `favicon-asset.test.ts`.

### [HIGH] — none.

### [MEDIUM]

**M-1. CSR-shell JSON-LD diverges from the canonical builder + `BUSINESS_TYPE_TO_SCHEMA` is duplicated with no parity test.** `scaffold.ts:790-808,810-900` vs `src/lib/public/schema-org.ts:71-99,115-259`. The worker's hand-rolled shell JSON-LD omits `url`/`logo`/`sameAs`/FAQPage and emits a `DanceEvent` whenever `start_date` is set *regardless of business_type* (canonical gates on `isEvent`). It only surfaces on a route that both fails SSR prerender **and** is seen without JS (ROUTE_HEAD is overwritten by `prerender.mjs`, and `useSchemaOrg` corrects on hydration), so it's export/SEO-only and transient — hence MEDIUM, not higher. The `BUSINESS_TYPE_TO_SCHEMA` map is copied into `scaffold.ts` (worker can't import `src/`) and, unlike every other parallel list in the repo, has no enforcing test. **Fix:** route the built `HeadModel.schemas` through one shared serializer so the shell and prerender emit identical JSON-LD, deleting the duplication; failing that, add a literal-equality test between the two maps.

**M-2. Stale `scaffold.ts` LOC in the live backlog doc.** `docs/improvement-plan.md:72` says "1,527 lines"; actual is 1,637 at HEAD (was already 1,543 at the doc's own cited pin). An agent picking up the "C3 extraction" ticket under-scopes from the stale count. **Fix:** re-measure, or generate the count per the doc's own KG5 item.

### [AI READABILITY IMPROVEMENTS]

- **R-1.** `BUSINESS_TYPE_TO_SCHEMA` parity test (see M-1) — the one hand-maintained parallel list in the repo without an enforcing test.
- **R-2.** Add a CI guard for duplicate migration version prefixes (`ls supabase/migrations | grep -oE '^[0-9]{14}' | sort | uniq -d` must be empty) — the runner silently skips collisions (a real past incident, `20260911040000` header).
- **R-3.** `/generate-image-variants` header comment (`server/web/routes/media.ts:283-303`) says non-page URLs are "silently dropped"; the code hard-rejects the batch with 404. Correct the comment.
- **R-4.** `docs/GLOSSARY.md:81,85` points at "Part 0" of the production-readiness audit; no such heading (content is under "Read this first: the two production surfaces"). Fix the pointer.
- **R-5.** Dead/parked code carrying test weight: `src/lib/editor/history.ts` (`trackHistory`/`historyEntries`/`changesSince`/`rollbackTo`/`historyCount` have no production caller, ~130 lines).

### [NICE-TO-HAVE REFACTORING / LOW]

- **L-1.** Global per-IP limiter (500/min) rejects part of a legitimate 1000-image gallery presign burst that the per-user uploadLimiter (5000/hr) is sized to allow (`rate-limit.ts:53-64` vs `:102-113`). Availability only; well-behaved clients honor `Retry-After`. Fix: charge authed presign traffic to the per-user budget.
- **L-2.** Throwing parsers on external data → hard failures instead of degradation: `form-config.ts:35` (`.parse` on stored form config → one bad `notificationEmail` 500s every `/submit-form` for that form); `schema-org.ts:175-177` (`social_links.map` assumes array-of-objects → `TypeError` in prerender/hydration); `github-auth.ts:228-231` (`data.repositories[0]` assumes shape). Fix: `safeParse`/`Array.isArray`/zod-guard and degrade.
- **L-3.** `toCSS` (`src/lib/colors.ts:8-12`) wraps any non-hex color as `hsl(...)`, so a stored `rgb()`/named color paints correctly pre-hydration (via `toCssColor`) then reverts to default after hydration. Cosmetic; imported-data only. Fix: share one coercer with `toCssColor`.
- **L-4.** `themes` INSERT policy lets any user self-assign `is_system=true` with arbitrary `custom_css` → appears in every tenant's theme picker (`greenfield_schema.sql:419-423`). **Latent** — `themes` table is dormant (no reads in `src`/`server`); requires a victim to select it. Fix: `WITH CHECK (owner_id = auth.uid() AND is_system = false)` + admin policy for system themes.
- **L-5.** `export_jobs` INSERT policy doesn't bind `page_id` to the caller (`greenfield_schema.sql:416-417`). **Not exploitable** (worker runs only on a pg-boss job enqueued after `authorizeOwnership`; direct insert = orphan row; PostgREST exposes only `public`). Defense-in-depth fix: `WITH CHECK (… AND public.user_can_edit_page(page_id, auth.uid()))`.
- **L-6.** Editor UX/robustness: `PanelErrorBoundary` has no retry and one boundary wraps the whole content tab (`PanelErrorBoundary.tsx:22-31`, `EditorSidebar.tsx:207-257`) — a transient throw blanks the tab until the user blindly switches tabs; auth bootstrap effect double-fires `checkIsAdmin` (`Edit.tsx:50-93`, `isInitialized` in deps); `activeSectionId` isn't reset on page switch so "scroll to section" no-ops after navigation (`ui-store.ts` / `use-page-crud.ts:53-64`). All cosmetic/wasted-work; no data loss.
- **L-7.** Worker robustness/readability: `push-to-github` can re-commit on a retry after a successful push if the `done` status-write fails (`push-to-github.ts:100-116`; the `git status --porcelain` guard usually short-circuits); `zip-generator` writes entries without the defensive `safePath` assertion its siblings use (`zip-generator.ts:69-79`; inputs currently internal, no live traversal).

---

## 4. Prioritization

- **[CRITICAL BLOCKERS]** — **C-1** favicon path-traversal → arbitrary worker file read → `SUPABASE_SERVICE_ROLE_KEY` exfiltration → multi-tenant compromise. **Fix before next publish-worker deploy.**
- **[HIGH]** — none.
- **[MEDIUM]** — M-1 CSR-shell JSON-LD divergence + untested `BUSINESS_TYPE_TO_SCHEMA` duplication · M-2 stale backlog LOC.
- **[AI READABILITY IMPROVEMENTS]** — R-1…R-5.
- **[NICE-TO-HAVE / LOW]** — L-1…L-7.
- **[EXCLUDED per owner]** — CSP (deliberate non-goal); save-conflict/optimistic-concurrency (load/save rebuild).

---

## 5. Dismissed-suspects appendix (checked and cleared)

**Security/tenancy (Lane E):** vulnerable legacy `save_full_page` overload (4-arg DROPped `20260731000000:33`; 5-arg is a RAISE stub; only `save_full_page_v2` writes); `import_full_page` client page-creation (dropped `20260910000002:10`); viewer write via PostgREST (RESTRICTIVE editor policies exclude viewers, `security.sql:114-117`); `github_repo_name` mass-assignment (`protect_advanced_fields` trigger + `is_admin()` gate); `owner_id` rewrite/hijack (`FOR UPDATE USING` doubles as `WITH CHECK`; transfer is admin-only DEFINER); self-escalation via `user_roles` (no non-admin write policy; `add_collaborator` clamps to editor|viewer); cross-page section move (`protect_section_page_identity` trigger); DEFINER `search_path` hijack (all pinned); secrets in client bundle (service-role server/scripts only).

**Server/HTTP (Lane A):** SSRF/DNS-rebinding (all-answers-public + pinned lookup + per-hop revalidate); XXE/SVG (`sanitize-svg` rejects DOCTYPE/ENTITY, presign refuses svg); missing ownership on mutating routes (all run `authorizeOwnership` before handler); mass-assignment (export `user_id` from `req.user`, `target_repo` validated vs stored repo); error/secret leakage (generic ≥500, tagged-`statusCode` only, pino redaction); rate-limit key spoofing (CF secret 403s before limiter); CORS (Bearer-only, no credentials); request-id injection (length-capped, CRLF-rejected); pg-boss pool exhaustion (single instance, `max:2`, `enqueueMany`).

**Worker/export (Lane B):** JSON-LD/analytics/dynamic-URL script injection (`JSON.stringify` + `<`→`<`; ids charset-sanitized; canonicalBase via `URL`); CSS color injection (`toCssColor` shape-validates); exported `server.js` open-relay/form injection (`ALLOWED_RECIPIENTS`, `escapeHtml`, function-replacer substitutions); image-variants/transcode (sharp `cache(false)`/`concurrency(1)`, `ENCODE_BATCH_SIZE=4`, NaN guard; ffmpeg `execFile` array-args+timeout+SIGKILL); artifact/prerender traversal (`safePath`/`safeRouteDir`/`safeJoin` — only the favicon *reader* was missed → C-1); github-push secrets (token via `GIT_ASKPASS`, redacted).

**Data/render (Lane D):** field-drop round-trip (every schema field maps to a registry/column, 309-line guard test); card-grid migration (pure/idempotent, symmetric); JSON-LD/title/URL XSS (`serializeJsonLd` `<`-escape, `escapeHtml`, `.textContent` client, `normalizeUrl`); `serializeHead` crash (all optional fields guarded/defaulted); enum-from-DB (`unknownSectionSchema` fallback).

**Client/editor (Lane C):** Tiptap `onUpdate` stale closure (`setOptions` per render via `options.current`); zundo `partialize`/`equality` (Immer fresh ancestor identity); `use-auto-backup` baseline (advances even on quota fail); `handleRestore` (`replacePage` preserves `version`/`persistedPage`); `GalleryUploadTile` (mountedRef/AbortController/absolute-index pagination); `useAutosave` timers (cleared on unmount+run); delete/duplicate page-node (children reassign to Main, unique slugs).

---

*Lane notes retained at `.context/analysis/deep-audit-lanes-2/` (gitignored). Prior audit: `docs/history/2026-09-10-deep-audit.md`.*
