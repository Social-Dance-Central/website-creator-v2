# CTO Technical Review

## Summary

Review of tech stack decisions, architecture patterns, developer experience, and technical debt prevention strategies. The plan is technically sound with several areas that needed strengthening.

## 1. Tech Stack Decisions

### Keep React + Vite + Express: Correct

- **Next.js/Remix**: This is a SPA editor that generates static sites for export. No SSR requirement. Framework opinions would fight the architecture.
- **tRPC**: Considered but rejected — 6 endpoints don't justify the overhead. Instead, create a thin `api/client.ts` with shared Zod response schemas.
- **Express 5**: Already in use, async error handling built in. Switching frameworks for 6 routes yields zero benefit.

### Zustand: Correct Choice

- Document-editor pattern (single large Page tree) suits a single store with Immer
- Redux Toolkit adds ceremony for what is fundamentally one document store
- Jotai would fragment the Page into many atoms, making cross-document undo/redo much harder
- **Important**: Use `createStore` pattern (not `create`) for testability and future multiple-instance support

### Monorepo: Not Yet

Single package is correct. Shared surface between client/server is just Zod schemas. Reconsider only when a second consumer appears (CLI tool, preview service).

## 2. Architecture Recommendations (Added to Plan)

### zundo Performance

With 100+ sections, a Page object could be 500KB-1MB. 30 snapshots = 15-30MB undo history.
- **Added**: `partialize` option to exclude blob-heavy fields
- **Consider**: diff-based undo (store patches, not full snapshots) via zundo's `handleSet` option

### Export Pipeline Isolation

Originally proposed `worker_threads`. **Upgraded to two-service split** based on the export pipeline ADR (pg-boss + R2 artifacts). This is strictly better: eliminates the process.exit() hack, enables horizontal scaling, and provides crash recovery.

### Unknown Section Type Fallback

**Added to plan**: `unknownSectionSchema` catch-all that preserves data and renders a placeholder. Prevents crashes when future versions add new section types.

## 3. Developer Experience

### Consistency Enforcement
- **Added**: File-size lint rule for the 200-line component limit
- **Added**: `@typescript-eslint/strict-type-checked` preset
- **Added**: Barrel-free imports (no `index.ts` in component directories)

### Section Code Generator
- **Added**: `scripts/new-section.ts` scaffolds 5 files (schema, editor, renderer, registry entries, tests)

### Storybook
- Recommended for `src/components/public/` only (pure components, visual regression testing)
- Skip for editor components (too dependent on Zustand stores and TipTap)

## 4. Technical Debt Prevention

### TypeScript Config
The root cause of the current 748 `any` types is `tsconfig.json` with:
```json
"noImplicitAny": false,
"noUnusedParameters": false,
"strictNullChecks": false
```
**Added to plan**: `"strict": true` with no individual overrides.

### Patterns BANNED

| Pattern | Enforcement |
|---------|-------------|
| `as any` or `as unknown as T` | `@typescript-eslint/no-unsafe-*` rules |
| `dangerouslySetInnerHTML` without SafeHtml | Custom ESLint rule |
| `console.log` in production | `no-console: error` |
| `useEffect` for derived state | `eslint-plugin-react-compiler` |
| Mutating function parameters | `@typescript-eslint/prefer-readonly-parameter-types` |

## 5. Missing Concerns (Added to Plan)

- **Sentry** for error tracking (free tier) — added to Phase 0 dependencies
- **CI pipeline** (typecheck + lint + test + build + bundle size) — added to Phase 0
- **Bundle size budget** (300KB gzip editor, 150KB gzip exported sites) — added
- **API route prefix** `/api/v1/` from day one — added to Phase 4
- **Browser support**: ES2020+ target in export scaffold's Vite config
- **WCAG 2.1 AA** as accessibility target — added to Phase 10
