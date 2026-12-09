// @vitest-environment node
/**
 * Behaviour of the published site's Ticket store (Stripe embedded checkout → the site's own
 * Turso database → ticket email). The functions are lifted verbatim out of the assembled
 * server.js (between its TICKETS markers) and run against a fake Stripe and Resend and a
 * fake Turso HTTP endpoint (Hrana `/v2/pipeline`, the shapes of @libsql/hrana-client)
 * backed by a REAL in-memory SQLite (node:sqlite), so the shipped SQL itself is exercised.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { encode } from "uqr";
import { describe, expect, it, vi } from "vitest";
import { EXPRESS_SERVER_TEMPLATE } from "../scaffold.js";
import { TICKET_DANCE_ROLES } from "../../../shared/ticket-store.js";

type Json = Record<string, unknown>;
interface Store {
  storeId: string;
  checkout?: { button?: string; font?: string };
  consents?: { terms?: { url?: string }; nonRefundable?: { url?: string } };
  title?: string;
  siteName?: string;
  currency: string;
  passes: { id: string; name: string; price: number; passKind?: string; capacity?: number; onlineCapacity?: number; soldOut?: boolean }[];
  roles?: string[];
  askHolderEmail?: boolean;
  maxTickets?: number;
  mode: "direct" | "connect";
  account?: string;
  feePercent?: number;
  feeFixed?: number;
  bookingFee?: { percent?: number; fixed?: number };
  email?: Json;
}
interface Deps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  env: Record<string, string | undefined>;
  now: () => number;
  uuid: () => string;
  random: (size: number) => Buffer;
  log: (line: string) => void;
  qr: () => Promise<(text: string) => boolean[][]>;
}
interface Ticket { number: string; holder_name: string | null; holder_email: string | null; pass_id: string | null; pass_name: string | null; pass_kind: string | null; dance_role: string | null; status: string }
interface Summary {
  order_id: string; store_id: string; status: string; buyer_name: string; buyer_email: string;
  amount_total: number; amount_paid: number | null; currency: string; session_id: string | null; email_sent: boolean; language?: string; tickets: Ticket[];
}
interface Stmt { sql: string; args?: Json[] }
interface Block {
  ticketPublishableKey: (env: Json) => string;
  stripeForm: (params: Json) => string;
  tursoBaseUrl: (env: Json) => string;
  tursoStmt: (sql: string, args?: unknown[]) => Stmt;
  tursoExecute: (deps: Deps, stmts: Stmt[], transaction?: boolean) => Promise<{ ok: boolean; results: { rows: Json[]; affected: number }[]; error?: string }>;
  newTicketNumber: (random: (size: number) => Buffer) => string;
  parseTicketOrder: (store: Store, body: unknown) => Json;
  ticketApplicationFee: (store: Store, amount: number, tickets: number) => number;
  ticketBookingFee: (store: Store, price: number) => number;
  checkoutSessionParams: (store: Store, orderId: string, order: Json, returnUrl: string, now: number, ui?: "form" | "page") => Json;
  startTicketCheckout: (store: Store, body: unknown, returnUrl: string, deps: Deps) => Promise<{ status: number; body: Json }>;
  ticketAvailability: (store: Store, deps: Deps) => Promise<Json | null>;
  ticketOrderSummary: (orderId: string, deps: Deps) => Promise<Summary | null>;
  sessionCountry: (session: Json) => string | null;
  verifyStripeSignature: (raw: Buffer, header: unknown, secrets: string, now: number) => boolean;
  handleStripeEvent: (event: Json, stores: Record<string, Store>, deps: Deps) => Promise<number>;
  renderTicketEmail: (store: Store, summary: Summary, name: string, tickets: Ticket[], qr: (text: string) => boolean[][], forBuyer?: boolean, language?: string) => { subject: string; html: string; text: string; attachments: Json[] };
  formatTicketAmount: (cents: number, currency: string) => string;
  qrPng: (modules: boolean[][], scale: number) => Buffer;
  ticketStoreReady: (store: Store | undefined, env: Json) => boolean;
  TICKET_DANCE_ROLES: string[];
  ticketPromoCode: (value: unknown) => string;
  ticketPromoDiscount: (promo: Json | null, passId: string, price: number) => number;
  ticketPromoLookup: (store: Store, code: string, deps: Deps) => Promise<Json | null>;
  ticketHasLivePromo: (store: Store, deps: Deps) => Promise<boolean>;
  listTicketPromoCodes: (storeId: string, deps: Deps) => Promise<Json[] | null>;
  saveTicketPromoCode: (storeId: string, input: Json, deps: Deps) => Promise<string>;
  changeTicketPromoCode: (storeId: string, code: string, action: string, deps: Deps) => Promise<boolean>;
  issueTicketFreePass: (store: Store, input: unknown, language: string, deps: Deps) => Promise<Json>;
  listTicketFreePasses: (storeId: string, deps: Deps) => Promise<Json[] | null>;
  voidTicketFreePass: (storeId: string, number: string, deps: Deps) => Promise<boolean>;
}

// Cut from the assembled server.js (../server/tickets.mjs; escapeHtml: ../server/forms.mjs;
// readCapped: ../server/core.mjs), all lifted verbatim.
const template = EXPRESS_SERVER_TEMPLATE;
const start = template.indexOf("// ---TICKETS_START---");
const end = template.indexOf("// ---TICKETS_END---");
const escapeStart = template.indexOf("function escapeHtml(value) {");
const escapeSource = template.slice(escapeStart, template.indexOf("\n}\n", escapeStart) + 3);
const readCapped = template.slice(template.indexOf("// ---READ_CAPPED_START---"), template.indexOf("// ---READ_CAPPED_END---"));
// eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
const block = new Function("createHmac", "timingSafeEqual", "deflateSync", "crc32",
  `${escapeSource}\n${readCapped}\n${template.slice(start, end)}\nreturn { ticketPublishableKey, ticketBookingFee, stripeForm, tursoBaseUrl, tursoStmt, tursoExecute, newTicketNumber, parseTicketOrder, ticketApplicationFee, checkoutSessionParams, startTicketCheckout, ticketAvailability, ticketOrderSummary, verifyStripeSignature, handleStripeEvent, renderTicketEmail, formatTicketAmount, qrPng, ticketStoreReady, TICKET_DANCE_ROLES, ticketPromoCode, ticketPromoDiscount, ticketPromoLookup, ticketHasLivePromo, listTicketPromoCodes, saveTicketPromoCode, changeTicketPromoCode, issueTicketFreePass, listTicketFreePasses, voidTicketFreePass, sessionCountry };`,
)(createHmac, timingSafeEqual, deflateSync, crc32) as Block;

const TURSO = "https://tickets-fest.aws-eu-west-1.turso.io";
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const ORDER_1 = "00000000-0000-4000-8000-000000000001";
const store: Store = {
  storeId: "sec-tickets",
  title: "Bachata Fest",
  currency: "eur",
  passes: [
    { id: "full", name: "Full pass", price: 15000, passKind: "Full", capacity: 3 },
    { id: "party", name: "Party pass", price: 4000 },
    { id: "closed", name: "Closed", price: 1000, soldOut: true },
  ],
  roles: ["Leader", "Follower"],
  askHolderEmail: true,
  maxTickets: 4,
  mode: "direct",
};
const connectStore: Store = { ...store, storeId: "sec-connect", mode: "connect", account: "acct_1Festival", feePercent: 2.5, feeFixed: 50 };
const env = { TURSO_DATABASE_URL: "libsql://tickets-fest.aws-eu-west-1.turso.io", TURSO_AUTH_TOKEN: "turso-token", STRIPE_SECRET_KEY: "sk_test_secret", STRIPE_WEBHOOK_SECRET: "whsec_one", RESEND_API_KEY: "re_key", RESEND_FROM_EMAIL: "tickets@fest.test" };
const order = {
  buyer: { name: "Bea Buyer", email: "BEA@fest.test" },
  tickets: [
    { pass: "full", name: "Bea Buyer", role: "Follower" },
    { pass: "full", name: "Fred <b>Friend</b>", role: "Leader", email: "fred@fest.test" },
    { pass: "party", name: "Fred <b>Friend</b>", role: "Leader", email: "fred@fest.test" },
  ],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

type HranaValue = { type: "null" } | { type: "integer"; value: string } | { type: "float"; value: number } | { type: "text"; value: string };
type Cond = { type: "ok"; step: number } | { type: "error"; step: number } | { type: "not"; cond: Cond } | { type: "and"; conds: Cond[] } | { type: "or"; conds: Cond[] };

/** A Turso database over HTTP: Hrana v2 pipeline (execute / batch with conditions / close) on a real SQLite. */
function fakeTurso() {
  const db = new DatabaseSync(":memory:");
  const toArg = (v: Json): null | bigint | number | string => {
    if (v.type === "integer") return BigInt(String(v.value));
    if (v.type === "float") return Number(v.value);
    if (v.type === "text") return String(v.value);
    return null;
  };
  const toValue = (v: unknown): HranaValue => {
    if (v === null || v === undefined) return { type: "null" };
    if (typeof v === "bigint") return { type: "integer", value: v.toString() };
    if (typeof v === "number") return { type: "float", value: v };
    return { type: "text", value: typeof v === "string" ? v : JSON.stringify(v) };
  };
  const run = (stmt: Stmt) => {
    const st = db.prepare(stmt.sql);
    st.setReadBigInts(true);
    const args = (stmt.args ?? []).map(toArg);
    const cols = st.columns().map((c) => c.name);
    if (cols.length) {
      const rows = st.all(...args) as Record<string, unknown>[];
      return { cols: cols.map((name) => ({ name, decltype: null })), rows: rows.map((row) => cols.map((c) => toValue(row[c]))), affected_row_count: 0, last_insert_rowid: null };
    }
    const r = st.run(...args);
    return { cols: [], rows: [], affected_row_count: Number(r.changes), last_insert_rowid: String(r.lastInsertRowid) };
  };
  const requests: Json[] = [];
  const handle = (body: { requests: Json[] }) => ({
    baton: null,
    base_url: null,
    results: body.requests.map((req) => {
      requests.push(req);
      try {
        if (req.type === "close") return { type: "ok", response: { type: "close" } };
        if (req.type === "execute") return { type: "ok", response: { type: "execute", result: run(req.stmt as Stmt) } };
        if (req.type === "batch") {
          const steps = (req.batch as { steps: { stmt: Stmt; condition?: Cond }[] }).steps;
          const results: unknown[] = [];
          const errors: unknown[] = [];
          const holds = (c: Cond): boolean => {
            if (c.type === "ok") return results[c.step] != null;
            if (c.type === "error") return errors[c.step] != null;
            if (c.type === "not") return !holds(c.cond);
            return c.type === "and" ? c.conds.every(holds) : c.conds.some(holds);
          };
          steps.forEach((step, i) => {
            results[i] = null;
            errors[i] = null;
            if (step.condition && !holds(step.condition)) return;
            try { results[i] = run(step.stmt); } catch (e) { errors[i] = { message: (e as Error).message, code: "SQLITE_ERROR" }; }
          });
          return { type: "ok", response: { type: "batch", result: { step_results: results, step_errors: errors } } };
        }
        return { type: "error", error: { message: "unknown request" } };
      } catch (e) {
        return { type: "error", error: { message: (e as Error).message, code: "SQLITE_ERROR" } };
      }
    }),
  });
  return { db, handle, requests };
}

