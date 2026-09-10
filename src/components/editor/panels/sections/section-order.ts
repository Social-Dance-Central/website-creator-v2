/**
 * @file section-order.ts
 * @description Pure store-mutating helpers for reordering the full section
 * array — shared by the list row menu (top/bottom) and keyboard reorder
 * (single-step swap).
 */
import type { EditorStoreApi } from "@/store";

// Move a section to the top or bottom of the full section array.
export function moveTo(storeApi: EditorStoreApi, id: string, where: "top" | "bottom") {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  if (i === -1) return;
  ids.splice(i, 1);
  if (where === "top") ids.unshift(id);
  else ids.push(id);
  storeApi.getState().reorderSections(ids);
}

// Single-step keyboard reorder (⌘/Ctrl+↑/↓ via ObjectRow): swap with the adjacent
// section in the full section array, mirroring the drag reorder's global model.
export function moveByOne(storeApi: EditorStoreApi, id: string, dir: -1 | 1) {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i === -1 || j < 0 || j >= ids.length) return;
  const swapped = ids[i];
  const target = ids[j];
  if (swapped === undefined || target === undefined) return;
  ids[i] = target;
  ids[j] = swapped;
  storeApi.getState().reorderSections(ids);
}
