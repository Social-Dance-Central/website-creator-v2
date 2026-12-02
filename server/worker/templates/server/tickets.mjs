// @ts-check
// server.js: the Ticket store (the site's own ticketing, paid with Stripe). A Ticket store
// section sells passes; the payment runs in Stripe's EMBEDDED checkout (an iframe served by
// Stripe), so card data never reaches this server, the page's own scripts or the database
// (PCI DSS SAQ A). The orders and tickets live in the SITE'S OWN Turso database (libSQL),
// reached over Turso's HTTP API (Hrana `/v2/pipeline`) with plain fetch; this server creates
// its tables on first use. It is independent of the festival app backend and /manage.
//  - GET  /api/v1/tickets/:store/availability  what is left of each pass with a capacity;
//  - POST /api/v1/tickets/:store/checkout      validates the order against the BAKED pass
//    list (names, prices and capacities come from the export, never from the browser),
//    stores it as pending (one write transaction: the capacity check and the insert are
//    atomic) and creates the Stripe Checkout Session (ui_mode embedded_page); answers the
//    session's client secret;
//  - GET  /api/v1/tickets/:store/session?id=cs_…  the return/complete step: asks STRIPE
//    for the session (never trusts the browser), and when it is paid fulfils the order;
//  - POST /api/v1/tickets/stripe-webhook        Stripe's signed events (raw body, HMAC
//    checked against STRIPE_WEBHOOK_SECRET): session completed / async payment succeeded
//    → fulfil, session expired → release its seats, full refund → void its tickets.
// Fulfilling is idempotent (one ticket per order item, ever), and the ticket email goes out
// once (a claim with a 10-minute lease), so the webhook and the return step can race safely.
//
// Money model, per store (Admin chooses): "direct" = STRIPE_SECRET_KEY is the organizer's
// own Stripe key; "connect" = it is the PLATFORM's key and every call carries the
// connected account (`Stripe-Account: acct_…`, baked), with an optional application fee.
// Secrets only ever come from the environment: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
// (comma-separated for a rotation), TURSO_AUTH_TOKEN, RESEND_API_KEY and RESEND_FROM_EMAIL.
// The database URL is baked (TICKET_DB_URL; TURSO_DATABASE_URL overrides). Assembly
// contract: core.mjs.
/** @import { Request } from "express" */
/** @import { Env, TicketCallResult, TicketDeps, TicketEmail, TicketOrderSummary, TicketStoreConfig, TicketSummaryTicket, TursoResult, TursoStmt } from "./types.js" */
import { app, clientIp, crc32, createHmac, deflateSync, express, makeWindowLimiter, randomBytes, randomUUID, readCappedJson, timingSafeEqual } from "./core.mjs";
import { escapeHtml } from "./forms.mjs";

// ---SERVER_PART:tickets---
// ---TICKETS_START---
// Every Ticket store section of the site, by section id (baked at export; {} = none).
/** @type {Record<string, TicketStoreConfig>} */
const TICKET_STORES = /*SCAFFOLD:TICKET_STORES*/ {};
// The site's own Turso database (Admin → Ticket store creates it through Turso's Platform
// API; baked at export, "" = none). TURSO_DATABASE_URL in the env overrides it; the token
// is always TURSO_AUTH_TOKEN (a secret, never baked).
const TICKET_DB_URL = /*SCAFFOLD:TICKET_DB_URL*/ "";

// The Stripe API version every call pins (embedded checkout = ui_mode "embedded_page"
// since 2026-03-25.dahlia). Pinned so a change in the account's default version never
// changes what this program sends or reads; STRIPE_API_VERSION overrides it.
const STRIPE_API_VERSION = "2026-11-18.endive";
const STRIPE_API = "https://api.stripe.com/v1";
const TICKET_CALL_TIMEOUT_MS = 15000;
const TICKET_CALL_MAX_BYTES = 1048576;
// A Checkout Session lives at least 30 minutes (Stripe's minimum); the order holds its
// seats a little longer, so a payment finished in the last second still has its seat.
const TICKET_SESSION_MINUTES = 30;
const TICKET_HOLD_MS = 40 * 60 * 1000;
// A claimed ticket email not reported within this is claimed again (a crashed sender).
const TICKET_EMAIL_LEASE_MS = 10 * 60 * 1000;
// The most tickets one order may carry.
const TICKET_MAX_PER_ORDER = 20;
// Stripe's signature timestamp tolerance (its libraries' default).
const STRIPE_SIGNATURE_TOLERANCE_S = 300;
const STORE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{1,250}$/;
const PAYMENT_INTENT_RE = /^pi_[A-Za-z0-9_]{1,250}$/;
const ACCOUNT_RE = /^acct_[A-Za-z0-9]{1,64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Every ticket names its holder's dance role, always one of these (owner decision 2026-12-02;
// TICKET_DANCE_ROLES in server/shared/ticket-store.ts, a parity test keeps them equal).
const TICKET_DANCE_ROLES = ["Leader", "Follower", "Role rotation"];
// Ticket numbers: Crockford base32 (no I, L, O, U), 10 characters ≈ 50 random bits.
const TICKET_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** One line of text: control characters and runs of spaces become one space, trimmed, capped. */
/** @param {unknown} value @param {number} max @returns {string} */
function ticketText(value, max) {
  return typeof value === "string" ? value.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, max) : "";
}

/** @param {unknown} value @returns {string} */
function ticketEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length >= 3 && email.length <= 320 && EMAIL_RE.test(email) ? email : "";
}

/** A new random ticket number. */
/** @param {(size: number) => Buffer} random @returns {string} */
export function newTicketNumber(random) {
  const bytes = random(10);
  let number = "";
  for (let i = 0; i < 10; i++) number += TICKET_ALPHABET[bytes[i] % 32];
  return number;
}

/** What a ticket's QR code holds (the door scanner reads it). */
/** @param {string} number @returns {string} */
export function ticketQrText(number) {
  return "TICKET:" + number;
}

// ── Turso (libSQL over HTTP) ─────────────────────────────────────────────────

