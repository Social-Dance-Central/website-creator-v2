/**
 * @file ticket-promo-codes.ts
 * @description The editor's calls for a Ticket store section's promo codes (server/web/routes/
 * tickets.ts → the site's ticket database, live): list, make, pause/resume, delete.
 */
import { getSupabaseClient } from "@/lib/supabase/client";

export interface TicketPromoCode {
  code: string;
  /** Off each ticket, in the currency's smallest unit. */
  amount: number;
  /** null = every pass. */
  passIds: string[] | null;
  maxUses: number | null;
  /** Epoch ms; null = no end. */
  expiresAt: number | null;
  active: boolean;
  /** Paid orders + checkouts holding seats that used it. */
  uses: number;
}

export interface NewTicketPromoCode {
  code: string;
  amount: number;
  passIds: string[] | null;
  maxUses: number | null;
  expiresAt: number | null;
}

async function post<T>(path: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(`/api/v1/tickets/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  const json = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok) throw new Error(json.error || `${fallback} (${String(res.status)})`);
  return json;
}

export async function fetchPromoCodes(pageId: string, sectionId: string): Promise<TicketPromoCode[]> {
  const json = await post<{ codes?: TicketPromoCode[] }>("promo-codes/list", { pageId, sectionId }, "The promo codes could not be read");
  return Array.isArray(json.codes) ? json.codes : [];
}

export async function createPromoCode(pageId: string, sectionId: string, code: NewTicketPromoCode): Promise<void> {
  await post("promo-codes", { pageId, sectionId, ...code }, "The promo code could not be saved");
}

export async function changePromoCode(pageId: string, sectionId: string, code: string, action: "pause" | "resume" | "delete"): Promise<void> {
  await post("promo-codes/change", { pageId, sectionId, code, action }, "The promo code could not be changed");
}
