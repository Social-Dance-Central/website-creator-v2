# Rewrite Plan: Website Creator → `theneweditor/`

## Context

The current website builder (~490 TS files, ~82K LOC, 5300+ tests) is a production app deployed on Railway, used by dance businesses to create and publish websites. It works and ships daily (~12 commits/day).

**Why rewrite?** The accumulated debt is structural, not cosmetic:
- **God-object type system:** `SectionContent` is a 206-line interface with 40+ optional fields shared across 22 section types. Zero compile-time safety about which fields belong to which type.
- **Security holes:** 20+ `dangerouslySetInnerHTML` sites with only 1 using DOMPurify. `parseMarkdown` has an HTML bypass that returns raw content if it detects tags. No authorization checks on any API endpoint (complete IDOR exposure). Zero rate limiting. No CORS. No CSP headers.
- **`strict: false` in tsconfig:** `noImplicitAny`, `strictNullChecks`, and `noUnusedParameters` are all `false` — this is the root cause of 748 `any` types.
- **No centralized state:** Editor state scattered across `useState`, `localStorage`, and React contexts with no clear data flow.

**Alternative considered: Incremental refactoring.** The CEO review correctly notes that each individual problem is fixable incrementally. However, the problems are interconnected — fixing the type system requires touching 335 occurrences across 37 files, which cascades into component props, store shapes, and export pipeline types. The rewrite creates a clean foundation where these are right from day one.

**Decision: Proceed with rewrite, but with kill criteria and checkpoints (see Section 11).**

---

## 0. Critical Decisions (Before Writing Code)

### 0.1 Two-Phase Approval Structure

This plan is approved as a **staged foundations program**, not an unconditional full rewrite commitment.

**Approval 1 (granted): Phases 0-4 + backports.** These phases produce independently valuable artifacts (Zod schemas, Zustand stores, server middleware, two-service split, new DB schema) that can be backported to the current app even if the rewrite is abandoned. Execute these, then backport security fixes (SafeHtml, rate limiting, CORS, authorization) and the two-service export pipeline to the live product.

**Approval 2 (requires fresh decision): Phases 5-10.** Before committing to UI reimplementation, a business go/no-go review at Checkpoint 4 must pass (see Section 12.2). This is the highest-risk portion — 22 renderers, 22 editors, 60+ item parity checklist, and the long tail of edge cases in editor behavior, translation overlays, previews, and export fidelity. The decision to proceed depends on Phase 0-4 results, backport impact on the live product, and a successful vertical slice.

### 0.2 Vertical Slice Requirement

Before Phases 5-10 are approved, one **full vertical slice** must be proven end-to-end in the new codebase during Phase 4:

**Slice:** Create a page with one `about` section → edit content in the editor → save to new DB schema → see live preview update → export via the worker pipeline → push to GitHub → verify the static site renders correctly.

This proves the entire stack works together: Zod schemas ↔ Zustand store ↔ new DB (`get_full_page` RPC) ↔ editor UI ↔ preview iframe ↔ worker export pipeline ↔ GitHub push. If this slice fails, the rewrite stops at Phase 4 and foundations are backported. If it succeeds, it becomes the skeleton that Phases 5-10 fill in.

### 0.3 What This Plan Changes (and Doesn't)

**Changes:**
- **Two-service architecture from day one:** `web` (API + static serving) and `worker` (export generation + GitHub push). Same repo, different start commands. Communicates via Postgres (pg-boss queue + job state table) and R2 (artifact cache). No in-memory export cache, no `process.exit()`, no sticky sessions.
- **Export flow becomes async:** `POST /api/exports` → returns `{ jobId }` immediately. Client polls `GET /api/exports/:id` every 2s. No long-lived HTTP requests.

**Also changes:**
- **Frontend versions upgraded:** React 19.2, Vite 8, TypeScript 6, Tailwind 4.2, React Router 7.14 (same stack, latest versions)
- **New database schema from scratch:** 10 normalized tables replacing the single god-object `pages` table. Sections become a proper table with indexed ordering and type constraints. Translations split into `page_translations` + `section_translations`. Settings in a 1:1 `page_settings` table with JSONB sub-objects. `get_full_page()` RPC returns everything in one round-trip. `import_full_page()` RPC restores from backup atomically. Migration from old schema is risk-free (new tables, old renamed to `pages_legacy`).

**Doesn't change:**
- **User-facing UX:** Same left-sidebar + right-preview layout, same tab structure, same workflows. Export UX changes slightly (polling status instead of waiting on one request).

### 0.4 Timeline Reality Check

The original plan estimated "Days 1-34." This is unrealistic. **Realistic estimate: 3-4 months** for a single developer. The plan below uses phases without day estimates. Each phase has a checkpoint before proceeding.

Note: the scope stacks a greenfield schema, new server topology, async export pipeline, strict typing overhaul, Tailwind 4 migration, React/Vite/TS upgrades, 22 renderers, 22 editors, and a feature-parity cutover. Even 3-4 months is aggressive for this amount of simultaneous platform change. The two-phase approval structure (Section 0.1) mitigates this by allowing a sane exit at Phase 4.

---

## 1. Phase 0: Project Scaffolding

Create `theneweditor/` with strict TypeScript from day one.

### Setup
- `npm create vite@latest theneweditor -- --template react-ts`
- `tsconfig.json`: `"strict": true` (includes `noImplicitAny`, `strictNullChecks`, `noUncheckedIndexedAccess` — no individual overrides)
- Path alias `@/` → `src/`
- `.env.example` with all required env vars

### Dependencies
- **Core:** React 19.2, React Router 7.14, Vite 8, TypeScript 6
- **UI:** Tailwind CSS 4.2 (via `@tailwindcss/vite` plugin, CSS-first config — no `tailwind.config.ts`, no PostCSS), `tw-animate-css` (TW4 replacement for `tailwindcss-animate`), shadcn/ui, lucide-react, sonner
- **State:** Zustand + zundo (undo/redo) + Immer
- **Validation:** Zod
- **Data:** TanStack Query, @supabase/supabase-js
- **Editor:** TipTap (starter-kit + color, image, link, text-align, underline), dnd-kit
- **Security:** DOMPurify, helmet
- **Web server:** Express 5, jose, resend, @aws-sdk/client-s3, express-rate-limit, cors
- **Worker:** pg-boss (Postgres-backed job queue), jsdom, @aws-sdk/client-s3 (R2 artifact streaming)
- **Dev:** Vitest, @testing-library/react, supertest, vitest-axe, eslint-plugin-security, @size-limit/preset-app
- **Monitoring:** @sentry/node + @sentry/react (free tier)

### Tailwind CSS 4 Setup (Breaking Change from v3)

Tailwind 4 is a complete architecture change. No `tailwind.config.ts`, no `postcss.config.js`:
- Install `@tailwindcss/vite` (Vite plugin, replaces PostCSS integration)
- Add `@tailwindcss/vite` to `vite.config.ts` plugins array
- CSS entry uses `@import "tailwindcss"` + `@theme` blocks for custom values
- Dark mode: `@variant dark (&:where(.dark, .dark *))` in CSS (replaces `darkMode: ["class"]`)
- Animations: `tw-animate-css` (replaces `tailwindcss-animate` which is TW3-only)
- shadcn/ui: `npx shadcn@latest init` auto-detects TW4 and generates CSS-first config

