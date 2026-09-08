# Improvement Plan (Audit Backlog)

> Generated 2026-07-05 from a full-codebase audit (security, performance, bugs, cleanup, dead code, duplication, reuse). `oldeditor/` excluded.
> Extended 2026-07-05 with a graph-driven re-analysis (orphans, dead exports, cycles via `docs/codebase-graph/graph.json`) and a reconciliation of the 15 open PRs from the 2026-06-10 wave.
> Each task has a stable ID (S1, D2, R1…) — reference these IDs in PRs and check items off as they land.
> Line numbers are as of commit `2a572b8`; use `docs/codebase-graph/` to re-locate symbols if they drift.

## Status legend

- [ ] not started · [PR #n] open PR implements it (rebase + land) · [x] done (link the PR)

---

## 0. In-flight PRs (2026-06-10 wave) — reconcile before starting new work

15 PRs from the June wave are still open and ~1 month stale (`main` has moved: transcode pipeline, admin role layer, TicketTailor fixes…). Each was re-verified against current `main` on 2026-07-05:

| PR | What it does | Maps to | Status on main | Action |
|---|---|---|---|---|
| #148 | Export IDOR: ownership on `POST /exports` | **S1** | still vulnerable | rebase + land |
| #150 | Media IDOR: scope upload/delete to owned page | **S2** | still vulnerable (media.ts gained transcode routes since — expect conflicts) | rebase + land |
| #151 | Stored XSS in exported-site form-notification email | **S5** | still vulnerable (main's `escapeHtml` covers meta/sitemap only) | rebase + land |
| #152 | save_full_page NULLs custom_css/head_html on omit | — | **superseded** by `20260612000001_save_full_page_preserve_custom_css.sql` | **close PR** |
| #153 | Lock down `page_settings.password_hash` column | **S6** | no such migration on main | rebase + land |
| #155 | Atomically claim export jobs | **B5** | not implemented | rebase + land (chain 155→156→157) |
| #156 | Re-throw in worker handlers so retryLimit fires | **B6** | not implemented | rebase + land |
| #157 | Harden updateJobStatus (retry/backoff) | **B7** | not implemented | rebase + land |
| #158 | Scheduled stuck-export-job reconciler | **B8** | not implemented | rebase + land |
| #159 | Require DATABASE_URL; fail enqueue loudly | **B1** | still silently skips enqueue | rebase + land |
| #160 | Fail export job when any R2 upload fails | **B9** | not implemented | rebase + land |
| #161 | SSRF guard for page-content URL fetches | **S7** | `media-embedder.ts` still unguarded (r2-media has its own guard now — overlap, rebase carefully) | rebase + land |
| #162 | Cap export polling with slow/timeout states | **B10** | not implemented | rebase + land |
| #163 | Initialize Sentry in web + worker | **O1** | @sentry deps installed but never initialized server-side | rebase + land |
| #164 | GitHub push: branch-ref CAS + fetchWithRetry | **B11** | not implemented | rebase + land |

---

## 1. Security (do first)

### [PR #148] S1 — CRITICAL: IDOR on `POST /api/v1/exports`
`server/web/routes/exports.ts:25-79` — accepts any `pageId` from any authenticated user; inserts the export job via service-role client with no ownership check. Any user can export any other user's page.
**Task:** Before insert, verify `pages_v2.owner_id = req.user.id` (or accepted collaborator). Reuse the `authorizeOwnership` pattern already in `server/web/routes/forms.ts`. Defense-in-depth: RLS INSERT policy on `export_jobs` checking page ownership; re-check ownership in the worker (`handleGenerateExport`).

### [PR #150] S2 — CRITICAL: IDOR on `POST /api/v1/delete-media`
`server/web/routes/media.ts:111-131` — accepts arbitrary R2 `keys` and deletes them via `deleteMediaObjects(keys)` with no ownership validation. Keys follow `pages/{pageId}/...`, so any user can delete any page's media.
**Task:** Parse `pageId` from each key, verify ownership against `pages_v2`, reject keys outside the caller's pages (and keys not matching the expected prefix format).

### [ ] S3 — MEDIUM: Hardcoded admin bootstrap emails
`supabase/migrations/20260602000000_admin_role_layer.sql:86-104` — `maybe_assign_initial_admin()` grants admin to two hardcoded emails.
**Task:** Move to an env-driven setting or a one-time manual grant; drop the trigger in a new migration.

### [ ] S4 — LOW: Audit `POST /upload-url` key path
Presigned upload URL takes a user-supplied path — confirm keys are constrained to the caller's own `pages/{pageId}/` prefix (same ownership check as S2). PR #150 touches this area — fold into its rebase.

### [PR #151] S5 — HIGH: Stored XSS in exported-site form-notification email
`server/worker/templates/scaffold.ts` — the exported site's server template interpolates client-supplied form data into the notification email HTML without escaping (main's `escapeHtml` is only applied to meta tags/sitemap).
**Task:** rebase + land PR #151 (adds escaping + tests).