/** The database's HTTP base (`libsql://db-org.turso.io` → `https://db-org.turso.io`), or "". */
/** @param {Env} env @returns {string} */
export function tursoBaseUrl(env) {
  const raw = String(env["TURSO_DATABASE_URL"] || TICKET_DB_URL || "").trim();
  let url;
  try { url = new URL(raw.replace(/^libsql:\/\//i, "https://")); } catch { return ""; }
  const local = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
  if ((url.protocol !== "https:" && !local) || url.username || url.password || url.search || url.hash) return "";
  return url.origin;
}

/** A statement with positional arguments, encoded as Hrana values. */
/** @param {string} sql @param {unknown[]} [args] @returns {TursoStmt} */
export function tursoStmt(sql, args) {
  return {
    sql: sql,
    args: (args || []).map(function (value) {
      if (value === null || value === undefined) return { type: "null" };
      if (typeof value === "boolean") return { type: "integer", value: value ? "1" : "0" };
      if (typeof value === "number") {
        return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value: value };
      }
      return { type: "text", value: String(value) };
    }),
  };
}

/** One Hrana result's rows as plain objects (integers as numbers). */
/** @param {unknown} result @returns {{ rows: Record<string, unknown>[], affected: number }} */
function tursoRows(result) {
  const r = result && typeof result === "object" ? /** @type {Record<string, any>} */ (result) : {};
  const cols = Array.isArray(r.cols) ? r.cols.map(function (/** @type {any} */ c) { return c && typeof c.name === "string" ? c.name : ""; }) : [];
  const rows = (Array.isArray(r.rows) ? r.rows : []).map(function (/** @type {any[]} */ row) {
    /** @type {Record<string, unknown>} */
    const out = {};
    cols.forEach(function (/** @type {string} */ name, /** @type {number} */ i) {
      const v = row && row[i];
      out[name] = !v || v.type === "null" ? null
        : v.type === "integer" ? Number(v.value)
          : v.type === "float" ? Number(v.value)
            : v.type === "text" ? String(v.value) : null;
    });
    return out;
  });
  return { rows: rows, affected: typeof r.affected_row_count === "number" ? r.affected_row_count : 0 };
}

/**
 * Run statements on the site's database. `transaction` wraps them in ONE write transaction
 * (BEGIN IMMEDIATE, each statement only if the previous one succeeded, COMMIT, ROLLBACK
 * unless the commit happened), like the libSQL client's batch. Answers { ok, results } with
 * one { rows, affected } per statement, or { ok: false, error } (nothing committed).
 */
/** @param {TicketDeps} deps @param {TursoStmt[]} stmts @param {boolean} [transaction] @returns {Promise<TursoResult>} */
export async function tursoExecute(deps, stmts, transaction) {
  const base = tursoBaseUrl(deps.env);
  const token = String(deps.env["TURSO_AUTH_TOKEN"] || "").trim();
  if (!base) return { ok: false, results: [], error: "TURSO_DATABASE_URL not set" };
  /** @type {unknown[]} */
  let requests;
  if (transaction) {
    /** @type {Record<string, unknown>[]} */
    const steps = [{ stmt: { sql: "BEGIN IMMEDIATE" } }];
    stmts.forEach(function (stmt) {
      steps.push({ stmt: stmt, condition: { type: "ok", step: steps.length - 1 } });
    });
    steps.push({ stmt: { sql: "COMMIT" }, condition: { type: "ok", step: steps.length - 1 } });
    steps.push({ stmt: { sql: "ROLLBACK" }, condition: { type: "not", cond: { type: "ok", step: steps.length - 1 } } });
    requests = [{ type: "batch", batch: { steps: steps } }, { type: "close" }];
  } else {
    requests = [];
    for (const stmt of stmts) requests.push({ type: "execute", stmt: stmt });
    requests.push({ type: "close" });
  }
  /** @type {Record<string, string>} */
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const r = await ticketCall(deps, base + "/v2/pipeline", { method: "POST", headers: headers, body: JSON.stringify({ requests: requests }) });
  const body = r.json && typeof r.json === "object" ? /** @type {Record<string, any>} */ (r.json) : null;
  const results = body && Array.isArray(body.results) ? body.results : null;
  if (r.status !== 200 || !results) return { ok: false, results: [], error: "database answered " + r.status };
  if (transaction) {
    const batch = results[0];
    if (!batch || batch.type !== "ok") return { ok: false, results: [], error: ticketText(batch && batch.error && batch.error.message, 300) || "batch failed" };
    const out = batch.response && batch.response.result ? batch.response.result : {};
    const stepResults = Array.isArray(out.step_results) ? out.step_results : [];
    const stepErrors = Array.isArray(out.step_errors) ? out.step_errors : [];
    const commit = stmts.length + 1;
    if (!stepResults[commit]) {
      const failed = stepErrors.find(function (/** @type {any} */ e) { return e; });
      return { ok: false, results: [], error: ticketText(failed && failed.message, 300) || "transaction failed" };
    }
    return { ok: true, results: stmts.map(function (_, i) { return tursoRows(stepResults[i + 1]); }) };
  }
  /** @type {{ rows: Record<string, unknown>[], affected: number }[]} */
  const outs = [];
  for (let i = 0; i < stmts.length; i++) {
    const res = results[i];
    if (!res || res.type !== "ok") return { ok: false, results: [], error: ticketText(res && res.error && res.error.message, 300) || "statement failed" };
    outs.push(tursoRows(res.response && res.response.result));
  }
  return { ok: true, results: outs };
}

// The site's ticket tables. Times are epoch milliseconds. Created on first use (IF NOT
// EXISTS), so a new Turso database needs no SQL by hand; ticket_schema records the version.
const TICKET_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS ticket_schema (version INTEGER PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS ticket_orders ("
    + "id TEXT PRIMARY KEY, store_id TEXT NOT NULL,"
    + " status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'refunded')),"
    + " buyer_name TEXT NOT NULL, buyer_email TEXT NOT NULL,"
    + " amount_total INTEGER NOT NULL, amount_paid INTEGER, currency TEXT NOT NULL,"
    + " stripe_account TEXT, stripe_session_id TEXT UNIQUE, stripe_payment_intent TEXT,"
    + " expires_at INTEGER NOT NULL, paid_at INTEGER, refunded_at INTEGER,"
    + " email_claimed_at INTEGER, email_sent_at INTEGER, email_error TEXT,"
    + " created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS ticket_orders_store_idx ON ticket_orders (store_id, status)",
  "CREATE INDEX IF NOT EXISTS ticket_orders_payment_idx ON ticket_orders (stripe_payment_intent)",
  "CREATE TABLE IF NOT EXISTS ticket_order_items ("
    + "order_id TEXT NOT NULL REFERENCES ticket_orders (id), position INTEGER NOT NULL,"
    + " pass_id TEXT NOT NULL, pass_name TEXT NOT NULL, pass_kind TEXT, unit_amount INTEGER NOT NULL,"
    + " holder_name TEXT NOT NULL, holder_email TEXT, dance_role TEXT,"
    + " PRIMARY KEY (order_id, position))",
  "CREATE INDEX IF NOT EXISTS ticket_order_items_pass_idx ON ticket_order_items (pass_id)",
  "CREATE TABLE IF NOT EXISTS tickets ("
    + "number TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES ticket_orders (id), position INTEGER NOT NULL,"
    + " store_id TEXT NOT NULL, pass_id TEXT NOT NULL, pass_name TEXT NOT NULL, pass_kind TEXT,"
    + " holder_name TEXT NOT NULL, holder_email TEXT, dance_role TEXT, buyer_email TEXT NOT NULL,"
    + " status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'void')),"
    + " checked_in_at INTEGER, created_at INTEGER NOT NULL,"
    + " UNIQUE (order_id, position))",
  "CREATE INDEX IF NOT EXISTS tickets_store_pass_idx ON tickets (store_id, pass_id, status)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (1)",
];

/** @type {WeakMap<TicketDeps, Promise<boolean>>} */
const ticketSchemaReady = new WeakMap();

/** Create the tables once per process (retried on the next call after a failure). */
/** @param {TicketDeps} deps @returns {Promise<boolean>} */
export function ensureTicketSchema(deps) {
  let ready = ticketSchemaReady.get(deps);
  if (!ready) {
    ready = tursoExecute(deps, TICKET_SCHEMA.map(function (sql) { return tursoStmt(sql); }), true).then(function (r) {
      if (!r.ok) {
        ticketSchemaReady.delete(deps);
        deps.log("[tickets] could not prepare the ticket database: " + r.error);
      }
      return r.ok;
    });
    ticketSchemaReady.set(deps, ready);
  }
  return ready;
}

/** Is the store configured to sell (baked config valid + every secret present)? */
/** @param {TicketStoreConfig | undefined} store @param {Env} env @returns {boolean} */
export function ticketStoreReady(store, env) {
  return !!(store && Array.isArray(store.passes) && store.passes.length > 0
    && typeof store.currency === "string" && /^[a-z]{3}$/.test(store.currency)
    && (store.mode !== "connect" || (typeof store.account === "string" && ACCOUNT_RE.test(store.account)))
    && tursoBaseUrl(env)
    && String(env["STRIPE_SECRET_KEY"] || "").trim());
}

/** application/x-www-form-urlencoded with Stripe's nested keys (`a[b][0][c]=v`). */
/** @param {Record<string, unknown>} params @returns {string} */
export function stripeForm(params) {
  /** @type {string[]} */
  const out = [];
  /** @param {unknown} value @param {string} key */
  function add(value, key) {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) { value.forEach(function (item, i) { add(item, key + "[" + i + "]"); }); return; }
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value)) add(v, key ? key + "[" + k + "]" : k);
      return;
    }
    out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value)));
  }
  add(params, "");
  return out.join("&");
}

