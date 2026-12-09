// @ts-check
// server.js: the Ticket store (the site's own ticketing, paid with Stripe). A Ticket store
// section sells passes; the payment runs in Stripe's EMBEDDED checkout (an iframe served by
// Stripe), so card data never reaches this server, the page's own scripts or the database
// (PCI DSS SAQ A). The orders and tickets live in the SITE'S OWN Turso database (libSQL),
// reached over Turso's HTTP API (Hrana `/v2/pipeline`) with plain fetch; this server creates
// its tables on first use. It is independent of the festival app backend and /manage.
//  - GET  /api/v1/tickets/:store/availability  what is left of each pass with a capacity, whether
//    any promo code is live (`promo`), and the publishable key from STRIPE_PUBLISHABLE_KEY, when set;
//  - POST /api/v1/tickets/:store/checkout      validates the order against the BAKED pass
//    list (names, prices and capacities come from the export, never from the browser),
//    stores it as pending (one write transaction: the capacity check and the insert are
//    atomic) and creates the Stripe Checkout Session (ui_mode form: only Stripe's payment form,
//    styled by the page; the embedded payment page when Stripe refuses the form); answers the
//    session's client secret and which of the two it is;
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
/** @import { Env, TicketCallResult, TicketDeps, TicketEmail, TicketEmailTemplate, TicketOrderSummary, TicketPromo, TicketStoreConfig, TicketSummaryTicket, TursoResult, TursoStmt } from "./types.js" */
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
const TICKET_DANCE_ROLES = ["Leader", "Follower", "RoleRotation"];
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
  // v2: the language the buyer ordered in (the ticket emails' language). Its own table, so an
  // older database gains it with CREATE IF NOT EXISTS (SQLite has no ADD COLUMN IF NOT EXISTS).
  "CREATE TABLE IF NOT EXISTS ticket_order_languages (order_id TEXT PRIMARY KEY REFERENCES ticket_orders (id), language TEXT NOT NULL)",
  // The boxes the buyer ticked before paying ("terms", "non_refundable"), with the page linked
  // then and when: evidence for a refund request or a card dispute. Its own table, like languages.
  "CREATE TABLE IF NOT EXISTS ticket_order_consents (order_id TEXT NOT NULL REFERENCES ticket_orders (id), kind TEXT NOT NULL,"
    + " document_url TEXT, accepted_at INTEGER NOT NULL, PRIMARY KEY (order_id, kind))",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (1)",
  // v3: promo codes (made in the editor: a fixed amount off each ticket, never down to free) and
  // the code each order used, with its discount.
  "CREATE TABLE IF NOT EXISTS ticket_promo_codes ("
    + "store_id TEXT NOT NULL, code TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),"
    + " pass_ids TEXT NOT NULL DEFAULT '', max_uses INTEGER, expires_at INTEGER,"
    + " active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, PRIMARY KEY (store_id, code))",
  "CREATE TABLE IF NOT EXISTS ticket_order_promos (order_id TEXT PRIMARY KEY REFERENCES ticket_orders (id), code TEXT NOT NULL, discount INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS ticket_order_promos_code_idx ON ticket_order_promos (code)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (2)",
  // v4: free passes (given from the editor): their orders, so they never take a pass's seats.
  "CREATE TABLE IF NOT EXISTS ticket_free_passes (order_id TEXT PRIMARY KEY REFERENCES ticket_orders (id), created_at INTEGER NOT NULL)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (3)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (4)",
  // v5: the buyer's billing country (ISO 3166-1 alpha-2) Stripe collected with the payment, for
  // the editor's sales numbers. Its own table, like languages; orders paid before it have none.
  "CREATE TABLE IF NOT EXISTS ticket_order_countries (order_id TEXT PRIMARY KEY REFERENCES ticket_orders (id), country TEXT NOT NULL)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (5)",
  // v6: passes paid in cash (given from the editor, owner 2026-12-09): their orders. Unlike free
  // passes they take a pass's seats; they never count toward its online seats.
  "CREATE TABLE IF NOT EXISTS ticket_cash_passes (order_id TEXT PRIMARY KEY REFERENCES ticket_orders (id), created_at INTEGER NOT NULL)",
  "INSERT OR IGNORE INTO ticket_schema (version) VALUES (6)",
];

// ── Free passes ─────────────────────────────────────────────────────────────

/**
 * One free or cash pass as the editor sends it: a pass of the store (any, even switched to Sold
 * out: that switch only stops web sales), the person's name and email (the ticket is emailed),
 * dance role and, for a pass paid in cash (`payment: "cash"`), the amount paid in the
 * currency's smallest unit (whole, 0 or more).
 */
/** @param {TicketStoreConfig} store @param {unknown} input @returns {{ ok: true, pass: TicketStoreConfig["passes"][number], name: string, email: string, role: string, cash: number | null } | { ok: false, error: string }} */
export function parseTicketFreePass(store, input) {
  const v = input && typeof input === "object" ? /** @type {Record<string, unknown>} */ (input) : {};
  const pass = (store.passes || []).find(function (p) { return p.id === v.pass; });
  if (!pass) return { ok: false, error: "unknown_pass" };
  const name = ticketText(v.name, 120);
  if (!name) return { ok: false, error: "holder_name" };
  const email = ticketEmail(v.email);
  if (!email) return { ok: false, error: "holder_email" };
  const role = typeof v.role === "string" ? v.role : "";
  if (TICKET_DANCE_ROLES.indexOf(role) === -1) return { ok: false, error: "role" };
  if (v.payment === undefined || v.payment === "free") return { ok: true, pass: pass, name: name, email: email, role: role, cash: null };
  if (v.payment !== "cash") return { ok: false, error: "payment" };
  const amount = v.amount;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0 || amount > 100000000) return { ok: false, error: "amount" };
  return { ok: true, pass: pass, name: name, email: email, role: role, cash: amount };
}

/**
 * Give one free or cash pass: a paid order (of 0, or of the cash amount) with its one ticket (a
 * fresh number; a collision retries), then its ticket email (sent once). A free pass is marked
 * free so it takes no seat. A cash pass is marked cash: it takes a seat like a web sale (owner
 * 2026-12-09), so it is only given while the pass has a seat left (`no_seats` otherwise; the
 * check and the insert are one transaction), but never counts toward the online seats. The
 * email goes in `language` when given. Returns the ticket number and whether the email went out.
 */
/** @param {TicketStoreConfig} store @param {unknown} input @param {string} language @param {TicketDeps} deps @returns {Promise<{ ok: true, number: string, emailed: boolean } | { ok: false, error: string }>} */
export async function issueTicketFreePass(store, input, language, deps) {
  const person = parseTicketFreePass(store, input);
  if (!person.ok) return person;
  if (!(await ensureTicketSchema(deps))) return { ok: false, error: "unavailable" };
  const orderId = deps.uuid();
  for (let attempt = 0; attempt < 3; attempt++) {
    const now = deps.now();
    const number = newTicketNumber(deps.random);
    const amount = person.cash === null ? 0 : person.cash;
    const capacity = ticketCapacities(store)[person.pass.id];
    // A cash pass takes a seat: the order is only inserted while one is left (the rest follow it).
    const seat = person.cash !== null && capacity !== undefined;
    const exists = " WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ?)";
    /** @type {TursoStmt[]} */
    const stmts = [
      tursoStmt("INSERT INTO ticket_orders (id, store_id, status, buyer_name, buyer_email, amount_total, amount_paid, currency, expires_at, paid_at, created_at, updated_at)"
        + " SELECT ?, ?, 'paid', ?, ?, ?, ?, ?, ?, ?, ?, ?" + (seat ? " WHERE " + TAKEN_SQL + " + 1 <= ?" : ""),
      /** @type {unknown[]} */ ([orderId, store.storeId, person.name, person.email, amount, amount, store.currency, now, now, now, now])
        .concat(seat ? [store.storeId, person.pass.id, store.storeId, now, person.pass.id, capacity] : [])),
      tursoStmt("INSERT INTO ticket_order_items (order_id, position, pass_id, pass_name, pass_kind, unit_amount, holder_name, holder_email, dance_role) SELECT ?, 0, ?, ?, ?, ?, ?, ?, ?" + exists,
        [orderId, person.pass.id, person.pass.name, person.pass.passKind || null, amount, person.name, person.email, person.role, orderId]),
      tursoStmt("INSERT INTO tickets (number, order_id, position, store_id, pass_id, pass_name, pass_kind, holder_name, holder_email, dance_role, buyer_email, created_at)"
        + " SELECT ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?" + exists,
      [number, orderId, store.storeId, person.pass.id, person.pass.name, person.pass.passKind || null, person.name, person.email, person.role, person.email, now, orderId]),
      tursoStmt("INSERT INTO " + (person.cash === null ? "ticket_free_passes" : "ticket_cash_passes") + " (order_id, created_at) SELECT ?, ?" + exists, [orderId, now, orderId]),
    ];
    if (language && TICKET_LANGUAGE_RE.test(language)) {
      stmts.push(tursoStmt("INSERT INTO ticket_order_languages (order_id, language) SELECT ?, ?" + exists, [orderId, language, orderId]));
    }
    const r = await tursoExecute(deps, stmts, true);
    if (r.ok && r.results[0].affected !== 1) return { ok: false, error: "no_seats" };
    if (r.ok) {
      const summary = await ticketOrderSummary(orderId, deps);
      const emailed = summary ? await sendTicketEmailsOnce(store, summary, deps) : false;
      return { ok: true, number: number, emailed: emailed };
    }
    if (!/UNIQUE|constraint/i.test(r.error || "")) {
      deps.log("[tickets] could not give a " + (person.cash === null ? "free" : "cash") + " pass: " + r.error);
      return { ok: false, error: "unavailable" };
    }
  }
  return { ok: false, error: "unavailable" };
}

