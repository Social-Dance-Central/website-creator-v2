# Architecture Scorecard & Improvement Roadmap

> **Generated**: 2026-04-17 from deep audit against `docs/ARCHITECTURE.md` and `.planning/codebase/ARCHITECTURE.md`, plus three parallel code-inspection passes (quality, security, operations).
> **Purpose**: Reference document to track architecture maturity over time. Update scores and strike through completed items as improvements land.

---

## 1. Scorecard (1–10, higher is better)

| Dimension | Score | One-line rationale |
|---|---|---|
| **Structural design** | 8 | The `public/` boundary re-used by live preview AND export is a genuinely elegant pattern. |
| **Documentation** | 9 | `docs/ARCHITECTURE.md` is unusually thorough — ASCII diagrams, Mermaid, flow tables, hardened-push notes. |
| **Code quality** | 5 | 1,064 `any`/`as any` across the codebase; frontend `tsconfig` has strict mode OFF. |
| **Testing** | 7 | 212 test files with good critical-path coverage (auth middleware, export round-trip, github-push, form submit). Gaps in retry scenarios and renderer edge cases. |
| **Security** | 4 | R2 endpoints accept `pageId` from body with no ownership check. XSS via raw HTML in About/Highlights and script execution in Shortcode. No input validation, no CORS, no rate limiting on public form endpoint. |
| **Performance** | 6 | Thoughtful github-push hardening (chunked trees, blob diffing, retries) and memory discipline. Exports buffer instead of stream; `file-collector` `readFileSync`s all source. |
| **Scalability** | 4 | Single Railway container, no horizontal scaling, `/tmp` ephemeral — container restart loses in-flight exports. 5-concurrent export hard cap rejects 6th without queueing. |
| **Observability** | 2 | No Sentry/APM/structured logger. 357 `console.*` calls. `/api/health` returns memory + cache stats but nothing about export success rate or GitHub API health. |
| **Deployment maturity** | 3 | CI runs lint + `tsc --noEmit` + tests; no deploy job, no staging, no canary, no automated rollback. Manual Railway deploys. |
| **Operational safety** | 5 | `--expose-gc` + RSS>500MB exit-and-restart is a working hack, not a principled fix. Disk cache has manifest recovery but Railway `/tmp` is ephemeral so it rarely helps. |

**Weighted overall: 5.3 / 10 — "functional MVP, not production-hardened."**

The structural bones are good; the gaps are almost entirely in non-functional quality (security, observability, deploy, type strictness). None of these gaps are fatal, and none require architectural rework — they require hardening passes.

---

## 2. Strengths worth preserving

- **`src/{hooks,lib,components}/public/` export boundary**: single source of truth rendered both in live preview and in the exported static site. Recursive scan with no allowlists keeps the pattern simple.
- **Export cache: disk-backed, UUID-keyed, 1 GB cap, manifest-first recovery.** Simple and resilient for a single-container footprint.
- **GitHub push hardening** (`server/lib/github-push.ts`): blob dedup via tree SHA comparison, chunked tree stacking (`base_tree = tree_{n-1}.sha`), 10-concurrent blob creation, exponential backoff. Best-engineered module in the repo.
- **Server `tsconfig` is strict**; the frontend is the only weak link.
- **DB-side security** via Supabase RLS and ownership helper functions (`is_page_owner`, `can_edit_page`).
- **No TODO/FIXME/HACK markers anywhere.** Clean.
- **Cloudflare R2 short-circuit in the export pipeline** (media URLs pass through unchanged when R2 is configured) keeps exports fast for production users.

---

## 3. Improvement Roadmap (ordered by risk × effort)

### Tier 1 — Security must-fix (days, not weeks)

1. **Ownership checks on R2 endpoints.** `server/index.ts` routes at ~372, ~404, ~432, ~462 take `pageId` from the request body. Before presigning or deleting, query `pages` with RLS using `req.user.id` or call `can_edit_page()` via RPC.
2. **Sanitize rich HTML in public sections.** `src/components/public/sections/AboutSection.tsx:12` and `HighlightsSection.tsx:62,104` render via `dangerouslySetInnerHTML` without DOMPurify. The pattern already exists in `HtmlBlockSection` — apply it there too.
3. **Remove or sandbox ShortcodeSection script execution** (`src/components/public/sections/ShortcodeSection.tsx:12-37`). Either drop the feature, gate behind an admin-only flag, or move to a sandboxed iframe with a restricted CSP.
4. **Zod validation on every `/api/*` route** that accepts JSON. Start with `/api/generate-webapp`, `/api/github-push`, `/api/upload-url`.
5. **Server-side rate limiting on `/api/submit-form`** (`express-rate-limit` keyed by IP + server-side honeypot check). Client-side localStorage throttle is trivially bypassed.
6. **CORS middleware with an explicit allowlist.** Default Express behavior leaves origin open.

### Tier 2 — Observability gap (one focused phase)