/** One time-boxed JSON call: { status, json } (status 0 = unreachable). */
/** @param {TicketDeps} deps @param {string} url @param {RequestInit} init @returns {Promise<TicketCallResult>} */
async function ticketCall(deps, url, init) {
  try {
    const res = await deps.fetch(url, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(TICKET_CALL_TIMEOUT_MS) }, init));
    return { status: res.status, json: await readCappedJson(res, TICKET_CALL_MAX_BYTES) };
  } catch (error) {
    return { status: 0, json: null, error: error && error.name === "TimeoutError" ? "timeout" : "network" };
  }
}

/** A Stripe API call with the site's secret key, the pinned version and (Connect) the account. */
/** @param {TicketDeps} deps @param {TicketStoreConfig} store @param {"GET" | "POST"} method @param {string} path @param {Record<string, unknown> | null} params @param {string} [idempotencyKey] @returns {Promise<TicketCallResult>} */
export function stripeCall(deps, store, method, path, params, idempotencyKey) {
  /** @type {Record<string, string>} */
  const headers = {
    Authorization: "Bearer " + String(deps.env["STRIPE_SECRET_KEY"] || "").trim(),
    "Stripe-Version": String(deps.env["STRIPE_API_VERSION"] || "").trim() || STRIPE_API_VERSION,
    Accept: "application/json",
  };
  if (store.mode === "connect" && store.account) headers["Stripe-Account"] = store.account;
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const query = method === "GET" && params ? "?" + stripeForm(params) : "";
  /** @type {RequestInit} */
  const init = { method: method, headers: headers };
  if (method === "POST") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    init.body = stripeForm(params || {});
  }
  return ticketCall(deps, STRIPE_API + path + query, init);
}

/** {pass id: capacity} of the passes that have one. */
/** @param {TicketStoreConfig} store @returns {Record<string, number>} */
function ticketCapacities(store) {
  /** @type {Record<string, number>} */
  const caps = {};
  for (const pass of store.passes || []) {
    if (typeof pass.capacity === "number" && Number.isInteger(pass.capacity) && pass.capacity >= 0) caps[pass.id] = pass.capacity;
  }
  return caps;
}

// Seats of one pass taken in a store (args: store, pass, store, now, pass): its valid
// tickets plus the items of pending orders still holding seats.
const TAKEN_SQL = "((SELECT count(*) FROM tickets WHERE store_id = ? AND pass_id = ? AND status = 'valid')"
  + " + (SELECT count(*) FROM ticket_order_items i JOIN ticket_orders o ON o.id = i.order_id"
  + " WHERE o.store_id = ? AND o.status = 'pending' AND o.expires_at > ? AND i.pass_id = ?))";

/** What is left of each pass (null = unlimited), or null when the database cannot say. */
/** @param {TicketStoreConfig} store @param {TicketDeps} deps @returns {Promise<Record<string, number | null> | null>} */
export async function ticketAvailability(store, deps) {
  const caps = ticketCapacities(store);
  /** @type {Record<string, number | null>} */
  const left = {};
  for (const pass of store.passes || []) left[pass.id] = pass.soldOut ? 0 : null;
  const ids = Object.keys(caps);
  if (!ids.length) return left;
  if (!(await ensureTicketSchema(deps))) return null;
  const now = deps.now();
  const r = await tursoExecute(deps, ids.map(function (id) {
    return tursoStmt("SELECT " + TAKEN_SQL + " AS taken", [store.storeId, id, store.storeId, now, id]);
  }));
  if (!r.ok) return null;
  ids.forEach(function (id, i) {
    const row = r.results[i] && r.results[i].rows[0];
    const taken = row && typeof row.taken === "number" ? row.taken : 0;
    left[id] = left[id] === 0 ? 0 : Math.max(0, caps[id] - taken);
  });
  return left;
}

/**
 * The order a browser asks for, checked against the baked store: every ticket names a
 * known pass, a holder name, a dance role (Leader, Follower or Role rotation: always asked) and an
 * optional email (when the store asks for one). Prices come from the store, never the body.
 */
/**
 * The booking fee of ONE ticket at `price` (the store's "pass fees on to buyers"): a percent of
 * the price plus a fixed amount, on paid tickets only (a free ticket has none). Mirrors
 * ticketBookingFee in src/lib/public/ticket-store.ts (the section shows the same numbers).
 */
/** @param {TicketStoreConfig} store @param {number} price @returns {number} */
export function ticketBookingFee(store, price) {
  const fee = store.bookingFee;
  if (!fee || !(price > 0)) return 0;
  const percent = typeof fee.percent === "number" && fee.percent > 0 ? Math.min(fee.percent, 50) : 0;
  const fixed = typeof fee.fixed === "number" && fee.fixed > 0 ? Math.floor(fee.fixed) : 0;
  return Math.round(price * percent / 100) + fixed;
}

/** @param {TicketStoreConfig} store @param {unknown} body @returns {{ ok: true, buyerName: string, buyerEmail: string, items: Record<string, unknown>[], amount: number, fees: number } | { ok: false, error: string }} */
export function parseTicketOrder(store, body) {
  const input = body && typeof body === "object" ? /** @type {Record<string, unknown>} */ (body) : {};
  const buyer = input.buyer && typeof input.buyer === "object" ? /** @type {Record<string, unknown>} */ (input.buyer) : {};
  const buyerName = ticketText(buyer.name, 120);
  const buyerEmail = ticketEmail(buyer.email);
  if (!buyerName) return { ok: false, error: "buyer_name" };
  if (!buyerEmail) return { ok: false, error: "buyer_email" };
  const tickets = Array.isArray(input.tickets) ? input.tickets : [];
  const max = Math.min(TICKET_MAX_PER_ORDER, typeof store.maxTickets === "number" && store.maxTickets >= 1 ? Math.floor(store.maxTickets) : 10);
  if (tickets.length < 1) return { ok: false, error: "no_tickets" };
  if (tickets.length > max) return { ok: false, error: "too_many_tickets" };
  const roles = TICKET_DANCE_ROLES;
  /** @type {Record<string, unknown>[]} */
  const items = [];
  let amount = 0;
  let fees = 0;
  for (const raw of tickets) {
    const t = raw && typeof raw === "object" ? /** @type {Record<string, unknown>} */ (raw) : {};
    const pass = (store.passes || []).find(function (p) { return p.id === t.pass; });
    if (!pass || pass.soldOut) return { ok: false, error: "unknown_pass" };
    const name = ticketText(t.name, 120);
    if (!name) return { ok: false, error: "holder_name" };
    let email = "";
    if (store.askHolderEmail && typeof t.email === "string" && t.email.trim()) {
      email = ticketEmail(t.email);
      if (!email) return { ok: false, error: "holder_email" };
    }
    const role = typeof t.role === "string" ? t.role : "";
    if (roles.indexOf(role) === -1) return { ok: false, error: "role" };
    if (!Number.isInteger(pass.price) || pass.price < 0) return { ok: false, error: "unknown_pass" };
    amount += pass.price;
    fees += ticketBookingFee(store, pass.price);
    items.push({ pass_id: pass.id, pass_name: pass.name, pass_kind: pass.passKind || null, unit_amount: pass.price,
      holder_name: name, holder_email: email || null, dance_role: role });
  }
  // The amount charged: the tickets plus their booking fees.
  return { ok: true, buyerName: buyerName, buyerEmail: buyerEmail, items: items, amount: amount + fees, fees: fees };
}

