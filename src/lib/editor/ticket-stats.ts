/**
 * @file ticket-stats.ts
 * @description The Ticket store section's sales numbers (owner 2026-12-04): tickets sold, per
 * pass, per dance role and per buyer billing country, read by the editor's server from the
 * site's own ticket database (POST /api/v1/tickets/stats; counts only, no names or emails), and
 * the pure helpers that turn them into the rows the "Sales" block draws.
 */
import { getSupabaseClient } from "@/lib/supabase/client";

export interface TicketStatsPass {
  passId: string;
  passName: string;
  sold: number;
  /** Of `sold`, the passes paid in cash. */
  cash: number;
  free: number;
  refunded: number;
  /** Valid tickets (paid + free) per dance role ("" = none recorded). */
  roles: Record<string, number>;
}

export interface TicketStats {
  /** Valid paid tickets (web sales and passes paid in cash). */
  sold: number;
  /** Of `sold`, the passes paid in cash (given from the editor). */
  cash: number;
  /** What the valid cash passes brought in (smallest currency unit). */
  cashAmount: number;
  /** Valid free passes. */
  free: number;
  /** Paid tickets refunded since. */
  refunded: number;
  passes: TicketStatsPass[];
  /** Valid tickets (paid + free) per dance role, most first. */
  roles: { role: string; sold: number; free: number }[];
  /** Valid paid tickets per buyer billing country (null = unknown), most first, unknown last. */
  countries: { country: string | null; tickets: number }[];
}

/** The section's sales numbers (anyone allowed to edit the page). */
export async function fetchTicketStats(pageId: string, sectionId: string): Promise<TicketStats> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/v1/tickets/stats", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ pageId, sectionId }),
    signal: AbortSignal.timeout(45_000),
  });
  const json = await res.json().catch(() => ({})) as Partial<TicketStats> & { error?: string };
  if (!res.ok) throw new Error(json.error || `The sales numbers could not be read (${String(res.status)})`);
  return {
    sold: json.sold ?? 0,
    cash: json.cash ?? 0,
    cashAmount: json.cashAmount ?? 0,
    free: json.free ?? 0,
    refunded: json.refunded ?? 0,
    passes: Array.isArray(json.passes) ? json.passes : [],
    roles: Array.isArray(json.roles) ? json.roles : [],
    countries: Array.isArray(json.countries) ? json.countries : [],
  };
}

/** A pass as the section has it now (name, seats). */
export interface SectionPass {
  id: string;
  name: string;
  capacity?: number | null;
}

export interface PassRow extends TicketStatsPass {
  /** Seats of the pass now (null = no limit, or a pass no longer in the section). */
  capacity: number | null;
}

/**
 * One row per pass: the section's passes in their order (current names, seats; a pass with no
 * sale yet shows 0), then passes removed from the section that still have tickets.
 */
export function passRows(stats: TicketStats, passes: readonly SectionPass[]): PassRow[] {
  const sold = new Map(stats.passes.map((p) => [p.passId, p]));
  const rows: PassRow[] = passes.map((p) => {
    const s = sold.get(p.id);
    return {
      passId: p.id,
      passName: p.name || s?.passName || p.id,
      sold: s?.sold ?? 0,
      cash: s?.cash ?? 0,
      free: s?.free ?? 0,
      refunded: s?.refunded ?? 0,
      roles: s?.roles ?? {},
      capacity: typeof p.capacity === "number" && p.capacity > 0 ? p.capacity : null,
    };
  });
  const known = new Set(passes.map((p) => p.id));
  for (const s of stats.passes) if (!known.has(s.passId)) rows.push({ ...s, capacity: null });
  return rows;
}

/** Share of a total as a whole percent ("0" when there is no total). */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/**
 * The country rows to draw: the first `limit` known countries, the rest folded into one
 * "other" row, unknown last.
 */
export function countryRows(
  countries: TicketStats["countries"],
  limit = 8,
): { country: string | null; other?: number; tickets: number }[] {
  const known = countries.filter((c) => c.country !== null);
  const unknown = countries.find((c) => c.country === null);
  const rows: { country: string | null; other?: number; tickets: number }[] = known.slice(0, limit);
  const rest = known.slice(limit);
  if (rest.length) rows.push({ country: null, other: rest.length, tickets: rest.reduce((n, c) => n + c.tickets, 0) });
  if (unknown) rows.push(unknown);
  return rows;
}