### Local Development Workflow

In dev mode, the web service embeds Vite as middleware (same pattern as current app):

```typescript
// server/web/index.ts — dev mode
if (env.NODE_ENV === 'development') {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true } });
  app.use(vite.middlewares);
}
```

**Dev commands:**
```bash
npm run dev          # Web service (Express + Vite HMR) on :8080
npm run dev:worker   # Worker service (pg-boss consumer) — optional, only needed for export testing
```

Single terminal for most development. Worker only needed when testing the export pipeline.

### ESLint (Strict from Day One)
```
@typescript-eslint/no-explicit-any: "error"
@typescript-eslint/no-unsafe-assignment: "error"
@typescript-eslint/no-unsafe-member-access: "error"
@typescript-eslint/consistent-type-imports: "error"
no-console: "error"  (force lib/logger.ts usage)
no-eval: "error"
no-implied-eval: "error"
react/no-danger: "warn"  (allowlisted for SafeHtml component only)
eslint-plugin-security rules enabled
```

### CI Pipeline (GitHub Actions, set up immediately)
1. `npm ci` (with dependency caching)
2. `npm run lint` — **must fail the build** (no `continue-on-error`)
3. `npx tsc --noEmit`
4. `npm run test` (coverage threshold: 70% for new code)
5. `npm run build`
6. Bundle size check via `size-limit` (budget: 300KB gzip initial JS, 50KB CSS)
7. `npm audit --audit-level=high`

### Directory Structure
```
theneweditor/
├── src/
│   ├── schemas/            # Zod schemas (THE source of truth for all types)
│   ├── types/              # z.infer<> re-exports ONLY — never hand-write types
│   ├── constants/          # ALL magic values (limits, defaults, enums)
│   ├── store/              # Zustand stores (editor, ui, auth)
│   ├── lib/                # Pure utility functions
│   │   └── supabase/       # Supabase client + typed queries
│   ├── hooks/              # React hooks
│   ├── components/
│   │   ├── ui/             # shadcn/ui primitives
│   │   ├── shared/         # SafeHtml, ImageUpload, ColorPicker, etc.
│   │   ├── editor/         # Editor UI
│   │   │   ├── panels/     # Sidebar tab panels
│   │   │   ├── section-editors/  # One per section type + registry
│   │   │   └── section-card/     # Sortable section card components
│   │   └── public/         # Public-facing rendering (exported to static sites)
│   │       ├── hero/       # Hero section + 6 layouts
│   │       ├── sections/   # 22 section renderers + SectionWrapper + SectionRenderer
│   │       ├── navigation/ # Navbar, MobileMenu, LanguageSwitcher
│   │       ├── blog/       # BlogList, BlogPostContent
│   │       ├── layout/     # HalfWidthRow, SectionPagePreview
│   │       └── seo/        # MetaTags, StructuredData, CookieConsent
│   └── pages/              # Route components
├── server/
│   ├── web/                # Web service (user-facing API, auth, static serving)
│   │   ├── config/         # env.ts (Zod-validated), cors.ts
│   │   ├── middleware/     # auth, authorize, rate-limit, validate, error-handler, security-headers
│   │   ├── routes/         # Thin route files (exports, media, github, forms, health)
│   │   ├── services/       # Light services (r2-presign, email, github-auth)
│   │   └── index.ts        # Express app (~60 lines)
│   ├── worker/             # Worker service (export generation + GitHub push)
│   │   ├── index.ts        # pg-boss consumer startup
│   │   ├── jobs/           # Job handlers (generate-export, push-to-github)
│   │   ├── services/       # Heavy services (webapp-generator, github-push, media-embedder, file-collector)
│   │   └── templates/      # Export scaffold templates
│   └── shared/             # Shared between web + worker (types, db queries, R2 client)
├── scripts/
│   └── new-section.ts      # Section scaffolding generator
└── supabase/
```

### Database Schema (New from Scratch)

The current single `pages` table (100+ columns, sections as JSONB array) is replaced with 9 normalized tables. New tables use new names — the old schema is renamed to `pages_legacy` during migration, making it completely risk-free.

**Tables:**

| Table | Purpose | Key Design Decision |
|-------|---------|-------------------|
| `pages` | Identity + hero content (~30 columns) | Slim — only what defines the page |
| `page_settings` | 1:1 — colors (JSONB), typography, animations, CTAs (JSONB), footer (JSONB), SEO (JSONB), language config | One table, not five — always loaded together, never queried independently |
| `sections` | 1:N — metadata as columns, `content` as JSONB | Proper table enables indexed ordering, type constraints, individual CRUD |
| `page_translations` | Per-page, per-locale text overrides | Proper columns for translatable fields |
| `section_translations` | Per-section, per-locale overrides + content JSONB | Enables per-locale queries without deep JSONB paths |
| `blog_posts` | 1:N — blog content linked to page | Unchanged from current |
| `page_collaborators` | N:N — shared access | Unchanged from current |
| `user_roles` | App-wide role assignments | Unchanged from current |
| `export_jobs` | Async export pipeline (queued→generating→pushing→done\|failed) | RLS by user_id, replaces in-memory cache |

**Key queries:**
- `get_full_page(_page_id)` — RPC function returning ALL page data as structured JSON in one round-trip (used for export, editor load, backup)
- `import_full_page(_owner_id, _data)` — Atomic transaction restoring a complete page from backup JSON

**Enums:** `section_type` (22 values), `section_layout`, `section_bg_type`, `section_nav_mode`, `hero_layout_type`, `export_status`, etc.

**Indexes:** `(page_id, sort_order)` for section ordering, `(page_id, slug)` for blog posts, `(user_id, status)` for export job polling.

**Full SQL:** The complete migration SQL (all 10 tables, enums, indexes, RLS policies, `get_full_page()` + `import_full_page()` RPCs) is authored as part of Phase 0 and committed as the first file in `theneweditor/supabase/migrations/`. Use `supabase migration new greenfield_schema` to generate the timestamp-prefixed filename. The DDL source is the Postgres expert output stored in the plan agent's working file, combined with the `themes` table from `DATABASE-SCHEMA.md`.

### ESLint Configuration

Use **ESLint flat config** (`eslint.config.js`), matching the Vite 8 template default. For `eslint-plugin-security` (which may not natively support flat config), use the `compat` utility from `@eslint/eslintrc`.

**Checkpoint 0:** Project builds, lints, and runs an empty dev server. `npm run dev` starts Express + Vite HMR on :8080. CI pipeline is green. `supabase migration apply` runs the full schema migration cleanly against a local Supabase instance.

---

## 2. Phase 1: Type System Foundation

**Goal:** Replace the god-object `SectionContent` with discriminated unions. This is the highest-leverage change in the entire rewrite.

### Two-Layer Type Design

The discriminant `type` lives on the `Section` envelope (matching the database schema), not on `SectionContent`:

