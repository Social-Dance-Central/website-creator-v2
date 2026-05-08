# Codebase Structure

**Analysis Date:** 2026-02-25

## Directory Layout

```
website-creator/
├── src/                        # Frontend React application
│   ├── pages/                  # Route-level components
│   ├── components/
│   │   ├── editor/             # Editor UI (sidebar, preview, panels, section editors)
│   │   │   ├── panels/         # Settings editors (content, design, SEO, etc.)
│   │   │   │   ├── sections/   # Section CRUD + drag-drop (SectionsEditor)
│   │   │   │   └── seo/        # SEO settings panel
│   │   │   ├── section-card/   # Sortable section card component
│   │   │   └── section-editors/# Per-section-type rich editors (gallery, etc.)
│   │   ├── public/             # Public-facing components (exported to static sites)
│   │   │   ├── landing/        # PublicLanding orchestrator + sub-hooks
│   │   │   ├── hero/           # HeroSection + layouts + parts
│   │   │   ├── navigation/     # NavigationHeader
│   │   │   ├── sections/       # Per-section-type renderers (AboutSection, etc.)
│   │   │   │   └── form/       # Form section sub-components
│   │   │   ├── blog/           # Blog list and post components
│   │   │   └── seo/            # SEO head components
│   │   └── ui/                 # shadcn/ui primitives (button, card, dialog, etc.)
│   ├── contexts/               # React Context providers (AdminContext, EditorLanguageContext)
│   ├── hooks/
│   │   ├── editor/             # Editor-only hooks (usePageCRUD, useGitHubPublish, etc.)
│   │   ├── public/             # Public/export hooks (scanned for export bundle)
│   │   └── export-swaps/       # Hooks injected at export time to replace live API calls
│   ├── lib/
│   │   ├── public/             # Pure utils scanned for export bundle
│   │   ├── supabase/           # Supabase client (externalClient.ts)
│   │   └── csv/                # CSV import/export utilities
│   ├── integrations/
│   │   └── supabase/           # Auto-generated Supabase types
│   ├── types/                  # TypeScript interfaces (page.ts, blog.ts)
│   ├── test/                   # Vitest test utilities and setup
│   └── assets/                 # Static assets imported by components
├── server/                     # Express API server
│   ├── index.ts                # Server entry point + all API route handlers
│   ├── lib/                    # Server-side business logic
│   ├── templates/              # Export scaffold templates (scaffold.ts)
│   ├── config/                 # Server environment config (env.ts)
│   └── types.ts                # Server-side TypeScript types
├── public/                     # Static assets served as-is
│   ├── branding/               # SDC logos and symbols
│   ├── fonts/                  # Local variable fonts (Open Sans, Unbounded)
│   └── templates/              # Public template assets
├── supabase/
│   └── migrations/             # SQL migration files
├── scripts/                    # Build/utility scripts
├── docs/                       # Developer documentation
├── dist/                       # Vite build output (gitignored)
├── server-dist/                # Compiled server output (gitignored)
├── index.html                  # SPA entry HTML
├── vite.config.ts              # Vite config (alias @→src/, SWC, lovable-tagger)
├── tailwind.config.ts          # Tailwind config
├── tsconfig.app.json           # Client TypeScript config
├── tsconfig.node.json          # Node/server TypeScript config
├── server/tsconfig.json        # Server-specific TS config
└── vitest.config.ts            # Vitest test runner config
```

## Directory Purposes

**`src/pages/`:**
- Purpose: Route-level components, one per React Router route
- Contains: `Index.tsx` (marketing), `Edit.tsx` (editor shell + auth guard), `SignIn.tsx`, `AuthCallback.tsx`, `Blog.tsx`, `BlogPost.tsx`, `PagePreview.tsx`, `SectionPage.tsx`, `NotFound.tsx`
- Key files: `src/pages/Edit.tsx` — auth check, wraps `AdminProvider` + `EditorLayout`