/** Stripe + Resend + the site's Turso database; records every call. */
function fakeWorld(options: { stripeStatus?: number; resendStatus?: number; random?: () => Buffer; refuseForm?: { param?: string; message: string } } = {}) {
  const turso = fakeTurso();
  const calls: { url: string; method: string; headers: Record<string, string>; body: string }[] = [];
  let sessions = 0;
  let orders = 0;
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === "string" ? init.body : "";
    calls.push({ url, method: init?.method ?? "GET", headers, body });
    if (url === TURSO + "/v2/pipeline") {
      if (headers.Authorization !== "Bearer turso-token") return json({ error: "Unauthorized" }, 401);
      return json(turso.handle(JSON.parse(body) as { requests: Json[] }));
    }
    if (url === "https://api.stripe.com/v1/checkout/sessions") {
      if (options.stripeStatus) return json({ error: { message: "No such price" } }, options.stripeStatus);
      if (options.refuseForm && body.includes("ui_mode=form")) return json({ error: options.refuseForm }, 400);
      sessions += 1;
      return json({ id: "cs_test_" + String(sessions), client_secret: "cs_test_" + String(sessions) + "_secret_xyz" });
    }
    if (url === "https://api.resend.com/emails") return json({ id: "email" }, options.resendStatus ?? 200);
    return json({ message: "unexpected " + url }, 500);
  });
  const deps: Deps = {
    fetch: fetchFn,
    env,
    now: () => NOW,
    uuid: () => { orders += 1; return "00000000-0000-4000-8000-" + String(orders).padStart(12, "0"); },
    random: options.random ?? ((size: number) => randomBytes(size)),
    log: vi.fn(),
    qr: async () => (text: string) => encode(text, { ecc: "M", border: 0 }).data,
  };
  const mails = () => calls.filter((c) => c.url === "https://api.resend.com/emails").map((c) => JSON.parse(c.body) as Json);
  const rows = (sql: string) => turso.db.prepare(sql).all() as Json[];
  return { deps, calls, mails, rows, turso };
}

function paidEvent(sessionId: string, orderId: string) {
  return {
    type: "checkout.session.completed",
    data: { object: { id: sessionId, client_reference_id: orderId, payment_status: "paid", payment_intent: "pi_" + sessionId, amount_total: 34000, metadata: { store_id: "sec-tickets", order_id: orderId } } },
  };
}

function signed(payload: Json, secret = "whsec_one", at = NOW) {
  const raw = Buffer.from(JSON.stringify(payload));
  const t = Math.floor(at / 1000);
  const sig = createHmac("sha256", secret).update(String(t) + "." + raw.toString("utf8")).digest("hex");
  return { raw, header: "t=" + String(t) + ",v1=" + sig };
}

describe("ticket store: order validation", () => {
  it("builds the items from the baked passes, never the browser's prices", () => {
    const parsed = block.parseTicketOrder(store, { ...order, tickets: [{ ...order.tickets[0], price: 1 }] });
    expect(parsed).toEqual({
      ok: true, buyerName: "Bea Buyer", buyerEmail: "bea@fest.test", amount: 15000, fees: 0, language: "", promo: null, consents: [],
      items: [{ pass_id: "full", pass_name: "Full pass", pass_kind: "Full", unit_amount: 15000, discount: 0, holder_name: "Bea Buyer", holder_email: null, dance_role: "Follower" }],
    });
  });

  it.each([
    [{ ...order, buyer: { name: "", email: "a@b.co" } }, "buyer_name"],
    [{ ...order, buyer: { name: "A", email: "nope" } }, "buyer_email"],
    [{ ...order, tickets: [] }, "no_tickets"],
    [{ ...order, tickets: Array(5).fill(order.tickets[0]) }, "too_many_tickets"],
    [{ ...order, tickets: [{ pass: "vip", name: "A", role: "Leader" }] }, "unknown_pass"],
    [{ ...order, tickets: [{ pass: "closed", name: "A", role: "Leader" }] }, "unknown_pass"],
    [{ ...order, tickets: [{ pass: "full", name: "  ", role: "Leader" }] }, "holder_name"],
    [{ ...order, tickets: [{ pass: "full", name: "A", role: "Both" }] }, "role"],
    [{ ...order, tickets: [{ pass: "full", name: "A", role: "Leader", email: "bad" }] }, "holder_email"],
  ])("refuses %#", (body, error) => {
    expect(block.parseTicketOrder(store, body)).toEqual({ ok: false, error });
  });

  it("always requires a dance role from Leader, Follower or RoleRotation, even for a store with no list", () => {
    const plain = { ...store, roles: [], askHolderEmail: false };
    expect(block.parseTicketOrder(plain, { ...order, tickets: [{ pass: "party", name: "A", email: "x@y.co" }] })).toEqual({ ok: false, error: "role" });
    expect(block.parseTicketOrder(plain, { ...order, tickets: [{ pass: "party", name: "A", role: "Whatever" }] })).toEqual({ ok: false, error: "role" });
    const parsed = block.parseTicketOrder(plain, { ...order, tickets: [{ pass: "party", name: "A", role: "RoleRotation", email: "x@y.co" }] });
    expect(parsed.ok).toBe(true);
    // A store that does not ask holder emails ignores one sent anyway.
    expect((parsed.items as Json[])[0]).toMatchObject({ holder_email: null, dance_role: "RoleRotation" });
  });

  it("keeps the dance roles equal to the shared list", () => {
    expect(block.TICKET_DANCE_ROLES).toEqual([...TICKET_DANCE_ROLES]);
  });

  it("makes 10-character Crockford ticket numbers", () => {
    expect(block.newTicketNumber(() => Buffer.from([0, 1, 31, 32, 255, 10, 18, 21, 24, 27]))).toBe("01Z0ZAJNRV");
    expect(block.newTicketNumber(randomBytes)).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
  });
});