```typescript
// schemas/section-content.ts — one schema per section type
const aboutContentSchema = z.object({
  text: z.string().optional(),
});

const galleryContentSchema = z.object({
  images: z.preprocess(
    // Legacy: normalize string[] → GalleryImage[]
    (val) => Array.isArray(val) && val.length > 0 && typeof val[0] === 'string'
      ? val.map((url: string) => ({ url, altText: '', caption: '' }))
      : val,
    z.array(galleryImageSchema).optional()
  ),
});

const formContentSchema = z.object({
  formTitle: z.string().optional(),
  fields: z.array(formFieldSchema).optional(),
  submitLabel: z.string().optional(),
  successMessage: z.string().optional(),
  notificationEmail: z.string().email().optional(),
  spamProtection: spamProtectionSchema.optional(),
});
// ... 19 more content schemas

// schemas/section.ts — envelope + discriminated union
const baseSectionSchema = z.object({
  id: z.number(),
  label: z.string(),
  show: z.boolean(),
  sort_order: z.number(),
  layout: z.enum(['card', 'card-half', 'full-width']),
  // Shared fields: background, navigation, divider (on envelope, not content)
  background_type: z.enum(['default', 'solid', 'gradient', 'image', 'video']).optional(),
  navigation_mode: z.enum(['menu', 'submenu', 'page', 'hidden']).optional(),
  page_slug: z.string().optional(),
  // ... other shared fields
});

const sectionSchema = z.discriminatedUnion('type', [
  baseSectionSchema.extend({ type: z.literal('about'), content: aboutContentSchema }),
  baseSectionSchema.extend({ type: z.literal('gallery'), content: galleryContentSchema }),
  baseSectionSchema.extend({ type: z.literal('form'), content: formContentSchema }),
  // ... all 22 types
]);
```

### Unknown Section Type Fallback

If a future version adds a new section type, old clients must not crash:

```typescript
// Catch-all for unknown types — preserves data, renders a placeholder
const unknownSectionSchema = baseSectionSchema.extend({
  type: z.string(),
  content: z.record(z.unknown()),
});

// Parse with fallback: try discriminated union first, fall back to unknown
function parseSection(raw: unknown): Section | UnknownSection {
  const result = sectionSchema.safeParse(raw);
  if (result.success) return result.data;
  return unknownSectionSchema.parse(raw); // preserves data
}
```

### Translation Overlay Strategy

Translations remain loosely typed (`Record<string, unknown>`) and are validated at merge time using the parent section's type discriminant:

```typescript
// Page translations store section overrides keyed by section ID
translations: Record<Locale, {
  title?: string;
  tagline?: string;
  sections: Record<string, Record<string, unknown>>; // validated at merge
}>
```

### Constants

All magic values centralized in `src/constants/`:
- `section-types.ts` — Section type enum, metadata (icon, label, category), section defaults
- `hero-layouts.ts` — 6 hero layout options
- `navigation.ts` — Navigation mode options
- `colors.ts` — Default color values, CSS variable names
- `limits.ts` — `MAX_HISTORY=30`, `MAX_SECTIONS`, `MAX_FILE_UPLOAD_SIZE`, etc.
- `defaults.ts` — Default values for all section content fields (shared between editor and renderer)

### Section Scaffolding Script

`scripts/new-section.ts` generates 5 files for a new section type:
1. Schema in `schemas/section-content.ts` (new entry)
2. Editor component in `components/editor/section-editors/`
3. Renderer component in `components/public/sections/`
4. Registry entries in both editor and renderer registries
5. Test file skeleton

### Tests
- Parse valid data for all 22 section types
- Reject invalid data (wrong type, missing required fields)
- Test `.preprocess()` transforms for all legacy formats
- Test unknown section type fallback
- Parse real production data exported from current DB

**Checkpoint 1:** All 22 section schemas compile and parse. Type-safe `Section` union type works. No `any` in `src/schemas/` or `src/types/`.

---

## 3. Phase 2: State Management

**Goal:** Centralized Zustand stores replacing scattered useState/context/localStorage.

### Editor Store (`store/editor-store.ts`)

```typescript
const useEditorStore = create<EditorState>()(
  temporal(
    immer((set, get) => ({
      page: null as Page | null,
      blogPosts: [] as BlogPost[],
      saveStatus: 'clean' as 'clean' | 'dirty' | 'saving' | 'error',
      lastSavedAt: null as Date | null,

      updateSectionContent: (sectionId: number, updates: Partial<SectionContent>) => {
        set(state => {
          const section = state.page?.sections?.find(s => s.id === sectionId);
          if (section) {
            Object.assign(section.content, updates);
            state.saveStatus = 'dirty';
          }
        });
      },

      savePage: async () => {
        const { page } = get();
        if (!page) return;
        set(s => { s.saveStatus = 'saving'; });
        try {
          const validated = pageSchema.parse(page);
          // ... Supabase update
          set(s => { s.saveStatus = 'clean'; s.lastSavedAt = new Date(); });
        } catch {
          set(s => { s.saveStatus = 'error'; });
        }
      },
    })),
    {
      limit: 30,
      // Use partialize to exclude large blob-heavy fields from undo snapshots
      partialize: (state) => ({
        page: state.page,
        // Exclude: saveStatus, lastSavedAt, blogPosts
      }),
    }
  )
);
```

**Key design decisions (from architect review):**

1. **Use `createStore` pattern** (not `create`) so the store can be provided via React context. This allows multiple editor instances in the future and proper testing.
2. **`partialize` in zundo** to exclude non-undoable state from snapshots.
3. **Save-during-edit race condition:** On save start, snapshot the current temporal index. On save success, only mark that index as "saved" — do NOT replace page state with server response (would discard edits made during the save).
4. **Section updates by ID, never by index** (array index becomes stale during drag-and-drop).

### UI Store (`store/ui-store.ts`)
- `activeTab`, `activeSectionId`, `isFullScreenPreview`, `sidebarWidth`, `previewSlug`
- Not undoable — separate store entirely
- `sidebarWidth` persisted to localStorage

### Auth Store (`store/auth-store.ts`)
- User session, admin role, loading state
- Supabase `onAuthStateChange` listener
- Admin check via `user_roles` table query

### Store Selector Rules
- Editor components use narrow selectors: `useEditorStore(s => s.page?.sections?.find(sec => sec.id === sectionId))`
- Public rendering components receive data via props (no store access) — enforced by ESLint rule prohibiting store imports in `components/public/`

### Multi-Tab Editing
- `BroadcastChannel` listener detects concurrent edits from another tab
- Shows warning: "This page was modified in another tab. Reload to see the latest version, or save to overwrite."
- Not a full solution — adequate for single-user app

**Checkpoint 2:** All stores compile. Unit tests pass for section CRUD, undo/redo (30-step limit), and save lifecycle. No React components needed yet.

---

## 4. Phase 3: Utility Layer

### Security Utilities

**`lib/sanitize.ts` — SafeHtml with context-specific configs:**

```typescript
// Three sanitization levels
export function sanitizeStrict(dirty: string): string {
  // For user-generated rich text (TipTap output)
  // No style, no id, no class, no external img src
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'a', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'img', 'span'],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'width', 'height'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
    // Blocks javascript:, data:, vbscript: URIs
  });
}

export function sanitizePermissive(dirty: string): string {
  // For admin HTML blocks — current HtmlBlockSection allowlist
  return DOMPurify.sanitize(dirty, { USE_PROFILES: { html: true } });
}

// SafeHtml React component — the ONLY way to render user HTML
export function SafeHtml({ html, mode = 'strict' }: { html: string; mode?: 'strict' | 'permissive' }) {
  const clean = mode === 'strict' ? sanitizeStrict(html) : sanitizePermissive(html);
  return <div dangerouslySetInnerHTML={{ __html: clean }} />;
}
```

