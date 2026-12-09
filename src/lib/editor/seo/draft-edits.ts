/**
 * @file draft-edits.ts
 * @description The editor's side of Claude's draft edits (Analytics → Search & AI visibility →
 * "Changed by Claude"). The connector's `edit_draft` writes Claude's changes straight into the
 * page's live draft through the collaboration server and logs each one with its old value in
 * `page_draft_edits` (server/web/mcp/draft.ts). This module reads that log, decides per edit
 * whether it can still be undone (only while the field still holds what Claude wrote, so a later
 * hand edit is never overwritten), and marks an edit undone or clears the list. The Undo itself
 * writes the old value back through the editor store (`restoreDraftFields`, same allow-list as the
 * connector). Row-level security limits all of it to people who can edit the page.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { listDraftFields, type DraftField } from "@shared/draft-fields";
import type { Page } from "@/types";

/** How many logged edits the panel shows (newest first). */
export const DRAFT_EDITS_SHOWN = 60;

export interface DraftEdit {
  id: string;
  batchId: string;
  target: string;
  before: string;
  after: string;
  reason: string;
  editedAt: string;
  undoneAt: string | null;
}

/** One `edit_draft` call: its summary and its edits. */
export interface DraftEditBatch {
  batchId: string;
  reason: string;
  editedAt: string;
  edits: DraftEdit[];
}

/** A `page_draft_edits` row as the panel uses it; null for anything that is not one. */
export function shapeDraftEdit(row: unknown): DraftEdit | null {
  if (typeof row !== "object" || row === null) return null;
  const r = row as Record<string, unknown>;
  const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
  const id = text(r.id);
  const batchId = text(r.batch_id);
  const target = text(r.target);
  const before = text(r.before_value);
  const after = text(r.after_value);
  const editedAt = text(r.edited_at);
  if (!id || !batchId || !target || before === null || after === null || !editedAt) return null;
  return { id, batchId, target, before, after, reason: text(r.reason) ?? "", editedAt, undoneAt: text(r.undone_at) };
}

/** The page's logged edits, newest first. */
export async function fetchDraftEdits(pageId: string): Promise<DraftEdit[]> {
  const response = await getSupabaseClient()
    .from("page_draft_edits")
    .select("id, batch_id, target, before_value, after_value, reason, edited_at, undone_at")
    .eq("page_id", pageId)
    .order("edited_at", { ascending: false })
    .limit(DRAFT_EDITS_SHOWN);
  if (response.error) throw new Error(response.error.message);
  const rows = Array.isArray(response.data) ? (response.data as unknown[]) : [];
  return rows.flatMap((row) => {
    const edit = shapeDraftEdit(row);
    return edit ? [edit] : [];
  });
}

/** Group edits by `edit_draft` call, newest call first, keeping each call's own order. */
export function groupDraftEdits(edits: readonly DraftEdit[]): DraftEditBatch[] {
  const batches = new Map<string, DraftEditBatch>();
  for (const edit of edits) {
    const batch = batches.get(edit.batchId);
    if (batch) batch.edits.push(edit);
    else batches.set(edit.batchId, { batchId: edit.batchId, reason: edit.reason, editedAt: edit.editedAt, edits: [edit] });
  }
  return [...batches.values()];
}

/** Mark an edit undone (after its old value was written back). */
export async function markDraftEditUndone(id: string, userId: string): Promise<void> {
  const response = await getSupabaseClient()
    .from("page_draft_edits")
    .update({ undone_at: new Date().toISOString(), undone_by: userId })
    .eq("id", id);
  if (response.error) throw new Error(response.error.message);
}

/** Clear the page's list (the changes stay in the draft). */
export async function clearDraftEdits(pageId: string): Promise<void> {
  const response = await getSupabaseClient().from("page_draft_edits").delete().eq("page_id", pageId);
  if (response.error) throw new Error(response.error.message);
}

export type DraftEditState =
  /** The field still holds what Claude wrote: Undo writes the old value back. */
  | { kind: "undoable"; field: DraftField }
  | { kind: "undone" }
  /** Someone changed the field after Claude (or it is gone): Undo would overwrite their work. */
  | { kind: "changed-since" };

/** The editable fields of the live page, by target. */
export function fieldsByTarget(page: Page): Map<string, DraftField> {
  return new Map(listDraftFields(page as unknown as Record<string, unknown>).map((field) => [field.target, field]));
}

export function draftEditState(edit: DraftEdit, fields: ReadonlyMap<string, DraftField>): DraftEditState {
  if (edit.undoneAt) return { kind: "undone" };
  const field = fields.get(edit.target);
  if (!field || field.value !== edit.after) return { kind: "changed-since" };
  return { kind: "undoable", field };
}
