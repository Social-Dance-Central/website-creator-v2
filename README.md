# theneweditor

The new editor for Social Dance Central — a full-stack website builder for dance businesses.

## Stack

- React 19 + TypeScript + Vite + Express
- Zustand + zundo (state management with undo/redo)
- Supabase (auth and database)
- Tailwind 4 + shadcn/ui
- Zod (schema validation)
- Vitest (testing)

## Getting started

Prerequisites: Node 24, Docker, and the Supabase CLI.

```bash
npm install
npm run setup:local  # start and seed the local Supabase stack
npm run dev:local    # development server at http://localhost:8080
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
- [Publish / Export pipeline](docs/publish-export-pipeline.md) — how Publish generates a site and pushes it to GitHub, the two-service Railway topology, required env vars, and the operational gotchas (read before touching the export worker, GitHub integration, or deploy config).
- [`docs/history/`](docs/history/) — point-in-time audits (historical); do not treat open items in
  them as current.

## Status

Live — the full editor UI, Express API (`/api/v1`), and the publish/export worker (static-site
generation → R2 + GitHub) are all in place. Architecture and known risks: see
[`INSIGHTS.md`](docs/codebase-graph/knowledge/INSIGHTS.md).