/**
 * The Connect application fee of an order (what the platform keeps): a percent of the amount
 * plus a fixed part PER TICKET (e.g. €0.50 a ticket), never above the amount.
 */
/** @param {TicketStoreConfig} store @param {number} amount @param {number} tickets @returns {number} */
export function ticketApplicationFee(store, amount, tickets) {
  if (store.mode !== "connect") return 0;
  const percent = typeof store.feePercent === "number" && store.feePercent > 0 ? Math.min(store.feePercent, 100) : 0;
  const fixed = typeof store.feeFixed === "number" && store.feeFixed > 0 ? Math.floor(store.feeFixed) : 0;
  return Math.min(amount, Math.round(amount * percent / 100) + fixed * Math.max(0, tickets));
}

/** The Checkout Session parameters of an order (one line per pass, then the booking fees). */
/** @param {TicketStoreConfig} store @param {string} orderId @param {{ buyerEmail: string, items: Record<string, unknown>[], amount: number, fees?: number }} order @param {string} returnUrl @param {number} nowMs @returns {Record<string, unknown>} */
export function checkoutSessionParams(store, orderId, order, returnUrl, nowMs) {
  /** @type {Map<string, { name: string, price: number, quantity: number }>} */
  const lines = new Map();
  for (const item of order.items) {
    const id = String(item.pass_id);
    const line = lines.get(id);
    if (line) line.quantity += 1;
    else lines.set(id, { name: String(item.pass_name), price: Number(item.unit_amount), quantity: 1 });
  }
  const title = ticketText(store.title, 120);
  /** @type {Record<string, unknown>} */
  const params = {
    ui_mode: "embedded_page",
    mode: "payment",
    redirect_on_completion: "if_required",
    return_url: returnUrl,
    customer_email: order.buyerEmail,
    client_reference_id: orderId,
    expires_at: Math.floor(nowMs / 1000) + TICKET_SESSION_MINUTES * 60,
    metadata: { order_id: orderId, store_id: store.storeId },
    line_items: [...lines.values()].map(function (line) {
      return {
        quantity: line.quantity,
        price_data: { currency: store.currency, unit_amount: line.price, product_data: { name: title ? title + " · " + line.name : line.name } },
      };
    }).concat(order.fees && order.fees > 0
      ? [{ quantity: 1, price_data: { currency: store.currency, unit_amount: order.fees, product_data: { name: "Booking fee" } } }]
      : []),
    payment_intent_data: { metadata: { order_id: orderId, store_id: store.storeId } },
  };
  const fee = ticketApplicationFee(store, order.amount, order.items.length);
  if (fee > 0) /** @type {Record<string, unknown>} */ (params.payment_intent_data).application_fee_amount = fee;
  return params;
}

/**
 * Store a pending order: ONE write transaction whose order insert only happens when every
 * pass with a capacity still has room (taken + wanted ≤ capacity), then its items. Answers
 * { status: "ok" } / { status: "sold_out", remaining } / { status: "error" }.
 */
/** @param {TicketStoreConfig} store @param {string} orderId @param {{ buyerName: string, buyerEmail: string, items: Record<string, unknown>[], amount: number }} order @param {TicketDeps} deps @returns {Promise<{ status: "ok" } | { status: "sold_out", remaining: Record<string, number> } | { status: "error" }>} */
export async function createTicketOrder(store, orderId, order, deps) {
  if (!(await ensureTicketSchema(deps))) return { status: "error" };
  const caps = ticketCapacities(store);
  /** @type {Record<string, number>} */
  const wanted = {};
  for (const item of order.items) wanted[String(item.pass_id)] = (wanted[String(item.pass_id)] || 0) + 1;
  const now = deps.now();
  /** @type {string[]} */
  const checks = [];
  /** @type {unknown[]} */
  const checkArgs = [];
  for (const id of Object.keys(wanted)) {
    if (!(id in caps)) continue;
    checks.push(TAKEN_SQL + " + ? <= ?");
    checkArgs.push(store.storeId, id, store.storeId, now, id, wanted[id], caps[id]);
  }
  /** @type {TursoStmt[]} */
  const stmts = [tursoStmt(
    "INSERT INTO ticket_orders (id, store_id, status, buyer_name, buyer_email, amount_total, currency, stripe_account, expires_at, created_at, updated_at)"
      + " SELECT ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?" + (checks.length ? " WHERE " + checks.join(" AND ") : ""),
    /** @type {unknown[]} */ ([orderId, store.storeId, order.buyerName, order.buyerEmail, order.amount, store.currency,
      store.mode === "connect" ? store.account : null, now + TICKET_HOLD_MS, now, now]).concat(checkArgs))];
  order.items.forEach(function (item, position) {
    stmts.push(tursoStmt(
      "INSERT INTO ticket_order_items (order_id, position, pass_id, pass_name, pass_kind, unit_amount, holder_name, holder_email, dance_role)"
        + " SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ?)",
      [orderId, position, item.pass_id, item.pass_name, item.pass_kind, item.unit_amount, item.holder_name, item.holder_email, item.dance_role, orderId]));
  });
  const r = await tursoExecute(deps, stmts, true);
  if (!r.ok) {
    deps.log("[tickets] could not store an order: " + r.error);
    return { status: "error" };
  }
  if (r.results[0].affected === 1) return { status: "ok" };
  const left = await ticketAvailability(store, deps);
  /** @type {Record<string, number>} */
  const remaining = {};
  for (const id of Object.keys(wanted)) {
    const n = left ? left[id] : 0;
    if (typeof n === "number" && n < wanted[id]) remaining[id] = n;
  }
  return { status: "sold_out", remaining: remaining };
}