describe("ticket store: Turso", () => {
  it("talks to the https address of a libsql:// database", () => {
    expect(block.tursoBaseUrl({ TURSO_DATABASE_URL: "libsql://tickets-fest.aws-eu-west-1.turso.io" })).toBe(TURSO);
    expect(block.tursoBaseUrl({ TURSO_DATABASE_URL: "https://x.turso.io/" })).toBe("https://x.turso.io");
    expect(block.tursoBaseUrl({ TURSO_DATABASE_URL: "http://127.0.0.1:8080" })).toBe("http://127.0.0.1:8080");
    expect(block.tursoBaseUrl({ TURSO_DATABASE_URL: "http://x.turso.io" })).toBe("");
    expect(block.tursoBaseUrl({ TURSO_DATABASE_URL: "libsql://u:p@x.turso.io" })).toBe("");
    expect(block.tursoBaseUrl({})).toBe("");
  });

  it("encodes arguments as Hrana values", () => {
    expect(block.tursoStmt("SELECT ?, ?, ?, ?, ?", [1, 1.5, "a", null, true]).args).toEqual([
      { type: "integer", value: "1" }, { type: "float", value: 1.5 }, { type: "text", value: "a" }, { type: "null" }, { type: "integer", value: "1" },
    ]);
  });

  it("commits a transaction only when every statement succeeds", async () => {
    const w = fakeWorld();
    w.turso.db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY)");
    const ok = await block.tursoExecute(w.deps, [block.tursoStmt("INSERT INTO t VALUES (1)"), block.tursoStmt("SELECT count(*) AS n FROM t")], true);
    expect(ok).toEqual({ ok: true, results: [{ rows: [], affected: 1 }, { rows: [{ n: 1 }], affected: 0 }] });
    const bad = await block.tursoExecute(w.deps, [block.tursoStmt("INSERT INTO t VALUES (2)"), block.tursoStmt("INSERT INTO t VALUES (1)")], true);
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/UNIQUE/);
    expect(w.rows("SELECT id FROM t")).toEqual([{ id: 1 }]);
    const batch = w.turso.requests.find((r) => r.type === "batch") as { batch: { steps: { stmt: Stmt; condition?: Json }[] } };
    expect(batch.batch.steps.map((s) => s.stmt.sql)).toEqual(["BEGIN IMMEDIATE", "INSERT INTO t VALUES (1)", "SELECT count(*) AS n FROM t", "COMMIT", "ROLLBACK"]);
    expect(batch.batch.steps[4]?.condition).toEqual({ type: "not", cond: { type: "ok", step: 3 } });
  });

  it("reports a database that refuses the token", async () => {
    const w = fakeWorld();
    const r = await block.tursoExecute({ ...w.deps, env: { ...env, TURSO_AUTH_TOKEN: "wrong" } }, [block.tursoStmt("SELECT 1")]);
    expect(r).toEqual({ ok: false, results: [], error: "database answered 401" });
  });
});

describe("ticket store: publishable key from Railway", () => {
  it("hands out only a pk_live_/pk_test_ STRIPE_PUBLISHABLE_KEY, nothing else from the env", () => {
    expect(block.ticketPublishableKey({ STRIPE_PUBLISHABLE_KEY: " pk_test_51Habc123XYZ " })).toBe("pk_test_51Habc123XYZ");
    expect(block.ticketPublishableKey({ STRIPE_PUBLISHABLE_KEY: "sk_live_51Habc123XYZ" })).toBe("");
    expect(block.ticketPublishableKey({ STRIPE_PUBLISHABLE_KEY: "pk_live_short" })).toBe("");
    expect(block.ticketPublishableKey({ STRIPE_SECRET_KEY: "sk_test_x" })).toBe("");
  });
});

