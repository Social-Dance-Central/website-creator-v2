# External Integrations

**Analysis Date:** 2026-02-25

## APIs & External Services

**GitHub (App-based):**
- GitHub REST API v3 - Repository creation, file push, branch management
  - SDK/Client: `jose` for JWT signing; native `fetch` for API calls
  - Auth: GitHub App JWT (RS256) signed with private key, exchanged for installation access token
  - Credentials: `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` (RSA PEM), `GITHUB_APP_INSTALLATION_ID`
  - Implementation: `server/lib/github-auth.ts` (JWT generation, token exchange), `server/lib/github-push.ts` (blob/tree/commit/ref operations)
  - Key endpoints used: `POST /app/installations/:id/access_tokens`, `GET /installation/repositories`, `POST /repos/:owner/:repo/git/blobs`, `POST /repos/:owner/:repo/git/trees`, `POST /repos/:owner/:repo/git/commits`, `PATCH /repos/:owner/:repo/git/refs/heads/:branch`
  - Push strategy: Complete tree snapshot per push (no `base_tree`) — previous files are replaced each export

**Resend (Email):**
- Transactional email for form submission notifications
  - SDK/Client: `resend@^6.9.1` (`import { Resend } from "resend"`)
  - Auth: `RESEND_API_KEY` environment variable
  - From address: `RESEND_FROM_EMAIL` env var, defaults to `noreply@socialdancecentral.com`
  - Implementation: `server/index.ts` — `POST /api/submit-form` route
  - Usage: HTML emails sent when visitors submit forms on published sites. No database writes — email only.

**TicketTailor (Widget embed):**
- Third-party ticketing widget rendered on published landing pages
  - Integration type: Shortcode-based embed (`[tt-event id="xxx" organizer="yyy"]`)
  - No API key required — client-side script injection only
  - Implementation: `src/components/public/sections/TicketTailorSection.tsx`, editor in `src/components/editor/section-editors/TicketTailorEditor.tsx`
  - Exported sites embed TicketTailor scripts directly in generated HTML

**Google Fonts:**
- Dynamic font loading for custom font selection
  - Usage: `src/hooks/public/useDocumentHead.ts` injects a `<link>` tag to `fonts.googleapis.com/css2` based on the page's font settings
  - No API key required

## Data Storage

**Databases:**
- Supabase (PostgreSQL) — primary data store
  - Connection: `VITE_SUPABASE_URL` (client) / `VITE_SUPABASE_URL` (server via `process.env`)
  - Fallback hardcoded URL: `https://kgwgrwccacnalruiimge.supabase.co`
  - Client: `@supabase/supabase-js@^2.76.1`
  - Client-side instance: `src/lib/supabase/externalClient.ts` — used by all React components
  - Server-side instance: `server/index.ts` — used only for JWT validation (`supabase.auth.getUser()`)
  - Supabase project ID (CLI): `xqbjzqotwtioalmpaxfi` (in `supabase/config.toml`)
  - Key tables: `pages` (full page config as JSONB sections), `user_roles` (admin RBAC), `blogs`, `blog_posts`
  - Row Level Security: enforced — users can only access their own pages; admins bypass via `user_roles` check

**File Storage:**
- Supabase Storage — media file hosting
  - Buckets used:
    - `event-images` — hero images, logos, section images (`src/components/editor/ImageUpload.tsx`, `MultiImageUpload.tsx`)
    - `downloads` — downloadable files PDF/docs (`src/components/editor/FileUpload.tsx`)
    - `event-images` also used for video uploads (`src/components/editor/VideoUpload.tsx`)
    - Rich text editor image uploads go to `event-images` (`src/components/editor/RichTextEditor.tsx`)
  - All uploads produce public URLs via `supabase.storage.from(bucket).getPublicUrl(path)`

**In-Memory Cache:**
- `server/lib/export-cache.ts` — UUID-keyed in-memory store for generated export files
  - Lifetime: between `POST /api/generate-webapp` and `POST /api/github-push` (short-lived)
  - Lost on server restart — intentional design
  - Also used by `GET /api/export-files/:exportId` for ZIP download flow