/** Start a checkout: store the pending order, create its session. */
/** @param {TicketStoreConfig} store @param {unknown} body @param {string} returnUrl @param {TicketDeps} deps @returns {Promise<{ status: number, body: Record<string, unknown> }>} */
export async function startTicketCheckout(store, body, returnUrl, deps) {
  const order = parseTicketOrder(store, body);
  if (!order.ok) return { status: 400, body: { error: order.error } };
  const orderId = deps.uuid();
  const created = await createTicketOrder(store, orderId, order, deps);
  if (created.status === "sold_out") return { status: 409, body: { error: "sold_out", remaining: created.remaining } };
  if (created.status !== "ok") return { status: 503, body: { error: "unavailable" } };

  const session = await stripeCall(deps, store, "POST", "/checkout/sessions",
    checkoutSessionParams(store, orderId, order, returnUrl, deps.now()), "ticket-order-" + orderId);
  const s = session.json && typeof session.json === "object" ? /** @type {Record<string, unknown>} */ (session.json) : {};
  if (session.status !== 200 || typeof s.id !== "string" || !SESSION_ID_RE.test(s.id) || typeof s.client_secret !== "string") {
    const err = s.error && typeof s.error === "object" ? /** @type {Record<string, unknown>} */ (s.error) : {};
    deps.log("[tickets] Stripe refused the checkout session (" + session.status + "): " + ticketText(err.message, 300));
    // The checkout never opened: its seats go back.
    await tursoExecute(deps, [tursoStmt(
      "UPDATE ticket_orders SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending' AND stripe_session_id IS NULL",
      [deps.now(), orderId])]);
    return { status: 502, body: { error: "payment_unavailable" } };
  }
  const attached = await tursoExecute(deps, [tursoStmt(
    "UPDATE ticket_orders SET stripe_session_id = ?, updated_at = ? WHERE id = ? AND status = 'pending' AND (stripe_session_id IS NULL OR stripe_session_id = ?)",
    [s.id, deps.now(), orderId, s.id])]);
  if (!attached.ok || attached.results[0].affected !== 1) {
    deps.log("[tickets] could not attach the session to its order: " + (attached.error || "no pending order"));
    return { status: 503, body: { error: "unavailable" } };
  }
  return { status: 200, body: { clientSecret: s.client_secret } };
}

/** The payment intent id of a session (a string, or an expanded object). */
/** @param {Record<string, unknown>} session @returns {string | null} */
function sessionPaymentIntent(session) {
  const pi = session.payment_intent;
  const id = typeof pi === "string" ? pi
    : pi && typeof pi === "object" && typeof (/** @type {Record<string, unknown>} */ (pi)).id === "string" ? String((/** @type {Record<string, unknown>} */ (pi)).id) : "";
  return PAYMENT_INTENT_RE.test(id) ? id : null;
}

/** An order and its tickets, as the page shows and the email sends them, or null. */
/** @param {string} orderId @param {TicketDeps} deps @returns {Promise<TicketOrderSummary | null>} */
export async function ticketOrderSummary(orderId, deps) {
  const r = await tursoExecute(deps, [
    tursoStmt("SELECT id, store_id, status, buyer_name, buyer_email, amount_total, amount_paid, currency, stripe_session_id, email_sent_at FROM ticket_orders WHERE id = ?", [orderId]),
    tursoStmt("SELECT number, holder_name, holder_email, pass_id, pass_name, pass_kind, dance_role, status FROM tickets WHERE order_id = ? ORDER BY position", [orderId]),
  ]);
  if (!r.ok) return null;
  const o = r.results[0].rows[0];
  if (!o) return null;
  return {
    order_id: String(o.id),
    store_id: String(o.store_id),
    status: /** @type {TicketOrderSummary["status"]} */ (o.status),
    buyer_name: String(o.buyer_name),
    buyer_email: String(o.buyer_email),
    amount_total: Number(o.amount_total),
    amount_paid: o.amount_paid == null ? null : Number(o.amount_paid),
    currency: String(o.currency),
    session_id: o.stripe_session_id == null ? null : String(o.stripe_session_id),
    email_sent: o.email_sent_at != null,
    tickets: r.results[1].rows.map(function (t) {
      return /** @type {TicketSummaryTicket} */ ({
        number: String(t.number), holder_name: t.holder_name, holder_email: t.holder_email, pass_id: t.pass_id,
        pass_name: t.pass_name, pass_kind: t.pass_kind, dance_role: t.dance_role, status: t.status,
      });
    }),
  };
}

/**
 * Paid: the order becomes paid and every item gets ONE ticket with a fresh random number,
 * in one write transaction. Idempotent: a paid or refunded order changes nothing, and an
 * item that already has its ticket gets no second one. A paid session is never refused,
 * even after its seats were released. A ticket-number collision (≈ never) retries.
 */
/** @param {string} orderId @param {string} sessionId @param {string | null} paymentIntent @param {number | null} amountPaid @param {TicketDeps} deps @returns {Promise<TicketOrderSummary | null>} */
export async function fulfilTicketOrder(orderId, sessionId, paymentIntent, amountPaid, deps) {
  if (!(await ensureTicketSchema(deps))) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const items = await tursoExecute(deps, [tursoStmt("SELECT position FROM ticket_order_items WHERE order_id = ? ORDER BY position", [orderId])]);
    if (!items.ok) return null;
    const now = deps.now();
    /** @type {TursoStmt[]} */
    const stmts = [tursoStmt(
      "UPDATE ticket_orders SET status = 'paid', paid_at = ?, updated_at = ?, amount_paid = ?, stripe_payment_intent = coalesce(?, stripe_payment_intent)"
        + " WHERE id = ? AND stripe_session_id = ? AND status IN ('pending', 'expired')",
      [now, now, amountPaid, paymentIntent, orderId, sessionId])];
    for (const row of items.results[0].rows) {
      stmts.push(tursoStmt(
        "INSERT INTO tickets (number, order_id, position, store_id, pass_id, pass_name, pass_kind, holder_name, holder_email, dance_role, buyer_email, created_at)"
          + " SELECT ?, o.id, i.position, o.store_id, i.pass_id, i.pass_name, i.pass_kind, i.holder_name, i.holder_email, i.dance_role, o.buyer_email, ?"
          + " FROM ticket_orders o JOIN ticket_order_items i ON i.order_id = o.id"
          + " WHERE o.id = ? AND i.position = ? AND o.status = 'paid' AND o.stripe_session_id = ?"
          + " AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.order_id = o.id AND t.position = i.position)",
        [newTicketNumber(deps.random), now, orderId, row.position, sessionId]));
    }
    const r = await tursoExecute(deps, stmts, true);
    if (r.ok) {
      const summary = await ticketOrderSummary(orderId, deps);
      if (!summary || summary.session_id !== sessionId) return null;
      return summary;
    }
    if (!/UNIQUE|constraint/i.test(r.error || "")) {
      deps.log("[tickets] could not fulfil an order: " + r.error);
      return null;
    }
  }
  return null;
}

/** A full refund: the order becomes refunded and its tickets void. false = the database failed. */
/** @param {string} paymentIntent @param {TicketDeps} deps @returns {Promise<boolean>} */
export async function refundTicketOrder(paymentIntent, deps) {
  if (!(await ensureTicketSchema(deps))) return false;
  const now = deps.now();
  const r = await tursoExecute(deps, [
    tursoStmt("UPDATE ticket_orders SET status = 'refunded', refunded_at = coalesce(refunded_at, ?), updated_at = ? WHERE stripe_payment_intent = ? AND status IN ('paid', 'refunded')",
      [now, now, paymentIntent]),
    tursoStmt("UPDATE tickets SET status = 'void' WHERE status = 'valid' AND order_id IN (SELECT id FROM ticket_orders WHERE stripe_payment_intent = ? AND status = 'refunded')",
      [paymentIntent]),
  ], true);
  return r.ok;
}

/**
 * A PAID session → its tickets (idempotent) and, once, the ticket emails. Answers the order
 * summary, or null when the database could not fulfil it (the webhook then asks Stripe to retry).
 */
