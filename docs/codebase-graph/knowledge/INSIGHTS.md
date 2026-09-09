# website-creator-v2 — Architectural Insights
> Part of the codebase knowledge layer (see HANDOFF.md for graph queries). Agent-authored from code
> reading on the date of the underlying commit; regenerate insights when architecture shifts, not
> per-commit.

## 1. Architectural Overview

**Shape.** One repo, three runtimes: a React/TypeScript SPA (editor + public page renderers, Vite),
an Express web API (`server/web/index.ts`), and a pg-boss job worker (`server/worker/index.ts`).
Supabase (Postgres + auth + RLS + RPCs) is the system of record; Cloudflare R2 holds media and
export artifacts; a GitHub App pushes published sites to repos. Graph stats (live counts always in
`docs/codebase-graph/knowledge/graph.index.json` → `stats`; approximate here because they drift):
~640 files, ~1,800 import edges, ~1,650 call edges, 15 endpoint nodes (HTTP routes + pg-boss queues).

**Client entry & routing.** `src/main.tsx` mounts `src/App.tsx`: react-router v7 (`react-router`,
not `react-router-dom`), a TanStack `QueryClientProvider`, and sonner `Toaster`
(`src/App.tsx:19-21`). Routes: `/` marketing landing (`src/pages/Index.tsx`), `/sign-in` +
`/auth/callback` (Supabase auth), `/edit` and `/edit/:pageId` (editor), dev-only `/dev/editor`,
`/blog`, `/blog/:slug`, `/p/:slug` (full-page preview → `PublicLanding`), catch-all `/:slug`
(sub-pages → `SectionPage`), `*` NotFound (`src/App.tsx:23-35`). Styling is Tailwind v4
(`@tailwindcss/vite`; no tailwind.config — `docs/publish-export-pipeline.md:97`).

**State management.** Three zustand stores (`src/store/`):
- `editor-store.ts` — a **vanilla** `createStore` wrapped in `immer` + `zundo` `temporal` (undo/redo,
  `MAX_HISTORY` cap, history `partialize`d to just `page`, custom JSON-deep equality at
  `editor-store.ts:261-283`). It is instantiated **per editor mount** and passed down as a prop
  (`storeApiRef` in `src/pages/Edit.tsx:29-32`), not a global hook — components subscribe via
  `storeApi.subscribe` (`src/components/editor/EditorLayout.tsx:106-113`).
- `ui-store.ts` — global, `persist`ed (only `sidebarWidth`) with a safe-storage fallback for test envs
  (`ui-store.ts:5-22`).
- `auth-store.ts` — global session/user/admin flags.
Cross-cutting shared state detected by the knowledge graph (`shared_globals`): 3 zustand stores, 5
React contexts, `supabase:client`, `env:server`, `r2:bucket`; 80 `shares_data_with` edges.

**Editor data flow (load → edit → save).** `Edit.tsx` auth-gates via Supabase session, then
`usePageCrud.loadPage/loadPageById` (`src/hooks/editor/use-page-crud.ts`) → `fetchPage`
(`src/lib/supabase/queries.ts:172`) calls the `get_full_page` RPC (SECURITY DEFINER,
owner/collaborator-gated) → `rpcResponseToAppPage` → strict `pageSchema.safeParse`, falling back to
**lenient per-section recovery** via `parseSection` (`queries.ts:190-223`). Edits go through store
actions that mutate the immer draft and flip `saveStatus: "dirty"`; saving is **explicit** (toolbar
/ Cmd+S via `useKeyboardShortcuts` `onSave`) → `savePage` → `appPageToDbWrites` → the
`save_full_page` RPC (`queries.ts:226-243`). Safety nets: localStorage auto-backups (`useAutoBackup`
+ `src/lib/backup.ts`) with a recovery dialog, and `useBeforeUnload`. `SAVE_DEBOUNCE_MS` exists in
`src/constants/limits.ts:9` but no autosave call site was found — saves are manual.

**Adapter single-source-of-truth.** `server/shared/page-adapter.ts` is the ONE implementation of
DB-row → app-`Page` transformation, shared by the worker (direct import) and the editor (`@shared`
Vite alias + thin typed wrappers in `src/lib/supabase/adapters.ts`); it is intentionally loosely
typed so the worker's `server/`-rooted tsc build can consume it (`page-adapter.ts:1-21`). The
assembly SQL also lives once (`_build_full_page`, shared by `get_full_page` and the
service-role-only `get_full_page_service`) — `docs/publish-export-pipeline.md:89-91`.

