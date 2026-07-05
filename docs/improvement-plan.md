# Improvement Plan (Audit Backlog)

> Generated 2026-07-05 from a full-codebase audit (security, performance, bugs, cleanup, dead code, duplication, reuse). `oldeditor/` excluded.
> Each task has a stable ID (S1, D2, R1…) — reference these in PRs and check items off as they land.
> Line numbers are as of commit `8d3aca7`; use `docs/codebase-graph/` to re-locate symbols if they drift.

## Status legend

- [ ] not started · [x] done (link the PR)

---

## 1. Security (do first)

### [ ] S1 — CRITICAL: IDOR on `POST /api/v1/exports`
`server/web/routes/exports.ts:25-79` — accepts any `pageId` from any authenticated user; inserts the export job via service-role client with no ownership check. Any user can export any other user's page.
**Task:** Before insert, verify `pages_v2.owner_id = req.user.id` (or accepted collaborator). Reuse the `authorizeOwnership` pattern already in `server/web/routes/forms.ts`. Defense-in-depth: RLS INSERT policy on `export_jobs` checking page ownership; re-check ownership in the worker (`handleGenerateExport`).

### [ ] S2 — CRITICAL: IDOR on `POST /api/v1/delete-media`
`server/web/routes/media.ts:111-131` — accepts arbitrary R2 `keys` and deletes them via `deleteMediaObjects(keys)` with no ownership validation. Keys follow `pages/{pageId}/...`, so any user can delete any page's media.
**Task:** Parse `pageId` from each key, verify ownership against `pages_v2`, reject keys outside the caller's pages (and keys not matching the expected prefix format).

### [ ] S3 — MEDIUM: Hardcoded admin bootstrap emails
`supabase/migrations/20260602000000_admin_role_layer.sql:86-104` — `maybe_assign_initial_admin()` grants admin to two hardcoded emails.
**Task:** Move to an env-driven setting or a one-time manual grant; drop the trigger in a new migration.

### [ ] S4 — LOW: Audit `POST /upload-url` key path
Presigned upload URL takes a user-supplied path — confirm keys are constrained to the caller's own `pages/{pageId}/` prefix (same ownership check as S2).

**Already OK (no action):** SafeHtml/DOMPurify sanitization (strict/permissive/embed variants), SSRF guards in `server/shared/r2-media.ts`, rate limiting (global/form/export/upload), admin gates on `cleanup-page-media` + `migrate-media-to-r2`, no secrets in client bundle.

---

## 2. Bugs

### [ ] B1 — Export job orphaned if enqueue fails / `DATABASE_URL` unset
`server/web/routes/exports.ts:59-73` — job row is inserted, then pg-boss enqueue is silently skipped when `DATABASE_URL` is unset (still returns 202); job stays "queued" forever.
**Task:** Fail fast (503) when `DATABASE_URL` is missing; if enqueue throws after insert, mark the job row failed instead of returning 202.

### [ ] B2 — pg-boss instance created/started/stopped per request
`server/web/routes/exports.ts:60-69` and `server/web/routes/media.ts` (transcode enqueue) — new PgBoss per request.
**Task:** Create a shared singleton (started at server boot, `server/web/index.ts`) and reuse for all `send()` calls. Fixes both reliability and latency.

### [ ] B3 — Documented security TODO in FormSection
`src/components/public/sections/FormSection.tsx` (~line 129) — TODO: server trusts client-supplied form config. Verify `server/web/routes/forms.ts` validates against the stored form definition; fix or remove the TODO.

### [ ] B4 — Blocking sync I/O in transcode worker
`server/worker/jobs/transcode-video.ts:71-120` — `mkdtempSync`/`writeFileSync`/`readFileSync` block the worker between ffmpeg runs.
**Task:** Switch to `fs/promises` + streaming to/from R2. Low urgency (worker-side only).

---

## 3. Performance

### [ ] P1 — Bundle: no manual code-splitting; editor and public renderer share chunks
`vite.config.ts` has no `manualChunks`; heavy editor deps (tiptap suite, dnd-kit, panels) should not ship to public page visitors.
**Task:** `React.lazy` the editor route(s) in `src/App.tsx`; add `manualChunks` for tiptap/editor vs public renderer; validate with `npm run size` (limits already configured).

