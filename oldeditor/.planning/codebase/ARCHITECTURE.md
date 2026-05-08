# Architecture

**Analysis Date:** 2026-02-25

## Pattern Overview

**Overall:** Full-stack SPA (Single Page Application) with an embedded Express API server

**Key Characteristics:**
- React SPA served by an Express server that also exposes API routes
- Dev and prod use the same server entry point (`server/index.ts`); dev attaches Vite as middleware for HMR, prod serves `dist/` statically
- All editor functionality (auth, page CRUD, GitHub publish) is client-driven; Express is API-only for protected operations
- A shared `public/` code boundary (`src/lib/public/`, `src/hooks/public/`, `src/components/public/`) is scanned and bundled verbatim into exported static websites
- Page state is managed entirely in React local state with history (undo/redo) and local-storage auto-backup; Supabase is the remote persistence layer

## Layers

**Presentation — Pages:**
- Purpose: Top-level route components, orchestrate providers and major UI shells
- Location: `src/pages/`
- Contains: `Index.tsx` (marketing landing), `SignIn.tsx`, `AuthCallback.tsx`, `Edit.tsx` (main editor), `Blog.tsx`, `BlogPost.tsx`, `PagePreview.tsx`, `SectionPage.tsx`, `NotFound.tsx`
- Depends on: Editor components, public components, auth hooks, Supabase client
- Used by: React Router (`src/main.tsx` / `index.html` SPA entry)

**Editor UI Layer:**
- Purpose: The visual website builder – sidebar panels, section cards, live preview, upload tools
- Location: `src/components/editor/`
- Contains: `EditorLayout.tsx` (shell + toolbar), `EditorSidebar.tsx` (tabbed panels), `LivePreview.tsx` (embeds `PublicLanding` in preview mode), panel editors (`panels/`), section-type editors (`section-editors/`), sortable section cards (`section-card/`)
- Depends on: Public components (for live preview rendering), editor hooks, contexts, `src/types/page.ts`
- Used by: `src/pages/Edit.tsx`

**Editor Hooks:**
- Purpose: Encapsulate all stateful editor logic away from UI components
- Location: `src/hooks/editor/`
- Contains:
  - `usePageCRUD.ts` — Supabase load/save, page creation for new users
  - `useUndoRedo.ts` — 30-step history stack with keyboard shortcuts (Ctrl+Z/Y)
  - `useAutoBackup.ts` — Debounced localStorage backup of sections (2s delay)
  - `useGitHubPublish.tsx` — Saves to Supabase then calls `src/lib/githubExporter.ts`
- Depends on: `src/lib/supabase/externalClient.ts`, `src/lib/pageFields.ts`, `src/lib/githubExporter.ts`
- Used by: `src/components/editor/EditorLayout.tsx`

**Public Rendering Layer:**
- Purpose: Renders the actual user-facing landing page — reused in editor preview AND in exported static sites
- Location: `src/components/public/`, `src/lib/public/`, `src/hooks/public/`
- Contains: `PublicLanding` (orchestrator), `HeroSection`, `NavigationHeader`, `FooterSection`, section components (`sections/`), `sectionRenderer.tsx` (switch-based dispatcher)
- Depends on: `src/types/page.ts`, `src/lib/public/colorUtils.ts`, `src/lib/public/brandingDefaults.ts`
- Used by: `LivePreview.tsx` (editor preview), `src/pages/PagePreview.tsx` (direct public view), and exported static webapp

**Contexts:**
- Purpose: Cross-cutting state shared via React Context
- Location: `src/contexts/`
- Contains:
  - `AdminContext.tsx` — Queries `user_roles` table to determine admin status, exposes `useAdmin()`
  - `EditorLanguageContext.tsx` — Tracks current editing language, provides translation read/write helpers, exposes `useEditorLanguage()`
- Depends on: `src/lib/supabase/externalClient.ts`
- Used by: Editor layout and all sidebar panels