**`src/components/editor/`:**
- Purpose: Full editor UI — layout shell, sidebar panels, live preview, upload components
- Contains: `EditorLayout.tsx`, `EditorSidebar.tsx`, `LivePreview.tsx`, `PageSelector.tsx`, `BackupIndicator.tsx`, `RichTextEditor.tsx`, `ImageUpload.tsx`, `MultiImageUpload.tsx`, `VideoUpload.tsx`, `FileUpload.tsx`, `GitHubConfigPanel.tsx`
- Key files: `EditorLayout.tsx` — top-level editor orchestrator with toolbar, undo/redo, save/publish buttons

**`src/components/editor/panels/`:**
- Purpose: Settings panel tabs shown in the sidebar
- Contains: `ContentEditor.tsx` (hero/CTA), `DesignPanel.tsx`, `DesignEditor.tsx`, `TypographyEditor.tsx`, `AnimationEditor.tsx`, `SettingsEditor.tsx`, `AdvancedSettingsEditor.tsx`, `BlogEditor.tsx`, `FooterLinksEditor.tsx`, `SocialLinksEditor.tsx`, `LanguageEditor.tsx`, `ThemesEditor.tsx`, `CTAEditor.tsx`
- Key files: `panels/sections/index.tsx` — SectionsEditor (main section list with dnd-kit drag-drop)

**`src/components/editor/panels/sections/`:**
- Purpose: Section list management — CRUD, drag-drop, toolbar actions
- Contains: `index.tsx` (SectionsEditor), `SectionToolbar.tsx`, `SectionEditorRenderer.tsx`, `useSectionCRUD.ts`, `useSectionDragDrop.ts`, `types.ts`

**`src/components/public/`:**
- Purpose: Public-facing rendering components; exported verbatim into static sites
- Contains: `NavigationHeader.tsx`, `HeroSection.tsx`, `FooterSection.tsx`, `BottomCTA.tsx`, `FloatingCTA.tsx`, `LanguageSwitcher.tsx`, `FloatingLanguageSwitcher.tsx`, `CookieConsent.tsx`, `ScrollIndicator.tsx`, `SectionDivider.tsx`, `renderSectionsWithLayout.tsx`, `SectionPagePreview.tsx`
- Key files: `src/components/public/landing/index.tsx` — `PublicLanding` component (top-level page renderer)

**`src/components/public/sections/`:**
- Purpose: One component per section type, renders `Section.content` as HTML
- Contains: `AboutSection.tsx`, `GallerySection.tsx`, `HighlightsSection.tsx`, `FormSection.tsx`, `PricingSection.tsx`, `TestimonialsSection.tsx`, `VideoSection.tsx`, `BlogSection.tsx`, `CountdownSection.tsx`, `TicketTailorSection.tsx`, `SectionWrapper.tsx`, and more
- Pattern: Each component receives `content: SectionContent` and `effectiveColors`; rendered via `src/lib/public/sectionRenderer.tsx`

**`src/components/ui/`:**
- Purpose: shadcn/ui Radix UI primitive wrappers
- Contains: `button.tsx`, `card.tsx`, `dialog.tsx`, `accordion.tsx`, `input.tsx`, `badge.tsx`, `error-boundary.tsx`, `sdc-loader.tsx`, `resizable.tsx`, etc.

**`src/contexts/`:**
- Purpose: React Context providers for cross-cutting state
- Key files: `AdminContext.tsx` (admin role check), `EditorLanguageContext.tsx` (i18n editing)

**`src/hooks/editor/`:**
- Purpose: All stateful editor logic extracted from components
- Key files: `usePageCRUD.ts`, `useUndoRedo.ts`, `useAutoBackup.ts`, `useGitHubPublish.tsx`

