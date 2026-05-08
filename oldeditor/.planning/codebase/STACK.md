# Technology Stack

**Analysis Date:** 2026-02-25

## Languages

**Primary:**
- TypeScript 5.8 - All source code (client + server). Strict mode off in app tsconfig; strict mode on in server tsconfig.
- TSX (JSX in TypeScript) - React component files throughout `src/`

**Secondary:**
- JavaScript - Config files (`eslint.config.js`, `postcss.config.js`)
- CSS - `src/index.css` (custom animations, CSS variables, design tokens)
- SQL - Supabase migration files in `supabase/migrations/`

## Runtime

**Environment:**
- Node.js v25.6.0 (development machine; no `.nvmrc` present — version not pinned)
- Browser (React SPA in `src/`)

**Package Manager:**
- npm 11.8.0
- Lockfile: `package-lock.json` present

## Frameworks

**Core:**
- React 19 (`react@^19.0.0`, `react-dom@^19.0.0`) - SPA UI
- Express 5 (`express@^5.2.1`) - API server (async error handling built in)
- React Router v7 (`react-router-dom@^7.13.0`) - Client-side routing
- Vite 6 (`vite@^6.0.7`) - Build tool and dev server; React SWC plugin for fast transpilation

**Testing:**
- Vitest 4 (`vitest@^4.0.15`) - Test runner
- Testing Library (`@testing-library/react@^16.3.0`, `@testing-library/dom@^10.4.1`, `@testing-library/user-event@^14.6.1`) - Component testing
- jest-dom matchers (`@testing-library/jest-dom@^6.9.1`) - DOM assertions
- vitest-axe (`^0.1.0`) - Accessibility assertions
- jsdom (`^28.0.0`) - Browser environment for tests
- Coverage: v8 provider (`@vitest/coverage-v8@^4.0.18`), thresholds: lines 70%, branches 60%, functions 70%, statements 70%
- Config: `vitest.config.ts`, setup: `src/test/setup.ts`

**Build/Dev:**
- `@vitejs/plugin-react-swc@^3.11.0` - Fast React transformation via SWC
- `tsx@^4.21.0` - TypeScript execution for server dev (replaces ts-node)
- `lovable-tagger@^1.1.11` - Dev-only Vite plugin (component tagging, loaded only when `mode === "development"`)
- PostCSS (`postcss@^8.5.6`) with autoprefixer - CSS processing pipeline
- Config: `vite.config.ts`, `postcss.config.js`

## Key Dependencies

**UI Components:**
- shadcn/ui (via `components.json`) - Component library built on Radix UI primitives; slate base color, CSS variables mode
- Radix UI primitives - Full suite: accordion, dialog, dropdown-menu, select, tabs, popover, slider, switch, toast, tooltip, etc.
- `lucide-react@^0.469.0` - Icon library
- `class-variance-authority@^0.7.1`, `clsx@^2.1.1`, `tailwind-merge@^2.6.0` - Utility helpers for Tailwind class composition
- `next-themes@^0.4.6` - Dark/light mode (class-based)
- `sonner@^1.7.4` - Toast notifications
- `vaul@^1.1.2` - Drawer component
- `react-resizable-panels@^2.1.9` - Resizable panel layout (editor)
- `react-day-picker@^9.10.0` - Date picker
- `react-hook-form@^7.71.1` - Form state management

**Styling:**
- Tailwind CSS 3.4 (`tailwindcss@^3.4.17`) - Utility-first CSS; dark mode via class
- `tailwindcss-animate@^1.0.7` - Tailwind animation utilities
- `@tailwindcss/typography@^0.5.16` - Prose typography plugin
- Config: `tailwind.config.ts`; CSS custom animations defined in `src/index.css` (NOT in Tailwind config)
- Fonts: Open Sans (body), Unbounded (headings) — configured in `tailwind.config.ts` fontFamily

**Rich Text:**
- TipTap 3 (`@tiptap/react@^3.16.0`, `@tiptap/starter-kit@^3.16.0`) - Rich text editor
- TipTap extensions: color, image, link, text-align, text-style, underline

**Drag and Drop:**
- dnd-kit (`@dnd-kit/core@^6.3.1`, `@dnd-kit/sortable@^10.0.0`, `@dnd-kit/utilities@^3.2.2`) - Section drag-and-drop in editor

**State Management:**
- TanStack Query / React Query 5 (`@tanstack/react-query@^5.90.20`) - Server state
- React Context - `AdminContext` (auth/admin status), `EditorLanguageContext` (i18n)

**Auth:**
- `@supabase/supabase-js@^2.76.1` - Supabase client; JWT session management with localStorage persistence

**GitHub Integration:**
- `jose@^6.1.3` - JWT signing library for GitHub App authentication (RS256); handles PKCS#1 → PKCS#8 conversion

**Email:**
- `resend@^6.9.1` - Transactional email sending

**Utilities:**
- `date-fns@^4.1.0` - Date formatting/manipulation
- `jszip@^3.10.1` - ZIP file generation for client-side export download
- `dompurify@^3.3.1` - HTML sanitization (rich text, embed content)

## Configuration

**TypeScript — Three configs:**
- `tsconfig.json` - Root references to app + node configs; `@/*` path alias to `src/`; non-strict (noImplicitAny: false, strictNullChecks: false)
- `tsconfig.app.json` - Client app; target ES2020, bundler module resolution, noEmit true, non-strict
- `server/tsconfig.json` - Server only; target ES2022, NodeNext module resolution, outDir `../server-dist`, strict: true

**Path Alias:**
- `@` resolves to `src/` in both Vite config (`vite.config.ts`) and TypeScript configs

**Environment:**
- No `.env` files committed; all secrets via process environment variables
- Client-side env: `VITE_*` prefix (Vite loads at build time)
- Server-side env: read at runtime via `process.env`
- Fallback Supabase URL/key hardcoded in `src/lib/supabase/externalClient.ts` and `server/config/env.ts`

**Key env vars required:**
- `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase project (falls back to hardcoded external instance)
- `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` / `GITHUB_APP_INSTALLATION_ID` — GitHub App credentials
- `RESEND_API_KEY` / `RESEND_FROM_EMAIL` — Email sending
- `PORT` — Server port (defaults to 8080)
- `NODE_ENV` — `development` | `production`

**Build:**
- Client: `vite build` → `dist/`
- Server: `tsc -p server/tsconfig.json` → `server-dist/`
- Combined: `npm run build`
- Dev server: `tsx server/index.ts` (Express + Vite HMR in one process on port 8080)

## Platform Requirements

**Development:**
- Node.js (no version pinned; v25 used locally)
- npm 11+
- JSON body limit: 50MB (for page data with embedded images)

**Production:**
- Deployed to Railway
- Express serves `dist/` static files with SPA fallback + API routes
- Export cache is in-memory (lost on server restart) — by design, exports are short-lived

---

*Stack analysis: 2026-02-25*
