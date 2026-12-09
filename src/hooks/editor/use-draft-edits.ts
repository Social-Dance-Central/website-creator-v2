/**
 * @file use-draft-edits.ts
 * @description `useDraftEdits`: the list of changes Claude made to a page's draft
 * (`page_draft_edits`, written by the connector's `edit_draft`), for the Search & AI visibility
 * panel's "Changed by Claude" block. Reads it when the panel opens, whenever the editor tab
 * regains focus (the person usually comes back from Claude) and every `DRAFT_EDITS_POLL_MS`
 * while the panel is open. Undo writes the old value back through the editor store and then
 * marks the edit undone. Every await re-checks that the panel is still there before touching
 * state. Editor-only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearDraftEdits,
  fetchDraftEdits,
  markDraftEditUndone,
  type DraftEdit,
} from "@/lib/editor/seo/draft-edits";

/** How often the open panel looks for new changes by Claude. */
export const DRAFT_EDITS_POLL_MS = 15_000;

export interface DraftEditsState {
  edits: DraftEdit[];
  /** Write the edit's old value back (via `restore`) and mark it undone. False when it could not. */
  undo: (edit: DraftEdit) => Promise<boolean>;
  clear: () => Promise<void>;
}

export function useDraftEdits(
  pageId: string,
  userId: string | undefined,
  restore: (edits: { target: string; value: string }[]) => boolean[],
): DraftEditsState {
  const [edits, setEdits] = useState<DraftEdit[]>([]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const read = useCallback(async (isCurrent: () => boolean) => {
    const list = await fetchDraftEdits(pageId);
    if (isCurrent()) setEdits(list);
  }, [pageId]);

  useEffect(() => {
    let current = true;
    const isCurrent = () => current;
    const refresh = () => { void read(isCurrent).catch(() => undefined); };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, DRAFT_EDITS_POLL_MS);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [read]);

  const undo = useCallback(async (edit: DraftEdit): Promise<boolean> => {
    const [written] = restore([{ target: edit.target, value: edit.before }]);
    if (!written || !userId) return false;
    // Shown as undone at once; the log follows (a failed write only leaves the row unmarked).
    setEdits((list) => list.map((e) => (e.id === edit.id ? { ...e, undoneAt: new Date().toISOString() } : e)));
    await markDraftEditUndone(edit.id, userId).catch(() => undefined);
    return true;
  }, [restore, userId]);

  const clear = useCallback(async () => {
    await clearDraftEdits(pageId);
    if (mounted.current) setEdits([]);
  }, [pageId]);

  return { edits, undo, clear };
}