**`lib/markdown.ts` — Fixed markdown parsing:**
- Remove the HTML passthrough bypass in current `parseMarkdown` (the branch that returns raw content if it detects HTML tags)
- Validate URL schemes in link parsing: reject `javascript:`, `data:`, `vbscript:`
- Always sanitize output through `sanitizeStrict()`

### Other Utilities

| Utility | Key Improvement |
|---------|----------------|
| `lib/logger.ts` | Structured logging with levels (debug/info/warn/error). Server: includes request ID. Client: suppresses debug in production. PII redaction for emails. |
| `lib/errors.ts` | `AppError` class with `code` field. Consistent error messages for non-technical users. |
| `lib/colors.ts` | Same HEX/HSL conversion as current `colorUtils.ts` |
| `lib/slug.ts` | Same as current `slugUtils.ts` |
| `lib/backup.ts` | localStorage auto-backup with quota error handling + user notification |
| `lib/r2-upload.ts` | Presigned URL flow with content-type allowlist + filename sanitization |
| `lib/supabase/client.ts` | Supabase singleton. No hardcoded fallback credentials — crash if env vars missing in production |
| `lib/supabase/queries.ts` | Typed query functions with ownership verification |
| `lib/storage.ts` | Typed localStorage wrapper with Zod parse on read, try/catch on all operations |

**Checkpoint 3:** All utilities compile and pass tests. `sanitizeStrict('<script>alert(1)</script>')` returns empty string. `sanitizeStrict('[click](javascript:alert(1))')` strips the link.

---

## 5. Phase 4: Server Architecture (Two Services)

### Architecture: Web + Worker

From day one, the server is split into two services deployed from the same repo:

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│   Browser    │────▶│  Web Service  │────▶│   Postgres   │
│  (Editor)    │◀────│  (Express)    │     │  (Supabase)  │
└─────────────┘     └──────────────┘     └──────┬───────┘
                                                 │
                                          pg-boss queue
                                          export_jobs table
                                                 │
                    ┌──────────────┐     ┌───────▼───────┐
                    │  R2 Object   │◀───▶│    Worker     │
                    │  Storage     │     │  (pg-boss     │
                    │  (artifacts) │     │   consumer)   │
                    └──────────────┘     └───────────────┘
```

**`web` service:** User-facing API, auth, static serving, light endpoints (form submission, presigned upload URLs, export job creation + polling). Never runs heavy export work. Stays memory-flat.

**`worker` service:** Pulls export jobs off pg-boss queue, runs generation + GitHub push, streams artifacts to/from R2, updates job state. Horizontally scalable; restarts don't affect other users.

**Communication:** Only through Postgres (job table + pg-boss queue) and R2 (artifact cache). No direct link, no shared memory, no sticky sessions.

### Database: `export_jobs` Table

```sql
CREATE TABLE export_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  status export_status NOT NULL DEFAULT 'queued',
  input JSONB NOT NULL,          -- page data, blog data, site config
  result JSONB,                  -- commit URL, file count, etc.
  error TEXT,                    -- error message if failed
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- RLS: users can only see their own jobs
ALTER TABLE export_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users see own jobs" ON export_jobs
  FOR SELECT USING (auth.uid() = user_id);
```

### Web Service Middleware Stack

```typescript
// server/web/index.ts (~60 lines)
app.use(helmetMiddleware);        // Security headers (CSP, HSTS, X-Frame-Options)
app.use(corsMiddleware);          // CORS allowlist
app.use(express.json({ limit: '10mb' }));  // Reduced from 50MB (images go to R2)
app.use(requestId);               // Adds X-Request-Id for tracing
app.use('/api/v1', healthRoutes);
app.use('/api/v1', formRoutes);   // Public + rate-limited
app.use('/api/v1', requireAuth, authorizeOwnership, exportRoutes);
app.use('/api/v1', requireAuth, authorizeOwnership, mediaRoutes);
app.use('/api/v1', requireAuth, authorizeOwnership, githubRoutes);
app.use(errorHandler);            // Global error handler (must be last)
```

### Export Routes (Web Service — Light)

```typescript
// server/web/routes/exports.ts
// POST /api/v1/exports — creates job + enqueues, returns { jobId } immediately
router.post('/exports', requireAuth, validate(createExportSchema), async (req, res) => {
  const { data: job } = await supabase
    .from('export_jobs')
    .insert({ user_id: req.user.id, status: 'queued', input: req.body })
    .select('id')
    .single();
  
  await pgBoss.send('generate-export', { jobId: job.id });
  res.status(202).json({ jobId: job.id });
});

// GET /api/v1/exports/:id — client polls every 2s
router.get('/exports/:id', requireAuth, async (req, res) => {
  const { data: job } = await supabase
    .from('export_jobs')
    .select('id, status, result, error, updated_at')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)  // RLS enforces ownership
    .single();
  
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});
```

### Authorization (CRITICAL — Missing in Current App)

```typescript
// middleware/authorize.ts
async function authorizeOwnership(req, res, next) {
  const pageId = req.body.pageId || req.params.pageId;
  if (!pageId) return next();
  
  const { data } = await supabase
    .from('pages')
    .select('id')
    .eq('id', pageId)
    .eq('owner_id', req.user.id)
    .single();
  
  if (!data) return res.status(403).json({ error: 'Access denied' });
  next();
}
```

### Rate Limiting

| Endpoint | Limit | Window | Key |
|----------|-------|--------|-----|
| `POST /api/v1/submit-form` | 5 requests | 15 min | IP |
| `POST /api/v1/exports` | 10 requests | 1 hour | User ID |
| `POST /api/v1/upload-url` | 30 requests | 1 hour | User ID |
| Global | 100 requests | 1 min | IP |

### Form Submission Security Fix

Validate `notificationEmail` against the page's stored configuration in Supabase, not the untrusted client request body (current app is an email relay vector).

### CORS Configuration

```typescript
const allowedOrigins = [
  process.env.APP_ORIGIN,           // Production editor domain
  'http://localhost:8080',           // Dev
  'http://localhost:5173',           // Vite dev
  /\.up\.railway\.app$/,            // Railway preview URLs
];
// /api/v1/submit-form needs separate, more permissive CORS (exported sites on arbitrary domains)
```

### Security Headers (via helmet)

```typescript
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.tickettailor.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],  // TipTap requires inline styles
      imgSrc: ["'self'", "https:", "data:"],
      connectSrc: ["'self'", "https://*.supabase.co", "https://*.r2.dev"],
      frameSrc: ["https://www.tickettailor.com"],
    },
  },
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
}));
```

### Request Timeouts (Web Service Only — All Light)

| Route | Timeout |
|-------|---------|
| `POST /api/v1/exports` | 10s (just inserts a row + enqueues) |
| `GET /api/v1/exports/:id` | 5s (just reads a row) |
| `POST /api/v1/submit-form` | 10s |
| All others | 30s |

No long-lived HTTP requests. The worker has no HTTP timeouts — it runs until the job completes or fails.

### Environment Validation

```typescript
// server/shared/env.ts — crashes on startup if invalid
// Separate schemas for web and worker (worker needs service-role key, web doesn't)

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  VITE_SUPABASE_URL: z.string().url(),
  R2_ENDPOINT: z.string().url(),
  R2_ACCESS_KEY: z.string().min(1),
  R2_SECRET_KEY: z.string().min(1),
  R2_MEDIA_BUCKET: z.string().default('sdc-media'),
  R2_EXPORTS_BUCKET: z.string().default('sdc-exports'),
});

