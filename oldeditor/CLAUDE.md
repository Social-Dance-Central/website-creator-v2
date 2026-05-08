# Social Dance Central — Website Creator

## Overview

Full-stack website builder (React + Vite + TypeScript + Express) for creating landing pages for dance businesses. Editor UI with live preview, Supabase auth, GitHub export via GitHub App, and form submission via Resend email.

## Tech Stack

- **Framework**: React 19 + TypeScript 5.8 + Vite 6
- **Styling**: Tailwind CSS 3.4 + shadcn/ui (Radix UI primitives) + tailwindcss-animate
- **Routing**: React Router v7 (react-router-dom)
- **State**: React Query (TanStack), React Context (AdminContext, EditorLanguageContext)
- **Rich Text**: TipTap (starter-kit + extensions: color, image, link, text-align, underline)
- **Drag & Drop**: dnd-kit (core + sortable)
- **Server**: Express 5 + tsx (dev), compiled to server-dist/ (prod)
- **Auth**: Supabase (JWT validation, `@supabase/supabase-js`)
- **GitHub Export**: GitHub App (installation tokens via `jose` JWT signing)
- **Email**: Resend (form submission notifications)
- **Deployment**: Railway

## Project Structure

```
src/
  pages/              # Route components (Index, Edit, SignIn, AuthCallback, Blog, BlogPost, PagePreview, SectionPage, NotFound)
  components/
    ui/               # shadcn/ui primitives
    editor/           # Editor UI: layout, sidebar, panels, section editors, rich text, uploads
      panels/         # Settings editors: content, design, typography, animations, SEO, blog, social links
        sections/     # Section CRUD, drag-drop, toolbar, renderer
      section-editors/  # Per-section-type editors (gallery, etc.)
      section-card/   # Sortable section cards
      __tests__/      # Editor component tests
    public/           # Public-facing components (landing, section rendering)
    NavLink.tsx       # Navigation link component
    PublicLanding.tsx  # Public landing page renderer
    SectionPageContent.tsx
  contexts/           # AdminContext (auth), EditorLanguageContext (i18n)
  hooks/
    public/           # Public hooks — SCANNED for export (no allowlist)
      use-mobile.tsx / use-toast.ts / useDocumentHead.ts / useEffectiveColors.ts
      useFormSubmit.ts / useFormSubmitCore.ts / usePublicLanguage.ts
      usePublicStyles.ts / useStyleSettings.ts
    editor/           # Editor hooks: usePageCRUD, useGitHubPublish, useAutoBackup
    export-swaps/     # Swap files injected at export time (useFormSubmitStatic.ts)
  lib/
    public/           # Public libs — SCANNED for export (no allowlist)
      utils.ts / colorUtils.ts / brandingDefaults.ts / languages.ts
      simpleMarkdown.ts / sectionRenderer.tsx / sectionTypeKeys.ts
      iconUtils.ts / markdownParser.ts / urlUtils.ts
    supabase/         # Supabase client (+ externalClient.ts)
    csv/              # CSV utilities
    sectionTypes.ts   # Section type definitions
    websiteExporter.ts / githubExporter.ts
    sectionJsonExporter.ts / sectionJsonParser.ts
    slugUtils.ts / pageFields.ts / errorUtils.ts
    sectionLayoutMatrix.ts / csvSectionExporter.ts
  integrations/       # External service integrations
  types/              # TypeScript types (page.ts, blog.ts)
  test/               # Test utilities
  assets/             # Static assets
server/
  index.ts            # Express server: API routes + Vite dev middleware / static serving
  lib/
    webapp-generator.ts  # Generates webapp files from page data
    github-push.ts       # Pushes files to GitHub via App installation token
    github-auth.ts       # GitHub App JWT signing + installation token
    export-cache.ts      # In-memory cache for generated exports
    file-collector.ts    # Collects files for export (scans public/ dirs)
    media-embedder.ts    # Embeds media in exports
  templates/          # Export templates
  config/             # Server configuration
  types.ts            # Server-side types
  tsconfig.json       # Server TypeScript config
supabase/             # Supabase config and migrations
scripts/              # Build/utility scripts
docs/                 # Documentation
public/               # Static public assets (branding, icons)
```

## Key Files

| File | Purpose |
|------|---------|
| `vite.config.ts` | Vite config: React SWC, path aliases (`@` → `src/`), lovable-tagger (dev only) |
| `server/index.ts` | Express server: auth middleware, `/api/generate-webapp`, `/api/github-push`, `/api/check-repo`, `/api/submit-form`, `/api/health` |
| `server/lib/github-auth.ts` | GitHub App JWT signing with `jose`, installation token exchange |
| `server/lib/webapp-generator.ts` | Generates static webapp files from editor page data |
| `server/lib/github-push.ts` | Pushes generated files to GitHub repos |
| `server/lib/export-cache.ts` | In-memory UUID-keyed cache for export files (between generate and push) |
| `src/contexts/AdminContext.tsx` | Supabase auth context (login, logout, user state) |
| `src/lib/sectionTypes.ts` | Section type definitions for the page editor |
| `src/lib/websiteExporter.ts` | Client-side website export logic |

