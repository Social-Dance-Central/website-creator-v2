/**
 * @file ticket-database.ts
 * @description Admin → Ticket store's call to the web server (server/web/routes/tickets.ts):
 * create the site's own Turso database through Turso's Platform API, or a new token for it.
 * The answer's token is shown to the admin once and never stored by the editor.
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