describe("ticket store: checkout", () => {
  it("encodes nested parameters the way Stripe reads them", () => {
    expect(block.stripeForm({ a: 1, b: { c: "x y", d: [{ e: true }] }, skip: null })).toBe("a=1&b%5Bc%5D=x%20y&b%5Bd%5D%5B0%5D%5Be%5D=true");
  });

  it("creates a form-only checkout with one line per pass, the order id and a 30-minute expiry", () => {
    const parsed = block.parseTicketOrder(store, order);
    const params = block.checkoutSessionParams(store, "ord-1", parsed, "https://fest.test/tickets?ticket_session={CHECKOUT_SESSION_ID}", NOW);
    expect(params).toMatchObject({
      ui_mode: "form", mode: "payment", return_url: "https://fest.test/tickets?ticket_session={CHECKOUT_SESSION_ID}",
      customer_email: "bea@fest.test", client_reference_id: "ord-1", expires_at: NOW / 1000 + 1800,
      metadata: { order_id: "ord-1", store_id: "sec-tickets" },
      line_items: [
        { quantity: 2, price_data: { currency: "eur", unit_amount: 15000, product_data: { name: "Bachata Fest · Full pass" } } },
        { quantity: 1, price_data: { currency: "eur", unit_amount: 4000, product_data: { name: "Bachata Fest · Party pass" } } },
      ],
    });
    expect((params.payment_intent_data as Json).application_fee_amount).toBeUndefined();
    // What the organizer reads in Stripe's payments list.
    expect((params.payment_intent_data as Json).description).toBe("Bachata Fest - Full pass ×2, Party pass");
  });

  it("opens Stripe's payment form alone; its fallback page is white with the ticket colour and the site font", () => {
    const parsed = block.parseTicketOrder(store, order);
    const look = { ...store, checkout: { button: "#ff0066", font: "inter" } };
    const form = block.checkoutSessionParams(look, "ord-1", parsed, "https://fest.test/t", NOW, "form");
    expect(form).toMatchObject({ ui_mode: "form", return_url: "https://fest.test/t" });
    expect(form.redirect_on_completion).toBeUndefined();
    expect(form.branding_settings).toBeUndefined();
    const page = block.checkoutSessionParams(look, "ord-1", parsed, "https://fest.test/t", NOW, "page");
    expect(page).toMatchObject({
      ui_mode: "embedded_page", redirect_on_completion: "if_required", return_url: "https://fest.test/t",
      branding_settings: { border_style: "rounded", background_color: "#ffffff", button_color: "#ff0066", font_family: "inter" },
    });
    // No look baked (an older config): still white, Stripe's own button and font.
    const bare = block.checkoutSessionParams(store, "ord-1", parsed, "https://fest.test/t", NOW, "page");
    expect(bare.branding_settings).toEqual({ border_style: "rounded", background_color: "#ffffff" });
  });

  it("answers which checkout it opened; opens Stripe's page only when Stripe refuses the form mode itself", async () => {
    const ok = await block.startTicketCheckout(store, order, "https://fest.test/t", fakeWorld().deps);
    expect(ok).toEqual({ status: 200, body: { clientSecret: "cs_test_1_secret_xyz", ui: "form" } });

    // Named as the parameter, or only in the message (another or no parameter).
    for (const refusal of [
      { param: "ui_mode", message: "Invalid ui_mode" },
      { message: "ui_mode `form` is not available for this account." },
      { param: "return_url", message: "return_url cannot be used with ui_mode form" },
    ]) {
      const w = fakeWorld({ refuseForm: refusal });
      const out = await block.startTicketCheckout(store, order, "https://fest.test/t", w.deps);
      expect(out).toEqual({ status: 200, body: { clientSecret: "cs_test_1_secret_xyz", ui: "page" } });
      const stripe = w.calls.filter((c) => c.url === "https://api.stripe.com/v1/checkout/sessions");
      expect(stripe).toHaveLength(2);
      expect(stripe[1]?.body).toContain("ui_mode=embedded_page");
      // Another idempotency key: Stripe keeps the first one's (refused) answer.
      expect(stripe[1]?.headers["Idempotency-Key"]).not.toBe(stripe[0]?.headers["Idempotency-Key"]);
    }
  });

  it("does not retry a refusal the page would repeat (it names neither ui_mode nor the form)", async () => {
    const w = fakeWorld({ refuseForm: { param: "line_items[0][price_data][unit_amount]", message: "Amount too small" } });
    const out = await block.startTicketCheckout(store, order, "https://fest.test/t", w.deps);
    expect(out).toEqual({ status: 502, body: { error: "payment_unavailable" } });
    expect(w.calls.filter((c) => c.url === "https://api.stripe.com/v1/checkout/sessions")).toHaveLength(1);
  });

  it("names the payment after the site when the event has no name", () => {
    const parsed = block.parseTicketOrder(store, order);
    const params = block.checkoutSessionParams({ ...store, title: "", siteName: "Dance Club" }, "ord-1", parsed, "https://fest.test/t", NOW);
    expect((params.payment_intent_data as Json).description).toBe("Dance Club - Full pass ×2, Party pass");
  });

  it("adds the booking fee per paid ticket to the amount and as its own checkout line", () => {
    const withFees = { ...store, bookingFee: { percent: 1.5, fixed: 75 } };
    expect(block.ticketBookingFee(withFees, 15000)).toBe(300);
    expect(block.ticketBookingFee(withFees, 0)).toBe(0);
    expect(block.ticketBookingFee(store, 15000)).toBe(0);
    const parsed = block.parseTicketOrder(withFees, order);
    // 300 + 300 + (60 + 75) = 735 on 34000 of tickets.
    expect(parsed).toMatchObject({ ok: true, amount: 34735, fees: 735 });
    const params = block.checkoutSessionParams(withFees, "ord-1", parsed, "https://fest.test/", NOW);
    expect((params.line_items as Json[]).at(-1)).toEqual({ quantity: 1, price_data: { currency: "eur", unit_amount: 735, product_data: { name: "Booking fee" } } });
    expect((params.line_items as Json[])).toHaveLength(3);
  });

  it("takes the platform fee only with Connect, never above the amount", () => {
    expect(block.ticketApplicationFee(store, 10000, 1)).toBe(0);
    // 2.5% of the order + €0.50 per ticket.
    expect(block.ticketApplicationFee(connectStore, 10000, 1)).toBe(300);
    expect(block.ticketApplicationFee(connectStore, 10000, 3)).toBe(400);
    expect(block.ticketApplicationFee(connectStore, 20, 1)).toBe(20);
  });

  it("refuses an order without the boxes its store asks for; records the ticked ones with the order and on Stripe", async () => {
    const asking = { ...store, consents: { terms: { url: "/legal/terms" }, nonRefundable: {} } };
    expect(block.parseTicketOrder(asking, order)).toEqual({ ok: false, error: "terms" });
    expect(block.parseTicketOrder(asking, { ...order, accept: { terms: "yes", nonRefundable: true } })).toEqual({ ok: false, error: "terms" });
    expect(block.parseTicketOrder(asking, { ...order, accept: { terms: true } })).toEqual({ ok: false, error: "non_refundable" });
    // A store that asks nothing ignores what the page sends.
    expect(block.parseTicketOrder(store, order)).toMatchObject({ ok: true, consents: [] });

    const w = fakeWorld();
    const refused = await block.startTicketCheckout(asking, order, "https://fest.test/t", w.deps);
    expect(refused).toEqual({ status: 400, body: { error: "terms" } });
    expect(w.calls.filter((c) => c.url === "https://api.stripe.com/v1/checkout/sessions")).toHaveLength(0);

    const out = await block.startTicketCheckout(asking, { ...order, accept: { terms: true, nonRefundable: true } }, "https://fest.test/t", w.deps);
    expect(out.status).toBe(200);
    expect(w.rows("SELECT kind, document_url, accepted_at FROM ticket_order_consents ORDER BY kind")).toEqual([
      { kind: "non_refundable", document_url: null, accepted_at: NOW },
      { kind: "terms", document_url: "/legal/terms", accepted_at: NOW },
    ]);
    const body = w.calls.find((c) => c.url === "https://api.stripe.com/v1/checkout/sessions")?.body ?? "";
    for (const key of ["metadata%5Bterms_accepted%5D=yes", "metadata%5Bnon_refundable_accepted%5D=yes",
      "payment_intent_data%5Bmetadata%5D%5Bterms_accepted%5D=yes", "payment_intent_data%5Bmetadata%5D%5Bnon_refundable_accepted%5D=yes"]) {
      expect(body).toContain(key);
    }
  });

  it("stores the pending order in the site's database, then opens and attaches the session", async () => {
    const w = fakeWorld();
    const out = await block.startTicketCheckout(store, order, "https://fest.test/t?ticket_session={CHECKOUT_SESSION_ID}", w.deps);
    expect(out).toEqual({ status: 200, body: { clientSecret: "cs_test_1_secret_xyz", ui: "form" } });
    expect(w.rows("SELECT id, store_id, status, buyer_name, buyer_email, amount_total, currency, stripe_account, stripe_session_id, expires_at FROM ticket_orders")).toEqual([{
      id: ORDER_1, store_id: "sec-tickets", status: "pending", buyer_name: "Bea Buyer", buyer_email: "bea@fest.test",
      amount_total: 34000, currency: "eur", stripe_account: null, stripe_session_id: "cs_test_1", expires_at: NOW + 40 * 60 * 1000,
    }]);
    expect(w.rows("SELECT position, pass_id, holder_name, holder_email, dance_role, unit_amount FROM ticket_order_items ORDER BY position")).toEqual([
      { position: 0, pass_id: "full", holder_name: "Bea Buyer", holder_email: null, dance_role: "Follower", unit_amount: 15000 },
      { position: 1, pass_id: "full", holder_name: "Fred <b>Friend</b>", holder_email: "fred@fest.test", dance_role: "Leader", unit_amount: 15000 },
      { position: 2, pass_id: "party", holder_name: "Fred <b>Friend</b>", holder_email: "fred@fest.test", dance_role: "Leader", unit_amount: 4000 },
    ]);
    const stripe = w.calls.find((c) => c.url.startsWith("https://api.stripe.com"));
    expect(stripe?.headers).toMatchObject({ Authorization: "Bearer sk_test_secret", "Stripe-Version": "2026-11-18.endive", "Idempotency-Key": "ticket-order-" + ORDER_1 });
    expect(stripe?.headers["Stripe-Account"]).toBeUndefined();
  });

  it("calls Stripe on the connected account with Connect", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(connectStore, order, "https://fest.test/", w.deps);
    const stripe = w.calls.find((c) => c.url.startsWith("https://api.stripe.com"));
    expect(stripe?.headers["Stripe-Account"]).toBe("acct_1Festival");
    expect(decodeURIComponent(stripe?.body ?? "")).toContain("payment_intent_data[application_fee_amount]=1000");
    expect(w.rows("SELECT stripe_account FROM ticket_orders")).toEqual([{ stripe_account: "acct_1Festival" }]);
  });

  it("holds seats for pending orders and answers sold out with what is left", async () => {
    const w = fakeWorld();
    expect(await block.ticketAvailability(store, w.deps)).toEqual({ full: 3, party: null, closed: 0 });
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.ticketAvailability(store, w.deps)).toEqual({ full: 1, party: null, closed: 0 });
    const two = { ...order, tickets: [order.tickets[0], order.tickets[0]] };
    expect(await block.startTicketCheckout(store, two, "https://fest.test/", w.deps)).toEqual({ status: 409, body: { error: "sold_out", remaining: { full: 1 } } });
    expect(w.rows("SELECT count(*) AS n FROM ticket_orders")).toEqual([{ n: 1 }]);
    expect(w.calls.filter((c) => c.url.startsWith("https://api.stripe.com"))).toHaveLength(1);
    // Another store on the same database has its own seats.
    expect(await block.ticketAvailability({ ...store, storeId: "other" }, w.deps)).toMatchObject({ full: 3 });
    // A pending order past its hold time holds nothing.
    w.turso.db.exec("UPDATE ticket_orders SET expires_at = " + String(NOW - 1));
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 3 });
  });

  it("releases the seats when Stripe refuses the session", async () => {
    const w = fakeWorld({ stripeStatus: 400 });
    expect((await block.startTicketCheckout(store, order, "https://fest.test/", w.deps)).status).toBe(502);
    expect(w.rows("SELECT status FROM ticket_orders")).toEqual([{ status: "expired" }]);
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 3 });
  });

  it("is ready only with the Turso database and the Stripe key", () => {
    expect(block.ticketStoreReady(store, env)).toBe(true);
    expect(block.ticketStoreReady(store, { ...env, STRIPE_SECRET_KEY: "" })).toBe(false);
    expect(block.ticketStoreReady(store, { ...env, TURSO_DATABASE_URL: "" })).toBe(false);
    expect(block.ticketStoreReady({ ...connectStore, account: undefined }, env)).toBe(false);
  });
});