/** The store's free and cash passes, newest first (the editor's list). */
/** @param {string} storeId @param {TicketDeps} deps @returns {Promise<Record<string, unknown>[] | null>} */
export async function listTicketFreePasses(storeId, deps) {
  if (!(await ensureTicketSchema(deps))) return null;
  const r = await tursoExecute(deps, [tursoStmt(
    "SELECT t.number, t.holder_name, t.holder_email, t.pass_id, t.pass_name, t.dance_role, t.status, t.created_at, o.email_sent_at,"
      + " c.order_id AS cash_order, o.amount_paid"
      + " FROM tickets t JOIN ticket_orders o ON o.id = t.order_id"
      + " LEFT JOIN ticket_free_passes f ON f.order_id = t.order_id LEFT JOIN ticket_cash_passes c ON c.order_id = t.order_id"
      + " WHERE t.store_id = ? AND (f.order_id IS NOT NULL OR c.order_id IS NOT NULL) ORDER BY t.created_at DESC, t.number",
    [storeId])]);
  if (!r.ok) return null;
  return r.results[0].rows.map(function (row) {
    return {
      number: String(row.number), name: String(row.holder_name), email: row.holder_email == null ? "" : String(row.holder_email),
      passId: String(row.pass_id), passName: String(row.pass_name), role: row.dance_role == null ? "" : String(row.dance_role),
      status: row.status === "void" ? "void" : "valid", createdAt: Number(row.created_at), emailed: row.email_sent_at != null,
      payment: row.cash_order == null ? "free" : "cash", amount: row.cash_order == null ? 0 : Number(row.amount_paid || 0),
    };
  });
}

/** Cancel a free or cash pass (its ticket becomes void: the door refuses it; a cash pass frees its seat). Only those. */
/** @param {string} storeId @param {string} number @param {TicketDeps} deps @returns {Promise<boolean>} */
export async function voidTicketFreePass(storeId, number, deps) {
  if (!(await ensureTicketSchema(deps))) return false;
  const r = await tursoExecute(deps, [tursoStmt(
    "UPDATE tickets SET status = 'void' WHERE store_id = ? AND number = ? AND status = 'valid'"
      + " AND (order_id IN (SELECT order_id FROM ticket_free_passes) OR order_id IN (SELECT order_id FROM ticket_cash_passes))",
    [storeId, number])]);
  return r.ok && r.results[0].affected === 1;
}

// ── Promo codes ─────────────────────────────────────────────────────────────

/** A promo code as typed: letters, digits, - and _, 3–32, case-insensitive (kept upper-case). */
const PROMO_CODE_RE = /^[A-Z0-9_-]{3,32}$/;
/** What a discounted ticket still costs at least (smallest currency unit): a code never makes it free. */
const PROMO_MIN_PRICE = 50;

/** @param {unknown} value @returns {string} */
export function ticketPromoCode(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return PROMO_CODE_RE.test(code) ? code : "";
}

/** The uses of a code that count: paid orders and checkouts still holding their seats. Args: store id, now. */
const PROMO_USES_SQL = "(SELECT count(*) FROM ticket_order_promos p JOIN ticket_orders o ON o.id = p.order_id"
  + " WHERE o.store_id = ? AND p.code = c.code AND (o.status = 'paid' OR (o.status = 'pending' AND o.expires_at > ?)))";

/** @param {Record<string, unknown>} row @returns {TicketPromo} */
function promoOfRow(row) {
  const passIds = String(row.pass_ids || "").split(",").filter(Boolean);
  return {
    code: String(row.code),
    amount: Number(row.amount),
    passIds: passIds.length ? passIds : null,
    maxUses: row.max_uses == null ? null : Number(row.max_uses),
    expiresAt: row.expires_at == null ? null : Number(row.expires_at),
    active: Number(row.active) === 1,
    uses: row.uses == null ? 0 : Number(row.uses),
  };
}

/** A live code of the store (active, not expired, uses left), or null. */
/** @param {TicketStoreConfig} store @param {string} code @param {TicketDeps} deps @returns {Promise<TicketPromo | null>} */
export async function ticketPromoLookup(store, code, deps) {
  if (!code || !(await ensureTicketSchema(deps))) return null;
  const now = deps.now();
  const r = await tursoExecute(deps, [tursoStmt(
    "SELECT code, amount, pass_ids, max_uses, expires_at, active, " + PROMO_USES_SQL + " AS uses FROM ticket_promo_codes c WHERE c.store_id = ? AND c.code = ?",
    [store.storeId, now, store.storeId, code])]);
  const row = r.ok ? r.results[0].rows[0] : undefined;
  if (!row) return null;
  const promo = promoOfRow(row);
  if (!promo.active || (promo.expiresAt != null && promo.expiresAt <= now) || (promo.maxUses != null && promo.uses >= promo.maxUses)) return null;
  return promo;
}

/**
 * Whether the store has at least one live code (active, not expired, uses left), so the page
 * shows its promo code box only when a code can work. False when the database cannot say.
 */
/** @param {TicketStoreConfig} store @param {TicketDeps} deps @returns {Promise<boolean>} */
export async function ticketHasLivePromo(store, deps) {
  if (!(await ensureTicketSchema(deps))) return false;
  const now = deps.now();
  const r = await tursoExecute(deps, [tursoStmt(
    "SELECT 1 AS live FROM ticket_promo_codes c WHERE c.store_id = ? AND c.active = 1 AND (c.expires_at IS NULL OR c.expires_at > ?)"
      + " AND (c.max_uses IS NULL OR " + PROMO_USES_SQL + " < c.max_uses) LIMIT 1",
    [store.storeId, now, store.storeId, now])]);
  return r.ok && r.results[0].rows.length > 0;
}

/** A code's discount on one ticket of a pass: its amount, never below the minimum price; 0 when the code is for other passes. */
/** @param {TicketPromo | null | undefined} promo @param {string} passId @param {number} price @returns {number} */
export function ticketPromoDiscount(promo, passId, price) {
  if (!promo || (promo.passIds && promo.passIds.indexOf(passId) === -1) || price <= PROMO_MIN_PRICE) return 0;
  return Math.min(promo.amount, price - PROMO_MIN_PRICE);
}

/** The store's codes with their uses (the editor's list). */
/** @param {string} storeId @param {TicketDeps} deps @returns {Promise<TicketPromo[] | null>} */
export async function listTicketPromoCodes(storeId, deps) {
  if (!(await ensureTicketSchema(deps))) return null;
  const r = await tursoExecute(deps, [tursoStmt(
    "SELECT code, amount, pass_ids, max_uses, expires_at, active, " + PROMO_USES_SQL + " AS uses FROM ticket_promo_codes c WHERE c.store_id = ? ORDER BY c.created_at DESC",
    [storeId, deps.now(), storeId])]);
  return r.ok ? r.results[0].rows.map(promoOfRow) : null;
}