**`src/hooks/public/`:**
- Purpose: Public-side hooks; scanned and included in export bundle (no allowlist)
- Key files: `useEffectiveColors.ts` (merge page colors with branding defaults), `usePublicStyles.ts` (apply colors as CSS vars), `useStyleSettings.ts`, `useFormSubmit.ts`, `usePublicLanguage.ts`, `useDocumentHead.ts`

**`src/hooks/export-swaps/`:**
- Purpose: Swap files injected at export time to replace live hooks with static equivalents
- Key files: `useFormSubmitStatic.ts` — form submission version that POSTs to the exported server's `/api/submit-form` instead of the editor's Supabase-backed endpoint

**`src/lib/`:**
- Purpose: Shared utilities and service clients
- Key files: `sectionTypes.ts` (section type registry), `pageFields.ts` (DB update allowlist), `websiteExporter.ts` (ZIP export), `githubExporter.ts` (GitHub publish flow), `slugUtils.ts`, `errorUtils.ts`

**`src/lib/public/`:**
- Purpose: Pure utility functions included in export bundle; scanned by file-collector
- Key files: `sectionRenderer.tsx`, `sectionTypeKeys.ts`, `colorUtils.ts`, `brandingDefaults.ts`, `languages.ts`, `urlUtils.ts`, `markdownParser.ts`

**`src/lib/supabase/`:**
- Purpose: Supabase client initialization
- Key files: `externalClient.ts` — creates client with env var fallback to hardcoded instance

**`server/`:**
- Purpose: Express API server (both dev and prod entry point)
- Key files: `server/index.ts` (all routes + `requireAuth` middleware)

**`server/lib/`:**
- Purpose: Server-side business logic modules
- Key files: `webapp-generator.ts` (generates Vite project from page data), `github-push.ts` (push to GitHub via App token), `github-auth.ts` (GitHub App JWT + installation token), `export-cache.ts` (in-memory UUID→files map), `file-collector.ts` (scans `src/components/public/` etc.), `media-embedder.ts` (embeds images/media in export), `htmlUtils.ts` (HTML escaping for email)

**`server/templates/`:**
- Purpose: Template strings and scaffold generators for exported Vite projects
- Key files: `scaffold.ts` — exports `PACKAGE_JSON`, `VITE_CONFIG`, `TAILWIND_CONFIG`, `SERVER_JS`, `MAIN_TSX`, page templates, `generateIndexHtml`, `generateAppTsx`, `generateSitemapXml`

**`supabase/migrations/`:**
- Purpose: SQL migration history
- Key files: `20260203174414_*.sql` (full schema: pages, blog_posts, user_roles, page_collaborators tables + RLS policies), `20260203192407_*.sql` (RLS policy update)

## Key File Locations

**Entry Points:**
- `index.html`: SPA entry HTML, loads `src/main.tsx`
- `server/index.ts`: Express server entry (dev + prod)

**Configuration:**
- `vite.config.ts`: `@` alias → `src/`, React SWC, lovable-tagger (dev only)
- `tailwind.config.ts`: Theme tokens, font families, animation keyframes (accordion only)
- `tsconfig.app.json`: Client TS config with strict mode
- `server/tsconfig.json`: Server TS config (ESM, no emit)
- `vitest.config.ts`: Test runner config (jsdom environment)

**Core Domain Types:**
- `src/types/page.ts`: `Page`, `Section`, `SectionContent`, `EffectiveColors`, `StyleSettings`
- `src/types/blog.ts`: Blog post types
- `src/lib/sectionTypes.ts`: `SECTION_TYPES` registry (all 20+ section types with icons/labels)

**Critical Business Logic:**
- `src/lib/pageFields.ts`: `EDITOR_OWNED_FIELDS` allowlist, `buildPageUpdatePayload()`
- `src/lib/public/sectionRenderer.tsx`: Switch-based section type dispatcher
- `server/lib/webapp-generator.ts`: Core export engine
- `server/lib/file-collector.ts`: Determines which files get included in export bundle
- `server/lib/github-auth.ts`: GitHub App JWT signing (uses `jose`)
- `server/lib/export-cache.ts`: In-memory UUID cache for generated files

