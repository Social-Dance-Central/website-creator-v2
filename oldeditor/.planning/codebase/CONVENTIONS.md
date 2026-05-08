# Coding Conventions

**Analysis Date:** 2026-02-25

## Naming Patterns

**Files:**
- React components: PascalCase, e.g. `EditorLayout.tsx`, `ImageUpload.tsx`, `NavigationHeader.tsx`
- Custom hooks: camelCase prefixed with `use`, e.g. `usePageCRUD.ts`, `useEffectiveColors.ts`, `useAutoBackup.ts`
- Utility/lib files: camelCase, e.g. `colorUtils.ts`, `errorUtils.ts`, `slugUtils.ts`
- Constants files: camelCase, e.g. `sectionTypes.ts`, `brandingDefaults.ts`
- Test files placed in `__tests__/` subdirectory adjacent to source: `ImageUpload.test.tsx`, `EditorLayout.integration.test.tsx`

**Functions and Hooks:**
- Named function declarations for hooks: `export function usePageCRUD(...)`
- Arrow functions for components: `export const ImageUpload = (...) => { ... }`
- Arrow functions for small utilities: `export const getSectionIcon = (type: string): LucideIcon => { ... }`
- Event handlers: camelCase prefixed with `handle`, e.g. `handleFileUpload`, `handleCTA`, `handleRestoreBackup`
- Toggle/setter callbacks: camelCase prefixed with `on`, e.g. `onToggleExpanded`, `onChange`, `onClose`

**Variables:**
- camelCase for all variables and state, e.g. `isUploading`, `urlInput`, `displayImage`
- Boolean state: prefixed with `is` or `has`, e.g. `isLoading`, `isSaving`, `hasRecoverableBackup`
- Loading states always named `isLoading` / `isSaving`

**Constants:**
- SCREAMING_SNAKE_CASE for module-level constants, e.g. `SECTION_TYPES`, `SDC_DEFAULTS`, `EDITOR_OWNED_FIELDS`

**Types and Interfaces:**
- PascalCase for interfaces and types, e.g. `ImageUploadProps`, `SectionTypeConfig`, `UsePageCRUDProps`
- Props interfaces named `[ComponentName]Props`, e.g. `AdminProviderProps`, `ImageUploadProps`
- Hook return types inferred (not explicitly typed in most cases)

## Code Style

**Formatting:**
- No Prettier config detected — formatting is ESLint-driven
- 2-space indentation (consistent throughout)
- Double quotes for JSX attributes, double quotes for string imports
- Trailing commas used in multi-line objects/arrays

**Linting:**
- Tool: ESLint with `typescript-eslint` recommended config
- Config: `/Users/rmompo/Documents/socialdance_repo/website-creator/eslint.config.js`
- Key rules:
  - `react-hooks/rules-of-hooks` and `react-hooks/exhaustive-deps` (recommended)
  - `react-refresh/only-export-components`: warn (allows constant exports)
  - `@typescript-eslint/no-unused-vars`: warn (not error)
- TypeScript: `ecmaVersion: 2020`
- `dist/` directory ignored by ESLint

## Import Organization

**Order (observed pattern):**
1. React and core library imports (`react`, `react-router-dom`, `@tanstack/react-query`)
2. Third-party packages (`sonner`, `lucide-react`, `@dnd-kit/*`)
3. Internal UI primitives (`@/components/ui/*`)
4. Internal feature components (`@/components/editor/*`, `@/components/public/*`)
5. Internal hooks (`@/hooks/editor/*`, `@/hooks/public/*`)
6. Internal contexts (`@/contexts/*`)
7. Internal lib/utils (`@/lib/*`)
8. Internal types (`@/types/*`)

**Path Aliases:**
- `@` resolves to `src/` — used consistently everywhere
- No relative `../../` imports in source; all use `@/` alias
- Exception: test files import subject-under-test with relative path `../ComponentName`

## Error Handling

**Patterns:**
- All async operations wrapped in `try/catch/finally`
- Errors surfaced to user via `toast.error(...)` from `sonner`
- Raw errors extracted via `getErrorMessage(error)` from `@/lib/errorUtils.ts` — handles `Error`, string, Supabase `PostgrestError`, and unknown
- `catch (error: unknown)` used for top-level catches (not `any`)
- `finally` blocks always used to reset loading state (e.g. `setIsLoading(false)`, `setIsSaving(false)`)
- Supabase errors checked as `if (error) throw error` pattern after destructuring `{ data, error }`
- Non-fatal errors (localStorage, dev-only integrity checks) logged with `console.warn` or `console.error`

**Dev-Only Logging:**
- Wrapped in `if (import.meta.env.DEV)` guards
- Used in `usePageCRUD.ts` for save payload logging and post-save integrity checks
- Tagged with context prefix: `[SAVE]`, `[PERSISTENCE]`, `[AdminContext]`

## Logging

**Framework:** `console` for errors/warnings; `sonner` `toast` for user-facing feedback

**Patterns:**
- `toast.success(...)` — successful operations (save, upload, restore)
- `toast.error(...)` — failed operations with `getErrorMessage()` for details
- `toast.info(...)` — neutral informational messages (e.g. "Backup discarded")
- `console.error(...)` — caught errors in contexts and service layers, prefixed with `[ContextName]`
- `console.warn(...)` — non-fatal degraded functionality (e.g. localStorage failures, fallbacks)

## Comments

**When to Comment:**
- JSDoc on all exported utility functions in `src/lib/` (see `colorUtils.ts`, `errorUtils.ts`)
- JSDoc on interface fields in `src/types/page.ts` (/** description */ per field)
- Inline comments for non-obvious logic: RLS notes, storage path conventions
- Section comments (`// ── helpers ──`) used in longer files for visual grouping

**JSDoc/TSDoc:**
- Applied to public utility functions: `@param`, `@returns`, `@example`
- Applied to type interface fields with property-level `/** */` comments
- Not applied to React components or hooks (props typed via interface instead)

## Function Design

**Size:** Functions kept small; complex logic extracted to hooks or utility modules
**Parameters:** Destructured for hooks, e.g. `export function usePageCRUD({ userId, setPage, ... }: UsePageCRUDProps)`
**Return Values:** Hooks return plain objects `{ isLoading, savePage, ... }` (not arrays unless single value)

## Module Design

**Exports:**
- Named exports preferred throughout (`export function`, `export const`, `export interface`)
- No default exports for components or hooks — all named
- Barrel files: not used broadly; individual files imported directly

**Component Pattern:**
- Props interface defined inline at top of file above component
- Component defined as arrow function constant assigned to named `const`
- Exported inline: `export const ComponentName = (...) => { ... }`

**Hook Pattern:**
- Hook as named function declaration: `export function useHookName({ ... }: Props)`
- Internal state at top, effects after, callbacks with `useCallback`, return object at bottom
- `useCallback` used for async operations passed as deps to other hooks

## TypeScript Usage

- Strict unknown in catch blocks: `catch (error: unknown)`
- `as unknown as Page` cast used when mapping Supabase rows to typed interfaces
- `any` avoided in source; used only in test files for mock flexibility
- `interface` preferred over `type` for object shapes; `type` used for unions/aliases

---

*Convention analysis: 2026-02-25*