**Publish/export pipeline.** Publish button (`EditorLayout` → `useExport`) → `POST /api/v1/exports`
(`server/web/routes/exports.ts:25`) inserts an `export_jobs` row and enqueues `generate-export` in
pg-boss. **Postgres is the only channel between web and worker.** The worker
(`server/worker/index.ts`) registers three queues — `generate-export`, `push-to-github`,
`transcode-video` (`index.ts:74-76`, idempotent `createQueue` because pg-boss v10 silently no-ops on
uncreated queues). `generate-export` (`server/worker/jobs/generate-export.ts`) fetches the full page
via `get_full_page_service` with the service-role client, runs `generateWebapp`
(`server/worker/services/webapp-generator.ts` + `file-collector.ts` + `media-embedder.ts` +
`templates/scaffold.ts`) to emit a ~130-file standalone Vite/React app, uploads to R2, and chains
`push-to-github` (`github-push.ts` + `server/shared/github-auth.ts`, GitHub App tokens). Status
lifecycle: `queued → generating → generated → pushing → done | failed`; the browser polls `GET
/exports/:id`. Published sites are **fully static — visitors never read the live DB**
(`docs/publish-export-pipeline.md:151-155`). The export only collects fixed trees
(`src/components/{public,ui,shared}`, `src/lib/public` + allowlists, `src/hooks/public`,
`src/constants`, `src/types`) and rewrites `@shared/` → `@/shared/`; a guard test
(`server/worker/services/__tests__/export-import-resolution.test.ts`) asserts every collected import
resolves.

**Public rendering paths (three renderers).** (1) `src/components/public/PublicLanding.tsx` — full
landing page (hero, sections, footer, CTAs), used by `/p/:slug` and by exported sites; (2)
`src/pages/SectionPage.tsx` — sub-pages at `/:slug`, resolving the owning page via
`sections.design->>page_slug` then hydrating through `get_full_page` (`SectionPage.tsx:85-99`); (3)
`src/components/public/SectionPagePreview.tsx` — the editor's live preview, rendered inside a real
iframe (`LivePreview.tsx` → `PreviewIframe`) so page CSS can't leak into editor chrome. All three
spread the same CSS-variable block from `buildThemeVars` (`src/lib/public/theme-vars.ts:21-56` —
explicitly the single source after the three renderers drifted). Sections render through
`SectionRenderer` (`src/components/public/sections/SectionRenderer.tsx`): a 24-type switch where
every section component is `React.lazy`-loaded, with `UnknownSectionFallback` for unrecognized
types; `SectionWrapper` applies backgrounds/dividers and `CardGridRow` groups consecutive card-grid
sections.

**Two token layers (editor chrome vs customer site theme).** The builder's own UI and the customer's
site are styled from **separate** CSS-variable layers so neither disturbs the other. Layer A — the
editor chrome — uses `--chrome-*` tokens defined in `src/chrome.css`, scoped to `[data-editor]`
(the editor shell root) and imported only by `src/main.tsx`, so they are **never** collected into an
export. Layer B — the customer theme — is `--primary/--secondary/--accent/--shadow-card` in
`index.css` (+ runtime `buildThemeVars`), which ships verbatim to published sites. `editor/**` and
`ui/**` must use `*-chrome-*`; `public/**` must use site tokens — a `no-restricted-syntax` lint rule
(`eslint.config.js`) enforces both directions at CI. Shared `ui/*` primitives resolve correctly in
both worlds because the chrome `@theme` aliases in `index.css` fall back to the site token
(`var(--chrome-accent, var(--primary))`). `chrome-export-safety.test.ts` locks the invariant that no
`--chrome-*` value ever reaches an export. **Full rules + how to extend safely:
`docs/editor-chrome-design-system.md`.**