## API Routes

| Route | Auth | Purpose |
|-------|------|---------|
| `POST /api/generate-webapp` | JWT | Generate webapp files from page data, store in cache, return exportId |
| `POST /api/github-push` | JWT | Retrieve cached files by exportId, push to GitHub |
| `POST /api/check-repo` | JWT | Check if a GitHub repo exists via GitHub App |
| `POST /api/submit-form` | Public | Send form submission email via Resend |
| `GET /api/health` | Public | Health check |

## Design System

- **Colors**: HSL CSS variables via shadcn/ui theming (`--primary`, `--secondary`, etc.)
- **Fonts**: Open Sans (body), Unbounded (headings) — local variable fonts
- **Dark mode**: class-based (`darkMode: ["class"]`)
- **Border radius**: CSS variable `--radius`
- **Animations**: CSS-defined in `index.css` (fade-in, fade-in-up, pulse-glow, shake, heartbeat, slide-in, zoom-in, sdc-pulse). Only accordion keyframes live in Tailwind config (shadcn/ui dependency).

## Environment Variables

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase config (fallback to hardcoded external instance)
- `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` / `GITHUB_APP_INSTALLATION_ID` — GitHub App credentials
- `RESEND_API_KEY` / `RESEND_FROM_EMAIL` — Email sending
- `PORT` — Server port (default 8080)
- `NODE_ENV` — development / production

## Commands

```bash
npm run dev       # Dev server (Express + Vite HMR) on port 8080
npm run build     # Vite build + compile server TS
npm run start     # Production server from server-dist/
npm run preview   # Build + start (full production preview)
npm run lint      # ESLint
```

## Server Architecture

- **Dev**: Express loads Vite as middleware (`server.middlewareMode`), API routes + HMR in one process
- **Prod**: Express serves `dist/` static files with SPA fallback, API routes stay the same
- **Auth**: Supabase JWT validation middleware (`requireAuth`) on protected endpoints
- **Export flow**: Generate → cache with UUID → push to GitHub → delete cache

## Work Style

Always use `get-shit-done` when working on this project.

## UI/UX Workflow

When modifying UI or UX in this project, always use the `ui-ux-pro-max` skill (`/ui-ux-pro-max`). Use it to review changes, get design recommendations, and ensure consistency with the design system.

## Architecture Doc Workflow

`docs/ARCHITECTURE.md` is the canonical map of this system (routes, data model, export pipeline, integrations, Mermaid diagrams). Agents working in this repo must treat it as load-bearing.

**1. Read first.** At the start of any non-trivial task — multi-file change, refactor, new feature, anything touching `server/`, `src/lib/`, `src/hooks/`, `src/contexts/`, or `supabase/` — open `docs/ARCHITECTURE.md` before making code changes. Trivial edits (typo fixes, copy tweaks, single-file CSS adjustments) are exempt.

**2. Update before PR.** Before running `gh pr create`, if your change touched any of the following, update `docs/ARCHITECTURE.md` in the same PR:

- API routes (§4.2) — added / removed / auth changed
- Data model (§5) — new fields on `Page` / `Section` / `BlogPost`, new section types
- Export pipeline (§8) — `webapp-generator`, `file-collector`, `media-embedder`, `export-cache`, `github-push`
- External integrations (§9) — new SDKs, new env vars, auth changes
- Routing (§3.1), editor tabs (§3.3), or public rendering pipeline (§3.4)
- Mermaid diagrams (§14) whenever any of the above change

**3. Always state impact in PR body.** Every PR description must include one line:

```
Architecture impact: <one-sentence summary>   # when something above changed
Architecture impact: none                     # when nothing above changed
```

A `PreToolUse` hook in `.claude/settings.json` fires on `gh pr create` to remind you of this. The reminder is non-blocking — it's on you to act on it.

## Notes

- Express 5 (not 4) — async error handling built in
- `lovable-tagger` plugin only loads in dev mode
- JSON body limit is 50MB (for page data with embedded images)
- Export cache is in-memory (lost on server restart) — by design, exports are short-lived
- `@` path alias resolves to `src/` in Vite config
- Testing: Vitest + Testing Library (React)
- Supabase has hardcoded fallback URL/key for external instance when env vars missing
- **CSS-first for animations**: All custom animations are defined in `index.css` (which is copied verbatim to exports), NOT in `tailwind.config.ts`. Only `accordion-down/up` (shadcn/ui) stay in Tailwind config. Theme utilities like `fontFamily` and `boxShadow` must be in both Tailwind configs (main + `scaffold.ts` export).