**Server API Layer:**
- Purpose: Protected REST API for webapp generation, GitHub push, form submissions
- Location: `server/index.ts`, `server/lib/`
- Contains: Express routes, `requireAuth` middleware (Supabase JWT validation), `webapp-generator.ts`, `github-push.ts`, `github-auth.ts`, `export-cache.ts`
- Depends on: `@supabase/supabase-js` (JWT validation), `jose` (GitHub App JWT signing), `resend` (email)
- Used by: Client-side `src/lib/githubExporter.ts` and `src/lib/websiteExporter.ts` via fetch

**Library / Utilities:**
- Purpose: Pure functions and shared logic
- Location: `src/lib/`
- Contains: `sectionTypes.ts` (section type registry), `pageFields.ts` (allowlist for DB updates), `slugUtils.ts`, `errorUtils.ts`, `githubExporter.ts`, `websiteExporter.ts`, `sectionJsonExporter.ts`, `sectionJsonParser.ts`, CSV utilities
- Public subset in `src/lib/public/`: `colorUtils.ts`, `brandingDefaults.ts`, `sectionRenderer.tsx`, `sectionTypeKeys.ts`, `languages.ts`, `urlUtils.ts`, `markdownParser.ts`, `simpleMarkdown.ts`, `iconUtils.ts`

## Data Flow

**Editor Edit → Save:**
1. User edits page in `EditorSidebar` panels; panels call `setPage(updatedPage)` passed from `EditorLayout`
2. `useUndoRedo.setPage` records change to 30-step history stack, triggers re-render
3. `useAutoBackup` detects `sections` change, debounces 2s, persists to localStorage
4. User clicks Save; `usePageCRUD.savePage` builds an allowlisted payload via `buildPageUpdatePayload` and calls `supabase.from("pages").update(payload)`
5. On success, `setPageFromServer(data)` resets undo history baseline to server state

**Publish to GitHub:**
1. User clicks "Publish Changes" in `EditorLayout`
2. `useGitHubPublish.publishChanges` saves page to Supabase (marks `status: "published"`)
3. `exportToGitHub` in `src/lib/githubExporter.ts` fetches full page and blog data from Supabase
4. POST to `/api/generate-webapp` with page data → server calls `webapp-generator.ts` which scans `src/components/public/`, `src/lib/public/`, `src/hooks/public/` and builds a complete Vite project
5. Server stores generated files in `export-cache.ts` (in-memory UUID map, 15-min TTL); returns `exportId`
6. POST to `/api/github-push` with `exportId` → server retrieves cached files, calls `github-push.ts` which gets installation token via `github-auth.ts` and pushes to the GitHub repo
7. Cache entry deleted after successful push

**Public Page View (exported static site):**
1. Visitor loads generated static site (hosted via GitHub Pages / similar)
2. Vite-compiled SPA boots from generated `src/site-config.ts` (page data baked in at export time)
3. `PublicLanding` reads page data, computes effective colors via `useEffectiveColors`, applies CSS variables via `usePublicStyles`
4. `renderSectionContent` in `src/lib/public/sectionRenderer.tsx` dispatches to per-type components
5. Form submissions POST to `/api/submit-form` on the export's mini Express server; Resend sends email to configured address

**State Management:**
- Editor page state: React `useState` in `EditorLayout`, wrapped by `useUndoRedo` history
- Auth state: Supabase `onAuthStateChange` listener in `src/pages/Edit.tsx`, user passed down as prop
- Admin role: `AdminContext` (React Context, one-time Supabase query per mount)
- Editor language: `EditorLanguageContext` (React Context)
- Section backup: localStorage via `src/lib/autoBackupStorage.ts`

## Key Abstractions

**Page:**
- Purpose: The central data entity — complete website configuration
- Examples: `src/types/page.ts`
- Pattern: Single `Page` interface with ~100 optional fields covering branding, colors, SEO, sections, social links, translations. Sections are stored as a `Section[]` JSONB column in Supabase. `SectionContent` is polymorphic — all possible content fields in one interface, each section type uses a subset.

