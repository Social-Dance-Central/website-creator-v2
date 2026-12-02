/**
 * @file ticket-database.ts
 * @description Admin → Ticket store's call to the web server (server/web/routes/tickets.ts):
 * create the site's own Turso database through Turso's Platform API, or a new token for it.
 * The answer's token is shown to the admin once and never stored by the editor. Also the
 * Ticket store section's "Preview email" (rendered by the server with the site's own email code).
 */
import { getSupabaseClient } from "@/lib/supabase/client";

export interface TicketDatabase {
  name: string;
  /** `libsql://…turso.io`, stored on the page as `ticket_db_url` (not a secret). */
  url: string;
  /** The database token for the site's Railway service (TURSO_AUTH_TOKEN). A secret. */
  token: string;
  created: boolean;
}

export async function provisionTicketDatabase(pageId: string, options: { rotate?: boolean } = {}): Promise<TicketDatabase> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/v1/tickets/database", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ pageId, rotate: options.rotate === true }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(error.error || `The ticket database could not be created (${String(res.status)})`);
  }
  return res.json() as Promise<TicketDatabase>;
}

/** The ticket email as the published site sends it, for the section's current settings (made-up tickets). */
export async function previewTicketEmail(
  pageId: string,
  page: Record<string, string>,
  section: { id: string; content: Record<string, unknown> },
): Promise<{ subject: string; html: string }> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/v1/tickets/email-preview", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ pageId, page, section }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(error.error || `The email preview could not be made (${String(res.status)})`);
  }
  return res.json() as Promise<{ subject: string; html: string }>;
}