**Server web vs worker split.** Web (`server/web/index.ts`): helmet CSP (frameSrc allowlist kept in
sync with `ALLOWED_IFRAME_HOSTS` in `src/lib/sanitize.ts` — `index.ts:38-46`; connectSrc allows
direct browser→R2 PUTs), CORS, `requestId`, per-scope rate limiters, zod `validate` middleware,
`requireAuth`/`requireAdmin` (`server/web/middleware/`); routes mounted under `/api/v1`
(`index.ts:67-71`); dev mode mounts Vite middleware, prod serves `dist/` + SPA fallback. Worker: no
business HTTP surface — a tiny liveness server answers `/api/v1/health` for Railway
(`worker/index.ts:17-34`); env-validation failure drops it into **stub mode** instead of crashing
(`worker/index.ts:41-47`). Deployed as two Railway services from one repo (`railway.toml` /
`railway.worker.toml`).

**Media pipeline.** Browser asks `POST /upload-url` (`server/web/routes/media.ts:82`) for a
presigned R2 PUT (`server/shared/r2-media.ts`) and uploads directly; `src/lib/media-upload.ts` falls
back to Supabase Storage when R2 is unconfigured. Uploaded videos are queued via `POST
/transcode-video` → the worker's `transcode-video.ts` runs ffmpeg (H.264 + faststart) and replaces
the original; this handler **re-throws** so pg-boss retries apply (`worker/index.ts:117-123`).
Admin-only `cleanup-page-media` and `migrate-media-to-r2` routes complete the surface. Exports embed
media via `media-embedder.ts` (extract → download → rewrite URLs).

**Section model & i18n.** Sections are a zod discriminated union of 24 types over shared base fields
(layout, backgrounds, nav mode, dividers, card span…) in `src/schemas/section.ts:100-125`, with
`unknownSectionSchema` as a tolerant fallback; per-type content schemas live in
`src/schemas/section-content.ts`. Each type pairs a public renderer with an editor (matrix in
`docs/codebase-graph/CODEMAP.md`), registered in
`src/components/editor/section-editors/SectionEditorRegistry.tsx`. Translations: `page.translations`
edited through `EditorLanguageContext` (`src/contexts/EditorLanguageContext.tsx` — per-field page +
per-section translated values, `copyFromDefault` seeding) and rendered via `usePublicLanguage` +
`PublicLanguageProvider`; hardcoded UI chrome strings translate through
`src/lib/public/ui-strings.ts` `t()`.

## 2. Upsides

- **Single-source page adapter (editor ⇄ worker).** `server/shared/page-adapter.ts` + the shared
  `_build_full_page` SQL eliminate the class of bug where the export renders an empty body because it
  assembled the page differently from the editor — an incident that actually happened
  (`docs/publish-export-pipeline.md:86-91`).
- **Single-source theme variables.** `buildThemeVars` (`src/lib/public/theme-vars.ts:5-20`)
  centralizes the `--*` CSS-var block for all three renderers, with the Tailwind-v4 "values must be
  complete colors" constraint documented at the definition site.
- **Graceful schema degradation.** Strict `pageSchema` parse → lenient section-by-section recovery →
  `unknownSectionSchema` → `UnknownSectionFallback` in the renderer
  (`src/lib/supabase/queries.ts:190-223`, `src/schemas/section.ts:127-139`,
  `SectionRenderer.tsx:45-51`): old or corrupted rows degrade one section at a time instead of
  blanking the page.
- **Sanitization + CSP defense-in-depth.** `SafeHtml` (20 importers per `graph.json`) with
  `sanitizeStrict/sanitizePermissive/sanitizeEmbed` variants (`src/lib/sanitize.ts`), shadow-DOM
  isolation for embeds, and a prod CSP whose `frameSrc` mirrors the sanitizer's iframe allowlist
  (`server/web/index.ts:38-46`).
- **Editor store architecture.** Per-mount vanilla zustand store with immer + zundo temporal
  (`src/store/editor-store.ts:64-286`) gives a clean `saveStatus` lifecycle and trivially injectable
  stores in tests (store-as-prop, `EditorLayout.tsx:61-70`). Undo/redo history is isolated per
  **mount**, not per page — page switching keeps the same store mounted, so `usePageCrud` clears the
  temporal stack (`store.temporal.getState().clear()`) after every page load to reset the undo
  baseline (`src/hooks/editor/use-page-crud.ts`).