/** Make a code (the editor). "exists" when the store already has it. */
/** @param {string} storeId @param {{ code: string, amount: number, passIds: string[] | null, maxUses: number | null, expiresAt: number | null }} input @param {TicketDeps} deps @returns {Promise<"ok" | "exists" | "error">} */
export async function saveTicketPromoCode(storeId, input, deps) {
  if (!(await ensureTicketSchema(deps))) return "error";
  const r = await tursoExecute(deps, [tursoStmt(
    "INSERT INTO ticket_promo_codes (store_id, code, amount, pass_ids, max_uses, expires_at, active, created_at) SELECT ?, ?, ?, ?, ?, ?, 1, ?"
      + " WHERE NOT EXISTS (SELECT 1 FROM ticket_promo_codes WHERE store_id = ? AND code = ?)",
    [storeId, input.code, input.amount, (input.passIds || []).join(","), input.maxUses, input.expiresAt, deps.now(), storeId, input.code])]);
  if (!r.ok) return "error";
  return r.results[0].affected === 1 ? "ok" : "exists";
}

/** Pause/resume or delete a code (the editor); orders that used it keep their discount. */
/** @param {string} storeId @param {string} code @param {"pause" | "resume" | "delete"} action @param {TicketDeps} deps @returns {Promise<boolean>} */
export async function changeTicketPromoCode(storeId, code, action, deps) {
  if (!(await ensureTicketSchema(deps))) return false;
  const stmt = action === "delete"
    ? tursoStmt("DELETE FROM ticket_promo_codes WHERE store_id = ? AND code = ?", [storeId, code])
    : tursoStmt("UPDATE ticket_promo_codes SET active = ? WHERE store_id = ? AND code = ?", [action === "resume" ? 1 : 0, storeId, code]);
  const r = await tursoExecute(deps, [stmt]);
  return r.ok && r.results[0].affected === 1;
}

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
/**
 * The Stripe publishable key from the site's Railway variables (STRIPE_PUBLISHABLE_KEY): the
 * platform's own with Stripe Connect (one for every site, owner 2026-12-02), so a page only
 * carries the connected account. Public by design (Stripe.js needs it in the browser); only a
 * pk_live_/pk_test_ value is ever handed out, never anything else from the env.
 */
/** @param {Record<string, string | undefined>} env @returns {string} */
export function ticketPublishableKey(env) {
  const key = String(env["STRIPE_PUBLISHABLE_KEY"] || "").trim();
  return /^pk_(live|test)_[A-Za-z0-9]{10,250}$/.test(key) ? key : "";
}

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

/** {pass id: online seats} of the passes that have them: web sales stop there (cash passes don't count). */
/** @param {TicketStoreConfig} store @returns {Record<string, number>} */
function ticketOnlineCapacities(store) {
  /** @type {Record<string, number>} */
  const caps = {};
  for (const pass of store.passes || []) {
    if (typeof pass.onlineCapacity === "number" && Number.isInteger(pass.onlineCapacity) && pass.onlineCapacity >= 0) caps[pass.id] = pass.onlineCapacity;
  }
  return caps;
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
// Free passes are extra to capacity (owner 2026-12-03): their tickets are not counted.
const TAKEN_SQL = "((SELECT count(*) FROM tickets WHERE store_id = ? AND pass_id = ? AND status = 'valid'"
  + " AND order_id NOT IN (SELECT order_id FROM ticket_free_passes))"
  + " + (SELECT count(*) FROM ticket_order_items i JOIN ticket_orders o ON o.id = i.order_id"
  + " WHERE o.store_id = ? AND o.status = 'pending' AND o.expires_at > ? AND i.pass_id = ?))";

// Seats of one pass taken by WEB sales (same args): TAKEN_SQL without the passes paid in cash,
// for the pass's online seats (owner 2026-12-09: e.g. 150 seats, 120 sold on the web).
const ONLINE_TAKEN_SQL = "((SELECT count(*) FROM tickets WHERE store_id = ? AND pass_id = ? AND status = 'valid'"
  + " AND order_id NOT IN (SELECT order_id FROM ticket_free_passes) AND order_id NOT IN (SELECT order_id FROM ticket_cash_passes))"
  + " + (SELECT count(*) FROM ticket_order_items i JOIN ticket_orders o ON o.id = i.order_id"
  + " WHERE o.store_id = ? AND o.status = 'pending' AND o.expires_at > ? AND i.pass_id = ?))";

/**
 * What is left of each pass on the web (null = unlimited), or null when the database cannot
 * say: the smaller of its seats left (every sale and cash pass) and its online seats left (web
 * sales only); 0 when switched to Sold out.
 */
/** @param {TicketStoreConfig} store @param {TicketDeps} deps @returns {Promise<Record<string, number | null> | null>} */
export async function ticketAvailability(store, deps) {
  const caps = ticketCapacities(store);
  const online = ticketOnlineCapacities(store);
  /** @type {Record<string, number | null>} */
  const left = {};
  for (const pass of store.passes || []) left[pass.id] = pass.soldOut ? 0 : null;
  const ids = (store.passes || []).map(function (p) { return p.id; }).filter(function (id) { return id in caps || id in online; });
  if (!ids.length) return left;
  if (!(await ensureTicketSchema(deps))) return null;
  const now = deps.now();
  const args = function (/** @type {string} */ id) { return [store.storeId, id, store.storeId, now, id]; };
  const r = await tursoExecute(deps, ids.map(function (id) {
    return tursoStmt("SELECT " + TAKEN_SQL + " AS taken, " + ONLINE_TAKEN_SQL + " AS online_taken", args(id).concat(args(id)));
  }));
  if (!r.ok) return null;
  ids.forEach(function (id, i) {
    const row = r.results[i] && r.results[i].rows[0];
    const taken = row && typeof row.taken === "number" ? row.taken : 0;
    const onlineTaken = row && typeof row.online_taken === "number" ? row.online_taken : 0;
    if (left[id] === 0) return;
    let n = Infinity;
    if (id in caps) n = Math.min(n, caps[id] - taken);
    if (id in online) n = Math.min(n, online[id] - onlineTaken);
    left[id] = Math.max(0, n);
  });
  return left;
}

/**
 * The order a browser asks for, checked against the baked store: every ticket names a
 * known pass, a holder name, a dance role (Leader, Follower or RoleRotation: always asked) and an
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

/** @param {TicketStoreConfig} store @param {unknown} body @param {TicketPromo | null} [promo] @returns {{ ok: true, buyerName: string, buyerEmail: string, items: Record<string, unknown>[], amount: number, fees: number, language: string, promo: { code: string, maxUses: number | null, discount: number } | null, consents: { kind: string, url: string | null }[] } | { ok: false, error: string }} */
export function parseTicketOrder(store, body, promo) {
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
  let discount = 0;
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
    // A promo code takes its amount off each ticket of its passes; the booking fee is on what is paid.
    const off = ticketPromoDiscount(promo, pass.id, pass.price);
    const price = pass.price - off;
    discount += off;
    amount += price;
    fees += ticketBookingFee(store, price);
    items.push({ pass_id: pass.id, pass_name: pass.name, pass_kind: pass.passKind || null, unit_amount: price, discount: off,
      holder_name: name, holder_email: email || null, dance_role: role });
  }
  // The page language the buyer ordered in ("es", "pt-BR"): the ticket emails' language.
  const language = typeof input.language === "string" && TICKET_LANGUAGE_RE.test(input.language) ? input.language : "";
  // The boxes the store asks for must arrive ticked (the page asks first; never trust it alone).
  const consents = ticketConsents(store, input.accept);
  if (!consents.ok) return { ok: false, error: consents.error };
  // The amount charged: the tickets plus their booking fees.
  return { ok: true, buyerName: buyerName, buyerEmail: buyerEmail, items: items, amount: amount + fees, fees: fees, language: language,
    promo: discount > 0 && promo ? { code: promo.code, maxUses: promo.maxUses, discount: discount } : null,
    consents: consents.accepted };
}

/**
 * The consents an order carries: every box the store asks for ("terms", "non_refundable") must be
 * ticked (`accept: { terms: true, nonRefundable: true }`); answers them with their page link.
 */