const webEnvSchema = baseEnvSchema.extend({
  PORT: z.coerce.number().default(8080),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),  // User JWTs
  // No RESEND_API_KEY — form submission is handled by exported sites, not the central server
});

const workerEnvSchema = baseEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),  // Privileged — worker only
  GITHUB_APP_ID: z.string().min(1),
  GITHUB_APP_PRIVATE_KEY: z.string().min(1),
  GITHUB_APP_INSTALLATION_ID: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),  // Worker embeds form endpoint config into exported sites
  DATABASE_URL: z.string().url(),  // MUST use Supabase direct connection (port 5432), NOT pooler (port 6543) — pg-boss uses LISTEN/NOTIFY
});
```

### Credential Isolation

- **Web service** uses user JWTs (Supabase anon key) — never has GitHub App credentials or service-role key
- **Worker** uses service-role key to read/write jobs across users, GitHub App credentials for push
- This separation limits blast radius if either service is compromised

### Graceful Shutdown (Both Services)

```typescript
function gracefulShutdown(reason: string) {
  logger.warn('Initiating graceful shutdown', { reason });
  // Web: stop accepting connections, drain in-flight requests
  // Worker: stop polling pg-boss, finish current job, then exit
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000);  // Hard timeout
}
```

### Deploy Configuration (Same Repo, Two Services)

```json
// package.json scripts
{
  "start:web": "node server-dist/web/index.js",
  "start:worker": "node server-dist/worker/index.js",
  "dev": "tsx watch server/web/index.ts",
  "dev:worker": "tsx watch server/worker/index.ts"
}
```

Railway config: two services pointing to the same repo, different start commands. Worker can be scaled independently.

**Checkpoint 4:** Web service starts, all routes respond. Worker starts, connects to pg-boss, polls for jobs. Rate limiting works. Auth + authorization verified. `npm audit` clean. Health endpoint reports memory stats. A test job enqueued from web appears in worker logs.

---

## 6. Phase 5: Public Display Components

**Goal:** All 22 section renderers + hero + nav + blog + layout components, fully typed, sanitized.

### Component Registry Pattern

```typescript
// components/public/sections/SectionRenderer.tsx
const registry = new Map<SectionType, React.LazyExoticComponent<...>>([
  ['about', lazy(() => import('./AboutSection'))],
  ['gallery', lazy(() => import('./GallerySection'))],
  // ... all 22 types
]);

export function SectionRenderer({ section }: { section: Section }) {
  const Component = registry.get(section.type);
  if (!Component) return null; // unknown type — graceful degradation
  return (
    <Suspense fallback={<SectionSkeleton />}>
      <Component content={section.content} />
    </Suspense>
  );
}
```

### Complete Component Inventory

Every component from the current app must be present. The UX review identified these as missing from the original plan:

| Component | Purpose | Notes |
|-----------|---------|-------|
| `HalfWidthRow.tsx` | Two sections side-by-side | Core layout feature — users have side-by-side layouts |
| `SectionPagePreview.tsx` | Sections as separate pages | Core navigation pattern for multi-page sites |
| `CookieConsent.tsx` | GDPR cookie banner | Required for European dance businesses |
| `ScrollIndicator.tsx` | Visual scroll position | Existing UX element |
| `FloatingCTA.tsx` | Sticky floating CTA button | User-configured feature |
| `BottomCTA.tsx` | Full-width CTA section | User-configured feature |
| `FloatingLanguageSwitcher.tsx` | Mobile language switcher | Multi-language feature |
| `SectionDivider.tsx` | Visual dividers between sections | Design feature |

### Sanitization Rules (No Exceptions)

| Component | Sanitization | Reason |
|-----------|-------------|--------|
| AboutSection, InfoSection, HighlightsSection, TestimonialsSection, PricingSection | `sanitizeStrict()` | User-generated TipTap rich text |
| BlogPostContent | `sanitizeStrict()` | Markdown-rendered content |
| Section descriptions (via `parseSimpleMarkdown`) | `sanitizeStrict()` | User-provided markdown |
| HtmlBlockSection | `sanitizePermissive()` | Admin-intentional HTML |
| ScriptSection, ShortcodeSection | **No sanitization** (intentional) | Admin-only, arbitrary scripts. Editor shows security warning. |

### Script/Shortcode Section Handling

These sections deliberately execute arbitrary `<script>` tags. The rewrite must:
1. Show a visible warning in the editor when adding a Script/Shortcode section
2. Only allow admins to add/edit these section types
3. Generate per-site CSP in exports: strict if no script sections, relaxed (`'unsafe-inline' 'unsafe-eval'`) only if script sections exist
4. Document this in ARCHITECTURE.md

### Preview Architecture

**Preserve the portal-into-iframe pattern** (not postMessage). The current implementation uses `createPortal` into the iframe's `document.body` for synchronous React rendering with CSS isolation. This is faster and simpler than cross-origin iframe messaging.

```
EditorLayout → PreviewIframe (portal mount)
  └── PreviewViewportProvider
      └── PublicLanding | SectionPage
          └── SectionWrapper[] → SectionRenderer → [AboutSection | ...]