### [ ] P2 — Zustand whole-store subscriptions
`src/store/ui-store.ts:42-73` — EditorToolbar, LivePreview, EditorSidebar destructure the whole store, re-rendering on unrelated changes.
**Task:** Convert to selector subscriptions (`useUIStore(s => s.activeTab)`), audit other stores in `src/store` for the same pattern.

### [ ] P3 — N+1 / double fetch on public page load
`src/pages/PagePreview.tsx:27-49` (fetches all pages' id/title then the full page) and `src/pages/SectionPage.tsx:85-99` (section lookup then page fetch).
**Task:** Single "find page by slug" RPC/query for each path.

### [ ] P4 — Unmemoized theme-var building
`src/lib/public/theme-vars.ts` `buildThemeVars()` (25+ `toCSS()` calls) called on every render from PublicLanding / SectionPagePreview / SectionPage.
**Task:** Wrap call sites in `useMemo` keyed on the colors object (or a small `useThemeVars` hook).

### [ ] P5 — Images: missing width/height & lazy loading in public renderers
e.g. `src/components/public/sections/ImageSection.tsx:26-32`; GalleryImage stores dimensions but renderers don't emit them → CLS.
**Task:** Emit `width`/`height` (when known) + `loading="lazy"` / `decoding="async"` across public section renderers.

---

## 4. Duplicated code (consolidation)

### [ ] D1 — Three public renderers share ~500 LOC of layout logic (biggest win)
`src/components/public/PublicLanding.tsx` (492 lines), `src/components/public/SectionPagePreview.tsx`, `src/pages/SectionPage.tsx` (468 lines) each rebuild theme vars, alignment classes, section iteration, CardGridRow grouping, footer/header, language context.
**Task:** Extract a shared `src/components/public/PageRenderer.tsx` used by all three routes; keep route files as thin data-loading shells.

### [ ] D2 — Type-coercion helpers duplicated ~10×
`str`/`num`/`bool`/`arr` re-implemented in `SectionRenderer.tsx:63-77`, `HeroBlockSection.tsx:35-40`, `PricingSection.tsx:63-77`, `ButtonEditor`, `HeroSectionEditor`, +5 more.
**Task:** Create `src/lib/type-coercers.ts`, replace all local copies.

### [ ] D3 — `getAlignmentClasses` duplicated 4×
`PublicLanding.tsx:43-49`, `SectionPagePreview.tsx:36-42`, `CardGridRow.tsx:29-35`, `SectionPage.tsx:36-42`.
**Task:** Move to `src/lib/public/alignment-classes.ts`. (Absorbed by D1 if done first.)

### [ ] D4 — `normalizeImages` duplicated 4×
`GallerySection.tsx:15-32`, `EnhancedGallerySection.tsx:41-58`, `GalleryEditor.tsx`, `EnhancedGalleryEditor.tsx`.
**Task:** Single `normalizeGalleryImages()` in `src/lib/` shared by renderers + editors.

### [ ] D5 — Icon-mapping functions duplicated
`LinksSection.tsx` `getIcon`, `ButtonSection.tsx` `getIcon`, `DownloadsSection.tsx` `getFileIcon`, plus `editor/section-editors/iconUtils.ts`.
**Task:** Consolidate into one `src/lib/icon-map.ts`.

### [ ] D6 — Hero rendered via synthetic Page in HeroBlockSection
`src/components/public/hero/HeroSection.tsx` vs `sections/HeroBlockSection.tsx` — synthetic-Page bridge duplicates color/config extraction (known design).
**Task (optional/larger):** Refactor HeroSection to accept a plain config object; both callers pass config directly.

---

## 5. Dead code removal

Smaller category — the codebase is fairly clean:

- [ ] **DC1:** Remove local helper copies made obsolete by D2–D5 (~250 LOC).
- [ ] **DC2:** Run `npx knip` (or `ts-prune`) once to catch unused exports/deps mechanically; review and delete. Add as an optional CI step.
- [ ] **DC3:** Remove the resolved TODOs after B3 lands.

---

## 6. Reusable component extraction

Existing shared components to build on (don't reinvent): `editor/shared/ColorField.tsx`, `editor/shared/ImageUpload.tsx`, `shared/SafeHtml.tsx`, `shared/RichTextContent.tsx`, `lib/utils.ts` `cn()`, `lib/colors.ts` `sanitizeHex()`.

Ranked by lines saved / files touched:

| # | Extraction | Duplicated in | Est. saved |
|---|---|---|---|
| [ ] R1 | `useListManager<T>` hook + `ListItemCard` (add/remove/move/update item cards) | 11 editors: Gallery, EnhancedGallery, Downloads, Details, Attributes, Form, Pricing, Testimonials, Info… | 500+ LOC |
| [ ] R2 | `FormField` wrapper (`Label` + control + error/tooltip, replaces `space-y-2` blocks) | 132 occurrences across all 25 section editors | 300+ LOC |
| [ ] R3 | `MultiImageUploadPanel` (multi-image upload/URL tabs, extends existing ImageUpload) | GalleryEditor, EnhancedGalleryEditor, DownloadsEditor | 150+ LOC |
| [ ] R4 | `SectionContainer` (padding/max-width/grid presets) + `GRID_PRESETS` constants | 23 public section renderers (grid-cols-* repeated 56×) | 200+ LOC |
| [ ] R5 | `SectionRenderContext` — SectionRenderer currently drills 10 props (`SectionRenderer.tsx:31-43`) into 23 sections | all public sections | simplifies APIs |
| [ ] R6 | Promote `CtaTargetInput` (in `ButtonEditor.tsx:50-88`) to `editor/shared/` | ButtonEditor, HeroSectionEditor, CTA panels | 80+ LOC |
| [ ] R7 | `SettingsGroup` collapsible group (replaces ad-hoc open/close state) | HeroSectionEditor, EnhancedGalleryEditor, others | 100+ LOC |
| [ ] R8 | `AlignmentPicker` (RadioGroup w/ icons) | ButtonEditor, HeroSectionEditor, DetailsEditor | 50 LOC |
| [ ] R9 | `EmptyStateMessage`, `StarRating` (TestimonialsEditor:83-96) | small, do opportunistically | ~40 LOC |

---

## 7. Generic code cleanup

- [ ] **C1:** Split files >500 lines: `SectionsPanel.tsx` (1,021), `AdvancedPanel.tsx` (511), `RichTextEditor.tsx` (499), `PublicLanding.tsx` (492 — absorbed by D1), `FormSection.tsx` (478), `CTAPanel.tsx` (470).
- [ ] **C2:** Fix `as any` casts in `server/worker/templates/scaffold.ts` (8+ `(pageData as any).…`) — type `pageData` properly from shared types.
- [ ] **C3:** Replace the 2 `as unknown as Promise<...>` lazy-import casts in `SectionRenderer.tsx:12,29` with a typed lazy helper.
- [ ] **C4:** Add layout/type-string constants (`"grid" | "masonry" | "strip" | "card"` in EnhancedGalleryEditor/BlogSectionEditor/HighlightsEditor) to `src/constants/`.

**Explicitly NOT needed (verified clean):** console.logs, eslint-disables (13, justified), file naming, `any` abuse in component props, color-picker unification (ColorField already adopted).

---

## Execution order (PR-sized waves)

1. **Wave 1 — Security & reliability (small, urgent):** S1, S2, B1, B2 (+S4 check). One or two PRs.
2. **Wave 2 — Shared utils (mechanical):** D2, D3, D4, D5, C2, C3 — pure consolidation, low risk, covered by existing tests.
3. **Wave 3 — Renderer unification:** D1 (PageRenderer) + P4 + R4/R5 — one focused PR; highest regression risk, lean on the existing public-renderer test suite.
4. **Wave 4 — Editor DX components:** R1, R2, R3, R6, R7 — migrate editors incrementally (a few per PR).
5. **Wave 5 — Performance polish:** P1 (code-splitting, validated by `npm run size`), P2, P3, P5.
6. **Wave 6 — Hygiene:** S3, C1 splits, DC2 knip pass, B3/B4.

## Verification recipe (per wave)

- **Security fixes:** unit tests in `server/web/routes/*.test.ts` asserting 403 for non-owner pageId/keys; manual check via two test users.
- **Refactors:** `npm run typecheck && npm run lint && npm run test:coverage` (coverage floor enforced at 79).
- **Bundle work:** `npm run build && npm run size` (750KB gzip JS / 50KB CSS limits in package.json).
- **End-to-end:** load a published page + the editor after Waves 3–5 to confirm rendering parity.