describe("ticket store: Stripe webhook", () => {
  it("accepts only Stripe's signature over the raw body, within 5 minutes", () => {
    const { raw, header } = signed(paidEvent("cs_test_1", "o"));
    expect(block.verifyStripeSignature(raw, header, "whsec_one", NOW)).toBe(true);
    expect(block.verifyStripeSignature(raw, header, "whsec_old, whsec_one", NOW)).toBe(true);
    expect(block.verifyStripeSignature(raw, header, "whsec_other", NOW)).toBe(false);
    expect(block.verifyStripeSignature(Buffer.from(raw.toString() + " "), header, "whsec_one", NOW)).toBe(false);
    expect(block.verifyStripeSignature(raw, header, "whsec_one", NOW + 301_000)).toBe(false);
    expect(block.verifyStripeSignature(raw, undefined, "whsec_one", NOW)).toBe(false);
    expect(block.verifyStripeSignature(raw, "t=1,v0=abc", "whsec_one", NOW)).toBe(false);
  });

  it("turns a paid session into one ticket per item and sends the emails once", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(200);
    const tickets = w.rows("SELECT number, position, pass_id, holder_name, dance_role, buyer_email, status FROM tickets ORDER BY position");
    expect(tickets).toHaveLength(3);
    expect(tickets.every((t) => /^[0-9A-HJKMNP-TV-Z]{10}$/.test(String(t.number)) && t.status === "valid" && t.buyer_email === "bea@fest.test")).toBe(true);
    expect(new Set(tickets.map((t) => t.number)).size).toBe(3);
    expect(w.rows("SELECT status, amount_paid, stripe_payment_intent, email_sent_at FROM ticket_orders")).toEqual([
      { status: "paid", amount_paid: 34000, stripe_payment_intent: "pi_cs_test_1", email_sent_at: NOW },
    ]);
    // The buyer gets all three; Fred (own email) gets his two.
    // (one QR per ticket, plus the Social Dance Central logo)
    expect(w.mails().map((m) => [m.to, (m.attachments as Json[]).filter((a) => String(a.content_id).startsWith("ticket-")).length])).toEqual([["bea@fest.test", 3], ["fred@fest.test", 2]]);

    // Stripe resends the event and the return page asks too: nothing new.
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT count(*) AS n FROM tickets")).toEqual([{ n: 3 }]);
    expect(w.mails()).toHaveLength(2);
    // Paid tickets take their seats.
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 1 });
  });

  it("keeps the buyer's page language with the order and sends the emails in it", async () => {
    const w = fakeWorld();
    const spanish = { ...store, email: { languages: { es: { subject: "Entradas para {{event}}", body: "Hola {{name}}\n\n{{tickets}}" } } } };
    await block.startTicketCheckout(spanish, { ...order, language: "es" }, "https://fest.test/", w.deps);
    expect(w.rows("SELECT language FROM ticket_order_languages")).toEqual([{ language: "es" }]);
    expect((await block.ticketOrderSummary(ORDER_1, w.deps))?.language).toBe("es");
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": spanish }, w.deps)).toBe(200);
    const mails = w.mails();
    expect(mails.map((m) => m.subject)).toEqual(["Entradas para Bachata Fest", "Entradas para Bachata Fest"]);
    expect(String(mails[0]?.html)).toContain("<html lang=\"es\"");
    expect(String(mails[0]?.html)).toContain("Enseña este código QR en la entrada");
  });

  it("keeps the buyer's billing country with a paid order, once", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    const event = paidEvent("cs_test_1", ORDER_1);
    const paid = { ...event, data: { object: { ...event.data.object, customer_details: { address: { country: "es" } } } } };
    expect(await block.handleStripeEvent(paid, { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT order_id, country FROM ticket_order_countries")).toEqual([{ order_id: ORDER_1, country: "ES" }]);
    // A resent event with another country changes nothing.
    const again = { ...event, data: { object: { ...event.data.object, customer_details: { address: { country: "FR" } } } } };
    expect(await block.handleStripeEvent(again, { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT country FROM ticket_order_countries")).toEqual([{ country: "ES" }]);
  });

  it("keeps no country when Stripe has none (or a made-up one)", async () => {
    expect(block.sessionCountry({})).toBeNull();
    expect(block.sessionCountry({ customer_details: { address: { country: "ESP" } } })).toBeNull();
    expect(block.sessionCountry({ customer_details: { address: null } })).toBeNull();
    expect(block.sessionCountry({ customer_details: { address: { country: " de " } } })).toBe("DE");
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT count(*) AS n FROM ticket_order_countries")).toEqual([{ n: 0 }]);
  });

  it("keeps no language for an order without one (or with a made-up one)", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, { ...order, language: "<es>" }, "https://fest.test/", w.deps);
    expect(w.rows("SELECT count(*) AS n FROM ticket_order_languages")).toEqual([{ n: 0 }]);
    expect((await block.ticketOrderSummary(ORDER_1, w.deps))?.language).toBe("");
  });

  it("never fulfils with another session than the order's", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.handleStripeEvent(paidEvent("cs_test_forged", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(500);
    expect(w.rows("SELECT count(*) AS n FROM tickets")).toEqual([{ n: 0 }]);
    expect(w.rows("SELECT status FROM ticket_orders")).toEqual([{ status: "pending" }]);
  });

  it("still fulfils a session paid after its seats were released", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    const expired = { type: "checkout.session.expired", data: { object: { id: "cs_test_1", metadata: { store_id: "sec-tickets" } } } };
    expect(await block.handleStripeEvent(expired, { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT status FROM ticket_orders")).toEqual([{ status: "expired" }]);
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 3 });
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT count(*) AS n FROM tickets")).toEqual([{ n: 3 }]);
  });

  it("draws new numbers when one collides", async () => {
    let draws = 0;
    // The first attempt gives every ticket the same number; the retry gets random ones.
    const w = fakeWorld({ random: () => (++draws <= 3 ? Buffer.alloc(10) : randomBytes(10)) });
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.rows("SELECT count(DISTINCT number) AS n FROM tickets")).toEqual([{ n: 3 }]);
  });

  it("gives the email back for a retry when it could not be sent", async () => {
    const w = fakeWorld({ resendStatus: 500 });
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    expect(await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps)).toBe(500);
    expect(w.rows("SELECT email_sent_at, email_claimed_at, email_error FROM ticket_orders")).toEqual([{ email_sent_at: null, email_claimed_at: null, email_error: "Resend answered 500" }]);
  });

  it("ignores sessions of other stores, other accounts and unpaid ones", async () => {
    const w = fakeWorld();
    const ev = paidEvent("cs_test_1", ORDER_1);
    const other = { ...ev, data: { object: { ...ev.data.object, metadata: { store_id: "elsewhere" } } } };
    expect(await block.handleStripeEvent(other, { "sec-tickets": store }, w.deps)).toBe(200);
    // A direct store never takes an event from a connected account, and Connect only its own.
    expect(await block.handleStripeEvent({ ...ev, account: "acct_1Other" }, { "sec-tickets": store }, w.deps)).toBe(200);
    const connectEvent = { ...ev, account: "acct_1Other", data: { object: { ...ev.data.object, metadata: { store_id: "sec-connect" } } } };
    expect(await block.handleStripeEvent(connectEvent, { "sec-connect": connectStore }, w.deps)).toBe(200);
    const unpaid = { ...ev, data: { object: { ...ev.data.object, payment_status: "unpaid" } } };
    expect(await block.handleStripeEvent(unpaid, { "sec-tickets": store }, w.deps)).toBe(200);
    expect(w.calls.filter((c) => c.url.startsWith(TURSO))).toHaveLength(0);
  });

  it("voids the tickets of a full refund only", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    await block.handleStripeEvent(paidEvent("cs_test_1", ORDER_1), { "sec-tickets": store }, w.deps);
    const refund = (amountRefunded: number) => ({ type: "charge.refunded", data: { object: { payment_intent: "pi_cs_test_1", amount: 34000, amount_refunded: amountRefunded } } });
    expect(await block.handleStripeEvent(refund(1000), {}, w.deps)).toBe(200);
    expect(w.rows("SELECT DISTINCT status FROM tickets")).toEqual([{ status: "valid" }]);
    expect(await block.handleStripeEvent(refund(34000), {}, w.deps)).toBe(200);
    expect(w.rows("SELECT DISTINCT status FROM tickets")).toEqual([{ status: "void" }]);
    expect(w.rows("SELECT status, refunded_at FROM ticket_orders")).toEqual([{ status: "refunded", refunded_at: NOW }]);
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 3 });
    expect((await block.ticketOrderSummary(ORDER_1, w.deps))?.status).toBe("refunded");
  });
});