```

**Checkpoint 5:** All 22 section types render correctly. XSS test: `<script>alert(1)</script>` content in every section type produces no alert. HalfWidthRow layout works. Multi-language content renders.

---

## 7. Phase 6: Editor Shell

### Preserve Exact UX Patterns

The UX review identified these as non-negotiable:
- **Left-sidebar + right-preview split layout** (users have muscle memory)
- **Tab order:** Content first, Sections second (users' primary workflow)
- **One-click Publish** (no multi-step wizard)
- **Undo/Redo keyboard shortcuts** (Ctrl+Z / Ctrl+Shift+Z)
- **Backup recovery dialog on page load** ("Unsaved Work Found — Restore Backup")

### Tab Structure (Preserve Current Labels)

Match the current tab names to avoid user confusion:
1. **Content** — Hero, CTA, footer
2. **Sections** — Section list, add/edit/reorder
3. **Blog** — Blog post management
4. **Design** — Colors, fonts, animations, effects
5. **Settings** — Business info, languages, translations
6. **Advanced** — SEO, export, GitHub config (admin features)

### Missing UX Protections (Add in Rewrite)

| Protection | Current State | Rewrite Must Add |
|------------|--------------|------------------|
| `beforeunload` on tab close | **Missing** — user can lose unsaved work | `useBlocker` from React Router 7 + `beforeunload` event |
| Section deletion confirmation | **Missing** — immediate delete, no dialog | `AlertDialog` before delete |
| Language switch dirty check | **Missing** — switching languages discards unsaved translations | Dirty check + "Save or discard?" dialog |
| Page switch confirmation | Uses `window.confirm` | Replace with styled `AlertDialog` |
| Concurrent edit detection | **Missing** — last-write-wins | `BroadcastChannel` + `updated_at` check before save |

### Component Splits (200-Line Rule)

| Current Component | Lines | Split Into |
|-------------------|-------|-----------|
| `EditorLayout.tsx` (425) | Over limit | `EditorLayout` (~150) + `EditorToolbar` (~120) + `FullScreenPreview` (~50) |
| `RichTextEditor.tsx` (921) | Way over | `RichTextEditor` (~150) + `RichTextToolbar` (~120) + `RichTextMenuBar` (~80) + `useRichTextConfig` hook |
| `FormEditor.tsx` (479) | Over limit | `FormEditor` (~200) + `SortableField` (~150) + `SpamProtectionSettings` (~80) |
| `EnhancedGalleryEditor.tsx` (606) | Over limit | `EnhancedGalleryEditor` (~200) + `GallerySettingsPanel` (~150) + `GalleryImageList` (~120) + `useImageUpload` hook |

### Section Virtualization

For pages with 100+ sections, the section list must be virtualized using `@tanstack/react-virtual`. The current implementation renders all section cards in the DOM simultaneously via `forceMount`.

**Checkpoint 6:** Editor shell loads, sidebar tabs work, live preview updates on content change, undo/redo works, backup recovery dialog appears on page load with stale backup. `beforeunload` fires on tab close with unsaved changes.

---

## 8. Phase 7: Section Editors

### Editor Registry Pattern

```typescript
// section-editors/registry.ts
const editorRegistry = new Map<SectionType, LazyExoticComponent<...>>([
  ['about', lazy(() => import('./AboutEditor'))],
  ['gallery', lazy(() => import('./GalleryEditor'))],
  // ... all 22 types
]);
```

### Shared Components (Extract from Current Duplicates)

Current codebase duplicates upload logic across `GalleryEditor`, `EnhancedGalleryEditor`, `ImageSectionEditor`, and `RichTextEditor`. The rewrite extracts:

| Component | Purpose |
|-----------|---------|
| `shared/SafeHtml.tsx` | Only way to render user HTML |
| `shared/ImageUpload.tsx` | Single image with R2 presigned URL flow |
| `shared/MultiImageUpload.tsx` | Gallery image management |
| `shared/FileUpload.tsx` | File upload with type validation |
| `shared/RichTextEditor.tsx` | TipTap wrapper (<200 lines) |
| `shared/ColorPicker.tsx` | Color selection |
| `shared/IconPicker.tsx` | Icon selection |

### Drag-and-Drop Accessibility

dnd-kit keyboard support must be explicitly configured:
- `aria-roledescription="sortable"` on section cards
- Live region announcements: "Picked up [Section Name], position 3 of 10"
- Alternative reorder via move-up/move-down buttons (preserve current behavior)

**Checkpoint 7:** All 22 section editors render and save content. Drag-and-drop works with keyboard. Shared upload components work with R2.

---

## 9. Phase 8: Feature Panels

- **ContentPanel** — Hero settings (6 layouts), CTA buttons (main, bottom, floating), footer (business info, social links, custom links)
- **DesignPanel** — Colors (13+ CSS variables), fonts (heading/body), animations (style, speed), effects (border-radius, shadows, glow)
- **SettingsPanel** — Language management (50+ languages), translations with dirty-check on language switch
- **BlogPanel** — Blog post CRUD with rich text editing, SEO per post
- **AdvancedPanel** — SEO analysis/scoring, GitHub repo config, export/backup, cookie consent config

**Checkpoint 8:** All panels functional. Design changes propagate to live preview. Language switching works with translation overlay. SEO panel scores a sample page.

---

## 10. Phase 9: Export Pipeline (Worker Service)

### Architecture: Stream, Don't Buffer

The worker service processes export jobs from the pg-boss queue. Artifacts are streamed to R2 during generation, then streamed back out per-blob to GitHub during push. **Nothing is materialized in RAM as a complete export.**

```
pg-boss job claimed
  │
  ▼