/** @param {TicketStoreConfig} store @param {Record<string, unknown>} session @param {TicketDeps} deps @returns {Promise<{ summary: TicketOrderSummary | null, emailed: boolean | null }>} */
export async function fulfilTicketSession(store, session, deps) {
  const metadata = session.metadata && typeof session.metadata === "object" ? /** @type {Record<string, unknown>} */ (session.metadata) : {};
  const orderId = typeof session.client_reference_id === "string" ? session.client_reference_id : String(metadata.order_id || "");
  if (!orderId || typeof session.id !== "string" || !SESSION_ID_RE.test(session.id)) return { summary: null, emailed: null };
  const summary = await fulfilTicketOrder(orderId, session.id, sessionPaymentIntent(session),
    typeof session.amount_total === "number" ? session.amount_total : null, deps);
  if (!summary || summary.store_id !== store.storeId) return { summary: null, emailed: null };
  if (summary.amount_paid !== summary.amount_total) deps.log("[tickets] an order paid an amount other than its total: check it in Stripe");
  const emailed = await sendTicketEmailsOnce(store, summary, deps);
  return { summary: summary, emailed: emailed };
}

/** Claim the order's email, send it, record the outcome. true = sent now or before. */
/** @param {TicketStoreConfig} store @param {TicketOrderSummary} summary @param {TicketDeps} deps @returns {Promise<boolean>} */
async function sendTicketEmailsOnce(store, summary, deps) {
  if (summary.email_sent || summary.status !== "paid") return true;
  const now = deps.now();
  const claim = await tursoExecute(deps, [tursoStmt(
    "UPDATE ticket_orders SET email_claimed_at = ?, updated_at = ? WHERE id = ? AND status = 'paid' AND email_sent_at IS NULL"
      + " AND (email_claimed_at IS NULL OR email_claimed_at < ?)",
    [now, now, summary.order_id, now - TICKET_EMAIL_LEASE_MS])]);
  if (!claim.ok) return false;
  // Another caller holds the claim (or already sent it).
  if (claim.results[0].affected !== 1) return true;
  let error = "";
  try {
    error = await sendTicketEmails(store, summary, deps);
  } catch (e) {
    error = "send failed: " + ticketText(e && e.message, 200);
  }
  await tursoExecute(deps, [error
    ? tursoStmt("UPDATE ticket_orders SET email_claimed_at = NULL, email_error = ?, updated_at = ? WHERE id = ? AND email_sent_at IS NULL", [error.slice(0, 500), deps.now(), summary.order_id])
    : tursoStmt("UPDATE ticket_orders SET email_sent_at = ?, email_error = NULL, updated_at = ? WHERE id = ?", [deps.now(), deps.now(), summary.order_id])]);
  if (error) deps.log("[tickets] ticket email not sent: " + error);
  return !error;
}

// ── Email ────────────────────────────────────────────────────────────────────

/** A placeholder's text, or the whole `{{…}}` when it is unknown. */
/** @param {string} template @param {Record<string, string>} values @returns {string} */
export function fillTemplate(template, values) {
  return String(template || "").replace(/\{\{\s*([a-z_]+)\s*\}\}/g, function (whole, key) {
    return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : whole;
  });
}

/** An amount in the currency's main unit, e.g. "150.00 EUR" (zero-decimal currencies whole). */
/** @param {number} cents @param {string} currency @returns {string} */
export function formatTicketAmount(cents, currency) {
  const zeroDecimal = /^(bif|clp|djf|gnf|jpy|kmf|krw|mga|pyg|rwf|ugx|vnd|vuv|xaf|xof|xpf)$/.test(currency);
  return (zeroDecimal ? String(cents) : (cents / 100).toFixed(2)) + " " + currency.toUpperCase();
}

/** A ticket number as printed: two groups of five ("K7QX3-M9AB2"). */
/** @param {string} number @returns {string} */
export function formatTicketNumber(number) {
  return number.length === 10 ? number.slice(0, 5) + "-" + number.slice(5) : number;
}