- **Export drift guards.** `export-import-resolution.test.ts` runs the real generator and fails CI if
  a collected file imports an uncollected module or a `@shared/` specifier survives
  (`docs/publish-export-pipeline.md:126`); `npm run graph:check` similarly fails CI when the committed
  graph is stale (project `CLAUDE.md`).
- **Centralized layout rules.** `src/lib/section-layout-matrix.ts` is the one place defining which
  layouts each section type allows, card-grid columns and card spans — consulted by the store
  (`editor-store.ts:167-170`), editors, and renderers alike.
- **Public-page code splitting at the section level.** All ~23 section components are `React.lazy`
  behind one Suspense boundary (`SectionRenderer.tsx:7-29`), so a published page only downloads the
  section types it uses.
- **Operationally defensive worker.** Stub mode on invalid env, liveness health server, graceful
  pg-boss shutdown, idempotent queue creation, and lazy job-handler imports so env validation can't
  crash the fallback path (`server/worker/index.ts:2-7,17-47,131-138`).
- **Test discipline.** Test files sit beside nearly every module (see `docs/codebase-graph/CODEMAP.md`
  🧪 markers, e.g. 951-LOC `RichTextEditor.test.tsx`, 1,243-LOC `github-push.test.ts`); the coverage
  floor is enforced at 79 (`docs/improvement-plan.md:230`).
- **Self-describing repo.** The graphify pipeline (`scripts/graphify.ts` + `scripts/graphlib/`)
  commits a deterministic structural graph, a sharded semantic knowledge graph, per-file prompt
  briefings, and a staleness ratchet — this document's own substrate.

## 3. Downsides & Risks

