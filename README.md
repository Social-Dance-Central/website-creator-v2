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

```bash
npm install
npm run dev      # development server
npm run test     # run tests
npm run build    # production build
npm run lint     # lint
```

## Documentation

- [`CLAUDE.md`](CLAUDE.md) — agent/contributor guide: running locally, querying the committed
  codebase graph, reusing the shared editor-chrome kit, and the "Adding a new section type" runbook.
- [Codebase graph + knowledge layer](docs/codebase-graph/knowledge/HANDOFF.md) — how to traverse the
  committed semantic graph; [`INSIGHTS.md`](docs/codebase-graph/knowledge/INSIGHTS.md) is the
  architecture overview + known risks.
- [Publish / Export pipeline](docs/publish-export-pipeline.md) — how Publish generates a site and pushes it to GitHub, the two-service Railway topology, required env vars, and the operational gotchas (read before touching the export worker, GitHub integration, or deploy config).

## Status

Live — the full editor UI, Express API (`/api/v1`), and the publish/export worker (static-site
generation → R2 + GitHub) are all in place. Architecture and known risks: see
[`INSIGHTS.md`](docs/codebase-graph/knowledge/INSIGHTS.md).