7. **Install Sentry** (`@sentry/node` server-side, `@sentry/react` client-side) with release tagging. Wire into existing `toast.error` paths for breadcrumbs.
8. **Replace `console.*` with a structured logger** (pino). Keep the existing `[module]` prefix convention as a `module` field. 357 call sites — migrate module-by-module.
9. **Expand `/api/health`** to include export success/failure counters, GitHub API p95, last-restart reason, R2 reachability.
10. **Request-level middleware** that logs `{ method, path, status, durationMs, userId, exportId? }` per request.

### Tier 3 — Type strictness cleanup (background chore)

11. **Flip frontend `tsconfig.json` to strict mode incrementally.** Start with `strictNullChecks`, fix the fallout, then `noImplicitAny`. Ban new `any` via `@typescript-eslint/no-explicit-any: error`.
12. **Model `Section.content` as a discriminated union** keyed on `section.type`. Today `SectionContent` has ~50 optional fields that all coexist. A discriminated union removes `any`-casts in `sectionRenderer.tsx` and each section editor.
13. **Split oversized files**: `src/components/editor/RichTextEditor.tsx` (921 lines) and `server/lib/github-push.ts` (771 lines). Both have natural seams.

### Tier 4 — Scalability + deploy (architectural, quarter-scale)

14. **CI deploy pipeline.** `.github/workflows/ci.yml` runs lint/tsc/tests but no deploy. Add a `deploy-staging` job on merge to `main` and a manual-approval `deploy-prod` job.
15. **Split export generation off the main process.** Move `/api/generate-webapp` + github-push to a worker service with durable job state. This removes the RSS-exit hack and enables horizontal scaling.
16. **Persist the export cache.** Either move to R2 (same store, different prefix) with TTL lifecycle rules, or use Railway volumes instead of `/tmp`. Today crash recovery via `manifest.json` only works if `/tmp` survives, which on Railway it does not.
17. **Client-side retry with exponential backoff** for `/api/github-push` (`src/hooks/editor/useGitHubPublish.tsx`). The server retries 3× internally; the client should retry once more on connection-reset failures.

### Tier 5 — Schema quality-of-life

18. **Discriminated translations type.** `Partial<TranslatablePageContent>` per locale permits drift. A stricter shape enforced via Zod at save-time would catch missing translations before they ship.
19. **Section content migrations.** With 21 types and polymorphic content, a simple `contentVersion` field + migration registry would let us evolve content shapes without breaking historical pages.

---

## 4. Critical files (by tier)

| Tier | Path | Change |
|---|---|---|
| 1 | `server/index.ts` ~372, ~404, ~432, ~462 | Ownership check before R2 presign/delete |
| 1 | `src/components/public/sections/{About,Highlights}Section.tsx` | DOMPurify on HTML fields |
| 1 | `src/components/public/sections/ShortcodeSection.tsx:12-37` | Remove script-eval or sandboxed iframe |
| 1 | `server/index.ts` (all POST routes) | Zod schemas |
| 1 | `server/index.ts` submit-form route | express-rate-limit + CORS |
| 2 | `server/index.ts` bootstrap, `src/main.tsx` | Sentry init + release tag |
| 2 | `server/lib/logger.ts` (new) | pino instance; replace `console.*` per-module |
| 2 | `server/index.ts` `/api/health` | Expand counters |
| 3 | `tsconfig.json` | `strictNullChecks: true` first |
| 3 | `src/types/page.ts` | Discriminated `SectionContent` union |
| 3 | `src/components/editor/RichTextEditor.tsx`, `server/lib/github-push.ts` | Split |
| 4 | `.github/workflows/ci.yml` | Deploy jobs |
| 4 | `server/lib/export-cache.ts`, `server/lib/webapp-generator.ts` | Durable queue or R2-backed cache |
| 4 | `src/hooks/editor/useGitHubPublish.tsx` | Client retry |

---

## 5. How to verify improvements

For each tier, success looks like:

- **Tier 1**: A red-team test (authenticated user A attempts to delete user B's media / submit XSS payload via About section) fails closed. Add regression tests in `server/lib/__tests__/` and `src/components/public/sections/__tests__/`.
- **Tier 2**: A dev-triggered error appears in Sentry within 30s. `/api/health` returns a non-trivial payload that a dashboard can graph. Logs are JSON-parseable.
- **Tier 3**: `tsc --noEmit` passes with strict mode on; `any` count (from `grep -c ": any\|as any"` across `src/`) trends downward in each PR.
- **Tier 4**: A tagged release deploys to staging automatically; prod requires manual approval. Export generation can survive a worker-service restart.
- **Tier 5**: A test page with partial translations saves without data loss; historical pages continue to render after a migration.

---

## 6. Re-scoring cadence

Re-run this scorecard every major milestone (or at least quarterly). Update the score column and strike through completed roadmap items. Track the overall score as a single metric in engineering review.

| Date | Overall | Security | Observability | Deploy | Notes |
|---|---|---|---|---|---|
| 2026-04-17 | 5.3 | 4 | 2 | 3 | Baseline. |

---

## 7. Reference material

- `docs/ARCHITECTURE.md` — authoritative architecture reference (1,347 lines, revised 2026-04-17).
- `.planning/codebase/ARCHITECTURE.md` — codebase-mapper output (2026-02-25).
- `docs/CRITICAL_FLOWS.md` — manual verification checklist for critical user journeys.