**Security (open, with PRs pending — see `docs/improvement-plan.md` §0/§1):**
- **IDOR on `POST /api/v1/exports`** — any authenticated user can export any page; the route inserts
  the job via the service-role client with no ownership check (`server/web/routes/exports.ts:25-79`;
  tracked as **S1**, PR #148).
- **IDOR on `POST /api/v1/delete-media`** — arbitrary R2 `keys` are deleted with no ownership
  validation; keys encode `pages/{pageId}/…` so any user can delete any page's media
  (`server/web/routes/media.ts:111-131`; **S2**, PR #150; audit `upload-url` key prefixes too,
  **S4**).
- **Stored XSS** in the exported site's form-notification email template
  (`server/worker/templates/scaffold.ts`; **S5**, PR #151); **SSRF** unguarded in
  `server/worker/services/media-embedder.ts` URL fetches (**S7**, PR #161); hardcoded admin bootstrap
  emails in a migration (**S3**); `password_hash` column not locked down (**S6**).

**Export-pipeline reliability (chained; improvement-plan §2):** the web route silently skips the
pg-boss enqueue when `DATABASE_URL` is unset yet still returns 202, orphaning the job at `queued`
(`exports.ts:59-73`; **B1**); a fresh PgBoss instance is created/started/stopped **per request**
(**B2**); `generate-export` and `push-to-github` handlers catch-and-log instead of re-throwing, so
pg-boss's `retryLimit: 3` never fires for them — only `transcode-video` re-throws
(`server/worker/index.ts:86-90,100-105` vs `117-123`; **B6**); plus no atomic claim (**B5**), lossy
`updateJobStatus` (**B7**), no stuck-job reconciler (**B8**), partial R2 upload failures still
"succeed" (**B9**), and the editor polls forever (**B10**, `use-export.ts`).

**The import cycle the validator reports:** `src/components/public/navigation/MobileMenu.tsx` ↔
`NavigationHeader.tsx` — verified in `graph.json` (each lists the other in `imports`/`importedBy`);
MobileMenu pulls the `NavItem` type from NavigationHeader while NavigationHeader renders MobileMenu.
Type-only, but it is the codebase's only cycle (tracked as **C5**; fix = move `NavItem` to
`src/types/` or `navigation/types.ts`).

**Hub coupling / fan-in.** `src/types/index.ts` is imported by **143 files** (graph.json
`importedBy`) — a merge-conflict magnet where any change invalidates half the build (**C6**). Next
hubs: `ui/button.tsx` (50), `ui/label.tsx` (47), `store/index.ts` (36), `lib/utils.ts` (27),
`lib/colors.ts` (26).

**God files (>800 LOC, non-test):** `server/worker/templates/scaffold.ts` (~1,820 — the entire
exported-site scaffold as untyped string constants, plus 30+ `(pageData as any)` casts, **C2**) and
`src/components/editor/panels/SectionsPanel.tsx` (~1,390). A dense 400–620 tier follows:
`github-push.ts` 621, `AdvancedPanel.tsx` 512, `RichTextEditor.tsx` 500, `file-collector.ts` 501,
`PublicLanding.tsx` 493, `FormSection.tsx` 479, `CTAPanel.tsx` 471, `SectionPage.tsx` 469,
`queries.ts` 464 (all tracked as **C1**).

**Triplicated renderer logic.** `PublicLanding.tsx`, `SectionPage.tsx`, and `SectionPagePreview.tsx`
each rebuild theme vars, alignment classes (verbatim `getAlignmentClasses` copies at
`PublicLanding.tsx:44-50` and `SectionPage.tsx:36-42`), section iteration, and CardGridRow grouping
— ~500 LOC of drift surface (**D1**, with **D2/D3/D4/D5** duplications on top). `SectionRenderer`
also drills ~10 props into every section (`SectionRenderer.tsx:31-43`; **R5**) and uses `as unknown
as Promise` lazy-import casts (`SectionRenderer.tsx:12,29`; **C3**).

**Export coupling as a silent failure mode.** The file-collector's fixed-tree allowlists mean a
public component importing from anywhere else builds fine in the editor but breaks only the
*published* site (the `@shared/color-tokens` incident took down every publish —
`docs/publish-export-pipeline.md:109-123`). The guard test mitigates but the coupling remains
inherent. Related deploy risk: Railway builds without a lockfile, so unpinned deps float at build
time (`docs/publish-export-pipeline.md:65`).

**Performance debt (improvement-plan §3):** no `manualChunks` — editor deps (tiptap, dnd-kit) share
chunks with public pages (**P1**); whole-store zustand subscriptions re-render on unrelated changes
(e.g. `EditorLayout.tsx:73-74`; **P2**); `/p/:slug` fetches *all* pages' id/title then slug-matches
client-side (`src/pages/PagePreview.tsx:27-45`) and SectionPage does a two-step lookup (**P3**);
`buildThemeVars`'s ~25 `toCSS()` calls run un-memoized every render (**P4**); public images lack
dimensions/lazy-loading (**P5**).

**Other:** Sentry SDKs installed but never initialized server-side (**O1**, PR #163). Orphan dead
code: `src/components/public/ScrollIndicator.tsx` and `src/contexts/PreviewViewportContext.tsx` are
imported by nothing (**DC4**), plus dead exports (**DC5/DC6**). The knowledge layer is
near-fully reviewed (live tally in `graph.index.json` → `stats.review_status`); the
`ratchet.json` gate keeps it that way — re-verify + re-stamp files you change (the stale count
sits near its `max_stale` cap, so an unstamped edit reds CI). `FormSection.tsx` carries a
documented TODO that the server trusts client-supplied form config (**B3**).

## 4. Codebase Wikipedia

**Editor components (`src/components/editor/`).** The authenticated editing surface.
`EditorLayout.tsx` is the root: toolbar, resizable sidebar/preview panels, mobile sheet, fullscreen
preview, backup-recovery dialog, undo/redo wired to the zundo temporal store, and the publish flow
via `useExport`. `EditorSidebar.tsx` hosts the tabbed panels in `panels/` (`ContentPanel`,
`DesignPanel` + `ThemesEditor`/`ColorsEditor`/`TypographyEditor`/effects editors, `CTAPanel`,
`SEOPanel` + `seo/` score widgets, `AdvancedPanel`, `SectionsPanel` — the ~1,390-LOC section
list/reorder/import-export hub — `BlogPanel`, `LanguageEditor`). `section-editors/` has one editor
per section type, dispatched by `SectionEditorRegistry.tsx`; `shared/` holds reusable editor inputs
(`ColorField` — the mandated color control, `ImageUpload`/`VideoUpload`, `RichTextEditor` (tiptap),
`SectionBackgroundEditor`, `NavigationModeSelector`). `LivePreview.tsx` renders the public preview
inside `PreviewIframe` for style isolation.

**Public renderers (`src/components/public/`).** Everything a site visitor sees; must remain
export-safe (no store/Supabase imports — the export collector ships this tree verbatim).
`PublicLanding.tsx` orchestrates hero → sections → footer/CTAs; `SectionPagePreview.tsx` is its
editor-preview sibling; `sections/` holds the 23 section components plus `SectionRenderer.tsx` (lazy
type-switch); `hero/` decomposes the hero (`HeroSection.tsx` + 6 layout variants under `layouts/`);
`navigation/` has `NavigationHeader`/`MobileMenu`/`LanguageSwitcher`; `SectionWrapper.tsx` applies
per-section backgrounds/effects/dividers; `CardGridRow.tsx` + `CardSpanHandle.tsx` implement
multi-card rows; `blog/` renders blog cards/content; support pieces include `CookieConsent`,
`BottomCTA`/`FloatingCTA`, `FloatingLanguageSwitcher`, and three tiny contexts
(`PreviewDocumentContext`, `PreviewNavContext`, `PublicLanguageContext`) that let preview mode
intercept navigation and pass the active language without prop drilling.

**UI primitives (`src/components/ui/`) + shared (`src/components/shared/`).** `ui/` is the
shadcn-style primitive set (button, dialog, select, popover, tabs, resizable, …) — the highest
fan-in components after `types` (button: 50 importers); intentionally boring, wrapping
base-ui/radix-style behavior with Tailwind classes. `shared/` is the small export-safe common layer:
`SafeHtml.tsx` (DOMPurify wrapper + shadow-DOM embed isolation; the only sanctioned way to render
user HTML), `RichTextContent.tsx` + `rich-text-classes.ts` (canonical rich-text renderer and its
`.rich-text` marker class), `RichButtonLabel`, `LoadingScreen`.

**Stores (`src/store/`).** `editor-store.ts`: the page-editing state machine (page, blogPosts,
saveStatus) with section CRUD actions, built per-mount with immer + zundo undo history.
`ui-store.ts`: editor chrome state (active tab/section, fullscreen, sidebar width — only width
persisted). `auth-store.ts`: Supabase user/admin flags. `index.ts` re-exports all three (36
importers).

**Contexts + hooks (`src/contexts/`, `src/hooks/`).** `EditorLanguageContext.tsx` (19 importers) is
the translation-editing brain: tracks the active editing language and reads/writes
`page.translations` for page fields and per-section content, including `copyFromDefault` seeding.
`PreviewViewportContext.tsx` is currently orphaned (DC4). `hooks/editor/` covers the editor
lifecycle: `use-page-crud` (load/save against Supabase RPCs), `use-export` (publish + status
polling), `use-auto-backup`/`use-backup-recovery` (localStorage safety net),
`use-keyboard-shortcuts`, `use-before-unload`. `hooks/public/` powers rendering:
`use-effective-colors` (page colors → `EffectiveColors`), `use-style-settings`, `use-public-styles`,
`use-public-language`, `use-document-head` (SEO/meta), `use-schema-org` (JSON-LD),
`use-hash-scroll`, `use-scroll-reveal`, `use-cta-handlers`, `use-video-fallback`.

**Lib (`src/lib/`).** General utilities plus two important sub-trees. Root: `colors.ts` (HSL/hex
conversion, `sanitizeHex` — 26 importers), `sanitize.ts` (DOMPurify configs + iframe host
allowlist), `backup.ts`, `media-upload.ts` (presigned R2 PUT with Supabase Storage fallback,
type/size allowlists), `section-layout-matrix.ts` (layout rules), `section-transfer.ts` (section
JSON import/export with id remapping), `v1-import.ts`/`v1-page-import.ts` (legacy v1-editor
converters), `slug.ts`, `logger.ts`, `utils.ts` (`cn`). `lib/public/` is the export-shipped
rendering toolkit: `theme-vars.ts` (the single CSS-var builder), `cta-link.ts` (CTAs as real `<a
href>` anchors), `ui-strings.ts` (UI-chrome translation dictionary), `languages.ts`,
`simple-markdown.ts`, `rich-text.ts`, `icon-utils.ts`, `url-utils.ts`, `section-navigation.ts`,
`pricing-layout.ts`. `lib/supabase/` is the data-access layer: `client.ts` (singleton), `queries.ts`
(page/blog/collaborator/ownership CRUD via RPCs with zod validation + lenient recovery),
`adapters.ts` (typed wrappers over the shared `page-adapter`).

**Schemas + types (`src/schemas/`, `src/types/`).** `schemas/` is the zod contract: `section.ts`
(24-type discriminated union + `unknownSectionSchema` + `parseSection`), `section-content.ts`
(per-type content), `page.ts`, `blog.ts`, `translation.ts`, `common.ts` (shared item shapes).
`src/types/index.ts` re-derives the TS types (Section, Page, EffectiveColors, StyleSettings, …) and
is the repo's biggest hub (143 importers — C6). Enum-like constants live separately in
`src/constants/` (`SECTION_TYPE`, hero layouts, nav modes, limits, defaults).

**Pages (`src/pages/`).** Thin route shells. `Index.tsx` (marketing landing with a decorative
starfield), `SignIn.tsx`/`AuthCallback.tsx` (Supabase auth), `Edit.tsx` (auth gate + per-mount
editor store + page list → `EditorLayout`), `PagePreview.tsx` (`/p/:slug` → `PublicLanding`),
`SectionPage.tsx` (`/:slug` sub-pages; both a route and a reusable preview component via props),
`Blog.tsx`/`BlogPost.tsx` (public blog reading), `DevEditorPreview.tsx` (dev-only sandbox),
`NotFound.tsx`.

**server/web.** The Express API + static host (`index.ts`: helmet CSP, CORS, rate limiting, JSON
body limit, Vite-dev vs dist-prod serving). `routes/`: `exports.ts` (create/poll export jobs),
`forms.ts` (public form submissions, rate-limited + validated; HTML-escaping helpers in
`lib/html-utils.ts`), `media.ts` (presigned uploads, delete, transcode enqueue, admin
cleanup/migration), `github.ts` (repo-exists check), `health.ts`. `middleware/`: `auth.ts`
(`requireAuth`/`requireAdmin`), `authorize.ts` (`authorizeOwnership`), `validate.ts` (zod),
`rate-limit.ts` (global/form/export/upload tiers), `request-id.ts`, `error-handler.ts`.
`config/env.ts` validates web env at boot.

**server/worker + services.** The pg-boss consumer (`index.ts`: health server, stub mode, three
queues). `jobs/`: `generate-export.ts` (full-page fetch → site generation → R2 upload → chain push),
`push-to-github.ts`, `transcode-video.ts` (ffmpeg H.264 normalization). `services/`:
`webapp-generator.ts` (sanitize page data, extract child pages, orchestrate generation),
`file-collector.ts` (copy the export-safe source trees + import transforms), `media-embedder.ts`
(download/rewrite media), `github-push.ts` (blob/tree/commit/ref plumbing), `zip-generator.ts`,
`job-status.ts`. `templates/scaffold.ts` holds every generated config/entry file for exported sites
(package.json, railpack.json, vite config, server.js, …) as string constants — the file to edit to
change how *published* sites build.

**server/shared.** Code both server processes (and partially the editor) rely on: `page-adapter.ts`
(the canonical DB→app page transform), `color-tokens.ts` (the one color-token registry, deliberately
dependency-free so it ships to editor AND exports), `r2-media.ts` (R2 client, presigned URLs,
SSRF-guarded migration, CDN purge), `github-auth.ts` (GitHub App JWT → installation token), `env.ts`
(zod env schemas), `types.ts` (file/media shapes for the export pipeline).

**Scripts + tooling.** `scripts/graphify.ts` (run via `npm run graph:build`, CI-gated by
`graph:check`) drives `scripts/graphlib/`: `structural.ts` (TS-compiler-API import/export scan →
`graph.json` + `CODEMAP.md`), `scan.ts` (checker-resolved call/import edges, endpoint +
shared-global detection), `shared-state.ts` (registry of stores/contexts/clients that create
`shares_data_with` coupling), `knowledge-emit.ts` (sharded knowledge graph + per-file `.prompt.md`
briefings, preserving agent-authored META/SEMANTIC spans), `prompts.ts` (that prompt-file grammar),
`validate.ts` (schema checks + `findCycles`). Everything is deterministic (sorted, no timestamps) so
the graph diffs cleanly in PRs. `scripts/new-section.ts` scaffolds a new section type. `oldeditor/`
is excluded legacy — never read or indexed (project `CLAUDE.md`).