describe("ticket store: promo codes", () => {
  const code = (input: Json = {}) => ({ code: "SUMMER", amount: 2000, passIds: ["full"], maxUses: null, expiresAt: null, ...input });
  const stripeBody = (w: ReturnType<typeof fakeWorld>) => decodeURIComponent(
    (w.calls.find((c) => c.url === "https://api.stripe.com/v1/checkout/sessions")?.body ?? "").replace(/\+/g, " "),
  );

  it("reads codes case-insensitively and never discounts a ticket below the minimum price", () => {
    expect(block.ticketPromoCode(" early-bird ")).toBe("EARLY-BIRD");
    expect(block.ticketPromoCode("ab")).toBe("");
    expect(block.ticketPromoCode("no spaces")).toBe("");
    const all = { amount: 1000, passIds: null };
    expect(block.ticketPromoDiscount(all, "full", 15000)).toBe(1000);
    expect(block.ticketPromoDiscount({ amount: 20000, passIds: null }, "full", 15000)).toBe(14950);
    expect(block.ticketPromoDiscount({ amount: 1000, passIds: ["party"] }, "full", 15000)).toBe(0);
    expect(block.ticketPromoDiscount(all, "free", 0)).toBe(0);
    expect(block.ticketPromoDiscount(all, "cheap", 50)).toBe(0);
  });

  it("takes the code off its passes at checkout, names it on Stripe and keeps its use", async () => {
    const w = fakeWorld();
    expect(await block.saveTicketPromoCode("sec-tickets", code(), w.deps)).toBe("ok");
    expect(await block.saveTicketPromoCode("sec-tickets", code(), w.deps)).toBe("exists");
    expect((await block.startTicketCheckout(store, { ...order, promo: "summer" }, "https://fest.test/", w.deps)).status).toBe(200);
    // Two full passes at 150 − 20, one party pass at full price.
    expect(w.rows("SELECT amount_total FROM ticket_orders")).toEqual([{ amount_total: 30000 }]);
    expect(w.rows("SELECT code, discount FROM ticket_order_promos")).toEqual([{ code: "SUMMER", discount: 4000 }]);
    expect(stripeBody(w)).toContain("Full pass (SUMMER)");
    expect(stripeBody(w)).toContain("[unit_amount]=13000");
    expect(await block.listTicketPromoCodes("sec-tickets", w.deps)).toEqual([
      { code: "SUMMER", amount: 2000, passIds: ["full"], maxUses: null, expiresAt: null, active: true, uses: 1 },
    ]);
  });

  it("refuses a code that is unknown, paused, ended or used up", async () => {
    const w = fakeWorld();
    const checkout = (promo: string) => block.startTicketCheckout(store, { ...order, promo }, "https://fest.test/", w.deps);
    expect(await checkout("NOPE")).toEqual({ status: 400, body: { error: "unknown_promo" } });
    expect(await checkout("<script>")).toEqual({ status: 400, body: { error: "unknown_promo" } });
    await block.saveTicketPromoCode("sec-tickets", code({ code: "ENDED", expiresAt: NOW - 1 }), w.deps);
    expect(await checkout("ended")).toEqual({ status: 400, body: { error: "unknown_promo" } });
    await block.saveTicketPromoCode("sec-tickets", code({ code: "PAUSED" }), w.deps);
    expect(await block.changeTicketPromoCode("sec-tickets", "PAUSED", "pause", w.deps)).toBe(true);
    expect(await checkout("paused")).toEqual({ status: 400, body: { error: "unknown_promo" } });
    expect(await block.changeTicketPromoCode("sec-tickets", "PAUSED", "resume", w.deps)).toBe(true);
    expect(await block.ticketPromoLookup(store, "PAUSED", w.deps)).toMatchObject({ code: "PAUSED", active: true });
    // One use: the first checkout holds it, the second is refused.
    await block.saveTicketPromoCode("sec-tickets", code({ code: "ONCE", maxUses: 1 }), w.deps);
    expect((await checkout("once")).status).toBe(200);
    expect(await checkout("once")).toEqual({ status: 400, body: { error: "unknown_promo" } });
    expect(await block.changeTicketPromoCode("sec-tickets", "ONCE", "delete", w.deps)).toBe(true);
    expect(await block.changeTicketPromoCode("sec-tickets", "ONCE", "delete", w.deps)).toBe(false);
  });

  it("says whether the store has a live code, so the page shows its promo box only then", async () => {
    const w = fakeWorld();
    const live = () => block.ticketHasLivePromo(store, w.deps);
    expect(await live()).toBe(false);
    // Ended, paused, used up or another store's: none of them count.
    await block.saveTicketPromoCode("sec-tickets", code({ code: "ENDED", expiresAt: NOW - 1 }), w.deps);
    await block.saveTicketPromoCode("sec-tickets", code({ code: "PAUSED" }), w.deps);
    await block.changeTicketPromoCode("sec-tickets", "PAUSED", "pause", w.deps);
    await block.saveTicketPromoCode("other-store", code({ code: "ELSEWHERE" }), w.deps);
    await block.saveTicketPromoCode("sec-tickets", code({ code: "ONCE", maxUses: 1 }), w.deps);
    expect(await live()).toBe(true);
    expect((await block.startTicketCheckout(store, { ...order, promo: "once" }, "https://fest.test/", w.deps)).status).toBe(200);
    expect(await live()).toBe(false);
    // A code that is live again (resumed) shows the box again.
    await block.changeTicketPromoCode("sec-tickets", "PAUSED", "resume", w.deps);
    expect(await live()).toBe(true);
  });

  it("says no live code when the database cannot answer", async () => {
    const w = fakeWorld();
    expect(await block.ticketHasLivePromo(store, { ...w.deps, env: { ...env, TURSO_AUTH_TOKEN: "wrong" } })).toBe(false);
  });
});

describe("ticket store: free passes", () => {
  const ana = { pass: "full", name: "Ana Artist", email: "ANA@fest.test", role: "Leader" };

  it("gives a ticket worth 0, emailed once as a free pass, without taking a seat", async () => {
    const w = fakeWorld();
    const before = await block.ticketAvailability(store, w.deps);
    const given = await block.issueTicketFreePass(store, ana, "es", w.deps);
    expect(given).toMatchObject({ ok: true, emailed: true });
    expect(String(given.number)).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(w.rows("SELECT status, amount_total, amount_paid, buyer_email FROM ticket_orders")).toEqual([
      { status: "paid", amount_total: 0, amount_paid: 0, buyer_email: "ana@fest.test" },
    ]);
    expect(w.rows("SELECT pass_id, holder_name, dance_role, status FROM tickets")).toEqual([
      { pass_id: "full", holder_name: "Ana Artist", dance_role: "Leader", status: "valid" },
    ]);
    // Extra to capacity: the full pass keeps its seats.
    expect(await block.ticketAvailability(store, w.deps)).toEqual(before);
    // One email, in Spanish, saying it is free (never "paid 0.00").
    const mails = w.mails();
    expect(mails.map((m) => m.to)).toEqual(["ana@fest.test"]);
    expect(String(mails[0]?.html)).toContain("1 entrada &middot; invitación");
    expect(String(mails[0]?.html)).toContain("¡Tienes una invitación!");
    expect(String(mails[0]?.html)).not.toContain("0.00 EUR");
    expect(String(mails[0]?.text)).toContain("1 entrada · invitación");
    expect(await block.listTicketFreePasses("sec-tickets", w.deps)).toEqual([{
      number: given.number, name: "Ana Artist", email: "ana@fest.test", passId: "full", passName: "Full pass",
      role: "Leader", status: "valid", createdAt: NOW, emailed: true, payment: "free", amount: 0,
    }]);
  });

  it("sends from the store's Sender email, the same address as the sales emails", async () => {
    const w = fakeWorld();
    const branded = { ...store, email: { fromEmail: "tickets@fest.test", fromName: "Bachata Fest" } };
    await block.issueTicketFreePass(branded, ana, "", w.deps);
    expect(w.mails()[0]?.from).toBe("\"Bachata Fest\" <tickets@fest.test>");
    // A sale of the same store: the same sender, over the site's RESEND_FROM_EMAIL.
    await block.startTicketCheckout(branded, order, "https://fest.test/", w.deps);
    await block.handleStripeEvent(paidEvent("cs_test_1", "00000000-0000-4000-8000-000000000002"), { "sec-tickets": branded }, w.deps);
    expect(w.mails().slice(1).every((m) => m.from === "\"Bachata Fest\" <tickets@fest.test>")).toBe(true);
    // No Sender email: the site's RESEND_FROM_EMAIL, as before.
    const plain = fakeWorld();
    await block.issueTicketFreePass(store, ana, "", plain.deps);
    expect(plain.mails()[0]?.from).toBe("tickets@fest.test");
  });

  it("refuses an unknown pass, a missing name, a bad email or role; any pass works, sold out or not", async () => {
    const w = fakeWorld();
    expect(await block.issueTicketFreePass(store, { ...ana, pass: "vip" }, "", w.deps)).toEqual({ ok: false, error: "unknown_pass" });
    expect(await block.issueTicketFreePass(store, { ...ana, name: " " }, "", w.deps)).toEqual({ ok: false, error: "holder_name" });
    expect(await block.issueTicketFreePass(store, { ...ana, email: "nope" }, "", w.deps)).toEqual({ ok: false, error: "holder_email" });
    expect(await block.issueTicketFreePass(store, { ...ana, role: "Both" }, "", w.deps)).toEqual({ ok: false, error: "role" });
    expect(await block.issueTicketFreePass(store, { ...ana, pass: "closed" }, "", w.deps)).toMatchObject({ ok: true });
  });

  it("cancels a free pass (void at the door), never a sold ticket", async () => {
    const w = fakeWorld();
    const given = await block.issueTicketFreePass(store, ana, "", w.deps);
    expect(await block.voidTicketFreePass("sec-tickets", String(given.number), w.deps)).toBe(true);
    expect(await block.voidTicketFreePass("sec-tickets", String(given.number), w.deps)).toBe(false);
    expect((await block.listTicketFreePasses("sec-tickets", w.deps))?.[0]).toMatchObject({ status: "void" });
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps);
    await block.handleStripeEvent(paidEvent("cs_test_1", "00000000-0000-4000-8000-000000000002"), { "sec-tickets": store }, w.deps);
    const sold = w.rows("SELECT t.number FROM tickets t WHERE t.order_id NOT IN (SELECT order_id FROM ticket_free_passes)");
    expect(sold.length).toBeGreaterThan(0);
    expect(await block.voidTicketFreePass("sec-tickets", String(sold[0]?.number), w.deps)).toBe(false);
  });
});