/** @param {TicketStoreConfig} store @param {unknown} accept @returns {{ ok: true, accepted: { kind: string, url: string | null }[] } | { ok: false, error: string }} */
export function ticketConsents(store, accept) {
  const a = accept && typeof accept === "object" ? /** @type {Record<string, unknown>} */ (accept) : {};
  const asked = store.consents || {};
  /** @type {{ kind: string, url: string | null }[]} */
  const accepted = [];
  if (asked.terms) {
    if (a.terms !== true) return { ok: false, error: "terms" };
    accepted.push({ kind: "terms", url: asked.terms.url || null });
  }
  if (asked.nonRefundable) {
    if (a.nonRefundable !== true) return { ok: false, error: "non_refundable" };
    accepted.push({ kind: "non_refundable", url: asked.nonRefundable.url || null });
  }
  return { ok: true, accepted: accepted };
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

/**
 * How Stripe shows the checkout: "form" = only its payment form (the page styles it); "page" =
 * its embedded payment page, the fallback when Stripe refuses the form. The page's header keeps
 * Stripe's own business name; branding_settings paints it white with the ticket colour's Pay
 * button and the site's font (when Stripe has it).
 */
/** @param {TicketStoreConfig} store @param {"form" | "page"} ui @returns {Record<string, unknown>} */
export function checkoutUiParams(store, ui) {
  if (ui === "form") return { ui_mode: "form" };
  /** @type {Record<string, string>} */
  const branding = { border_style: "rounded", background_color: "#ffffff" };
  const look = store.checkout;
  if (look && look.button) branding.button_color = look.button;
  if (look && look.font) branding.font_family = look.font;
  return { ui_mode: "embedded_page", redirect_on_completion: "if_required", branding_settings: branding };
}

/** The Checkout Session parameters of an order (one line per pass, then the booking fees). */
/** @param {TicketStoreConfig} store @param {string} orderId @param {{ buyerEmail: string, items: Record<string, unknown>[], amount: number, fees?: number, promo?: { code: string } | null, consents?: { kind: string, url: string | null }[] }} order @param {string} returnUrl @param {number} nowMs @param {"form" | "page"} [ui] @returns {Record<string, unknown>} */
export function checkoutSessionParams(store, orderId, order, returnUrl, nowMs, ui) {
  /** @type {Map<string, { name: string, price: number, quantity: number }>} */
  const lines = new Map();
  const code = order.promo ? order.promo.code : "";
  for (const item of order.items) {
    const id = String(item.pass_id);
    const line = lines.get(id);
    if (line) line.quantity += 1;
    else lines.set(id, { name: String(item.pass_name) + (Number(item.discount) > 0 && code ? " (" + code + ")" : ""), price: Number(item.unit_amount), quantity: 1 });
  }
  const title = ticketText(store.title, 120);
  // What the organizer reads in Stripe's payments list: "Event - Full pass ×2, Party pass".
  const passList = [...lines.values()].map(function (line) {
    return line.quantity > 1 ? line.name + " ×" + line.quantity : line.name;
  }).join(", ");
  const description = [title || ticketText(store.siteName, 120), passList].filter(Boolean).join(" - ").slice(0, 500);
  // On the payment in Stripe too (what the organizer sees in a dispute): which boxes were ticked.
  /** @type {Record<string, string>} */
  const metadata = { order_id: orderId, store_id: store.storeId };
  (order.consents || []).forEach(function (consent) { metadata[consent.kind + "_accepted"] = "yes"; });
  /** @type {Record<string, unknown>} */
  const params = {
    ...checkoutUiParams(store, ui || "form"),
    mode: "payment",
    return_url: returnUrl,
    customer_email: order.buyerEmail,
    client_reference_id: orderId,
    expires_at: Math.floor(nowMs / 1000) + TICKET_SESSION_MINUTES * 60,
    metadata: metadata,
    line_items: [...lines.values()].map(function (line) {
      return {
        quantity: line.quantity,
        price_data: { currency: store.currency, unit_amount: line.price, product_data: { name: title ? title + " · " + line.name : line.name } },
      };
    }).concat(order.fees && order.fees > 0
      ? [{ quantity: 1, price_data: { currency: store.currency, unit_amount: order.fees, product_data: { name: "Booking fee" } } }]
      : []),
    payment_intent_data: { description: description, metadata: metadata },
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
/** @param {TicketStoreConfig} store @param {string} orderId @param {{ buyerName: string, buyerEmail: string, items: Record<string, unknown>[], amount: number, language?: string, promo?: { code: string, maxUses: number | null, discount: number } | null, consents?: { kind: string, url: string | null }[] }} order @param {TicketDeps} deps @returns {Promise<{ status: "ok" } | { status: "sold_out", remaining: Record<string, number> } | { status: "promo_used_up" } | { status: "error" }>} */
export async function createTicketOrder(store, orderId, order, deps) {
  if (!(await ensureTicketSchema(deps))) return { status: "error" };
  const caps = ticketCapacities(store);
  const online = ticketOnlineCapacities(store);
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
  // The online seats (web sales only), in the same transaction.
  for (const id of Object.keys(wanted)) {
    if (!(id in online)) continue;
    checks.push(ONLINE_TAKEN_SQL + " + ? <= ?");
    checkArgs.push(store.storeId, id, store.storeId, now, id, wanted[id], online[id]);
  }
  // A code with a use limit: still a use left, in the same transaction as the seats.
  if (order.promo && order.promo.maxUses != null) {
    checks.push("(SELECT " + PROMO_USES_SQL + " FROM ticket_promo_codes c WHERE c.store_id = ? AND c.code = ?) < ?");
    checkArgs.push(store.storeId, now, store.storeId, order.promo.code, order.promo.maxUses);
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
  if (order.promo) {
    stmts.push(tursoStmt(
      "INSERT INTO ticket_order_promos (order_id, code, discount) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ?)",
      [orderId, order.promo.code, order.promo.discount, orderId]));
  }
  if (order.language) {
    stmts.push(tursoStmt(
      "INSERT INTO ticket_order_languages (order_id, language) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ?)",
      [orderId, order.language, orderId]));
  }
  (order.consents || []).forEach(function (consent) {
    stmts.push(tursoStmt(
      "INSERT INTO ticket_order_consents (order_id, kind, document_url, accepted_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ?)",
      [orderId, consent.kind, consent.url, now, orderId]));
  });
  const r = await tursoExecute(deps, stmts, true);
  if (!r.ok) {
    deps.log("[tickets] could not store an order: " + r.error);
    return { status: "error" };
  }
  if (r.results[0].affected === 1) return { status: "ok" };
  if (order.promo && order.promo.maxUses != null) {
    const still = await ticketPromoLookup(store, order.promo.code, deps);
    if (!still) return { status: "promo_used_up" };
  }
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
  const input = body && typeof body === "object" ? /** @type {Record<string, unknown>} */ (body) : {};
  // A promo code the buyer typed: it must be live now (the price never trusts the browser).
  const asked = input.promo === undefined || input.promo === null || input.promo === "" ? "" : ticketPromoCode(input.promo);
  if (input.promo && !asked) return { status: 400, body: { error: "unknown_promo" } };
  const promo = asked ? await ticketPromoLookup(store, asked, deps) : null;
  if (asked && !promo) return { status: 400, body: { error: "unknown_promo" } };
  const order = parseTicketOrder(store, body, promo);
  if (!order.ok) return { status: 400, body: { error: order.error } };
  const orderId = deps.uuid();
  const created = await createTicketOrder(store, orderId, order, deps);
  if (created.status === "sold_out") return { status: 409, body: { error: "sold_out", remaining: created.remaining } };
  if (created.status === "promo_used_up") return { status: 409, body: { error: "unknown_promo" } };
  if (created.status !== "ok") return { status: 503, body: { error: "unavailable" } };

  /** @type {"form" | "page"} */
  let ui = "form";
  let session = await stripeCall(deps, store, "POST", "/checkout/sessions",
    checkoutSessionParams(store, orderId, order, returnUrl, deps.now(), ui), "ticket-order-" + orderId);
  // Stripe refused the form itself (ui_mode): its embedded page still sells. Only then: a retry
  // that wouldn't change what Stripe refused would fail the same way. Another idempotency key:
  // the first one belongs to other params (a 400 created no session).
  if (session.status === 400 && refusedFormMode(session.json)) {
    deps.log("[tickets] Stripe refused the payment form, opening its payment page: " + stripeErrorMessage(session.json));
    ui = "page";
    session = await stripeCall(deps, store, "POST", "/checkout/sessions",
      checkoutSessionParams(store, orderId, order, returnUrl, deps.now(), ui), "ticket-order-" + orderId + "-page");
  }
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
  return { status: 200, body: { clientSecret: s.client_secret, ui: ui === "form" ? "form" : "page" } };
}

/** Stripe's error message of a failed call ("" when none). */
/** @param {unknown} json @returns {string} */
function stripeErrorMessage(json) {
  const err = json && typeof json === "object" ? /** @type {Record<string, unknown>} */ (json).error : null;
  return err && typeof err === "object" ? ticketText(/** @type {Record<string, unknown>} */ (err).message, 300) : "";
}

/**
 * Did Stripe refuse the form mode itself? Its error names `ui_mode` as the parameter, or in the
 * message when it names no parameter or another one (e.g. "return_url … with ui_mode form").
 */
/** @param {unknown} json @returns {boolean} */
function refusedFormMode(json) {
  const err = json && typeof json === "object" ? /** @type {Record<string, unknown>} */ (json).error : null;
  if (!err || typeof err !== "object") return false;
  const e = /** @type {Record<string, unknown>} */ (err);
  return /^ui_mode/.test(String(e.param || "")) || /\bui_mode\b/.test(String(e.message || ""));
}

/**
 * The buyer's billing country of a completed session (Stripe's `customer_details.address.country`,
 * collected with the card), as an ISO 3166-1 alpha-2 code, or null when Stripe has none.
 */
/** @param {Record<string, unknown>} session @returns {string | null} */
export function sessionCountry(session) {
  const details = session.customer_details && typeof session.customer_details === "object" ? /** @type {Record<string, unknown>} */ (session.customer_details) : {};
  const address = details.address && typeof details.address === "object" ? /** @type {Record<string, unknown>} */ (details.address) : {};
  const country = typeof address.country === "string" ? address.country.trim().toUpperCase() : "";
  return /^[A-Z]{2}$/.test(country) ? country : null;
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
  // The language table may be new to an older database: read it only once the schema is in place.
  const withLanguage = await ensureTicketSchema(deps);
  const r = await tursoExecute(deps, [
    tursoStmt("SELECT id, store_id, status, buyer_name, buyer_email, amount_total, amount_paid, currency, stripe_session_id, email_sent_at FROM ticket_orders WHERE id = ?", [orderId]),
    tursoStmt("SELECT number, holder_name, holder_email, pass_id, pass_name, pass_kind, dance_role, status FROM tickets WHERE order_id = ? ORDER BY position", [orderId]),
  ].concat(withLanguage ? [
    tursoStmt("SELECT language FROM ticket_order_languages WHERE order_id = ?", [orderId]),
    tursoStmt("SELECT 1 AS free FROM ticket_free_passes WHERE order_id = ?", [orderId]),
    tursoStmt("SELECT 1 AS cash FROM ticket_cash_passes WHERE order_id = ?", [orderId]),
  ] : []));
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
    language: withLanguage && r.results[2] && r.results[2].rows[0] ? String(r.results[2].rows[0].language) : "",
    free_pass: !!(withLanguage && r.results[3] && r.results[3].rows[0]),
    cash_pass: !!(withLanguage && r.results[4] && r.results[4].rows[0]),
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
/** @param {string} orderId @param {string} sessionId @param {string | null} paymentIntent @param {number | null} amountPaid @param {TicketDeps} deps @param {string | null} [country] @returns {Promise<TicketOrderSummary | null>} */
export async function fulfilTicketOrder(orderId, sessionId, paymentIntent, amountPaid, deps, country) {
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
    // The buyer's billing country, once (the first fulfilment wins; webhook and return page race).
    if (country) {
      stmts.push(tursoStmt(
        "INSERT OR IGNORE INTO ticket_order_countries (order_id, country)"
          + " SELECT ?, ? WHERE EXISTS (SELECT 1 FROM ticket_orders WHERE id = ? AND stripe_session_id = ? AND status = 'paid')",
        [orderId, country, orderId, sessionId]));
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
    typeof session.amount_total === "number" ? session.amount_total : null, deps, sessionCountry(session));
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

/** A page language code as the site sends it ("es", "pt-BR"). */
const TICKET_LANGUAGE_RE = /^[a-z]{2,3}$|^[a-z]{2,3}-[A-Za-z]{2,4}$/;

/**
 * The email's own words in English and Spanish (owner 2026-12-03: these two are enough); any
 * other language gets English. The organizer's subject and body are theirs, per language.
 */
const MAIL_WORDS = {
  en: {
    subject: "Your tickets for {{event}}",
    body: "Hi {{name}},\n\nThank you for your order! Here are your tickets for {{event}}.\n\n{{tickets}}\n\nShow the QR code at the entrance. See you on the dance floor!",
    freeBody: "Hi {{name}},\n\nYou're on the guest list! Here is your ticket for {{event}}.\n\n{{tickets}}\n\nShow the QR code at the entrance. See you on the dance floor!",
    theEvent: "the event",
    yourTicket: "Your ticket",
    tickets: function (/** @type {number} */ n) { return n === 1 ? "1 ticket" : n + " tickets"; },
    yourTickets: function (/** @type {number} */ n) { return n === 1 ? "Your ticket" : "Your " + n + " tickets"; },
    forEvent: "for",
    paid: "paid",
    free: "free pass",
    paidCash: "paid in cash",
    ticket: "Ticket",
    holder: "Ticket holder",
    showQr: "Show this QR code at the entrance",
    showQrText: "Show the QR code at the entrance.",
    questions: "Questions about your order? Just reply to this email.",
    qrAlt: "QR code",
    poweredBy: "Powered by",
  },
  es: {
    subject: "Tus entradas para {{event}}",
    body: "Hola {{name}}:\n\n¡Gracias por tu compra! Aquí tienes tus entradas para {{event}}.\n\n{{tickets}}\n\nEnseña el código QR en la entrada. ¡Nos vemos en la pista!",
    freeBody: "Hola {{name}}:\n\n¡Tienes una invitación! Aquí tienes tu entrada para {{event}}.\n\n{{tickets}}\n\nEnseña el código QR en la entrada. ¡Nos vemos en la pista!",
    theEvent: "el evento",
    yourTicket: "Tu entrada",
    tickets: function (/** @type {number} */ n) { return n === 1 ? "1 entrada" : n + " entradas"; },
    yourTickets: function (/** @type {number} */ n) { return n === 1 ? "Tu entrada" : "Tus " + n + " entradas"; },
    forEvent: "para",
    paid: "pagado",
    free: "invitación",
    paidCash: "pagado en efectivo",
    ticket: "Entrada",
    holder: "Titular",
    showQr: "Enseña este código QR en la entrada",
    showQrText: "Enseña el código QR en la entrada.",
    questions: "¿Dudas sobre tu pedido? Responde a este email.",
    qrAlt: "Código QR",
    poweredBy: "Con la tecnología de",
  },
};

/**
 * The email's language and texts for an order: the language's own subject/body/event/dates/place
 * when the organizer wrote them, else the default language's. The email's own words follow the
 * TEXT's language (no English body under Spanish labels), English when it is neither.
 */
/** @param {TicketEmailTemplate} email @param {string} [language] */
export function ticketEmailTexts(email, language) {
  const fallback = typeof email.defaultLanguage === "string" && TICKET_LANGUAGE_RE.test(email.defaultLanguage) ? email.defaultLanguage : "en";
  const asked = typeof language === "string" && TICKET_LANGUAGE_RE.test(language) ? language : fallback;
  const own = asked !== fallback && email.languages && typeof email.languages === "object" ? email.languages[asked] : undefined;
  const local = own && typeof own === "object" ? own : {};
  const hasOwnText = !!(local.subject || local.body);
  const customDefault = !!((typeof email.subject === "string" && email.subject.trim()) || (typeof email.body === "string" && email.body.trim()));
  // Another language's email: its own words when the organizer wrote them, or when there is
  // nothing custom at all (then the built-in text in that language); else the default text.
  const useLocal = asked !== fallback && (hasOwnText || !customDefault);
  const textLanguage = useLocal ? asked : fallback;
  const words = textLanguage.split("-")[0] === "es" ? MAIL_WORDS.es : MAIL_WORDS.en;
  const text = function (/** @type {unknown} */ v) { return typeof v === "string" && v.trim() ? v : ""; };
  return {
    language: textLanguage,
    words: words,
    subject: useLocal ? text(local.subject) : text(email.subject),
    body: useLocal ? text(local.body) : text(email.body),
    event: useLocal ? text(local.event) : "",
    when: useLocal ? text(local.when) : "",
    where: useLocal ? text(local.where) : "",
  };
}

// The ticket email's look: a dark page and card (like the festival app's sign-in email), the
// site's colours on top, and white ticket cards so every phone camera reads the QR code.
const MAIL_BG = "#0B0F1E";
const MAIL_CARD = "#121933";
const MAIL_LINE = "#222C52";
const MAIL_TEXT = "#AEB8D6";
const MAIL_DIM = "#6B7699";
const TICKET_INK = "#0B0F1E";
// The Social Dance Central logo (public/branding/sdc-logo.png at 240 px, 64 colours), sent
// inline like the QR codes: the editor host's images are same-origin only (CORP), and an
// attachment shows even where remote images are blocked.
const SDC_LOGO_PNG_BASE64 = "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";
const SDC_SITE_URL = "https://socialdancecentral.com";
const MAIL_BODY_FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** #rrggbb → [r, g, b] 0–255. */
/** @param {string} hex @returns {number[]} */
function hexRgb(hex) {
  return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); });
}

/** WCAG relative luminance of a #rrggbb colour. */
/** @param {string} hex @returns {number} */
function luminance(hex) {
  const c = hexRgb(hex).map(function (v) {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** @param {string} a @param {string} b @returns {number} */
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `hex` mixed toward `toward` by `t` (0–1). */
/** @param {string} hex @param {string} toward @param {number} t @returns {string} */
function mix(hex, toward, t) {
  const a = hexRgb(hex);
  const b = hexRgb(toward);
  return "#" + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0"); }).join("");
}

/**
 * The site colour, nudged lighter (on a dark background) or darker (on a light one) until
 * it reads on `bg` (contrast ≥ `min`): a dark green brand still shows on the dark card.
 */
/** @param {string} hex @param {string} bg @param {number} min @returns {string} */
export function readableAccent(hex, bg, min) {
  const toward = luminance(bg) < 0.5 ? "#ffffff" : "#000000";
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const c = mix(hex, toward, t);
    if (contrast(c, bg) >= min) return c;
  }
  return toward;
}

/** Black or white, whichever reads better on `bg`. */
/** @param {string} bg @returns {string} */
function inkOn(bg) {
  return contrast("#ffffff", bg) >= contrast(TICKET_INK, bg) ? "#ffffff" : TICKET_INK;
}

/** A Google Maps search link for the event's place. */
/** @param {string} where @returns {string} */
function mapsUrl(where) {
  return "https://maps.google.com/?q=" + encodeURIComponent(where);
}

/** One white ticket card: pass band, holder, role, QR (inline `cid:` image), number. */
/** @param {TicketSummaryTicket} t @param {number} index @param {number} count @param {{ accent: string, onAccent: string, accentOnWhite: string, heading: string, when: string, where: string, words: typeof MAIL_WORDS.en }} look @returns {string} */
function ticketCardHtml(t, index, count, look) {
  const cid = "ticket-" + t.number;
  const role = t.dance_role
    ? "<tr><td align=\"center\" style=\"padding:12px 24px 0;\"><span style=\"display:inline-block;padding:5px 14px;border:1px solid " + look.accentOnWhite + ";border-radius:999px;font-family:" + MAIL_BODY_FONT + ";font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:" + look.accentOnWhite + ";\">" + escapeHtml(t.dance_role) + "</span></td></tr>"
    : "";
  const place = [look.when, look.where].filter(Boolean).map(escapeHtml).join(" &nbsp;&#9670;&nbsp; ");
  return "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"#FFFFFF\" style=\"width:100%;background:#FFFFFF;border-radius:16px;margin:0 0 18px;border-collapse:separate;\">"
    + "<tr><td bgcolor=\"" + look.accent + "\" style=\"background:" + look.accent + ";border-radius:16px 16px 0 0;padding:14px 22px;\">"
    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\"><tr>"
    + "<td align=\"left\" style=\"font-family:" + look.heading + ";font-size:13px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:" + look.onAccent + ";\">" + escapeHtml(t.pass_name || look.words.ticket) + "</td>"
    + (count > 1 ? "<td align=\"right\" style=\"font-family:" + MAIL_BODY_FONT + ";font-size:12px;font-weight:600;letter-spacing:1px;color:" + look.onAccent + ";white-space:nowrap;\">" + (index + 1) + " / " + count + "</td>" : "")
    + "</tr></table></td></tr>"
    + "<tr><td align=\"center\" style=\"padding:22px 24px 0;\">"
    + "<p style=\"margin:0;font-family:" + MAIL_BODY_FONT + ";font-size:11px;font-weight:600;letter-spacing:3px;text-transform:uppercase;color:#7A849E;\">" + escapeHtml(look.words.holder) + "</p>"
    + "<p style=\"margin:6px 0 0;font-family:" + look.heading + ";font-size:24px;line-height:30px;font-weight:800;color:" + TICKET_INK + ";\">" + escapeHtml(t.holder_name || "") + "</p>"
    + "</td></tr>"
    + role
    + "<tr><td align=\"center\" style=\"padding:18px 24px 0;\"><img src=\"cid:" + cid + "\" width=\"200\" height=\"200\" alt=\"" + escapeHtml(look.words.qrAlt) + " " + escapeHtml(formatTicketNumber(t.number)) + "\" style=\"display:block;width:200px;height:200px;border:0;\"></td></tr>"
    + "<tr><td align=\"center\" style=\"padding:10px 24px 0;\"><p style=\"margin:0;font-family:'SFMono-Regular', Menlo, Consolas, 'Courier New', monospace;font-size:22px;line-height:28px;font-weight:700;letter-spacing:4px;color:" + TICKET_INK + ";white-space:nowrap;\">" + escapeHtml(formatTicketNumber(t.number)) + "</p></td></tr>"
    + "<tr><td style=\"padding:18px 0 0;\"><div style=\"border-top:2px dashed #D5DAE8;font-size:0;line-height:0;\">&nbsp;</div></td></tr>"
    + "<tr><td align=\"center\" style=\"padding:12px 24px 18px;\">"
    + "<p style=\"margin:0;font-family:" + MAIL_BODY_FONT + ";font-size:13px;line-height:19px;color:#5A6480;\">" + escapeHtml(look.words.showQr) + "</p>"
    + (place ? "<p style=\"margin:4px 0 0;font-family:" + MAIL_BODY_FONT + ";font-size:12px;line-height:18px;font-weight:600;letter-spacing:1px;color:" + TICKET_INK + ";\">" + place + "</p>" : "")
    + "</td></tr>"
    + "</table>";
}

/**
 * One ticket email: the store's template (subject + body with {{placeholders}}) inside the
 * site-branded layout (logo on the site's background, share image, site colour, dates and
 * place), the {{tickets}} block (one white card per ticket with its QR code, sent as an
 * inline attachment `cid:` so mail apps that block data: images still show it), the order
 * total for the buyer, and a Social Dance Central footer. Every value is escaped.
 * Placeholders: name, buyer_name, event, ticket_count, order_total, tickets.
 */
/** @param {TicketStoreConfig} store @param {TicketOrderSummary} summary @param {string} recipientName @param {TicketSummaryTicket[]} tickets @param {(text: string) => boolean[][]} qr @param {boolean} [forBuyer] @param {string} [language] @returns {TicketEmail} */
export function renderTicketEmail(store, summary, recipientName, tickets, qr, forBuyer, language) {
  const email = store.email || {};
  // The buyer's language (saved with the order), unless the caller asks for one (the preview).
  const texts = ticketEmailTexts(email, language || summary.language);
  const words = texts.words;
  const brand = typeof email.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(email.accent) ? email.accent.toLowerCase() : "#2f6bff";
  const accent = readableAccent(brand, MAIL_CARD, 4.5);
  const accentOnWhite = readableAccent(brand, "#ffffff", 4.5);
  const eventName = ticketText(texts.event, 120) || ticketText(store.title, 120) || ticketText(store.siteName, 120) || words.theEvent;
  const when = ticketText(texts.when || email.when, 80);
  const where = ticketText(texts.where || email.where, 160);
  const font = typeof email.font === "string" && /^[A-Za-z0-9 ]{1,40}$/.test(email.font) ? email.font : "";
  const heading = (font ? "'" + font + "', " : "") + "'Arial Black', Arial, sans-serif";
  const look = { accent: brand, onAccent: inkOn(brand), accentOnWhite: accentOnWhite, heading: heading, when: when, where: where, words: words };
  const paid = summary.amount_paid == null ? summary.amount_total : summary.amount_paid;
  const total = formatTicketAmount(paid, summary.currency);
  // A free pass (given from the editor): its receipt line says so instead of "paid 0.00".
  const free = summary.free_pass === true;
  // A pass paid in cash (given from the editor): "paid in cash" and its amount.
  const paidWord = summary.cash_pass === true ? words.paidCash : words.paid;
  /** @type {Record<string, string>} */
  const plain = {
    name: recipientName,
    buyer_name: summary.buyer_name,
    event: eventName,
    ticket_count: String(tickets.length),
    order_total: total,
  };
  /** @type {{ filename: string, content: string, content_type: string, content_id: string }[]} */
  const attachments = [];
  const cards = tickets.map(function (t, i) {
    attachments.push({ filename: "ticket-" + t.number + ".png", content: qrPng(qr(ticketQrText(t.number)), 6).toString("base64"), content_type: "image/png", content_id: "ticket-" + t.number });
    return ticketCardHtml(t, i, tickets.length, look);
  }).join("");
  attachments.push({ filename: "social-dance-central.png", content: SDC_LOGO_PNG_BASE64, content_type: "image/png", content_id: "sdc-logo" });
  const cardsText = tickets.map(function (t) {
    return "- " + (t.pass_name || "") + ": " + (t.holder_name || "") + (t.dance_role ? " (" + t.dance_role + ")" : "") + " · " + formatTicketNumber(t.number);
  }).join("\n");

  // No text of the organizer's: the built-in one (a free pass gets its own, not "thank you for your order").
  const template = texts.body.trim() ? texts.body : free ? words.freeBody : words.body;
  const withTickets = /\{\{\s*tickets\s*\}\}/.test(template) ? template : template + "\n\n{{tickets}}";
  // HTML: escape the template's own text and every value, paragraphs from blank lines.
  /** @type {Record<string, string>} */
  const htmlValues = {};
  for (const [k, v] of Object.entries(plain)) htmlValues[k] = escapeHtml(v);
  htmlValues.tickets = "\u0000TICKETS\u0000";
  const pStyle = "margin:0 0 16px;font-family:" + MAIL_BODY_FONT + ";font-size:16px;line-height:25px;color:" + MAIL_TEXT + ";";
  const htmlBody = withTickets.split(/\n{2,}/).map(function (para) {
    const filled = fillTemplate(escapeHtml(para.trim()), htmlValues).replace(/\n/g, "<br>");
    if (filled.indexOf("\u0000TICKETS\u0000") === -1) return filled ? "<p style=\"" + pStyle + "\">" + filled + "</p>" : "";
    const [before, after] = filled.split("\u0000TICKETS\u0000");
    return (before.trim() ? "<p style=\"" + pStyle + "\">" + before + "</p>" : "")
      + "<div style=\"margin:8px 0 22px;\">" + cards + "</div>"
      + (after.trim() ? "<p style=\"" + pStyle + "\">" + after + "</p>" : "");
  }).join("");

  const solidBg = typeof email.logoBackground === "string" && /^#[0-9a-fA-F]{6}$/.test(email.logoBackground) ? email.logoBackground : "#FFFFFF";
  // The band behind the logo: transparent (the card shows through), a solid colour, a gradient
  // (mail apps without CSS gradients keep its start colour) or a covering image under a dark
  // overlay (apps without background images keep the colour).
  const logoBg = email.logoTransparent === true ? MAIL_CARD : solidBg;
  const gradEnd = !email.logoTransparent && typeof email.logoBackgroundEnd === "string" && /^#[0-9a-fA-F]{6}$/.test(email.logoBackgroundEnd) ? email.logoBackgroundEnd : "";
  const bandImage = !email.logoTransparent && !gradEnd && typeof email.logoBackgroundImage === "string" && /^https:\/\/[^\s"'()<>\\]+$/.test(email.logoBackgroundImage) ? email.logoBackgroundImage : "";
  const overlay = typeof email.logoOverlay === "number" && email.logoOverlay >= 0 && email.logoOverlay <= 100 ? email.logoOverlay / 100 : 0.5;
  const bandPosition = typeof email.logoImagePosition === "string" && /^\d{1,3}% \d{1,3}%$/.test(email.logoImagePosition) ? email.logoImagePosition : "50% 50%";
  let bandStyle = "background:" + logoBg + ";";
  if (gradEnd) bandStyle += "background-image:linear-gradient(135deg," + logoBg + "," + gradEnd + ");";
  if (bandImage) {
    const shade = "rgba(0,0,0," + overlay + ")";
    bandStyle += "background-image:linear-gradient(" + shade + "," + shade + "),url(" + bandImage + ");background-size:cover;background-position:" + bandPosition + ";background-repeat:no-repeat;";
  }
  // The logo's alt text colour: on an image, what reads on its overlay.
  const bandInk = bandImage ? (overlay >= 0.35 ? "#FFFFFF" : inkOn(logoBg)) : inkOn(logoBg);
  // No logo of its own (or the platform's) → the Social Dance Central logo, as the site shows.
  const ownLogo = typeof email.logoUrl === "string" && /^https:\/\//.test(email.logoUrl)
    && email.logoUrl.indexOf("https://websitecreator.socialdancecentral.com/branding/") !== 0 ? email.logoUrl : "";
  const logoSrc = ownLogo || "cid:sdc-logo";
  const imageUrl = typeof email.imageUrl === "string" && /^https:\/\//.test(email.imageUrl) ? email.imageUrl : "";
  const siteUrl = typeof email.siteUrl === "string" && /^https:\/\/[^\s"'<>]+$/.test(email.siteUrl) ? email.siteUrl : "";
  const siteLabel = siteUrl ? siteUrl.replace(/^https:\/\//, "").replace(/\/$/, "") : "";
  const count = tickets.length;
  const preheader = escapeHtml(words.yourTickets(count) + " " + words.forEvent + " " + eventName + (when ? " · " + when : "") + (where ? " · " + where : ""));

  const rows = [];
  // Header: the logo on the site's own background (a logo is drawn for it).
  rows.push("<tr><td align=\"center\" bgcolor=\"" + logoBg + "\"" + (bandImage ? " background=\"" + escapeHtml(bandImage) + "\"" : "") + " style=\"" + escapeHtml(bandStyle) + "border-radius:19px 19px 0 0;padding:26px 24px;\">"
      + (siteUrl ? "<a href=\"" + escapeHtml(siteUrl) + "\" target=\"_blank\" style=\"text-decoration:none;\">" : "")
      + "<img src=\"" + escapeHtml(logoSrc) + "\"" + (ownLogo ? "" : " width=\"168\" height=\"79\"") + " alt=\"" + escapeHtml(ownLogo ? eventName : "Social Dance Central") + "\" style=\"display:block;margin:0 auto;max-width:200px;max-height:90px;" + (ownLogo ? "width:auto;" : "width:168px;") + "height:auto;border:0;font-family:" + heading + ";font-size:20px;color:" + bandInk + ";\">"
      + (siteUrl ? "</a>" : "")
      + "</td></tr>");
  if (imageUrl) {
    rows.push("<tr><td style=\"padding:0;line-height:0;font-size:0;\"><img src=\"" + escapeHtml(imageUrl) + "\" width=\"560\" alt=\"\" style=\"display:block;width:100%;max-width:560px;height:auto;border:0;\"></td></tr>");
  }
  rows.push("<tr><td height=\"4\" bgcolor=\"" + brand + "\" style=\"height:4px;background:" + brand + ";line-height:4px;font-size:0;\">&nbsp;</td></tr>");
  // Title: the dates (or else the place) in the site colour, the event, the ticket count.
  rows.push("<tr><td class=\"px\" align=\"center\" style=\"padding:34px 40px 6px;\">"
    + ((when || where) ? "<p class=\"eyebrow\" style=\"margin:0 0 10px;font-family:" + heading + ";font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:" + accent + ";\">" + escapeHtml(when || where) + "</p>" : "")
    + "<h1 class=\"h1\" style=\"margin:0;font-family:" + heading + ";font-size:26px;line-height:1.25;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF;\">" + escapeHtml(eventName) + "</h1>"
    + "<p style=\"margin:12px 0 0;font-family:" + heading + ";font-size:13px;font-weight:700;letter-spacing:4px;text-transform:uppercase;color:" + accent + ";\">" + escapeHtml(count === 1 ? words.yourTicket : words.tickets(count)) + "</p>"
    + "</td></tr>");
  rows.push("<tr><td class=\"px\" align=\"left\" style=\"padding:24px 40px 4px;\">" + htmlBody + "</td></tr>");
  // The buyer's receipt line.
  if (forBuyer !== false) {
    rows.push("<tr><td class=\"px\" style=\"padding:0 40px 30px;\">"
      + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"border-top:1px solid " + MAIL_LINE + ";\"><tr>"
      + "<td align=\"left\" style=\"padding:16px 0 0;font-family:" + MAIL_BODY_FONT + ";font-size:14px;color:" + MAIL_DIM + ";\">" + escapeHtml(words.tickets(count)) + " &middot; " + escapeHtml(free ? words.free : paidWord) + "</td>"
      + "<td align=\"right\" style=\"padding:16px 0 0;font-family:" + heading + ";font-size:18px;font-weight:800;letter-spacing:1px;color:#FFFFFF;white-space:nowrap;\">" + (free ? "" : escapeHtml(total)) + "</td>"
      + "</tr></table></td></tr>");
  } else {
    rows.push("<tr><td style=\"padding:0 0 26px;font-size:0;line-height:0;\">&nbsp;</td></tr>");
  }
  // The event strip: dates ◆ place (a map link).
  if (when || where) {
    rows.push("<tr><td align=\"center\" bgcolor=\"" + MAIL_BG + "\" style=\"background:" + MAIL_BG + ";border-top:1px solid " + MAIL_LINE + ";padding:20px 24px;border-radius:0 0 19px 19px;\">"
      + (when ? "<p class=\"strip\" style=\"margin:0;font-family:" + heading + ";font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#FFFFFF;\">" + escapeHtml(when) + "</p>" : "")
      + (where ? "<p style=\"margin:" + (when ? "6px" : "0") + " 0 0;font-family:" + MAIL_BODY_FONT + ";font-size:13px;letter-spacing:0.5px;\"><a href=\"" + escapeHtml(mapsUrl(where)) + "\" target=\"_blank\" style=\"color:" + MAIL_TEXT + ";text-decoration:none;\">&#128205;&nbsp;" + escapeHtml(where) + "</a></p>" : "")
      + "</td></tr>");
  }

  const fontLink = font
    ? "<link href=\"https://fonts.googleapis.com/css2?family=" + encodeURIComponent(font).replace(/%20/g, "+") + ":wght@600;800&display=swap\" rel=\"stylesheet\">"
    : "";
  const html = "<!DOCTYPE html>"
    + "<html lang=\"" + escapeHtml(texts.language) + "\" xmlns=\"http://www.w3.org/1999/xhtml\"><head>"
    + "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
    + "<meta name=\"x-apple-disable-message-reformatting\"><meta name=\"color-scheme\" content=\"dark\"><meta name=\"supported-color-schemes\" content=\"dark\">"
    + "<title>" + escapeHtml(eventName) + "</title>" + fontLink
    + "<style>:root{color-scheme:dark;supported-color-schemes:dark;}body{margin:0;padding:0;background:" + MAIL_BG + ";}a{color:" + accent + ";}"
    + "@media (max-width:600px){.px{padding-left:22px !important;padding-right:22px !important;}.h1{font-size:21px !important;}.eyebrow,.strip{letter-spacing:1.5px !important;font-size:10px !important;}}</style>"
    + "</head><body style=\"margin:0;padding:0;background:" + MAIL_BG + ";\" bgcolor=\"" + MAIL_BG + "\">"
    + "<div style=\"display:none;max-height:0;overflow:hidden;opacity:0;color:" + MAIL_BG + ";font-size:1px;line-height:1px;\">" + preheader + "&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>"
    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" bgcolor=\"" + MAIL_BG + "\" style=\"background:" + MAIL_BG + ";\"><tr><td align=\"center\" style=\"padding:32px 12px 40px;\">"
    + "<table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"width:100%;max-width:560px;\">"
    + "<tr><td bgcolor=\"" + MAIL_CARD + "\" style=\"background:" + MAIL_CARD + ";border:1px solid " + MAIL_LINE + ";border-radius:20px;\">"
    + "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\">" + rows.join("") + "</table>"
    + "</td></tr>"
    // Footer: the site, then "Powered by" Social Dance Central with its logo.
    + "<tr><td class=\"px\" align=\"center\" style=\"padding:28px 40px 0;\">"
    + (email.replyTo ? "<p style=\"margin:0 0 10px;font-family:" + MAIL_BODY_FONT + ";font-size:13px;line-height:20px;color:" + MAIL_DIM + ";\">" + escapeHtml(words.questions) + "</p>" : "")
    + (siteUrl ? "<p style=\"margin:0;font-family:" + MAIL_BODY_FONT + ";font-size:13px;line-height:20px;\"><a href=\"" + escapeHtml(siteUrl) + "\" target=\"_blank\" style=\"color:" + MAIL_TEXT + ";text-decoration:none;font-weight:600;\">" + escapeHtml(siteLabel) + "</a></p>" : "")
    + "<p style=\"margin:26px 0 8px;font-family:" + MAIL_BODY_FONT + ";font-size:10px;font-weight:600;letter-spacing:3px;text-transform:uppercase;color:" + MAIL_DIM + ";\">" + escapeHtml(words.poweredBy) + "</p>"
    + "<a href=\"" + SDC_SITE_URL + "\" target=\"_blank\" style=\"text-decoration:none;\"><img src=\"cid:sdc-logo\" width=\"120\" height=\"57\" alt=\"Social Dance Central\" style=\"display:block;margin:0 auto;width:120px;height:auto;border:0;font-family:" + MAIL_BODY_FONT + ";font-size:13px;font-weight:700;color:#FFFFFF;\"></a>"
    + "</td></tr>"
    + "</table></td></tr></table></body></html>";

  const subjectTemplate = texts.subject.trim() ? texts.subject : words.subject;
  const subject = ticketText(fillTemplate(subjectTemplate, plain), 200);
  const textHead = eventName + ([when, where].filter(Boolean).length ? "\n" + [when, where].filter(Boolean).join(" · ") : "") + "\n\n";
  const textFoot = (forBuyer !== false ? "\n\n" + words.tickets(count) + " · " + (free ? words.free : paidWord + " " + total) : "")
    + "\n\n" + words.showQrText + (siteUrl ? "\n" + siteUrl : "") + "\n" + words.poweredBy + " Social Dance Central";
  const text = textHead + fillTemplate(withTickets, Object.assign({}, plain, { tickets: cardsText })) + textFoot;
  return { subject: subject, html: html, text: text, attachments: attachments };
}

/** Send the order's emails: all tickets to the buyer, and each holder with an email of their own their tickets. "" = sent. */
/** @param {TicketStoreConfig} store @param {TicketOrderSummary} summary @param {TicketDeps} deps @returns {Promise<string>} */
async function sendTicketEmails(store, summary, deps) {
  const key = String(deps.env["RESEND_API_KEY"] || "").trim();
  if (!key) return "RESEND_API_KEY not set";
  // The store's own sender email (Ticket store settings) wins: the editor sends free passes with
  // it too, so every ticket email of the store comes from one address.
  const from = ticketEmail(store.email && store.email.fromEmail) || String(deps.env["RESEND_FROM_EMAIL"] || "").trim() || "noreply@socialdancecentral.com";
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
    const rendered = renderTicketEmail(store, summary, mail.name, mail.tickets, qr, i === 0);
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
// Promo code checks: few per visitor, so codes can't be guessed.
const ticketPromoLimited = makeWindowLimiter({ windowMs: 15 * 60 * 1000, max: 20, maxKeys: 10000 });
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

// A promo code's discount, for the page to show before paying (checkout applies it again).
app.get("/api/v1/tickets/:store/promo", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (ticketPromoLimited(clientIp(req))) return res.status(429).json({ error: "rate_limited" });
  const store = requestedStore(req);
  if (!store) return res.status(404).json({ error: "not_found" });
  const code = ticketPromoCode(req.query.code);
  const promo = code && ticketStoreReady(store, process.env) ? await ticketPromoLookup(store, code, ticketDeps) : null;
  if (!promo) return res.status(404).json({ error: "unknown_promo" });
  res.json({ code: promo.code, amount: promo.amount, passes: promo.passIds });
});

app.get("/api/v1/tickets/:store/availability", async function (req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (ticketReadLimited(clientIp(req))) return res.status(429).json({ error: "rate_limited" });
  const store = requestedStore(req);
  if (!store) return res.status(404).json({ error: "not_found" });
  const key = ticketPublishableKey(process.env);
  const publishable = key ? { publishableKey: key } : {};
  if (!ticketStoreReady(store, process.env)) return res.json({ ready: false, passes: {}, promo: false, ...publishable });
  const [left, promo] = await Promise.all([ticketAvailability(store, ticketDeps), ticketHasLivePromo(store, ticketDeps)]);
  res.json({ ready: !!left, passes: left || {}, promo: promo, ...publishable });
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
