/**
 * @file use-draft-edits.ts
 * @description `useDraftEdits`: the list of changes Claude made to a page's draft
 * (`page_draft_edits`, written by the connector's `edit_draft`), for the Search & AI visibility
 * panel's "Review the changes" list. Reads it when the panel opens, whenever the editor tab
 * regains focus (the person usually comes back from Claude) and every `DRAFT_EDITS_POLL_MS`
 * while the panel is open, together with the time of the newest publish, which tells the changes
 * that are still to be published from the ones already online. When a run's result arrives the list
 * is read again at once, and `upToDate` is false until that read is in, so nobody publishes changes
 * they have not seen. Undo writes the old value back through the editor store and then marks the
 * edit undone. Every await re-checks that the panel is still there before touching
 * state. Editor-only.
 */
import { useCallback, useEffect, useState } from "react";
import {
  fetchDraftEdits,
  fetchLastPublishedAt,
  markDraftEditUndone,
  type DraftEdit,
} from "@/lib/editor/seo/draft-edits";

/** How often the open panel looks for new changes by Claude. */
export const DRAFT_EDITS_POLL_MS = 15_000;

export interface DraftEditsState {
  edits: DraftEdit[];
  /** When the website was last published as far as this account can see; null when never. */
  publishedAt: string | null;
  /** False from the arrival of a run's result until the list has been read again. */
  upToDate: boolean;
  /** Write the edit's old value back (via `restore`) and mark it undone. False when it could not. */
  undo: (edit: DraftEdit) => Promise<boolean>;
}

export function useDraftEdits(
  pageId: string,
  userId: string | undefined,
  restore: (edits: { target: string; value: string; expected?: string }[]) => boolean[],
  /** Read again when this changes to false: a publish has just ended. */
  isPublishing = false,
  /** The last result (compared by identity): a new one means Claude has just written its changes. */
  result: unknown = null,
): DraftEditsState {
  const [{ edits, publishedAt, readFor }, setRead] = useState<{ edits: DraftEdit[]; publishedAt: string | null; readFor: unknown }>(
    () => ({ edits: [], publishedAt: null, readFor: result }),
  );

  const read = useCallback(async (isCurrent: () => boolean) => {
    const [list, published] = await Promise.all([fetchDraftEdits(pageId), fetchLastPublishedAt(pageId).catch(() => null)]);
    if (isCurrent()) setRead({ edits: list, publishedAt: published, readFor: result });
  }, [pageId, result]);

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
  }, [read, isPublishing]);

  const undo = useCallback(async (edit: DraftEdit): Promise<boolean> => {
    const [written] = restore([{ target: edit.target, value: edit.before, expected: edit.after }]);
    if (!written || !userId) return false;
    // Shown as undone at once; the log follows (a failed write only leaves the row unmarked).
    setRead((now) => ({ ...now, edits: now.edits.map((e) => (e.id === edit.id ? { ...e, undoneAt: new Date().toISOString() } : e)) }));
    await markDraftEditUndone(edit.id, userId).catch(() => undefined);
    return true;
  }, [restore, userId]);

  return { edits, publishedAt, upToDate: readFor === result, undo };
}
