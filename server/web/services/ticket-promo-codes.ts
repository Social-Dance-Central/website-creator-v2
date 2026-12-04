/**
 * @file ticket-promo-codes.ts
 * @description A Ticket store section's promo codes, for the editor (owner 2026-12-03): listed,
 * made, paused/resumed and deleted straight in the SITE'S ticket database (live: no Publish), with
 * server.js's own functions (ticket-server-code.ts) on a 5-minute full-access token minted
 * through Turso's Platform API (openTicketDatabase). Codes live in the database, never in the
 * page: page content is public. A code is a fixed amount off each ticket of its passes, never
 * down to free (server.js keeps every ticket at its minimum price).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { getLogger } from "../../shared/logger.js";
import { ticketServerCode, type TicketPromo, type TicketServerDeps } from "../../worker/templates/ticket-server-code.js";
import { openTicketDatabase, TursoPlatformError, type TursoPlatformConfig } from "./turso-platform.js";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface NewPromoCode {
  code: string;
  /** Off each ticket, in the currency's smallest unit. */
  amount: number;
  /** null = every pass. */
  passIds: string[] | null;
  maxUses: number | null;
  /** Epoch ms; null = no end. */
  expiresAt: number | null;
}

/** server.js's deps on an opened database (only the database is reached). */
function depsFor(url: string, token: string, fetchFn: FetchLike): TicketServerDeps {
  return {
    fetch: (u, init) => fetchFn(u, { ...init, redirect: "error" }),
    env: { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token },
    now: Date.now,
    uuid: randomUUID,
    random: randomBytes,
    log: (line) => { getLogger().warn({ line }, "ticket database"); },
    qr: () => Promise.reject(new Error("not used")),
  };
}

async function openFor(pageId: string, config: TursoPlatformConfig, fetchFn: FetchLike | undefined): Promise<TicketServerDeps> {
  const fetcher: FetchLike = fetchFn ?? ((url, init) => fetch(url, init));
  const db = await openTicketDatabase(pageId, config, "full-access", { fetchFn: fetcher });
  return depsFor(db.url, db.token, fetcher);
}

export async function listPromoCodes(
  pageId: string, storeId: string, config: TursoPlatformConfig, options: { fetchFn?: FetchLike } = {},
): Promise<TicketPromo[]> {
  const deps = await openFor(pageId, config, options.fetchFn);
  const codes = await ticketServerCode().listTicketPromoCodes(storeId, deps);
  if (!codes) throw new TursoPlatformError("The ticket database could not be read", 502);
  return codes;
}

export async function createPromoCode(
  pageId: string, storeId: string, input: NewPromoCode, config: TursoPlatformConfig, options: { fetchFn?: FetchLike } = {},
): Promise<"ok" | "exists"> {
  const code = ticketServerCode().ticketPromoCode(input.code);
  if (!code) throw new TursoPlatformError("A code is 3–32 letters, digits, - or _.", 400);
  const deps = await openFor(pageId, config, options.fetchFn);
  const saved = await ticketServerCode().saveTicketPromoCode(storeId, { ...input, code }, deps);
  if (saved === "error") throw new TursoPlatformError("The ticket database could not be written", 502);
  return saved;
}

export async function changePromoCode(
  pageId: string, storeId: string, code: string, action: "pause" | "resume" | "delete",
  config: TursoPlatformConfig, options: { fetchFn?: FetchLike } = {},
): Promise<boolean> {
  const normalized = ticketServerCode().ticketPromoCode(code);
  if (!normalized) return false;
  const deps = await openFor(pageId, config, options.fetchFn);
  return ticketServerCode().changeTicketPromoCode(storeId, normalized, action, deps);
}
