/**
 * @file visibility-connector.ts
 * @description The editor's side of running a Search & AI visibility check through the Claude
 * connector (server/web/mcp) instead of copy and paste. The editor stores the check it prepared
 * (the site's address and the prompt) in `page_visibility_checks`; Claude, connected to the
 * editor with the owner's own sign-in, reads it, runs the searches and stores the answer; the
 * editor then reads the answer back. Row-level security limits all of it to people who can edit
 * the page, and both clocks come from the database (`request_page_visibility_check`), so
 * "waiting" does not depend on this browser's clock. A check belongs to the person who asked for
 * it: Claude is handed a check only by the account that prepared it, so this editor waits only
 * for its own person's check, while the stored answer is shown to every editor of the page.
 * `shapeStoredCheck` is the pure part.
 */
import { getSupabaseClient } from "@/lib/supabase/client";
import { getEditorBaseOrigin } from "@/lib/editor/canonical-origin";
import { visibilityReportSchema, type VisibilityReport } from "./visibility-report";

export interface StoredCheck {
  /** When the editor last asked (ISO time, database clock). */
  requestedAt: string;
  /** When the last answer was stored; null before the first one. */
  answeredAt: string | null;
  /** The last answer, when it is a valid one. */
  report: VisibilityReport | null;
  /** When Claude was handed the current request's instructions; null while nobody has asked Claude. */
  pickedUpAt: string | null;
  /**
   * True while a check this person asked for has no answer newer than the request. A check that
   * another editor of the page asked for is theirs to run, so it is never waiting here.
   */
  waiting: boolean;
}

/** The address a person gives Claude to add this editor as a custom connector. */
export function connectorUrl(): string {
  return `${getEditorBaseOrigin()}/mcp`;
}

/**
 * Whether this editor serves the connector. It is off in production until it is switched on
 * (`CLAUDE_CONNECTOR`, see docs/claude-connector.md); while it is off the panel offers only copy
 * and paste, because a check sent to Claude would wait for an answer that cannot come. Asks the
 * editor's own server for the connector's discovery document (a public GET, cached an hour).
 */
export async function isConnectorAvailable(): Promise<boolean> {
  try {
    const response = await fetch("/.well-known/oauth-protected-resource/mcp", { headers: { Accept: "application/json" } });
    // The server answers any unknown address with the editor's own page (200, HTML), so only the
    // real document counts: JSON whose `resource` is a connector address.
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("application/json")) return false;
    const body: unknown = await response.json();
    const resource = typeof body === "object" && body !== null ? (body as { resource?: unknown }).resource : undefined;
    return typeof resource === "string" && resource.endsWith("/mcp");
  } catch {
    return false;
  }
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

/**
 * Store the check for Claude to pick up (replaces the page's previous one; its last answer stays
 * until a new one arrives). `requestId` is the id written into `prompt`: an answer must name it.
 */
export async function requestVisibilityCheck(pageId: string, site: string, prompt: string, requestId: string): Promise<void> {
  const response = await getSupabaseClient().rpc("request_page_visibility_check", {
    p_page_id: pageId,
    p_site: site,
    p_prompt: prompt,
    p_request_id: requestId,
  });
  if (response.error) throw new Error(response.error.message);
}

/** The page's stored check, or null when none was ever prepared. */
export async function fetchVisibilityCheck(pageId: string): Promise<StoredCheck | null> {
  const client = getSupabaseClient();
  const [session, response] = await Promise.all([
    client.auth.getSession(),
    client.from("page_visibility_checks").select("requested_at, answered_at, report, requested_by, picked_up_at").eq("page_id", pageId).maybeSingle(),
  ]);
  if (response.error) throw new Error(response.error.message);
  return shapeStoredCheck(response.data as unknown, session.data.session?.user.id ?? null);
}
