# theneweditor

The new editor for Social Dance Central — a full-stack website builder for dance businesses.

## Stack

**Editor (browser)**

- React 19 + TypeScript + Vite
- Zustand (editor state, a synced view of the page's Y.Doc) + Yjs and Hocuspocus (real-time
  collaboration, the editor's only save path; undo/redo is a `Y.UndoManager`)
- Tailwind 4 + shadcn/ui — the underlying primitives are [`@base-ui/react`](https://base-ui.com),
  not Radix; the editor's own chrome is a separate token layer (`src/chrome.css`)
- Tiptap (rich-text editing)
- `@tanstack/react-query` — provider wired in `src/App.tsx`/`src/lib/query-client.ts`;
  `useQuery` is called in two places, `src/hooks/editor/use-export.ts` and
  `src/components/editor/LivePreview.tsx`

**Web server (`server/web/`)**

- Express, helmet, `express-rate-limit`, Zod-validated environment and request bodies
- Supabase (auth, Postgres, row-level security)

**Collaboration server (`server/collab/`)**

- Hocuspocus (Yjs) websocket server: authorizes each connection, persists every page's Y.Doc to the
  `page_ydoc` table and projects it into the normalized page tables. `POST /api/flush` is the
  publish barrier. Single replica.

**Publish/export worker (`server/worker/`)**

- pg-boss (Postgres-backed job queue) — export generation and GitHub push, video transcode, image
  variants
- Cloudflare R2 via `@aws-sdk/client-s3` (media and its image variants)
- sharp (image variants) and ffmpeg (video transcode)

**Exported sites and app mode**

- An export is a standalone Vite/React project, prerendered to static HTML at build time, with its
  own Express `server.js` (contact forms, canonical-host redirect, and in app mode push and
  live-score endpoints). Templates: `server/worker/templates/`; dependencies and `Dockerfile`:
  `server/worker/export-package/`.
- **App mode** publishes the site as an installable festival app (PWA): schedule, My schedule,
  Notifications, Teams & scores, QR code wristbands and Accounts are admin-toggled app plugins
  (`server/shared/app-plugins.ts`). Each festival has its own Supabase project, the app backend
  (`supabase-app/`), separate from the editor's database.

**Deployment** — three Railway services built from one `Dockerfile` and defined in
`.railway/railway.ts`: **web** (`npm run start:web`, editor + API), **worker**
(`npm run start:worker`) and **collab** (`npm run start:collab`).

**Cross-cutting**

- Zod (schema validation), pino (structured JSON logs), Sentry (errors), Resend (transactional
  email), Vitest (testing)

## Getting started

Prerequisites: Node 24, Docker, and the Supabase CLI.

```bash
npm install
npm run setup:local  # start and seed the local Supabase stack
npm run dev:collab:local  # collaboration server on :1234 (the editor edits and publishes through it)
npm run dev:local    # development server at http://localhost:8080 (second terminal)
```

Run `npm test`, `npm run typecheck`, `npm run build`, `npm run lint`, and `npm run graph:check`
before submitting changes.

## Documentation

- [`AGENTS.md`](AGENTS.md) — agent/contributor guide: running locally, querying the committed
  codebase graph, reusing the shared editor-chrome kit, and the "Adding a new section type" runbook.
- [`docs/GLOSSARY.md`](docs/GLOSSARY.md) — one-line definitions for terms used across the docs and
  codebase (chrome vs site tokens, Surface A/B, panels, sections, and more).
- [Codebase knowledge graph](docs/codebase-graph/knowledge/HANDOFF.md) — how to traverse the
  committed graph (files, symbols, endpoints, edges, per-file prompts);
  [`INSIGHTS.md`](docs/codebase-graph/knowledge/INSIGHTS.md) is the
  architecture overview + known risks.
- [`supabase/README.md`](supabase/README.md) — which migration currently owns each database
  function, RLS policy, and enum, plus the contract of the collab projection that writes the page
  tables.
- [`supabase-app/README.md`](supabase-app/README.md) — the per-festival app backend (a separate
  Supabase project for attendees, push subscriptions, announcements and scores), its schema versions
  and how an admin installs it.
- [Publish / Export pipeline](docs/publish-export-pipeline.md) — the publish barrier (collab sync and
  flush), how an export is generated and pushed to GitHub, the three-service Railway topology
  (web, worker, collab), required env vars, and the operational gotchas (read before touching the
  export worker, GitHub integration, or deploy config).
- [`docs/recovery-and-release.md`](docs/recovery-and-release.md) — backups, migration preflight and
  release order, rollback, and the deliberate policy exceptions.
- [`docs/LOCAL_DEVELOPMENT.md`](docs/LOCAL_DEVELOPMENT.md) — running the editor against a local
  Supabase stack.
- [`docs/history/`](docs/history/) — point-in-time audits (historical); do not treat open items in
  them as current.

## Status

Live — the full editor UI, Express API (`/api/v1`), the collaboration server, and the
publish/export worker (site generation → GitHub) are all in place. Architecture and known risks: see
[`INSIGHTS.md`](docs/codebase-graph/knowledge/INSIGHTS.md).