/** A QR code as a PNG (8-bit grayscale, black on white with a quiet zone). */
/** @param {boolean[][]} modules @param {number} scale @returns {Buffer} */
export function qrPng(modules, scale) {
  const quiet = 4;
  const size = (modules.length + quiet * 2) * scale;
  const raw = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) {
    raw[y * (size + 1)] = 0;
    const my = Math.floor(y / scale) - quiet;
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - quiet;
      if (my >= 0 && my < modules.length && mx >= 0 && mx < modules.length && modules[my][mx]) raw[y * (size + 1) + 1 + x] = 0;
    }
  }
  /** @param {string} type @param {Buffer} data @returns {Buffer} */
  function chunk(type, data) {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const DEFAULT_TICKET_SUBJECT = "Your tickets for {{event}}";
const DEFAULT_TICKET_BODY = "Hi {{name}},\n\nThank you for your order! Here are your tickets for {{event}}.\n\n{{tickets}}\n\nShow the QR code at the entrance. See you on the dance floor!";

/**
 * One ticket email: the store's template (subject + body with {{placeholders}}), the
 * {{tickets}} block (one card per ticket with its QR code, sent as an inline attachment
 * `cid:` so mail apps that block data: images still show it). Every value is escaped.
 * Placeholders: name, buyer_name, event, ticket_count, order_total, tickets.
 */
/** @param {TicketStoreConfig} store @param {TicketOrderSummary} summary @param {string} recipientName @param {TicketSummaryTicket[]} tickets @param {(text: string) => boolean[][]} qr @returns {TicketEmail} */
export function renderTicketEmail(store, summary, recipientName, tickets, qr) {
  const email = store.email || {};
  const accent = typeof email.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(email.accent) ? email.accent : "#111111";
  const eventName = ticketText(store.title, 120) || ticketText(store.siteName, 120) || "the event";
  /** @type {Record<string, string>} */
  const plain = {
    name: recipientName,
    buyer_name: summary.buyer_name,
    event: eventName,
    ticket_count: String(tickets.length),
    order_total: formatTicketAmount(summary.amount_paid == null ? summary.amount_total : summary.amount_paid, summary.currency),
  };
  /** @type {{ filename: string, content: string, content_type: string, content_id: string }[]} */
  const attachments = [];
  const cards = tickets.map(function (t) {
    const cid = "ticket-" + t.number;
    attachments.push({ filename: "ticket-" + t.number + ".png", content: qrPng(qr(ticketQrText(t.number)), 6).toString("base64"), content_type: "image/png", content_id: cid });
    const role = t.dance_role ? "<div style=\"color:#555;font-size:15px\">" + escapeHtml(t.dance_role) + "</div>" : "";
    const image = "<img src=\"cid:" + cid + "\" width=\"180\" height=\"180\" alt=\"QR code\" style=\"display:block;margin:12px auto 0\">";
    return "<div style=\"border:2px solid " + accent + ";border-radius:12px;padding:16px;margin:16px 0;text-align:center\">"
      + "<div style=\"font-size:13px;letter-spacing:1px;text-transform:uppercase;color:" + accent + "\">" + escapeHtml(t.pass_name || "") + "</div>"
      + "<div style=\"font-size:20px;font-weight:bold;margin-top:4px\">" + escapeHtml(t.holder_name || "") + "</div>"
      + role
      + "<div style=\"font-family:monospace;font-size:22px;letter-spacing:2px;margin-top:8px\">" + escapeHtml(formatTicketNumber(t.number)) + "</div>"
      + image
      + "</div>";
  }).join("");
  const cardsText = tickets.map(function (t) {
    return "- " + (t.pass_name || "") + ": " + (t.holder_name || "") + (t.dance_role ? " (" + t.dance_role + ")" : "") + " · " + formatTicketNumber(t.number);
  }).join("\n");

  const template = typeof email.body === "string" && email.body.trim() ? email.body : DEFAULT_TICKET_BODY;
  const withTickets = /\{\{\s*tickets\s*\}\}/.test(template) ? template : template + "\n\n{{tickets}}";
  // HTML: escape the template's own text and every value, paragraphs from blank lines.
  /** @type {Record<string, string>} */
  const htmlValues = {};
  for (const [k, v] of Object.entries(plain)) htmlValues[k] = escapeHtml(v);
  htmlValues.tickets = "\u0000TICKETS\u0000";
  const htmlBody = withTickets.split(/\n{2,}/).map(function (para) {
    const filled = fillTemplate(escapeHtml(para), htmlValues).replace(/\n/g, "<br>");
    return filled.indexOf("\u0000TICKETS\u0000") !== -1 ? filled.replace("\u0000TICKETS\u0000", cards) : "<p style=\"margin:0 0 14px\">" + filled + "</p>";
  }).join("");
  const logo = typeof email.logoUrl === "string" && /^https:\/\//.test(email.logoUrl)
    ? "<img src=\"" + escapeHtml(email.logoUrl) + "\" alt=\"\" style=\"max-width:160px;max-height:80px;margin-bottom:16px\">" : "";
  const html = "<div style=\"font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111;font-size:16px;line-height:1.5\">"
    + logo + htmlBody + "</div>";
  const subjectTemplate = typeof email.subject === "string" && email.subject.trim() ? email.subject : DEFAULT_TICKET_SUBJECT;
  const subject = ticketText(fillTemplate(subjectTemplate, plain), 200);
  const text = fillTemplate(withTickets, Object.assign({}, plain, { tickets: cardsText }));
  return { subject: subject, html: html, text: text, attachments: attachments };
}

/** Send the order's emails: all tickets to the buyer, and each holder with an email of their own their tickets. "" = sent. */
/** @param {TicketStoreConfig} store @param {TicketOrderSummary} summary @param {TicketDeps} deps @returns {Promise<string>} */
async function sendTicketEmails(store, summary, deps) {
  const key = String(deps.env["RESEND_API_KEY"] || "").trim();
  if (!key) return "RESEND_API_KEY not set";
  const from = String(deps.env["RESEND_FROM_EMAIL"] || "").trim() || "noreply@socialdancecentral.com";
  const fromName = ticketText(store.email && store.email.fromName, 80).replace(/[<>"]/g, "");
  const sender = fromName && from.indexOf("<") === -1 ? "\"" + fromName + "\" <" + from + ">" : from;
  const replyTo = ticketEmail(store.email && store.email.replyTo);
  const tickets = (summary.tickets || []).filter(function (t) { return t.status !== "void"; });
  if (!tickets.length) return "";
  const qr = await deps.qr();

  /** @type {{ to: string, name: string, tickets: TicketSummaryTicket[] }[]} */
  const mails = [{ to: summary.buyer_email, name: summary.buyer_name, tickets: tickets }];
  /** @type {Map<string, TicketSummaryTicket[]>} */
  const byHolder = new Map();
  for (const t of tickets) {
    const holder = t.holder_email ? ticketEmail(t.holder_email) : "";
    if (holder && holder !== summary.buyer_email) byHolder.set(holder, (byHolder.get(holder) || []).concat([t]));
  }
  for (const [to, own] of byHolder) mails.push({ to: to, name: own[0].holder_name || "", tickets: own });

  let buyerError = "";
  for (let i = 0; i < mails.length; i++) {
    const mail = mails[i];
    const rendered = renderTicketEmail(store, summary, mail.name, mail.tickets, qr);
    /** @type {Record<string, unknown>} */
    const payload = { from: sender, to: mail.to, subject: rendered.subject, html: rendered.html, text: rendered.text, attachments: rendered.attachments };
    if (replyTo) payload.reply_to = replyTo;
    const r = await ticketCall(deps, "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": "ticket-" + summary.order_id + "-" + i },
      body: JSON.stringify(payload),
    });
    if (r.status < 200 || r.status >= 300) {
      if (i === 0) buyerError = "Resend answered " + r.status;
      else deps.log("[tickets] a holder's ticket email was not sent (Resend " + r.status + ")");
    }
  }
  return buyerError;
}

// ── Stripe webhook ───────────────────────────────────────────────────────────

/**
 * Stripe's `Stripe-Signature` header (`t=…,v1=…[,v1=…]`) over `<t>.<raw body>`, HMAC-SHA256
 * with any of the endpoint secrets (comma-separated, for a rotation), compared in constant
 * time; older than the tolerance = refused (a replayed event).
 */
/** @param {Buffer} raw @param {unknown} header @param {string} secrets @param {number} nowMs @returns {boolean} */
export function verifyStripeSignature(raw, header, secrets, nowMs) {
  if (typeof header !== "string" || !Buffer.isBuffer(raw)) return false;
  let timestamp = "";
  /** @type {string[]} */
  const signatures = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t") timestamp = v;
    else if (k === "v1" && /^[0-9a-f]{64}$/.test(v)) signatures.push(v);
  }
  if (!/^\d{1,12}$/.test(timestamp) || !signatures.length) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > STRIPE_SIGNATURE_TOLERANCE_S) return false;
  const signed = Buffer.concat([Buffer.from(timestamp + ".", "utf8"), raw]);
  for (const secret of String(secrets || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean)) {
    const expected = Buffer.from(createHmac("sha256", secret).update(signed).digest("hex"), "utf8");
    for (const sig of signatures) {
      const given = Buffer.from(sig, "utf8");
      if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
    }
  }
  return false;
}

/** The store a session belongs to, checked against the account the event came from. */
/** @param {Record<string, unknown>} session @param {unknown} eventAccount @param {Record<string, TicketStoreConfig>} stores @returns {TicketStoreConfig | null} */
function storeOfSession(session, eventAccount, stores) {
  const metadata = session.metadata && typeof session.metadata === "object" ? /** @type {Record<string, unknown>} */ (session.metadata) : {};
  const id = String(metadata.store_id || "");
  if (!STORE_ID_RE.test(id) || !Object.prototype.hasOwnProperty.call(stores, id)) return null;
  const store = stores[id];
  const account = typeof eventAccount === "string" ? eventAccount : "";
  if (store.mode === "connect" ? account !== store.account : account !== "") return null;
  return store;
}

/**
 * One verified Stripe event. Answers the HTTP status for Stripe: 200 = handled or not ours,
 * 500 = try again later (the project or the email could not be reached).
 */
/** @param {Record<string, unknown>} event @param {Record<string, TicketStoreConfig>} stores @param {TicketDeps} deps @returns {Promise<number>} */
export async function handleStripeEvent(event, stores, deps) {
  const type = typeof event.type === "string" ? event.type : "";
  const data = event.data && typeof event.data === "object" ? /** @type {Record<string, unknown>} */ (event.data) : {};
  const object = data.object && typeof data.object === "object" ? /** @type {Record<string, unknown>} */ (data.object) : {};
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const store = storeOfSession(object, event.account, stores);
    if (!store) return 200;
    if (object.payment_status !== "paid" && object.payment_status !== "no_payment_required") return 200;
    const result = await fulfilTicketSession(store, object, deps);
    return result.summary && result.emailed !== false ? 200 : 500;
  }
  if (type === "checkout.session.expired") {
    const store = storeOfSession(object, event.account, stores);
    if (!store || typeof object.id !== "string" || !SESSION_ID_RE.test(object.id)) return 200;
    const r = await tursoExecute(deps, [tursoStmt(
      "UPDATE ticket_orders SET status = 'expired', updated_at = ? WHERE stripe_session_id = ? AND status = 'pending'",
      [deps.now(), object.id])]);
    return r.ok ? 200 : 500;
  }
  if (type === "charge.refunded") {
    const pi = typeof object.payment_intent === "string" ? object.payment_intent : "";
    if (!/^pi_[A-Za-z0-9_]{1,250}$/.test(pi)) return 200;
    // Only a FULL refund voids the tickets; a partial one is left to the organizers.
    if (typeof object.amount !== "number" || object.amount_refunded !== object.amount) return 200;
    const r = await refundTicketOrder(pi, deps);
    return r ? 200 : 500;
  }
  return 200;
}
// ---TICKETS_END---