**Section:**
- Purpose: Building block of a page; maps to a renderable content block
- Examples: `src/types/page.ts` (`Section` interface), `src/lib/sectionTypes.ts` (registry)
- Pattern: `id` (timestamp number), `type` (string key), `layout`, `content: SectionContent`, navigation options. `SECTION_TYPES` registry in `sectionTypes.ts` maps type keys to display metadata (label, icon, description). `sectionTypeKeys.ts` in `lib/public/` provides constants used in the renderer.

**Section Renderer:**
- Purpose: Dispatches a section to its display component by type
- Examples: `src/lib/public/sectionRenderer.tsx`
- Pattern: `renderSectionContent()` function uses a `switch(section.type)` over `SECTION_TYPES` constants and returns the matching JSX component. This file is included in exported static sites.

**Export Cache:**
- Purpose: Avoids large HTTP round-trips between generate and push steps
- Examples: `server/lib/export-cache.ts`
- Pattern: In-memory `Map<UUID, CachedExport>` with 15-minute TTL auto-cleanup. Server generates files → stores → returns UUID → client sends UUID for push → server retrieves files → pushes → deletes.

**Public/Export Boundary:**
- Purpose: Code that must be included in exported static websites
- Locations: `src/components/public/`, `src/lib/public/`, `src/hooks/public/`
- Pattern: `server/lib/file-collector.ts` scans these directories and copies them into the export bundle. Files in these dirs must be self-contained and export-safe. `src/hooks/export-swaps/` contains swap files (e.g., `useFormSubmitStatic.ts`) injected at export time to replace live API hooks.

## Entry Points

**Development Server:**
- Location: `server/index.ts`
- Triggers: `npm run dev` → `tsx server/index.ts`
- Responsibilities: Starts Express, attaches Vite middleware (HMR), registers all API routes

**Production Server:**
- Location: `server/index.ts` (compiled to `server-dist/`)
- Triggers: `npm run start` → `node server-dist/index.js`
- Responsibilities: Serves `dist/` static files, SPA fallback, API routes

**SPA Entry:**
- Location: `index.html` → `src/main.tsx`
- Triggers: Browser load
- Responsibilities: Mounts React app with React Router, wraps with `QueryClientProvider`

**React Router Routes:**
- Location: `src/main.tsx` (route definitions)
- Routes: `/` (Index), `/sign-in` (SignIn), `/auth/callback` (AuthCallback), `/edit` (Edit — protected), `/preview/:slug?` (PagePreview), `/section/:slug` (SectionPage), `/blog` (Blog), `/blog/:slug` (BlogPost)

## Error Handling

**Strategy:** Boundaries at UI layer; try/catch with `toast.error()` for async operations

**Patterns:**
- `ErrorBoundary` component (`src/components/ui/error-boundary.tsx`) wraps `LivePreview` in editor to prevent preview crashes from affecting the sidebar
- All Supabase operations in editor hooks use try/catch → `toast.error(getErrorMessage(error))`
- Express routes use try/catch → `res.status(500).json({ success: false, error: message })`
- Express 5 provides built-in async error propagation (no `next(err)` required)
- `getErrorMessage()` helper in `src/lib/errorUtils.ts` safely extracts string from unknown error type

## Cross-Cutting Concerns

**Logging:** `console.log/warn/error` with `[namespace]` prefixes (e.g., `[auth]`, `[api]`, `[SAVE]`); dev-only integrity checks via `import.meta.env.DEV` guards

**Validation:** Field allowlist approach — `buildPageUpdatePayload()` in `src/lib/pageFields.ts` constructs Supabase update payloads from an explicit `EDITOR_OWNED_FIELDS` array; prevents accidental writes of unknown keys

**Authentication:** Two layers: (1) Client-side Supabase session check in `src/pages/Edit.tsx` with redirect to `/sign-in`; (2) Server-side `requireAuth` middleware validates Bearer JWT on all protected `/api` routes via `supabase.auth.getUser(token)`

**Internationalization:** `EditorLanguageContext` manages editor language selection; `usePublicLanguage` hook on public side reads `page.translations` by locale and falls back to default language content

---

*Architecture analysis: 2026-02-25*