**State & Auth:**
- `src/lib/supabase/externalClient.ts`: Supabase client (with hardcoded fallback)
- `src/contexts/AdminContext.tsx`: `useAdmin()` hook
- `src/contexts/EditorLanguageContext.tsx`: `useEditorLanguage()` hook
- `src/hooks/editor/useUndoRedo.ts`: History stack (30 steps), keyboard shortcuts

## Naming Conventions

**Files:**
- React components: `PascalCase.tsx` (e.g., `EditorLayout.tsx`, `AboutSection.tsx`)
- Hooks: `camelCase.ts` prefixed with `use` (e.g., `usePageCRUD.ts`, `useEffectiveColors.ts`)
- Utility modules: `camelCase.ts` (e.g., `colorUtils.ts`, `slugUtils.ts`)
- Server modules: `kebab-case.ts` (e.g., `webapp-generator.ts`, `github-push.ts`, `export-cache.ts`)
- Config files: `camelCase.config.ts` (e.g., `vite.config.ts`, `tailwind.config.ts`)
- Test files: co-located in `__tests__/` subdirectory using same name + `.test.tsx` suffix

**Directories:**
- Feature groups: `kebab-case` (e.g., `section-card/`, `export-swaps/`, `section-editors/`)
- Test subdirs: `__tests__/` directly inside the directory being tested
- Panel subsections: further nested as `panels/sections/`, `panels/seo/`

## Where to Add New Code

**New Section Type:**
- Register in: `src/lib/sectionTypes.ts` (add to appropriate `SECTION_TYPES` category)
- Add type key constant: `src/lib/public/sectionTypeKeys.ts`
- Public renderer: `src/components/public/sections/[TypeName]Section.tsx`
- Wire into dispatcher: `src/lib/public/sectionRenderer.tsx` (add `case` in switch)
- Editor panel: `src/components/editor/panels/sections/SectionEditorRenderer.tsx`
- Type definition: add fields to `SectionContent` in `src/types/page.ts`
- Tests: `src/components/public/sections/__tests__/`

**New Editor Panel Tab:**
- Implementation: `src/components/editor/panels/[TabName]Editor.tsx`
- Register in sidebar: `src/components/editor/EditorSidebar.tsx` (add `TabsContent`)

**New API Route:**
- Add to: `server/index.ts`
- Protected routes must apply `requireAuth` middleware
- Server-side logic: `server/lib/[feature].ts`

**New Public Hook (included in exports):**
- Add to: `src/hooks/public/`
- No allowlist needed; all files in this directory are scanned by `file-collector.ts`

**New Public Utility:**
- Add to: `src/lib/public/`
- All files scanned for export; keep dependencies self-contained (no editor imports)

**New Shared Type:**
- Page data types: `src/types/page.ts`
- Blog types: `src/types/blog.ts`
- Server types: `server/types.ts`

**New Migration:**
- Add SQL file: `supabase/migrations/[timestamp]_[description].sql`

## Special Directories

**`server-dist/`:**
- Purpose: Compiled TypeScript server output
- Generated: Yes (by `tsc`)
- Committed: No

**`dist/`:**
- Purpose: Vite client build output
- Generated: Yes (by `vite build`)
- Committed: No

**`.planning/codebase/`:**
- Purpose: GSD mapping documents for AI-assisted development
- Generated: Yes (by `/gsd:map-codebase`)
- Committed: Yes

**`public/fonts/`:**
- Purpose: Local variable font files served statically
- Generated: No
- Committed: Yes

**`server/templates/`:**
- Purpose: Template strings for generated static webapp scaffold; changes here affect all future exports
- Generated: No
- Committed: Yes

---

*Structure analysis: 2026-02-25*
