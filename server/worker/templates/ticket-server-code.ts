/**
 * @file ticket-server-code.ts
 * @description The Ticket store code every published site runs (server.js, from
 * ./server/tickets.mjs), loaded ONCE for the editor's own server: the email renderer (Preview
 * email) and the database helpers the editor uses on a site's ticket database (promo codes, free passes)
 * — the same text, so the editor and the sites never disagree on a table or a rule. Cut from
 * the assembled template between its TICKETS markers (as the tests do); that block defines
 * functions only, the site's routes come after it.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import type { TicketStoreServerConfig } from "../../shared/ticket-store.js";
import { EXPRESS_SERVER_TEMPLATE } from "./scaffold.js";

/** What server.js's ticket functions need (types.d.ts `TicketDeps`). */
export interface TicketServerDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  env: Record<string, string | undefined>;
  now: () => number;
  uuid: () => string;
  random: (size: number) => Buffer;
  log: (line: string) => void;
  qr: () => Promise<(text: string) => boolean[][]>;
}

export interface TicketPromo {
  code: string;
  amount: number;
  passIds: string[] | null;
  maxUses: number | null;
  expiresAt: number | null;
  active: boolean;
  uses: number;
}

export interface RenderedTicketEmail {
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; content: string; content_type: string; content_id: string }[];
}

export interface TicketServerCode {
  renderTicketEmail: (
    store: TicketStoreServerConfig,
    summary: Record<string, unknown>,
    recipientName: string,
    tickets: Record<string, unknown>[],
    qr: (text: string) => boolean[][],
    forBuyer?: boolean,
    language?: string,
  ) => RenderedTicketEmail;
  ticketPromoCode: (value: unknown) => string;
  listTicketPromoCodes: (storeId: string, deps: TicketServerDeps) => Promise<TicketPromo[] | null>;
  saveTicketPromoCode: (
    storeId: string,
    input: { code: string; amount: number; passIds: string[] | null; maxUses: number | null; expiresAt: number | null },
    deps: TicketServerDeps,
  ) => Promise<"ok" | "exists" | "error">;
  changeTicketPromoCode: (storeId: string, code: string, action: "pause" | "resume" | "delete", deps: TicketServerDeps) => Promise<boolean>;
  issueTicketFreePass: (
    store: TicketStoreServerConfig, input: unknown, language: string, deps: TicketServerDeps,
  ) => Promise<{ ok: true; number: string; emailed: boolean } | { ok: false; error: string }>;
  listTicketFreePasses: (storeId: string, deps: TicketServerDeps) => Promise<TicketFreePass[] | null>;
  voidTicketFreePass: (storeId: string, number: string, deps: TicketServerDeps) => Promise<boolean>;
}

/** A free or cash pass as the editor lists it. */
export interface TicketFreePass {
  number: string;
  name: string;
  email: string;
  passId: string;
  passName: string;
  role: string;
  status: "valid" | "void";
  createdAt: number;
  emailed: boolean;
  /** Free (extra to the seats) or paid in cash (takes a seat). */
  payment: "free" | "cash";
  /** What was paid in cash (smallest currency unit); 0 for a free pass. */
  amount: number;
}

let loaded: TicketServerCode | null = null;

/** server.js's ticket functions, cut from the assembled template once. */
export function ticketServerCode(): TicketServerCode {
  if (loaded) return loaded;
  const template = EXPRESS_SERVER_TEMPLATE;
  const start = template.indexOf("// ---TICKETS_START---");
  const end = template.indexOf("// ---TICKETS_END---");
  const escapeStart = template.indexOf("function escapeHtml(value) {");
  const readStart = template.indexOf("// ---READ_CAPPED_START---");
  const readEnd = template.indexOf("// ---READ_CAPPED_END---");
  if (start < 0 || end < start || escapeStart < 0 || readStart < 0 || readEnd < readStart) {
    throw new Error("server.js template: ticket code not found");
  }
  const escapeSource = template.slice(escapeStart, template.indexOf("\n}\n", escapeStart) + 3);
  const names = [
    "renderTicketEmail", "ticketPromoCode", "listTicketPromoCodes", "saveTicketPromoCode", "changeTicketPromoCode",
    "issueTicketFreePass", "listTicketFreePasses", "voidTicketFreePass",
  ];
  const source = `${escapeSource}\n${template.slice(readStart, readEnd)}\n${template.slice(start, end)}\nreturn { ${names.join(", ")} };`;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- our own server.js template text (a constant), never input
  const load = new Function("createHmac", "timingSafeEqual", "deflateSync", "crc32", source) as (
    hmac: typeof createHmac, equal: typeof timingSafeEqual, deflate: typeof deflateSync, crc: typeof crc32,
  ) => TicketServerCode;
  loaded = load(createHmac, timingSafeEqual, deflateSync, crc32);
  return loaded;
}