/** @type {TicketDeps} */
const ticketDeps = {
  fetch: function (url, init) { return fetch(url, init); },
  env: process.env,
  now: Date.now,
  uuid: randomUUID,
  random: randomBytes,
  log: function (line) { console.error(line); },
  qr: async function () {
    const { encode } = await import("uqr");
    return function (text) { return encode(text, { ecc: "M", border: 0 }).data; };
  },
};
const TICKET_STORE_IDS = Object.keys(TICKET_STORES).filter(function (id) { return STORE_ID_RE.test(id); });
if (TICKET_STORE_IDS.length) {
  const missing = ["TURSO_AUTH_TOKEN", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "RESEND_API_KEY"].filter(function (name) { return !String(process.env[name] || "").trim(); });
  if (!tursoBaseUrl(process.env)) missing.unshift("a ticket database (Admin → Ticket store, or TURSO_DATABASE_URL)");
  if (missing.length) console.warn("[tickets] Ticket store not fully configured, missing: " + missing.join(", "));
}

const ticketCheckoutLimited = makeWindowLimiter({ windowMs: 15 * 60 * 1000, max: 10, maxKeys: 10000 });
const ticketReadLimited = makeWindowLimiter({ windowMs: 15 * 60 * 1000, max: 120, maxKeys: 10000 });
const ticketJsonParser = express.json({ limit: "32kb" });
const stripeRawParser = express.raw({ type: "*/*", limit: "512kb" });
const TICKET_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

/** The store a request names, or null. */
/** @param {Request} req @returns {TicketStoreConfig | null} */
function requestedStore(req) {
  const id = String(req.params.store || "");
  if (!STORE_ID_RE.test(id) || !Object.prototype.hasOwnProperty.call(TICKET_STORES, id)) return null;
  return TICKET_STORES[id];
}

app.get("/api/v1/tickets/:store/availability", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (ticketReadLimited(clientIp(req))) return res.status(429).json({ error: "rate_limited" });
  const store = requestedStore(req);
  if (!store) return res.status(404).json({ error: "not_found" });
  if (!ticketStoreReady(store, process.env)) return res.json({ ready: false, passes: {} });
  const left = await ticketAvailability(store, ticketDeps);
  res.json({ ready: !!left, passes: left || {} });
});

app.post("/api/v1/tickets/:store/checkout", function (req, res, next) {
  if (ticketCheckoutLimited(clientIp(req))) return res.status(429).json({ error: "rate_limited" });
  next();
}, function (req, res, next) {
  ticketJsonParser(req, res, function (/** @type {unknown} */ err) {
    if (err) return res.status(400).json({ error: "bad_request" });
    next();
  });
}, async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  const store = requestedStore(req);
  if (!store) return res.status(404).json({ error: "not_found" });
  if (!ticketStoreReady(store, process.env)) return res.status(503).json({ error: "not_configured" });
  const host = String(req.get("host") || "");
  if (!TICKET_HOST_RE.test(host)) return res.status(400).json({ error: "bad_request" });
  // Where an off-page payment method (a bank redirect) brings the buyer back: the page the
  // section is on (the body's path, a plain same-site path only), else the store's, else "/".
  const asked = req.body && typeof req.body.returnPath === "string" ? req.body.returnPath : "";
  const path = /^\/[A-Za-z0-9/_-]{0,200}$/.test(asked) && asked.indexOf("//") === -1 ? asked
    : typeof store.returnPath === "string" && /^\/[A-Za-z0-9/_-]*$/.test(store.returnPath) ? store.returnPath : "/";
  const returnUrl = "https://" + host + path + "?ticket_session={CHECKOUT_SESSION_ID}";
  try {
    const out = await startTicketCheckout(store, req.body, returnUrl, ticketDeps);
    res.status(out.status).json(out.body);
  } catch (error) {
    console.error("[tickets] checkout failed:", error && error.message);
    res.status(500).json({ error: "unavailable" });
  }
});

app.get("/api/v1/tickets/:store/session", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (ticketReadLimited(clientIp(req))) return res.status(429).json({ error: "rate_limited" });
  const store = requestedStore(req);
  const id = String(req.query.id || "");
  if (!store || !SESSION_ID_RE.test(id)) return res.status(404).json({ error: "not_found" });
  if (!ticketStoreReady(store, process.env)) return res.status(503).json({ error: "not_configured" });
  const r = await stripeCall(ticketDeps, store, "GET", "/checkout/sessions/" + id, null);
  const session = r.json && typeof r.json === "object" ? /** @type {Record<string, unknown>} */ (r.json) : null;
  if (r.status !== 200 || !session) return res.status(r.status === 404 ? 404 : 502).json({ error: "unavailable" });
  const metadata = session.metadata && typeof session.metadata === "object" ? /** @type {Record<string, unknown>} */ (session.metadata) : {};
  if (metadata.store_id !== store.storeId) return res.status(404).json({ error: "not_found" });
  if (session.status === "open") return res.json({ status: "open" });
  if (session.status === "expired") return res.json({ status: "expired" });
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return res.json({ status: "processing" });
  const result = await fulfilTicketSession(store, session, ticketDeps);
  if (!result.summary) return res.status(503).json({ error: "unavailable" });
  // What the page shows: never the emails.
  res.json({
    status: result.summary.status,
    emailSent: result.emailed === true,
    tickets: (result.summary.tickets || []).map(function (t) {
      return { number: formatTicketNumber(t.number), name: t.holder_name, pass: t.pass_name, role: t.dance_role, status: t.status };
    }),
  });
});

app.post("/api/v1/tickets/stripe-webhook", function (req, res, next) {
  if (!TICKET_STORE_IDS.length) return res.status(404).json({ error: "not_found" });
  stripeRawParser(req, res, function (/** @type {unknown} */ err) {
    if (err) return res.status(400).json({ error: "bad_request" });
    next();
  });
}, async function (req, res) {
  const secrets = String(process.env["STRIPE_WEBHOOK_SECRET"] || "");
  if (!secrets.trim()) return res.status(503).json({ error: "not_configured" });
  if (!verifyStripeSignature(req.body, req.get("stripe-signature"), secrets, Date.now())) {
    return res.status(400).json({ error: "bad_signature" });
  }
  /** @type {unknown} */
  let event = null;
  try { event = JSON.parse(req.body.toString("utf8")); } catch { event = null; }
  if (!event || typeof event !== "object") return res.status(400).json({ error: "bad_request" });
  try {
    const status = await handleStripeEvent(/** @type {Record<string, unknown>} */ (event), TICKET_STORES, ticketDeps);
    res.status(status).json({ received: status === 200 });
  } catch (error) {
    console.error("[tickets] webhook failed:", error && error.message);
    res.status(500).json({ error: "failed" });
  }
});
