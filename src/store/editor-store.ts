/**
 * @file editor-store.ts
 * @description Entry point of the editor's per-mount document store. The store is the
 * Y.Doc-backed implementation in `editor-store.yjs.ts` (collaboration is the sole write
 * path); this module only fixes the public names so existing import paths
 * (`@/store/editor-store`, `@/store`) keep resolving.
 *
 * Consumers: `src/pages/Edit.tsx` (creates one store per route mount), the
 * `src/hooks/editor/*` hooks, and every panel under `src/components/editor/`.
 *
 * Invariant: any handler that derives new state from the current page MUST use
 * the function form of `updatePage` — a value captured during render is a stale
 * snapshot and writing a whole sub-object back from it reverts concurrent edits.
 */

export type {
  EditorState,
  EditorStore,
  EditorStoreApi,
  UpdatePage,
} from "./editor-store.shared";
export { createYjsEditorStore as createEditorStore } from "./editor-store.yjs";