**Browser Storage:**
- `localStorage` — Supabase auth session persistence, language preference (`usePublicLanguage`), cookie consent (`CookieConsent`), auto-backup (`src/lib/autoBackupStorage.ts`)
- Auto-backup stores editor sections in localStorage keyed by page ID (`src/hooks/editor/useAutoBackup.ts`)

## Authentication & Identity

**Auth Provider:**
- Supabase Auth — email/password authentication
  - Implementation: `src/contexts/AdminContext.tsx` (admin role check), `src/lib/supabase/externalClient.ts` (auth client config)
  - Session: JWT tokens stored in localStorage, auto-refreshed by Supabase client
  - Server validation: `requireAuth` middleware in `server/index.ts` calls `supabase.auth.getUser(token)` to validate Bearer tokens on protected routes
  - Admin check: queries `user_roles` table with `role = 'admin'` filter (RLS-protected)
  - Auth callback route: `src/pages/AuthCallback.tsx`

**Protected Routes:**
- `POST /api/generate-webapp` — requires Bearer JWT
- `POST /api/github-push` — requires Bearer JWT
- `POST /api/check-repo` — requires Bearer JWT
- `GET /api/export-files/:exportId` — requires Bearer JWT
- `POST /api/submit-form` — public (no auth)
- `GET /api/health` — public (no auth)

## Monitoring & Observability

**Error Tracking:**
- Not detected — no Sentry, Datadog, or similar SDK

**Logs:**
- `console.log` / `console.error` / `console.warn` throughout server code with structured prefixes (e.g., `[auth]`, `[api]`, `[github-push]`)
- Railway platform captures stdout/stderr for log aggregation

## CI/CD & Deployment

**Hosting:**
- Railway — production deployment target
  - Server: Express on `PORT` env var (default 8080)
  - Serves compiled server-dist/ + built dist/ static files

**CI Pipeline:**
- Not detected — no GitHub Actions, CircleCI, or similar config files present

**Build Process:**
- Client: `vite build` outputs to `dist/`
- Server: `tsc -p server/tsconfig.json` outputs to `server-dist/`
- Production start: `node server-dist/index.js`

## Environment Configuration

**Required env vars:**
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase anon/publishable key
- `GITHUB_APP_ID` — GitHub App numeric ID
- `GITHUB_APP_PRIVATE_KEY` — RSA private key PEM (PKCS#1 or PKCS#8; PKCS#1 auto-converted)
- `GITHUB_APP_INSTALLATION_ID` — GitHub App installation ID
- `RESEND_API_KEY` — Resend email API key
- `RESEND_FROM_EMAIL` — Sender address (defaults to `noreply@socialdancecentral.com`)
- `PORT` — Server port (defaults to 8080)
- `NODE_ENV` — `development` | `production`

**Secrets location:**
- Railway environment variables (production)
- Local `.env` file (not present in repo; not committed)
- Fallback Supabase credentials hardcoded in `src/lib/supabase/externalClient.ts` and `server/config/env.ts` for development without env vars

## Webhooks & Callbacks

**Incoming:**
- None detected — no webhook endpoints registered in the Express server

**Outgoing:**
- GitHub API — file push on `POST /api/github-push` (outgoing HTTPS to `api.github.com`)
- Resend API — email send on `POST /api/submit-form` (outgoing HTTPS to Resend)

## Export / Static Site Generation

**Website Export Flow:**
1. Client calls `POST /api/generate-webapp` with full page data
2. Server generates static HTML/CSS/JS files via `server/lib/webapp-generator.ts`
3. Files stored in memory cache with UUID key (`server/lib/export-cache.ts`)
4. Client calls `POST /api/github-push` with exportId + repo name
5. Server retrieves cached files, pushes to GitHub via Git Data API
6. Cache entry deleted after successful push
7. Alternatively: client calls `GET /api/export-files/:exportId` to download ZIP via jszip

**File Collection:**
- `server/lib/file-collector.ts` — scans `src/lib/public/` and `src/hooks/public/` dirs for exportable files (no allowlist, all files included)
- `server/lib/media-embedder.ts` — embeds media files in exports
- Export swap files: `src/hooks/export-swaps/useFormSubmitStatic.ts` replaces `useFormSubmit` at export time

---

*Integration audit: 2026-02-25*