describe("ticket store: passes paid in cash", () => {
  const luis = { pass: "full", name: "Luis Local", email: "luis@fest.test", role: "Follower", payment: "cash", amount: 12000 };

  it("records the cash paid, takes a seat like a web sale and emails 'paid in cash' with the amount", async () => {
    const w = fakeWorld();
    const given = await block.issueTicketFreePass(store, luis, "es", w.deps);
    expect(given).toMatchObject({ ok: true, emailed: true });
    expect(w.rows("SELECT status, amount_total, amount_paid FROM ticket_orders")).toEqual([{ status: "paid", amount_total: 12000, amount_paid: 12000 }]);
    expect(w.rows("SELECT unit_amount FROM ticket_order_items")).toEqual([{ unit_amount: 12000 }]);
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 2 });
    const mail = w.mails()[0];
    expect(String(mail?.text)).toContain("1 entrada · pagado en efectivo");
    expect(String(mail?.text)).toContain("120");
    expect(String(mail?.text)).not.toContain("invitación");
    expect((await block.listTicketFreePasses("sec-tickets", w.deps))?.[0]).toMatchObject({ number: given.number, payment: "cash", amount: 12000, status: "valid" });
  });

  it("refuses a cash pass once the pass is full; the Sold out switch alone doesn't stop it", async () => {
    const w = fakeWorld();
    await block.startTicketCheckout(store, order, "https://fest.test/", w.deps); // holds 2 of the 3 full seats
    expect(await block.issueTicketFreePass(store, luis, "", w.deps)).toMatchObject({ ok: true });
    expect(await block.issueTicketFreePass(store, { ...luis, email: "x@fest.test" }, "", w.deps)).toEqual({ ok: false, error: "no_seats" });
    expect(w.rows("SELECT count(*) AS n FROM tickets")).toEqual([{ n: 1 }]);
    expect(w.rows("SELECT count(*) AS n FROM ticket_cash_passes")).toEqual([{ n: 1 }]);
    // A free pass still fits (extra to the seats), and "closed" (Sold out, no capacity) takes cash.
    expect(await block.issueTicketFreePass(store, { ...luis, payment: "free" }, "", w.deps)).toMatchObject({ ok: true });
    expect(await block.issueTicketFreePass(store, { ...luis, pass: "closed" }, "", w.deps)).toMatchObject({ ok: true });
  });

  it("frees its seat when cancelled, and refuses a bad payment or amount", async () => {
    const w = fakeWorld();
    const given = await block.issueTicketFreePass(store, luis, "", w.deps);
    expect(await block.voidTicketFreePass("sec-tickets", String(given.number), w.deps)).toBe(true);
    expect(await block.ticketAvailability(store, w.deps)).toMatchObject({ full: 3 });
    expect(await block.issueTicketFreePass(store, { ...luis, payment: "card" }, "", w.deps)).toEqual({ ok: false, error: "payment" });
    expect(await block.issueTicketFreePass(store, { ...luis, amount: -1 }, "", w.deps)).toEqual({ ok: false, error: "amount" });
    expect(await block.issueTicketFreePass(store, { ...luis, amount: 12.5 }, "", w.deps)).toEqual({ ok: false, error: "amount" });
  });
});

describe("ticket store: online seats", () => {
  // 3 seats at the venue, 2 of them sold on the web.
  const online: Store = { ...store, passes: store.passes.map((p) => p.id === "full" ? { ...p, onlineCapacity: 2 } : p) };
  const one = { ...order, tickets: [order.tickets[0]] };

  it("shows the pass sold out on the web at its online seats, while cash passes fill the rest", async () => {
    const w = fakeWorld();
    expect(await block.ticketAvailability(online, w.deps)).toMatchObject({ full: 2 });
    // A cash pass takes a venue seat but not an online one.
    expect(await block.issueTicketFreePass(online, { pass: "full", name: "Cash", email: "c@fest.test", role: "Leader", payment: "cash", amount: 15000 }, "", w.deps)).toMatchObject({ ok: true });
    expect(await block.ticketAvailability(online, w.deps)).toMatchObject({ full: 2 });
    expect((await block.startTicketCheckout(online, one, "https://fest.test/", w.deps)).status).toBe(200);
    // 2 venue seats taken: the venue has 1 left, the web 1.
    expect(await block.ticketAvailability(online, w.deps)).toMatchObject({ full: 1 });
    expect((await block.startTicketCheckout(online, one, "https://fest.test/", w.deps)).status).toBe(200);
    // The web sold its 2 and the venue is full (1 cash + 2 web): sold out.
    expect(await block.ticketAvailability(online, w.deps)).toMatchObject({ full: 0 });
    expect(await block.startTicketCheckout(online, one, "https://fest.test/", w.deps)).toMatchObject({ status: 409, body: { error: "sold_out" } });
  });

  it("stops web sales at the online seats even with venue seats left; cash still sells them", async () => {
    const w = fakeWorld();
    const two = { ...order, tickets: [order.tickets[0], order.tickets[0]] };
    expect((await block.startTicketCheckout(online, two, "https://fest.test/", w.deps)).status).toBe(200);
    expect(await block.ticketAvailability(online, w.deps)).toMatchObject({ full: 0 });
    expect(await block.startTicketCheckout(online, one, "https://fest.test/", w.deps)).toMatchObject({ status: 409, body: { error: "sold_out", remaining: { full: 0 } } });
    expect(await block.issueTicketFreePass(online, { pass: "full", name: "Cash", email: "c@fest.test", role: "Leader", payment: "cash", amount: 15000 }, "", w.deps)).toMatchObject({ ok: true });
    expect(await block.issueTicketFreePass(online, { pass: "full", name: "Cash 2", email: "d@fest.test", role: "Leader", payment: "cash", amount: 15000 }, "", w.deps)).toEqual({ ok: false, error: "no_seats" });
  });
});