### [PR #153] S6 — MEDIUM: `page_settings.password_hash` readable at column level
No column-level lockdown migration exists on main.
**Task:** rebase + land PR #153 (`lock_down_password_hash_column.sql`).

### [PR #161] S7 — MEDIUM: SSRF guard missing on page-content URL fetches
`server/worker/services/media-embedder.ts` fetches URLs found in page content with no SSRF guard (only `server/shared/r2-media.ts` has `ssrfBlockReason` today).
**Task:** rebase + land PR #161 (`assert-public-url.ts` shared guard); reconcile with the newer r2-media guard so there's ONE shared SSRF helper.

**Already OK (no action):** SafeHtml/DOMPurify sanitization (strict/permissive/embed variants), SSRF guards in `server/shared/r2-media.ts`, rate limiting (global/form/export/upload), admin gates on `cleanup-page-media` + `migrate-media-to-r2`, no secrets in client bundle.

---

## 2. Bugs

### [PR #159] B1 — Export job orphaned if enqueue fails / `DATABASE_URL` unset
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

### Export/publish pipeline reliability (all have open PRs from the June wave — land as a chain)

- [PR #155] **B5** — Export jobs not atomically claimed → double-processing risk (`claim_export_job` RPC).
- [PR #156] **B6** — Worker handlers swallow errors so pg-boss `retryLimit` never fires; fail only on exhaustion.
- [PR #157] **B7** — `updateJobStatus` can silently lose terminal status writes; add retry-with-backoff, throw on lost write.
- [PR #158] **B8** — No reconciler for stuck "processing" export jobs; add scheduled reconciler + RPC.
- [PR #160] **B9** — Export succeeds even if some R2 uploads fail; fail the job on any upload failure.
- [PR #162] **B10** — Editor polls export status forever; cap with slow/timeout UI states (`use-export.ts`).
- [PR #164] **B11** — GitHub push can clobber branch refs; compare-and-swap + `fetchWithRetry` for GETs.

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

Graph-derived (from `graph.json` `importedBy` analysis, verified by grep on 2026-07-05):

- [x] **DC4 — Orphan files (nothing imports them):** *(deleted in coverage push round 2)*
  - `src/components/public/ScrollIndicator.tsx` (46 LOC) — superseded by `src/components/public/hero/HeroScrollIndicator.tsx`
  - `src/contexts/PreviewViewportContext.tsx` (54 LOC) — provider + hook never mounted anywhere
- [ ] **DC5 — Dead exported symbols (confirmed unused in-module too):**
  - `src/components/editor/shared/PanelSection.tsx` — `PanelSection`, `CollapsibleDivision`, `panelHeadingClass` all dead (only `PanelDivisionHeading`/`panelDivisionClass` are used). **Decide with R7:** these ARE collapsible-group primitives — either adopt as the shared `SettingsGroup` or delete.
  - `src/components/editor/shared/KineticDecor.tsx:79` — `KineticDecorRow`
  - `src/lib/section-transfer.ts:52,139` — `remapReferencesWithIdMap`, `finalizeSections` (callers use `finalizeSectionsWithIdMap`)
  - `server/worker/templates/scaffold.ts:223,230` — `POSTCSS_CONFIG`, `TAILWIND_CONFIG` (Tailwind-v4 leftovers; file-collector never ships them)
  - `server/shared/types.ts:25` — `isDiskFile`
- [ ] **DC6 — Unnecessary `export` keywords (symbol used only in its own module):** `RESERVED_SLUGS` (slug.ts), `ALLOWED_IFRAME_HOSTS` (sanitize.ts), `ALLOWED_LAYOUTS` (section-layout-matrix.ts), `R2_MEDIA_HOST` (external-media-urls.ts), `baseEnvSchema` (server/shared/env.ts), plus ~60 type/interface exports flagged by the graph. Trim opportunistically (skip `src/components/ui/*` shadcn re-exports — intentional API surface).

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

### Editor Panel System (unifies the four sidebar disclosure mechanisms — supersedes R7 + the DC5 PanelSection question)

Replaces `Accordion` / `Collapsible+Card` / the duplicated local `AccordionCard` / `PanelDivisionHeading` with one `PanelGroup` used at both the tab and object-detail level. Chrome-token-only. See the handoff brief. Token layer + lint already shipped (#298–#307); the ~20-file site-token→chrome migration + lint `warn`→`error` flip is tracked separately and intentionally out of this scope.

- [x] **EP1:** `PanelGroup` + `PanelList` + `ObjectRow` + `panel-summaries.ts` shared primitives, with unit tests; 4 additive chrome tokens (`success-bg`, `warning-bg`, `line-soft`, `radius-xl`). *(#339)*
- [x] **EP2:** Pages — reference implementation (swap local `AccordionCard` for `PanelGroup`, extract `ObjectRow`). *(#339)*
- [x] **EP3:** Sections — `ObjectRow` list + 5-group detail; drop nested `bg-muted/30`/`<h4>`; Title-style popover. *(#339)*
- [x] **EP4:** Remaining tabs — Personalise, Branding, Analytics, Settings, Advanced, Blog. *(#339 — mostly; residual section-editor internals tracked as C-D2 in §9)*
- [x] **EP5:** Cleanup (`CollapsibleDivision`/`panelHeadingClass`) + dark-mode + a11y pass. *(#339 — `PanelSection` reduced to `EmptyState`; admin-gated dark mode shipped)*
- [ ] **EP6:** (deferred) site-token→chrome migration of remaining editor files + flip editor lint `warn`→`error`.

> **2026-09-08:** a fresh standardization/dedup audit re-verified this whole section against post-#339
> `main` (much of §4/§6 above is stale — several items shipped in #339). The current, verified backlog
> lives in **§9** below; the design spec #339 implemented is now committed at
> `docs/editor-chrome-{design-system,panel-system,control-set}.md`.

---

## 7. Generic code cleanup

- [ ] **C1:** Split the largest files (full list from the graph, non-test, >400 LOC):
  - Frontend: `SectionsPanel.tsx` (1,022), `AdvancedPanel.tsx` (512), `RichTextEditor.tsx` (500), `PublicLanding.tsx` (493 — absorbed by D1), `FormSection.tsx` (479), `CTAPanel.tsx` (471), `SectionPage.tsx` (469), `lib/supabase/queries.ts` (464), `EnhancedGallerySection.tsx` (450), `EditorLayout.tsx` (441), `SectionPagePreview.tsx` (431), `ContentPanel.tsx` (411), `FormEditor.tsx` (407), `hero/HeroSection.tsx` (405)
  - Server: `worker/templates/scaffold.ts` (1,149), `worker/services/github-push.ts` (621), `worker/services/file-collector.ts` (501), `worker/services/media-embedder.ts` (445), `shared/r2-media.ts` (438)
- [ ] **C2:** Fix `as any` casts in `server/worker/templates/scaffold.ts` (8+ `(pageData as any).…`) — type `pageData` properly from shared types.
- [ ] **C3:** Replace the 2 `as unknown as Promise<...>` lazy-import casts in `SectionRenderer.tsx:12,29` with a typed lazy helper.
- [ ] **C4:** Add layout/type-string constants (`"grid" | "masonry" | "strip" | "card"` in EnhancedGalleryEditor/BlogSectionEditor/HighlightsEditor) to `src/constants/`.
- [ ] **C5:** Break the only import cycle in the codebase (graph SCC analysis): `navigation/MobileMenu.tsx` ↔ `navigation/NavigationHeader.tsx` — type-only (`NavItem`); move `NavItem` into `src/types/` or a `navigation/types.ts`.
- [ ] **C6:** `src/types/index.ts` is imported by **143 files** (79 non-test) — any change invalidates half the build and it's a merge-conflict magnet. Consider splitting by domain (page/section types vs editor types vs color/style types) with a compatibility re-export barrel.

---

## 8. Observability & test coverage

- [PR #163] **O1:** Sentry deps (`@sentry/node`, `@sentry/react`) are installed but never initialized in `server/web`/`server/worker` — land PR #163, then consider the React client too.
- [x] **T1:** 6 public section renderers have no direct test file (graph: no `__tests__` importer): `AboutSection`, `ButtonSection`, `HeroBlockSection`*, `HtmlBlockSection`, `LocationSection`, `TestimonialsSection` (*HeroBlock is covered indirectly via `SectionRenderer` tests). Cross-check the intentionally-untested list from the coverage push (PR #211) and add direct tests where warranted. *(done in coverage push round 2 — direct tests added for all five missing sections; HeroBlockSection already had one)*

**Explicitly NOT needed (verified clean):** console.logs, eslint-disables (13, justified), file naming, `any` abuse in component props, color-picker unification (ColorField already adopted).

---

## Execution order (PR-sized waves)

1. **Wave 1a — Land the open security PRs (rebase first):** #148 (S1), #150 (S2+S4), #151 (S5), #153 (S6), #161 (S7). Close #152 as superseded.
2. **Wave 1b — Land the open reliability PRs (chain, in order):** #155 (B5) → #156 (B6) → #157 (B7) → #158 (B8) → #159 (B1) → #160 (B9) → #164 (B11) → #162 (B10) → #163 (O1). Then B2 (pg-boss singleton) as a fresh PR on top.
3. **Wave 2 — Shared utils (mechanical):** D2, D3, D4, D5, C2, C3, C5, DC4, DC5 — pure consolidation/deletion, low risk, covered by existing tests.
4. **Wave 3 — Renderer unification:** D1 (PageRenderer) + P4 + R4/R5 — one focused PR; highest regression risk, lean on the existing public-renderer test suite.
5. **Wave 4 — Editor DX components:** R1, R2, R3, R6, R7 (resolve the PanelSection question from DC5 here) — migrate editors incrementally (a few per PR).
6. **Wave 5 — Performance polish:** P1 (code-splitting, validated by `npm run size`), P2, P3, P5.
7. **Wave 6 — Hygiene:** S3, C1 splits, C6 types split, DC2 knip pass, DC6 export trims, B3/B4, T1 tests.

## Verification recipe (per wave)

- **Security fixes:** unit tests in `server/web/routes/*.test.ts` asserting 403 for non-owner pageId/keys; manual check via two test users.
- **Refactors:** `npm run typecheck && npm run lint && npm run test:coverage` (coverage floor enforced at 79).
- **Bundle work:** `npm run build && npm run size` (750KB gzip JS / 50KB CSS limits in package.json).
- **End-to-end:** load a published page + the editor after Waves 3–5 to confirm rendering parity.

---

## 9. Editor-chrome standardization follow-up (2026-09-08 audit)

> Verified against post-#339 `main` by a 15-agent audit. IDs are stable. Tiered by the constraint
> "no visual/functional change": **Part A/B** are presentation-preserving (ship normally); **Part C**
> changes pixels/behavior (each its own PR + before/after visual review). Full rationale + file:line
> evidence archived with the audit; design spec at `docs/editor-chrome-{design-system,panel-system,control-set}.md`.

### Part A — presentation-preserving dedup (safe)

| ID | Consolidate | Into | Backlog |
|---|---|---|---|
| A·U1 | `getAlignmentClasses` ×4 (`PublicLanding`, `SectionPage`, `SectionPagePreview`, `CardGridRow`) | new `src/lib/public/alignment-classes.ts` | D3 |
| A·U2 | type coercers `str/num/bool/arr` (SectionRenderer, HeroBlockSection, DetailsSection, PricingSection, route-head, button schema, v1-import) | new `src/lib/public/coerce.ts` (export-safe) | D2 |
| A·U3 | `normalizeGalleryImages` — public copies only (Gallery/EnhancedGallery sections) | new `src/lib/public/gallery.ts` | D4 (narrowed) |
| A·U4 | icon registry `AVAILABLE_ICONS` + dup `getIconComponent` | fold into `lib/public/icon-utils.ts` + ordered `ICON_PICKER` (preserve current subset/order) | D5 |
| A·U5 | 19-swatch hex palette (ColorPickerPopover + RichTextEditor) | export from `lib/editor/color-presets.ts` | — |
| A·U6 | editor gradient default hexes (Card/Section BackgroundEditor) | `EDITOR_GRADIENT_DEFAULTS` in `lib/editor/color-presets.ts` | — |
| A·U7 | `pluralize()` inlined ×12 | new `src/lib/editor/format.ts` (+`zeroLabel`) | — |
| A·C1 | inline editable-title `<Input>` class cluster ×5 | new `editor/shared/InlineTitleInput` | R-series |
| A·C2 | icon-grid Popover ×3 (Attributes×2, Highlights) | new `editor/shared/IconPicker` (inner grid; cols/size props) | — |
| A·C3 | multi-file upload tile+loop (two gallery editors) | new shared multi-file drop-tile (galleries only) | R3 |
| A·P1 | `renderSectionContent` helper (PublicLanding+SectionPagePreview) | new `public/section-render-content.ts` | R5 (part) |
| A·P2 | `renderWrappedSection` (identical pair) | new `public/SectionBlock.tsx` | D1 (part) |

### Part B — discoverability & enforcement (zero runtime risk)

| ID | Item | Status |
|---|---|---|
| B1 | Component catalog + naming/import conventions in `editor-chrome-design-system.md` + CLAUDE.md pointer | **done 2026-09-08** |
| B2 | Commit the governing spec (`editor-chrome-panel-system.md` §9/§10, `editor-chrome-control-set.md` §3) | **done 2026-09-08** |
| B3 | Add "reuse the kit" pointers to panel/section-editor `.prompt.md` SEMANTIC spans | in progress |
| B4 | Document `FieldRow` vs `PanelFieldLabel` + `Chrome*` naming | **done 2026-09-08** (in design-system doc) |
| B5 | Lint: ban `ui/accordion`/`collapsible` in `editor/**`; raw `<input type=date/range/color>` in C-D4 | **done** (accordion import-ban flipped `warn`→**`error`** in C-D2 once the last two importers migrated; raw-`<input>` lint landed in C-D4) |
| B6 | Barrel decision: **no runtime barrel** (catalog doc instead) | decided |
| B7 | Refresh this backlog | **done 2026-09-08** |
| X1 | Delete dead `src/components/ui/collapsible.tsx` | **done 2026-09-08** |
| X2 | Delete dead `LanguageSelectorInline.tsx` + test | **done 2026-09-08** |

### Part C — visible standardization (one PR each, before/after screenshots)

| ID | Change | Spec |
|---|---|---|
| C-D1 | Public renderer unification: shared `useCTAHandlers` + `buildSectionBlocks` (safe subset); `PageChrome` shell deferred | **done 2026-09-09 (safe subset)** — PR #359 extended `useCTAHandlers` with the internal-path preview-nav branch + adopted it in PublicLanding (deleted inline `runCta`); PR #360 extracted `build-section-blocks.tsx` (span-unit card-grid packer), adopted in PublicLanding + SectionPagePreview. Presentation-preserving (`ssg-prerender` + `theme-vars` snapshots unchanged → byte-identical DOM). `SectionPage` kept on its own null-safe / count-based path. **`PageChrome` shell deferred** (high risk / modest reward: the 3 renderers still diverge across provider stacks, `<main>` gating, CTA placement, SEO hooks, data lifecycle). |
| C-D2 | Disclosure: Hero/EnhancedGallery editors off `ui/accordion` | **done 2026-09-09** — new shared **`PanelDivision`** (multi-open, flat, chrome-token; the sanctioned in-body exception, EPS §2.1) replaced `ui/accordion` in both editors; accordion lint flipped to `error`. Multi-open preserved (user-chosen Option B). SectionsPanel group-collapse deliberately **left as-is** (its flat cross-group DnD rules out a PanelGroup/division swap). |
| C-D3 | Repeatable lists → `ChromeItemList` | **done 2026-09-09** — PR #352 added mouse-drag to `ChromeItemList` itself (all consumers gained it); PR #353 migrated `TestimonialsEditor` (Card list → `ChromeItemList`). FormEditor field list + both gallery image lists deliberately **kept** (form row already embeds a nested `ChromeItemList` → §9.1 nested-box; gallery rows carry a 56px thumbnail + dual add that don't fit the shape). |
| C-D4 | Field controls: Countdown date → `DateBox`; raw-`<input>` lint at `error` | **done** (PR #343) — Countdown date → `DateBox`; raw `<input type=date\|range\|color>` lint at `error` (editor/** except shared/). EnhancedGallery "Image fit" kept as `Select` per user; Countdown 6-option radios deferred (grid redesign). |
| C-D5 | `ImageUpload`+`VideoUpload` → one `MediaUpload` | **done** (PR #345) — folded into one `MediaUpload(kind)` with the two kept as thin wrappers (0 call-site/test churn, invisible). |

**Latent bug found:** `SectionPagePreview.tsx` renders `<CookieConsent>` but omits `<CookieBanner>`
(present in PublicLanding + SectionPage) — preview/published drift. **Being resolved separately,
outside this standardization effort — do not fix here.**

**Refuted / skip:** `GRID_PRESETS` (breakpoint ladders genuinely differ), `StarRating` (single
consumer), routing empty-states through `EmptyState` (adds an icon/padding).

### Landed so far (branch `rodriwp/standardize-ui-components`, 2026-09-08)

| Wave | Commit | Items |
|---|---|---|
| 1 | `f214fb0` | Part B: B1 catalog, B2 spec docs, B3 (bounded), B4, B5 (accordion import-ban at `warn`), B6, B7, X1, X2 |
| 2a | `808c993` | U1, U5, U6 |
| 2b | `dc1e5c8` | U2, U3, U4 (Part-A slice) |
| 2c | `9319fa9` | C1, P1 |
| 2d | `11df084` `ed67cdf` `7b1342a` | U7 pluralize, C2 IconPicker, C3 GalleryUploadTile |
| 3 | `7a6e8a4` | P2 SectionBlock |

**Part A is COMPLETE** (all 12 items U1–U7, C1–C3, P1–P2 landed). Final verification: tsc clean,
eslint 0 errors, vitest 3718 passed, `npm run build` + `npm run size` green (JS 569/750 kB, CSS
25/50 kB gzip), export-import-resolution guard green, graph stamped. Nothing pushed; no PRs opened.

**Remaining:** Part C (visible-change items, one PR each with before/after screenshots) — C-D1…C-D5
above. (The `SectionPagePreview` CookieBanner drift is being handled separately, outside this effort.)
