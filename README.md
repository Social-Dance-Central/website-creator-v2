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

- [Publish / Export pipeline](docs/publish-export-pipeline.md) — how Publish generates a site and pushes it to GitHub, the two-service Railway topology, required env vars, and the operational gotchas (read before touching the export worker, GitHub integration, or deploy config).

## Status

Phase 2 — schemas, stores, and Supabase scaffolding in place; editor UI and API routes still to come.
