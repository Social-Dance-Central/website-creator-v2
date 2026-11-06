/**
 * @file local-editor-store.ts
 * @description Test helper: a real Y.Doc-backed editor store with its `.collab` slice removed.
 * The product only ever builds stores WITH a collab slice, but the hooks keep defensive
 * branches for a store that has no write path (`isCollabEditor(store) === false`); this models
 * that store so those branches stay tested. Use `createEditorStore` for everything else.
 */
import { createEditorStore } from "@/store/editor-store";
import type { EditorState, EditorStoreApi } from "@/store/editor-store";

export function createLocalEditorStore(initialState?: Partial<EditorState>): EditorStoreApi {
  const store: EditorStoreApi & { collab?: unknown } = createEditorStore(initialState);
  delete store.collab;
  return store;
}
