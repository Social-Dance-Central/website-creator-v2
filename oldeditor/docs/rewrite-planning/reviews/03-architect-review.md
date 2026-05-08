# Lead Architect Design Review

## Summary

Code-level architecture review focusing on the type system, component patterns, state management, and export pipeline design. Found several areas where the plan was underspecified or would hit edge cases.

## 1. Type System: Two-Layer Design

### Critical Finding

The current `Section` interface has `type` on the **envelope**, not on `SectionContent`. A naive discriminated union on `SectionContent` would require duplicating `type` inside content, mismatching the database schema.

### Solution (Added to Plan)

Two-layer design: discriminant `type` on the section envelope, content as a typed payload:

```typescript
const sectionSchema = z.discriminatedUnion('type', [
  baseSectionSchema.extend({ type: z.literal('about'), content: aboutContentSchema }),
  baseSectionSchema.extend({ type: z.literal('gallery'), content: galleryContentSchema }),
  // ...
]);
```

### Translation Edge Case

Translations use `Record<string, Partial<SectionContent>>` keyed by section ID. Full type safety on translations would require knowing the section type at the translation object level. **Pragmatic solution**: keep translations loosely typed, validate at merge time using the parent section's type discriminant.

### Shared Fields

Fields like `title`, `alignment` appear across multiple section types. **Decision**: Duplicate in each content schema (< 10 fields). Use mixin schemas only for the section envelope (background, navigation, divider — shared across all types).

## 2. Component Architecture

### 200-Line Rule: Where It Breaks

| Component | Current Lines | Proposed Split |
|-----------|--------------|----------------|
| RichTextEditor | 921 | RichTextEditor (~150) + Toolbar (~120) + MenuBar (~80) + useRichTextConfig hook |
| EditorLayout | 425 | EditorLayout (~150) + EditorToolbar (~120) + FullScreenPreview (~50) |
| FormEditor | 479 | FormEditor (~200) + SortableField (~150) + SpamProtectionSettings (~80) |
| EnhancedGalleryEditor | 606 | EnhancedGalleryEditor (~200) + GallerySettingsPanel (~150) + GalleryImageList (~120) + useImageUpload hook |

### Section Registry Pattern

Replace 22-case switch statement with a Map registry + `React.lazy` for code-splitting:

```typescript
const registry = new Map<SectionType, LazyExoticComponent<...>>([
  ['about', lazy(() => import('./AboutSection'))],
  // ...
]);
```

### Preview Architecture: Keep Portal-into-Iframe

The plan originally mentioned "iframe with message passing." **Corrected**: preserve the current `createPortal` into iframe pattern. Benefits:
- Zero serialization overhead
- Synchronous React rendering through the portal
- CSS isolation without cross-origin complexity

## 3. State Management

### Store Split: Correct

Three stores (editor, UI, auth) with clear responsibilities. Editor store uses `zundo` temporal middleware for undo/redo.

### Save-During-Edit Race Condition

**Added to plan**: On save start, snapshot temporal index. On save success, only mark that index as saved — never replace page state with server response.

### Section Updates by ID, Not Index

**Added to plan**: Array index becomes stale during drag-and-drop. Always use section ID for updates.

### Store Selector Boundaries

| Component Type | Store Access |
|---------------|-------------|
| Editor toolbar | Direct `useEditorStore` access |
| Section editors | Narrow selector by section ID |
| Public rendering | Props only (no store access) |
| UI primitives | Props only |

## 4. Export Pipeline: Swap File Pattern

### Current Pattern (Fragile)

String replacement in `file-collector.ts` — renames files and does text replacement in content. Breaks silently on rename.

### Improved Pattern (Added to Plan)

Build-time path aliasing via Vite `resolve.alias` in the generated config. Both versions export the same interface (enforced by shared type). File collector copies everything; Vite resolves at build time.

## 5. Anti-Patterns Codified (15 Rules)

1. No `any` type
2. No `JSON.parse(JSON.stringify())` for cloning — use `structuredClone()` or Immer
3. No `dangerouslySetInnerHTML` without SafeHtml
4. No magic strings for section types
5. No direct `localStorage.getItem/setItem` without try/catch
6. No `console.log` in production code
7. No inline sub-components inside other components
8. No spreading `...content` in onChange callbacks
9. No index-based section updates
10. No upload logic in component files
11. No hardcoded defaults in component props
12. No importing from store/ in components/public/
13. No `process.exit()` as memory management
14. No `req.body as SomeType` without Zod validation
15. No `as any` or `as unknown as T` type assertions

## 6. Naming and Import Conventions

Defined explicit conventions for files, components, hooks, stores, schemas, constants, and types. Import order enforced via `eslint-plugin-import-x`.
