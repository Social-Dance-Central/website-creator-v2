/**
 * @file visibility-connector.ts
 * @description The editor's side of the runs Claude makes through the editor's connector
 * (server/web/mcp): reading a page's last run from `page_visibility_checks`, which the connector
 * opens, marks as started and answers. Row-level security limits it to people who can edit the
 * page, and the clocks are the database's, so "Claude is working on it" does not depend on this
 * browser's clock. A run belongs to the person whose Claude started it, so this editor waits only
 * for its own person's run, while the stored result is shown to every editor of the page.
 * `shapeStoredCheck` is the pure part.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { getEditorBaseOrigin } from "@/lib/editor/canonical-origin";
import { visibilityReportSchema, type VisibilityReport } from "./visibility-report";

export interface StoredCheck {
  /** When the last run was opened (ISO time, database clock). */
  requestedAt: string;
  /** When the last answer was stored; null before the first one. */
  answeredAt: string | null;
  /** The last answer, when it is a valid one. */
  report: VisibilityReport | null;
  /** When Claude was handed that run's instructions; null when it never was. */
  pickedUpAt: string | null;
  /**
   * True while a run this person's Claude started has no answer newer than it. A run started by
   * another editor of the page is theirs, so it is never waiting here.
   */
  waiting: boolean;
}

/** The address a person gives Claude to add this editor as a custom connector. */
export function connectorUrl(): string {
  return `${getEditorBaseOrigin()}/mcp`;
}

/**
 * A `page_visibility_checks` row as the panel uses it; null for anything that is not one.
 * `userId` is the signed-in person, or null when nobody is signed in.
 */
export function shapeStoredCheck(row: unknown, userId: string | null): StoredCheck | null {
  if (typeof row !== "object" || row === null) return null;
  const { requested_at: requestedAt, answered_at: answeredAt, report, requested_by: requestedBy, picked_up_at: pickedUpAt } = row as Record<string, unknown>;
  if (typeof requestedAt !== "string" || Number.isNaN(Date.parse(requestedAt))) return null;
  const answered = typeof answeredAt === "string" && !Number.isNaN(Date.parse(answeredAt)) ? answeredAt : null;
  const parsed = answered === null ? null : visibilityReportSchema.safeParse(report);
  return {
    requestedAt,
    answeredAt: answered,
    report: parsed?.success ? parsed.data : null,
    pickedUpAt: typeof pickedUpAt === "string" && !Number.isNaN(Date.parse(pickedUpAt)) ? pickedUpAt : null,
    waiting: userId !== null && requestedBy === userId && (answered === null || Date.parse(answered) < Date.parse(requestedAt)),
  };
}

/** The page's last run, or null when there was none. */
export async function fetchVisibilityCheck(pageId: string): Promise<StoredCheck | null> {
  const client = getSupabaseClient();
  const [session, response] = await Promise.all([
    client.auth.getSession(),
    client.from("page_visibility_checks").select("requested_at, answered_at, report, requested_by, picked_up_at").eq("page_id", pageId).maybeSingle(),
  ]);
  if (response.error) throw new Error(response.error.message);
  return shapeStoredCheck(response.data as unknown, session.data.session?.user.id ?? null);
}