describe("ticket store: the email", () => {
  const qr = (text: string) => encode(text, { ecc: "M", border: 0 }).data;
  const summary: Summary = {
    order_id: "o-1", store_id: "sec-tickets", status: "paid", buyer_name: "Bea Buyer", buyer_email: "bea@fest.test",
    amount_total: 34000, amount_paid: 34000, currency: "eur", session_id: "cs_test_1", email_sent: false,
    tickets: [
      { number: "K7QX3M9AB2", holder_name: "Bea Buyer", holder_email: null, pass_id: "full", pass_name: "Full pass", pass_kind: "Full", dance_role: "Follower", status: "valid" },
      { number: "Z9Y8X7W6V5", holder_name: "Fred <b>Friend</b>", holder_email: "fred@fest.test", pass_id: "full", pass_name: "Full pass", pass_kind: "Full", dance_role: "Leader", status: "valid" },
    ],
  };

  it("fills the configurable template and escapes every value", () => {
    const custom = { ...store, email: { subject: "{{event}} — {{ticket_count}} tickets for {{name}}", body: "Hola {{name}}!\nTotal: {{order_total}}\n\n{{tickets}}\n\n<script>{{unknown}}</script>", accent: "#ff0066" } };
    const mail = block.renderTicketEmail(custom, summary, "Bea <Buyer>", summary.tickets, qr);
    expect(mail.subject).toBe("Bachata Fest — 2 tickets for Bea <Buyer>");
    expect(mail.html).toContain("Hola Bea &lt;Buyer&gt;!<br>Total: 340.00 EUR");
    expect(mail.html).toContain("Fred &lt;b&gt;Friend&lt;/b&gt;");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;{{unknown}}&lt;/script&gt;");
    expect(mail.html).toContain("K7QX3-M9AB2");
    expect(mail.html).toContain("bgcolor=\"#ff0066\" style=\"background:#ff0066;border-radius:16px 16px 0 0");
    expect(mail.html).toContain("src=\"cid:ticket-K7QX3M9AB2\"");
    expect(mail.text).toContain("- Full pass: Bea Buyer (Follower) · K7QX3-M9AB2");
    expect(mail.attachments[0]).toMatchObject({ filename: "ticket-K7QX3M9AB2.png", content_type: "image/png", content_id: "ticket-K7QX3M9AB2" });
  });

  it("uses the default template and adds the tickets when the body forgets them", () => {
    expect(block.renderTicketEmail(store, summary, "Bea", summary.tickets, qr).subject).toBe("Your tickets for Bachata Fest");
    const noBlock = { ...store, email: { body: "Thanks {{name}}" } };
    expect(block.renderTicketEmail(noBlock, summary, "Bea", summary.tickets, qr).html).toContain("K7QX3-M9AB2");
  });

  it("lays the tickets out in the site's look: logo on its background, banner, dates, place, footer", () => {
    const branded = { ...store, email: {
      accent: "#14532d", logoUrl: "https://media.example/logo.png", logoBackground: "#e8fff0", imageUrl: "https://media.example/share.jpg",
      when: "27 – 29 Nov 2026", where: "CanDance, Amsterdam", siteUrl: "https://fest.test", font: "Outfit", replyTo: "info@fest.test",
    } };
    const mail = block.renderTicketEmail(branded, summary, "Bea", summary.tickets, qr);
    expect(mail.html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(mail.html).toContain("bgcolor=\"#e8fff0\"");
    expect(mail.html).toContain("src=\"https://media.example/logo.png\"");
    expect(mail.html).toContain("src=\"https://media.example/share.jpg\"");
    expect(mail.html).toContain("27 – 29 Nov 2026");
    expect(mail.html).toContain("https://maps.google.com/?q=CanDance%2C%20Amsterdam");
    expect(mail.html).toContain("family=Outfit:wght@600;800");
    expect(mail.html).toContain(">fest.test</a>");
    expect(mail.html).toContain("Just reply to this email");
    expect(mail.html).toContain("src=\"cid:sdc-logo\"");
    expect(block.renderTicketEmail(store, summary, "Bea", summary.tickets, qr).html).toContain("alt=\"Social Dance Central\" style=\"display:block;margin:0 auto;max-width:200px");
    expect(mail.attachments.map((a) => a.content_id)).toEqual(["ticket-K7QX3M9AB2", "ticket-Z9Y8X7W6V5", "sdc-logo"]);
    expect(mail.html).toContain("340.00 EUR");
    // A dark brand colour is lightened for the dark card's text, kept on the pass band.
    expect(mail.html).toContain("background:#14532d;border-radius:16px 16px 0 0");
    expect(mail.html).not.toMatch(/color:#14532d;">27/);
    expect(mail.text).toContain("27 – 29 Nov 2026 · CanDance, Amsterdam");
    expect(mail.text).toContain("Powered by Social Dance Central");
  });

  it("paints the band behind the logo: transparent, gradient or a darkened image, with a plain fallback", () => {
    const band = (email: Record<string, unknown>) => {
      const html = block.renderTicketEmail({ ...store, email: { logoUrl: "https://media.example/logo.png", ...email } }, summary, "Bea", summary.tickets, qr).html;
      return html.slice(html.indexOf("<tr><td align=\"center\" bgcolor="), html.indexOf("<img src=\"https://media.example/logo.png\""));
    };
    expect(band({ logoBackground: "#e8fff0" })).toContain("style=\"background:#e8fff0;border-radius");
    expect(band({ logoBackground: "#e8fff0", logoTransparent: true })).toContain("bgcolor=\"#121933\"");
    const gradient = band({ logoBackground: "#ff0066", logoBackgroundEnd: "#2f6bff" });
    expect(gradient).toContain("bgcolor=\"#ff0066\"");
    expect(gradient).toContain("background-image:linear-gradient(135deg,#ff0066,#2f6bff);");
    const image = band({ logoBackground: "#101010", logoBackgroundImage: "https://media.example/band.jpg", logoOverlay: 40, logoImagePosition: "50% 20%" });
    expect(image).toContain("background=\"https://media.example/band.jpg\"");
    expect(image).toContain("background-image:linear-gradient(rgba(0,0,0,0.4),rgba(0,0,0,0.4)),url(https://media.example/band.jpg);background-size:cover;background-position:50% 20%;");
    // An image address that could leave the CSS url() is not drawn.
    expect(band({ logoBackground: "#101010", logoBackgroundImage: "https://media.example/a.jpg);background:red" })).not.toContain("url(");
  });

  it("speaks the buyer's language: its own texts, else the built-in Spanish, else the default text in its language", () => {
    const es = (email: Record<string, unknown>) => block.renderTicketEmail({ ...store, email }, summary, "Bea", summary.tickets, qr, true, "es");
    // Nothing custom: the built-in Spanish email.
    const builtIn = es({});
    expect(builtIn.subject).toBe("Tus entradas para Bachata Fest");
    expect(builtIn.html).toContain("¡Gracias por tu compra!");
    expect(builtIn.html).toContain(">Titular</p>");
    expect(builtIn.html).toContain("2 entradas &middot; pagado");
    expect(builtIn.text).toContain("Enseña el código QR en la entrada.");
    // The organizer's Spanish texts, event name, dates and place.
    const own = es({ subject: "Your tickets", body: "Hi {{name}}", when: "27 – 29 Nov 2026",
      languages: { es: { subject: "Entradas {{event}}", body: "Hola {{name}}", event: "Fiesta", when: "27 – 29 nov 2026", where: "Sala X, Madrid" } } });
    expect(own.subject).toBe("Entradas Fiesta");
    expect(own.html).toContain("Hola Bea");
    expect(own.html).toContain("27 – 29 nov 2026");
    expect(own.html).toContain("Sala X, Madrid");
    // A custom English text and no Spanish one: the English text with English words (never mixed).
    const fallback = es({ subject: "Your tickets", body: "Hi {{name}}" });
    expect(fallback.subject).toBe("Your tickets");
    expect(fallback.html).toContain("<html lang=\"en\"");
    expect(fallback.html).toContain(">Ticket holder</p>");
    // A Spanish site's default language is Spanish: no translation needed.
    expect(block.renderTicketEmail({ ...store, email: { defaultLanguage: "es" } }, summary, "Bea", summary.tickets, qr).subject).toBe("Tus entradas para Bachata Fest");
    // Any other language gets English words.
    expect(block.renderTicketEmail(store, summary, "Bea", summary.tickets, qr, true, "fr").html).toContain(">Ticket holder</p>");
  });

  it("leaves the order total out of a holder's own email", () => {
    const own = block.renderTicketEmail(store, summary, "Fred", summary.tickets.slice(1, 2), qr, false);
    expect(own.html).not.toContain("340.00 EUR");
    expect(own.html).toContain("Z9Y8X-7W6V5");
    expect(own.attachments).toHaveLength(2);
  });

  it("formats amounts in the currency's main unit", () => {
    expect(block.formatTicketAmount(34000, "eur")).toBe("340.00 EUR");
    expect(block.formatTicketAmount(5000, "jpy")).toBe("5000 JPY");
  });

  it("draws the ticket QR as a valid grayscale PNG", () => {
    const modules = qr("TICKET:K7QX3M9AB2");
    const png = block.qrPng(modules, 6);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const size = (modules.length + 8) * 6;
    expect(png.readUInt32BE(16)).toBe(size);
    const idatLength = png.readUInt32BE(33);
    expect(png.subarray(37, 41).toString("ascii")).toBe("IDAT");
    const raw = inflateSync(png.subarray(41, 41 + idatLength));
    expect(raw.length).toBe((size + 1) * size);
    // The quiet zone is white; the top-left finder pattern is black.
    expect(raw[1]).toBe(255);
    expect(raw[(4 * 6) * (size + 1) + 1 + 4 * 6]).toBe(0);
  });
});
