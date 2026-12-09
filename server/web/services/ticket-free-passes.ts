/**
 * @file ticket-free-passes.ts
 * @description A Ticket store section's free passes, for the editor (owner 2026-12-03): given
 * (one paid-at-0 order and ticket each, extra to the pass's seats, the ticket email sent right
 * away), listed and cancelled, straight in the SITE'S ticket database with server.js's own
 * functions (ticket-server-code.ts) on a 5-minute full-access token. The email goes out with the
 * editor's Resend key from the store's Sender email (Ticket store settings), the same address
 * the site's sales emails use; unset, both fall back to server.js's default sender (owner
 * 2026-12-03: free passes and sales must come from the same address). A pass paid in cash
 * (owner 2026-12-09) goes the same way but takes a seat of its pass like a web sale; a full
 * pass refuses it (`no_seats`).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { encode } from "uqr";
import type { TicketStoreServerConfig } from "../../shared/ticket-store.js";
import { getLogger } from "../../shared/logger.js";
import { ticketServerCode, type TicketFreePass, type TicketServerDeps } from "../../worker/templates/ticket-server-code.js";
import { openTicketDatabase, TursoPlatformError, type TursoPlatformConfig } from "./turso-platform.js";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** The most free passes one request gives (the editor sends a long CSV in batches). */
export const FREE_PASSES_PER_REQUEST = 25;

export interface FreePassInput {
  pass: string;
  name: string;
  email: string;
  role: string;
  /** "cash" = paid in cash at `amount` (smallest currency unit): takes a seat. */
  payment?: "free" | "cash";
  amount?: number;
}

export type FreePassResult =
  | { ok: true; number: string; emailed: boolean }
  | { ok: false; error: string };

async function depsFor(
  pageId: string,
  config: TursoPlatformConfig,
  mail: { RESEND_API_KEY?: string },
  fetchFn: FetchLike | undefined,
): Promise<TicketServerDeps> {
  const fetcher: FetchLike = fetchFn ?? ((url, init) => fetch(url, init));
  const db = await openTicketDatabase(pageId, config, "full-access", { fetchFn: fetcher });
  return {
    fetch: (u, init) => fetcher(u, { ...init, redirect: "error" }),
    // No RESEND_FROM_EMAIL: the store's Sender email, else server.js's default, as on the site.
    env: { TURSO_DATABASE_URL: db.url, TURSO_AUTH_TOKEN: db.token, RESEND_API_KEY: mail.RESEND_API_KEY },
    now: Date.now,
    uuid: randomUUID,
    random: randomBytes,
    log: (line) => { getLogger().warn({ line }, "ticket database"); },
    qr: () => Promise.resolve((text: string) => encode(text, { ecc: "M", border: 0 }).data),
  };
}

/** Give each person a free pass, one after the other; one result per person (in order). */
export async function issueFreePasses(
  pageId: string,
  store: TicketStoreServerConfig,
  people: readonly FreePassInput[],
  language: string,
  config: TursoPlatformConfig,
  mail: { RESEND_API_KEY?: string },
  options: { fetchFn?: FetchLike } = {},
): Promise<FreePassResult[]> {
  const deps = await depsFor(pageId, config, mail, options.fetchFn);
  const code = ticketServerCode();
  const results: FreePassResult[] = [];
  for (const person of people.slice(0, FREE_PASSES_PER_REQUEST)) {
    results.push(await code.issueTicketFreePass(store, person, language, deps));
  }
  return results;
}

export async function listFreePasses(
  pageId: string, storeId: string, config: TursoPlatformConfig, options: { fetchFn?: FetchLike } = {},
): Promise<TicketFreePass[]> {
  const deps = await depsFor(pageId, config, {}, options.fetchFn);
  const passes = await ticketServerCode().listTicketFreePasses(storeId, deps);
  if (!passes) throw new TursoPlatformError("The ticket database could not be read", 502);
  return passes;
}

export async function voidFreePass(
  pageId: string, storeId: string, number: string, config: TursoPlatformConfig, options: { fetchFn?: FetchLike } = {},
): Promise<boolean> {
  const deps = await depsFor(pageId, config, {}, options.fetchFn);
  return ticketServerCode().voidTicketFreePass(storeId, number, deps);
}