[Worker: generate-export job handler]
  │
  ├── 1. Update job status → 'generating'
  ├── 2. Read page data from job input (Zod-validated)
  ├── 3. Generate scaffold files → stream each to R2 as exports/{jobId}/scaffold/*
  ├── 4. Process media:
  │     ├── R2 CDN URLs → pass through (no download)
  │     └── External URLs → stream download → stream to R2 (SSRF-validated)
  │     └── Budget: 200MB total media per export
  ├── 5. Generate pageData.ts, blogData.ts → stream to R2
  ├── 6. Generate index.html (with SEO meta) → stream to R2
  ├── 7. Generate sitemap.xml, robots.txt → stream to R2
  ├── 8. Generate App.tsx + page components → stream to R2
  ├── 9. Collect public components from filesystem → stream each to R2
  ├── 10. Collect lib/hooks files → stream to R2
  │      └── Swap files via Vite resolve.alias in generated config (no string replacement)
  ├── 11. Collect CSS + static assets → stream to R2
  ├── 12. Update job status → 'generated'
  │
  ▼
[Worker: push-to-github phase (same job, continues)]
  │
  ├── 13. Update job status → 'pushing'
  ├── 14. Get GitHub App installation token (minimally scoped: contents:write)
  ├── 15. Create/verify target repo (private by default)
  ├── 16. For each file in R2 exports/{jobId}/*:
  │     ├── Stream from R2
  │     ├── Create GitHub blob
  │     └── Collect blob SHA (keep only SHAs in memory, not file contents)
  ├── 17. Create tree from blob SHAs
  ├── 18. Create commit → update ref
  ├── 19. Update job status → 'done', result = { commitUrl, fileCount }
  │
  ▼
[R2 lifecycle rule: exports/{jobId}/* expires after 1 day — no cleanup code needed]
```

### Worker Startup

```typescript
// server/worker/index.ts
import PgBoss from 'pg-boss';

const boss = new PgBoss(env.DATABASE_URL);
await boss.start();

boss.work('generate-export', { teamSize: 2, teamConcurrency: 1 }, async (job) => {
  const { jobId } = job.data;
  try {
    await generateExport(jobId);   // Steps 1-12: generate + stream to R2
    await pushToGitHub(jobId);     // Steps 13-19: stream from R2 + push
  } catch (err) {
    await updateJobStatus(jobId, 'failed', { error: getErrorMessage(err) });
    throw err; // pg-boss handles retry
  }
});
```

### R2 Artifact Storage

```
R2 bucket: sdc-exports
└── exports/
    └── {jobId}/
        ├── scaffold/
        │   ├── package.json
        │   ├── vite.config.ts
        │   └── tsconfig.json
        ├── src/
        │   ├── data/pageData.ts
        │   ├── components/public/...
        │   ├── lib/public/...
        │   └── hooks/public/...
        ├── public/
        │   ├── sitemap.xml
        │   └── robots.txt
        └── index.html

Lifecycle rule: expire objects with prefix exports/ after 1 day.
No cleanup code. No leaked storage.
```

### Key Principles

1. **Never buffer a full export in RAM.** Each file is generated → streamed to R2 → forgotten. Peak memory = size of largest single file (typically < 1MB).
2. **No ephemeral disk.** No `/tmp`, no local manifest files. Everything goes to R2. Worker can restart mid-job; a new worker picks up the retried job from pg-boss.
3. **Job ID is the public handle.** Client only knows `jobId`. Status transitions are in Postgres, artifacts are in R2. No sticky sessions.
4. **Service-role key stays on worker.** Web service never has GitHub credentials or privileged DB access.

### Swap File Pattern (Build-Time Aliasing)

Replace the current fragile string-replacement with Vite `resolve.alias` in the generated config:

```typescript
// Generated vite.config.ts for exported sites
resolve: {
  alias: {
    '@/hooks/public/useFormSubmit': '@/hooks/public/useFormSubmit.static',
    '@/components/ui/sonner': '@/components/ui/sonner.static',
    '@/components/ui/calendar': '@/components/ui/calendar.static',
  }
}
```

Both versions export the same interface (enforced by a shared type). The file collector copies everything; Vite resolves the correct version at build time. No fragile string replacement in filenames.

### SSRF Protection in Media Downloads

```typescript
function isAllowedUrl(url: string): boolean {
  const parsed = new URL(url);
  const blockedHosts = ['localhost', '127.0.0.1', '169.254.169.254', '::1'];
  if (blockedHosts.includes(parsed.hostname)) return false;
  if (isPrivateIP(parsed.hostname)) return false;
  return parsed.protocol === 'https:';
}
```

### Generated Site CSP

Dynamic CSP based on section types used:
- No Script/Shortcode sections → strict CSP in generated HTML
- Has Script/Shortcode sections → relaxed CSP with warning comment

### GitHub Repos

Default to `private: true`. Users can opt into public via a toggle in the export panel.

### Client-Side Export UX

```typescript
// hooks/useExport.ts
function useExport() {
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExportStatus>('idle');

  const startExport = async (pageData: Page, blogData: BlogPost[]) => {
    const res = await fetch('/api/v1/exports', {
      method: 'POST',
      body: JSON.stringify({ pageData, blogData }),
    });
    const { jobId } = await res.json();
    setJobId(jobId);
    setStatus('queued');
  };

  // Poll every 2s while job is in progress
  useQuery({
    queryKey: ['export', jobId],
    queryFn: () => fetch(`/api/v1/exports/${jobId}`).then(r => r.json()),
    enabled: !!jobId && !['done', 'failed'].includes(status),
    refetchInterval: 2000,
    onSuccess: (job) => setStatus(job.status),
  });

  return { startExport, status, jobId };
}
```

UI shows a progress indicator with status transitions: Queued → Generating → Pushing → Done (with commit URL link) or Failed (with error message and retry button).

### pg-boss Configuration

```typescript
const boss = new PgBoss({
  connectionString: env.DATABASE_URL,
  retryLimit: 3,              // Retry failed jobs up to 3 times
  retryDelay: 30,             // 30s between retries
  expireInSeconds: 600,       // Job expires if not completed in 10 min
  archiveCompletedAfterSeconds: 86400,  // Archive completed jobs after 1 day
});
```

**Checkpoint 9:** Enqueue an export job from the web service → worker picks it up → generates files to R2 → pushes to GitHub → job status becomes 'done' with commit URL. Client polling shows status transitions. Compare exported site output with current pipeline for 10 reference pages. Worker can be restarted mid-job and pg-boss retries successfully.

---

## 11. Phase 10: Integration, Polish, and Cutover

### Feature Parity Validation

Before cutover, verify against this checklist (60+ items from UX review):

**Core Editor:**
- [ ] Resizable sidebar with localStorage persistence
- [ ] Full-screen preview with Escape key exit
- [ ] Undo/Redo with history badge
- [ ] Page selector with unsaved changes warning (AlertDialog, not window.confirm)
- [ ] Auto-backup (2s debounce) + recovery dialog
- [ ] `beforeunload` protection
- [ ] Preview-to-sidebar click synchronization

**All 22 Section Types:** Each must render identically in both editor preview and exported site.

**Multi-Language:** Add/remove languages, translate content, language switcher on public site, floating mobile switcher.

**Publishing:** One-click publish to GitHub (private by default), ZIP export.

**Forms:** 8 field types, spam protection (honeypot + time-check), file upload, email notification.

**Blog:** CRUD, rich text, SEO per post, static export.

**Design:** 13+ color variables, font selection, animations, effects, dark/light theme.

### Performance Benchmarks (Must Match or Beat Current App)

| Metric | Budget |
|--------|--------|
| Editor initial load (LCP) | < 2.5s on 3G |
| CLS | < 0.1 |
| Save latency | < 1s |
| Export job creation (POST /api/v1/exports) | < 500ms |
| Export generation (worker) | < 60s |
| GitHub push (worker) | < 120s |
| Total export end-to-end | < 3 min |
| Bundle size (gzip) | < 300KB JS, < 50KB CSS |
| Web service RSS (steady state) | < 128MB (never runs exports) |
| Worker RSS (during export) | < 256MB (streams, doesn't buffer) |

### Export Output Diffing

Generate exports with both old and new pipelines for 10 reference pages. Diff the output files. Any differences must be justified and documented.

### Accessibility Audit (WCAG 2.1 AA)

- [ ] All interactive elements reachable via keyboard
- [ ] Visible focus indicators with sufficient contrast
- [ ] Landmark roles (`main`, `nav`, `banner`, `complementary`)
- [ ] All images prompt for alt text on upload
- [ ] Color contrast >= 4.5:1 for normal text
- [ ] Screen reader announcements for drag-and-drop
- [ ] Focus management in modals/dialogs
- [ ] `vitest-axe` tests on all public components

### Deployment Strategy

1. Deploy new app as a **separate Railway service** (same Supabase instance)
2. Run both services in parallel for 1 week
3. Compare behavior with real user sessions
4. Swap custom domain DNS when confident (< 5 min recovery if needed)
5. Keep old service as hot standby for 2 weeks
6. Decommission old service only after stable operation

### User Communication

- In-editor banner 1 week before: "We're upgrading your editor — your website will not be affected"
- Changelog on first login to new editor
- Support email for issues during transition

---

## 12. Kill Criteria and Guardrails

### Kill the Rewrite If:

1. Phase 5 (public components) takes more than 2x estimated time — this signals the scope is larger than understood
2. Export pipeline cannot produce identical output for 10 reference pages after 2 weeks of effort
3. More than 3 critical production bugs accumulate in the old app because the team is focused on the rewrite
4. Any phase requires "just one more thing" beyond its spec more than twice — signals scope creep

### 12.2 Business Go/No-Go Gate at Checkpoint 4

Before Phases 5-10 begin, this gate must pass. These are **business criteria**, not just technical readiness checks.

**Prerequisites (all must be true):**

1. **Vertical slice proven:** The about-section slice (Section 0.2) works end-to-end: edit → save → preview → export → GitHub push → static site renders.
2. **Backports shipped:** SafeHtml, rate limiting, CORS, CSP, authorization middleware, and the two-service export pipeline are live in the current production app and stable for 1+ week.
3. **Security exposure reduced:** The live app no longer has the XSS vectors, IDOR exposure, or rate-limiting gaps identified in the security review. Measured by: zero critical/high findings on a re-scan.
4. **Migration rehearsal passed:** The migration rehearsal protocol (Section 12.3) has run successfully against a copy of production data.
5. **Net risk assessment:** Proceeding with Phases 5-10 reduces overall risk more than continuing to maintain the current app with backported foundations. If backports already solved the critical issues, the rewrite may not be worth the parity burden.

**Decision maker:** Product owner reviews the evidence and decides: proceed with Phases 5-10, or stop and maintain the current app with backported improvements.

### 12.3 Migration Rehearsal Protocol

The plan's claim that migration is "risk-free" must be proven before cutover. Run this protocol against a **copy** of production data (not prod itself).

**Step 1: Snapshot and migrate**
- Take a Supabase backup of the production `pages`, `blog_posts`, `page_collaborators`, `user_roles` tables
- Run the migration SQL against the backup (creates new tables, renames old to `pages_legacy`)
- Record: row counts per table before and after, any migration errors

**Step 2: Page-by-page validation**
- For every migrated page, call `get_full_page()` and compare the output JSON against the original page data
- Comparison must be field-by-field, not just "it didn't crash"
- Report: which pages passed, which had differences, what the differences were
- Differences from `.preprocess()` transforms (e.g., string[] → GalleryImage[]) are expected and must be documented

**Step 3: Round-trip test**
- For 10 reference pages (covering all 22 section types, multi-language, blog posts), run: `get_full_page()` → `import_full_page()` into a fresh page → `get_full_page()` on the new page → diff the two outputs
- The outputs must be identical (proving import/export is lossless)

**Step 4: Parallel-run data sync rule**
- During the parallel-run window (old + new services both live), designate the old app as the **write primary**
- The new app reads from the new schema but does NOT write
- Users continue editing in the old app; a periodic sync job (or change-data-capture via Supabase realtime) propagates edits from `pages_legacy` → new tables
- Only after DNS cutover does the new app become the write primary
- If a user edits in the old system during the parallel window, the sync must capture it — define the sync lag SLA (e.g., < 30 seconds)

**Step 5: Rollback verification**
- Verify that renaming tables back (`pages` ↔ `pages_legacy`) restores the old app to working state
- This is the "undo" button if the migration goes wrong

### If Killed: Backport Artifacts

Phases 0-4 produce artifacts that can be backported to the current app:
- Zod schemas (import and validate at boundaries)
- Zustand stores (run alongside existing Context)
- Server middleware (auth, authorization, rate-limit, CORS, CSP)
- Security utilities (SafeHtml, sanitize, SSRF protection)
- Two-service split (web + worker) with pg-boss queue and R2 artifact cache
- `export_jobs` table + async export flow

### Scope Creep Prevention

**Phases 5-9 must be PURE PARITY. Zero new features.** Improvements go on a separate backlog for after cutover. The only exceptions are:
- Security fixes (XSS, IDOR, rate limiting) — these are not features, they are defects
- UX protections (beforeunload, delete confirmation) — these are missing safety nets

### Anti-Patterns (BANNED from Day One)

| # | Pattern | Why | Enforcement |
|---|---------|-----|-------------|
| 1 | `any` type | Defeats the entire type system rewrite | ESLint `no-explicit-any: error` |
| 2 | `as any` or `as unknown as T` | Same — backdoor around type safety | ESLint `no-unsafe-assignment: error` |
| 3 | `dangerouslySetInnerHTML` without `SafeHtml` | XSS vector — the reason for this rewrite | ESLint `react/no-danger: warn` + custom rule |
| 4 | `console.log` in production code | Unstructured, unleveled, leaks PII | ESLint `no-console: error` |
| 5 | `JSON.parse(JSON.stringify(obj))` for cloning | Drops undefined, Date, Map, Set, RegExp | Use `structuredClone()` or Immer |
| 6 | Magic strings for section types | Typos create silent failures | Use `SECTION_TYPES.ABOUT` constant |
| 7 | Direct `localStorage.getItem/setItem` | Throws in Safari private mode, quota exceeded | Use `lib/storage.ts` wrapper |
| 8 | Inline sub-components inside other components | Recreates definition every render, breaks React.memo | Extract to separate file |
| 9 | Spreading `...content` in onChange callbacks | O(n) copy on every keystroke for large objects | Use Immer targeted mutations |
| 10 | Section updates by array index | Index becomes stale during drag-and-drop | Always use section ID |
| 11 | Upload logic in component files | Duplicated across 4+ components currently | Use `useImageUpload` hook |
| 12 | `process.exit()` as memory management | Kills in-flight requests; two-service split eliminates the need | Use graceful shutdown; worker restarts are safe by design |
| 13 | `req.body as SomeType` without validation | No runtime safety | Use Zod middleware |
| 14 | Hardcoded default values in component props | Defaults must match between editor and renderer | Use `constants/defaults.ts` |
| 15 | Importing from store/ in `components/public/` | Public components must be prop-driven for export | ESLint `no-restricted-imports` rule |

### Naming Conventions

| Entity | Convention | Example |
|--------|-----------|---------|
| Component files | PascalCase | `AboutSection.tsx` |
| Hook files | camelCase with `use` prefix | `useImageUpload.ts` |
| Schema files | kebab-case | `section-content.ts` |
| Store files | kebab-case with `-store` suffix | `editor-store.ts` |
| Utility files | camelCase | `colorUtils.ts` |
| Constants | UPPER_SNAKE_CASE | `MAX_HISTORY`, `SECTION_TYPES` |
| Zod schemas | camelCase with `Schema` suffix | `aboutContentSchema` |
| Types (inferred) | PascalCase | `type AboutContent = z.infer<typeof aboutContentSchema>` |

### Import Order

```typescript
// 1. React/framework
import { useState } from 'react';
// 2. Third-party
import { z } from 'zod';
// 3. Internal stores
import { useEditorStore } from '@/store/editor-store';
// 4. Internal hooks
import { useImageUpload } from '@/hooks/useImageUpload';
// 5. Internal components
import { SafeHtml } from '@/components/shared/SafeHtml';
// 6. Internal utilities/constants/schemas
import { SECTION_TYPES } from '@/constants/section-types';
// 7. Types (always last, always `import type`)
import type { Section } from '@/types';
```

Enforce with `eslint-plugin-import-x` + `@typescript-eslint/consistent-type-imports`.

### PR Checklist (Code Review)

Every PR must verify:
1. [ ] No new `any` — `npm run lint` passes
2. [ ] Any `dangerouslySetInnerHTML` goes through `SafeHtml`
3. [ ] Any new API endpoint has auth + authorization + rate limiting
4. [ ] Any user input validated with Zod (`.strict()` mode to strip unknown fields)
5. [ ] Any server-side URL fetch validated against SSRF blocklist
6. [ ] Any logged data has PII redacted
7. [ ] Component under 200 lines (or justified exemption)
8. [ ] Constants in `constants/`, not inline
9. [ ] Tests with > 80% coverage for new code
10. [ ] `vitest-axe` on new public components

---

## 13. Verification

### Per-Phase Verification

After each phase:
1. `npm run typecheck` — zero errors
2. `npm run lint` — zero warnings
3. `npm run test` — all tests pass, coverage threshold met
4. `npm run build` — bundle size within budget
5. Manual check: feature works in browser

### Final Verification (Before Cutover)

1. Create a page with all 22 section types — verify rendering
2. Edit each section, verify live preview updates synchronously
3. Save, reload, verify persistence
4. Undo 30 times, verify full history
5. Export to GitHub (private repo), verify static site builds
6. Test form submission with all 8 field types + spam protection
7. Test multi-language: add language, translate, switch, verify public site
8. Test `beforeunload` on tab close with unsaved changes
9. Test section deletion confirmation dialog
10. Test concurrent edit detection (two tabs)
11. XSS test: inject `<script>alert(1)</script>` in every section type — no alert in any
12. IDOR test: User A cannot access User B's pages via API
13. Rate limit test: 11th export request in 1 hour returns 429
14. Performance: all metrics within budget
15. Accessibility: keyboard navigation through entire editor workflow
16. Export output diff: compare with current pipeline for 10 reference pages
