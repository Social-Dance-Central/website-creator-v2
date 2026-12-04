/**
 * @file ticket-store.ts
 * @description The Ticket store section's client model (Ticket store plugin): the stored
 * content read into passes and roles, prices, the order the buyer fills in, the calls to the
 * site's own server (server/worker/templates/server/tickets.mjs: availability, checkout,
 * session) and the loader of Stripe.js. Card details are never handled here: the payment runs
 * in Stripe's embedded checkout (Stripe's iframe), loaded from js.stripe.com only (PCI DSS
 * SAQ A: Stripe.js is never bundled or self-hosted). Export-safe and import-free apart from
 * types: hand-written parsing (exports do not ship zod).
 */

/** Stripe.js for the pinned API version (`STRIPE_JS_URL` in server/shared/ticket-store.ts; a parity test keeps them equal). */
export const TICKET_STRIPE_JS_URL = "https://js.stripe.com/endive/stripe.js";

/** The most tickets one order may carry (server.js refuses more). */
export const TICKET_ORDER_MAX = 20;

export interface TicketPass {
  id: string;
  name: string;
  description: string;
  /** In the currency's smallest unit (cents). */
  price: number;
  soldOut: boolean;
  /** Seats to sell, or null for unlimited. */
  capacity: number | null;
}

/** One ticket of the order being filled in. */
export interface TicketHolderDraft {
  pass: string;
  name: string;
  role: string;
  email: string;
}

export interface TicketBuyerDraft {
  name: string;
  email: string;
}

const PASS_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** The stored `ticket_passes`, keeping only well-formed passes (unique ids, whole non-negative prices). */
export function toTicketPasses(raw: unknown): TicketPass[] {
  const out: TicketPass[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const id = typeof p.id === "string" ? p.id : "";
    const name = text(p.name, 120);
    const price = typeof p.price === "number" ? p.price : NaN;
    if (!PASS_ID_RE.test(id) || seen.has(id) || !name || !Number.isInteger(price) || price < 0) continue;
    seen.add(id);
    const capacity = typeof p.capacity === "number" && Number.isInteger(p.capacity) && p.capacity >= 0 ? p.capacity : null;
    out.push({ id, name, description: text(p.description, 500), price, soldOut: p.sold_out === true, capacity });
  }
  return out;
}

/**
 * The dance roles a holder picks from: always asked, always these three (TICKET_DANCE_ROLES in
 * server/shared/ticket-store.ts; a parity test keeps them equal). Stored in English; shown
 * translated (roleLabel in the section).
 */
export const TICKET_DANCE_ROLES = ["Leader", "Follower", "RoleRotation"] as const;
export type TicketDanceRole = (typeof TICKET_DANCE_ROLES)[number];

/** The order's ticket limit: the stored `ticket_max_tickets` within 1..20, default 10. */
export function toTicketMax(raw: unknown): number {
  return typeof raw === "number" && Number.isInteger(raw) ? Math.min(Math.max(raw, 1), TICKET_ORDER_MAX) : 10;
}

/** A 3-letter currency code (lower case), default "eur". */
export function toTicketCurrency(raw: unknown): string {
  const code = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return /^[a-z]{3}$/.test(code) ? code : "eur";
}

/** A price in the visitor's language: `€150.00`, `150,00 €`… (Intl; plain fallback). */
export function formatTicketPrice(cents: number, currency: string, lang: string | undefined): string {
  try {
    const format = new Intl.NumberFormat(lang || "en", { style: "currency", currency: currency.toUpperCase() });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(cents / 10 ** digits);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** A ticket number as printed: two groups of five. */
export function formatTicketNumber(number: string): string {
  return /^[0-9A-Z]{10}$/.test(number) ? `${number.slice(0, 5)}-${number.slice(5)}` : number;
}

/** Holder drafts for the chosen quantities, keeping what was already typed per pass and position. */
export function holdersFor(quantities: Readonly<Record<string, number>>, passes: readonly TicketPass[], previous: readonly TicketHolderDraft[]): TicketHolderDraft[] {
  const out: TicketHolderDraft[] = [];
  for (const pass of passes) {
    const kept = previous.filter((h) => h.pass === pass.id);
    const n = Math.max(0, Math.floor(quantities[pass.id] ?? 0));
    for (let i = 0; i < n; i++) out.push(kept[i] ?? { pass: pass.id, name: "", role: "", email: "" });
  }
  return out;
}

export type TicketOrderProblem = "no_tickets" | "too_many" | "buyer_name" | "buyer_email" | "holder_name" | "role" | "holder_email" | "terms" | "non_refundable";

/** The boxes a store asks the buyer to tick before paying, and what the buyer ticked. */
export interface TicketConsentDraft { terms: boolean; nonRefundable: boolean }

/** What still keeps the order from going to payment (the server checks the same again). */
export function orderProblem(
  buyer: TicketBuyerDraft,
  holders: readonly TicketHolderDraft[],
  options: { askHolderEmail: boolean; max: number; asked?: TicketConsentDraft; accepted?: TicketConsentDraft },
): TicketOrderProblem | null {
  if (!holders.length) return "no_tickets";
  if (holders.length > options.max) return "too_many";
  // In the form's order: the buyer's details, then each ticket, then the boxes.
  if (!buyer.name.trim()) return "buyer_name";
  if (!EMAIL_RE.test(buyer.email.trim())) return "buyer_email";
  for (const h of holders) {
    if (!h.name.trim()) return "holder_name";
    if (!(TICKET_DANCE_ROLES as readonly string[]).includes(h.role)) return "role";
    if (options.askHolderEmail && h.email.trim() && !EMAIL_RE.test(h.email.trim())) return "holder_email";
  }
  if (options.asked?.terms && !options.accepted?.terms) return "terms";
  if (options.asked?.nonRefundable && !options.accepted?.nonRefundable) return "non_refundable";
  return null;
}

/** "Pass fees on to buyers": per paid ticket, a percent of its price plus a fixed amount (cents). */
export interface TicketBookingFee {
  percent: number;
  fixed: number;
}

/** The stored booking-fee settings, or null when the buyer pays no fee. */
export function toBookingFee(on: unknown, percent: unknown, fixed: unknown): TicketBookingFee | null {
  if (on !== true) return null;
  const p = typeof percent === "number" && percent > 0 && percent <= 50 ? percent : 0;
  const f = typeof fixed === "number" && Number.isInteger(fixed) && fixed > 0 && fixed <= 100_000 ? fixed : 0;
  return p > 0 || f > 0 ? { percent: p, fixed: f } : null;
}

/** One ticket's booking fee (server.js `ticketBookingFee`: paid tickets only). */
export function ticketBookingFee(price: number, fee: TicketBookingFee | null): number {
  if (!fee || !(price > 0)) return 0;
  return Math.round(price * Math.min(fee.percent, 50) / 100) + Math.floor(fee.fixed);
}

/** The order's tickets, booking fees and total in cents. */
/** A promo code the site's server accepted: a fixed amount off each ticket of its passes (null = all). */
export interface TicketPromoQuote {
  code: string;
  amount: number;
  passes: string[] | null;
}

/** What a discounted ticket still costs at least (server.js PROMO_MIN_PRICE): a code never makes it free. */
const PROMO_MIN_PRICE = 50;

/** A code's discount on one ticket (server.js ticketPromoDiscount). */
export function promoDiscount(promo: TicketPromoQuote | null, passId: string, price: number): number {
  if (!promo || (promo.passes && !promo.passes.includes(passId)) || price <= PROMO_MIN_PRICE) return 0;
  return Math.min(promo.amount, price - PROMO_MIN_PRICE);
}

/** The order's tickets (after the code), the code's discount, the booking fees and the total, as server.js charges them. */
export function orderAmounts(holders: readonly TicketHolderDraft[], passes: readonly TicketPass[], fee: TicketBookingFee | null, promo: TicketPromoQuote | null = null) {
  let tickets = 0;
  let discount = 0;
  let fees = 0;
  for (const h of holders) {
    const full = passes.find((p) => p.id === h.pass)?.price ?? 0;
    const off = promoDiscount(promo, h.pass, full);
    discount += off;
    tickets += full - off;
    fees += ticketBookingFee(full - off, fee);
  }
  return { tickets, discount, fees, total: tickets + fees };
}

/** The checkout request body server.js expects (names and roles only; prices come from the server). */
export function checkoutBody(buyer: TicketBuyerDraft, holders: readonly TicketHolderDraft[], returnPath: string, language?: string, promo?: string, accepted?: TicketConsentDraft) {
  return {
    buyer: { name: buyer.name.trim(), email: buyer.email.trim() },
    tickets: holders.map((h) => ({ pass: h.pass, name: h.name.trim(), role: h.role, email: h.email.trim() })),
    returnPath,
    // The page language the buyer sees: their ticket emails' language.
    ...(language ? { language } : {}),
    ...(promo ? { promo } : {}),
    // The boxes ticked (server.js checks the ones its store asks for, and records them).
    ...(accepted && (accepted.terms || accepted.nonRefundable) ? { accept: { terms: accepted.terms, nonRefundable: accepted.nonRefundable } } : {}),
  };
}

/**
 * A consent box's link as the page may use it: an https URL or a path on the site; anything
 * else (javascript:, //host, quotes) = no link. Mirrors server/shared/ticket-store.ts consentLink.
 */
export function consentHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (/^https:\/\/[^\s"'<>()\\]{1,2000}$/.test(v)) return v;
  return /^\/(?!\/)[^\s"'<>()\\]{0,300}$/.test(v) ? v : null;
}

// ── The site's server ────────────────────────────────────────────────────────

const API = "/api/v1/tickets/";

export interface TicketAvailability {
  ready: boolean;
  /** pass id → seats left (null = unlimited). */
  passes: Record<string, number | null>;
  /** The site's Stripe publishable key from its server (Railway STRIPE_PUBLISHABLE_KEY), if set. */
  publishableKey: string | null;
  /** At least one promo code is live (active, not ended, uses left): the page shows its promo box. */
  promo: boolean;
}

export async function fetchTicketAvailability(storeId: string, signal?: AbortSignal): Promise<TicketAvailability | null> {
  try {
    const res = await fetch(`${API}${encodeURIComponent(storeId)}/availability`, { signal, cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json() as { ready?: unknown; passes?: unknown; publishableKey?: unknown; promo?: unknown };
    const passes: Record<string, number | null> = {};
    if (json.passes && typeof json.passes === "object") {
      for (const [id, left] of Object.entries(json.passes as Record<string, unknown>)) {
        passes[id] = typeof left === "number" ? left : null;
      }
    }
    return {
      ready: json.ready === true,
      passes,
      publishableKey: isPublishableKey(json.publishableKey) ? json.publishableKey : null,
      promo: json.promo === true,
    };
  } catch {
    return null;
  }
}

/** How the server opened the checkout: Stripe's embedded page, or only its payment form. */
export type CheckoutUi = "page" | "form";

export type CheckoutResult =
  | { ok: true; clientSecret: string; ui: CheckoutUi }
  | { ok: false; error: string; remaining?: Record<string, number> };

export async function startTicketCheckout(storeId: string, body: unknown): Promise<CheckoutResult> {
  try {
    const res = await fetch(`${API}${encodeURIComponent(storeId)}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({})) as { clientSecret?: unknown; ui?: unknown; error?: unknown; remaining?: unknown };
    if (res.ok && typeof json.clientSecret === "string") return { ok: true, clientSecret: json.clientSecret, ui: json.ui === "form" ? "form" : "page" };
    const remaining = json.remaining && typeof json.remaining === "object" ? json.remaining as Record<string, number> : undefined;
    return { ok: false, error: typeof json.error === "string" ? json.error : res.status === 429 ? "rate_limited" : "unavailable", remaining };
  } catch {
    return { ok: false, error: "network" };
  }
}

/** Ask the site's server about a promo code: its discount, or null (unknown, ended, used up, rate limited). */
export async function fetchTicketPromo(storeId: string, code: string): Promise<TicketPromoQuote | null> {
  try {
    const res = await fetch(`${API}${encodeURIComponent(storeId)}/promo?code=${encodeURIComponent(code.trim())}`, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json() as { code?: unknown; amount?: unknown; passes?: unknown };
    if (typeof json.code !== "string" || typeof json.amount !== "number") return null;
    const passes = Array.isArray(json.passes) ? json.passes.filter((p): p is string => typeof p === "string") : null;
    return { code: json.code, amount: json.amount, passes };
  } catch {
    return null;
  }
}

export interface PaidTicket { number: string; name: string; pass: string; role: string | null; status: string }

export type SessionResult =
  | { status: "paid" | "refunded"; emailSent: boolean; tickets: PaidTicket[] }
  | { status: "open" | "expired" | "processing" }
  | { status: "not_found" | "error" };

export async function fetchTicketSession(storeId: string, sessionId: string): Promise<SessionResult> {
  try {
    const res = await fetch(`${API}${encodeURIComponent(storeId)}/session?id=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
    if (res.status === 404) return { status: "not_found" };
    if (!res.ok) return { status: "error" };
    const json = await res.json() as Record<string, unknown>;
    if (json.status === "paid" || json.status === "refunded") {
      const tickets = (Array.isArray(json.tickets) ? json.tickets : []).flatMap((t: unknown): PaidTicket[] => {
        if (!t || typeof t !== "object") return [];
        const r = t as Record<string, unknown>;
        const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
        return [{ number: s(r.number), name: s(r.name), pass: s(r.pass), role: typeof r.role === "string" ? r.role : null, status: s(r.status, "valid") }];
      });
      return { status: json.status, emailSent: json.emailSent === true, tickets };
    }
    if (json.status === "open" || json.status === "expired" || json.status === "processing") return { status: json.status };
    return { status: "error" };
  } catch {
    return { status: "error" };
  }
}

/** The checkout session id Stripe sends a buyer back with (`?ticket_session=cs_…`), or null. */
export function returnedSessionId(search: string): string | null {
  const id = new URLSearchParams(search).get("ticket_session") ?? "";
  return /^cs_[A-Za-z0-9_]{1,250}$/.test(id) ? id : null;
}

// ── Stripe.js ────────────────────────────────────────────────────────────────

export interface EmbeddedCheckout {
  mount(target: string | HTMLElement): void;
  destroy?(): void;
  unmount?(): void;
}

/** Stripe's Appearance API, as the payment-form-only checkout takes it. */
export interface CheckoutAppearance {
  theme?: "stripe" | "night" | "flat";
  inputs?: "spaced" | "condensed";
  labels?: "auto" | "above" | "floating";
  variables?: Record<string, string>;
}

/**
 * The form-only checkout's form (`createForm()`): the iframe to mount. Its own Pay button only
 * fires `confirm`: the page must answer with `actions.confirm({ formConfirmEvent })` or nothing
 * is paid (the fields grey out and come back). Read from Stripe.js (endive), not in Stripe's docs.
 */
export interface CheckoutForm extends EmbeddedCheckout {
  on?(event: "confirm", handler: (event: unknown) => unknown): void;
}

/** What `confirm` answers: "success" (paid, or on its way after a bank redirect) or "error". */
export interface CheckoutConfirmResult { type?: string; error?: { message?: string } }

/** The form-only checkout (Stripe.js `initCheckoutFormSdk`). */
export interface CheckoutFormSdk {
  createForm(options?: Record<string, unknown>): CheckoutForm;
  /** The session's state on every change; `status.type === "complete"` once it is paid. */
  on?(event: "change", handler: (session: { status?: { type?: string } }) => void): void;
  /** The session's actions; `confirm` pays with what the buyer chose in the form. */
  loadActions?(): Promise<{
    type?: string;
    actions?: { confirm(options: { formConfirmEvent: unknown; redirect?: "if_required" | "always" }): Promise<CheckoutConfirmResult> };
    error?: { message?: string };
  }>;
}

export interface StripeLike {
  createEmbeddedCheckoutPage(options: { fetchClientSecret: () => Promise<string>; onComplete?: () => void }): Promise<EmbeddedCheckout> | EmbeddedCheckout;
  initCheckoutFormSdk?(options: {
    clientSecret: string;
    appearance?: CheckoutAppearance;
    fonts?: { cssSrc: string }[];
  }): Promise<CheckoutFormSdk> | CheckoutFormSdk;
}

/** A CSS number, or a percentage of `percentOf` (e.g. alpha "50%" → 0.5); null when malformed. */
function cssNumber(raw: string | undefined, percentOf = 1): number | null {
  if (raw === undefined) return null;
  const percent = raw.endsWith("%");
  const body = percent ? raw.slice(0, -1) : raw;
  // Digits with at most one dot and an optional minus: Number() alone would take "", "1e3", "0x1".
  if (!/^-?[\d.]+$/.test(body) || body.split(".").length > 2 || !/\d/.test(body)) return null;
  const n = Number(body);
  return Number.isFinite(n) ? (percent ? (n / 100) * percentOf : n) : null;
}

/** sRGB channels 0–1 → #rrggbb (clamped). */
function srgbHex(channels: number[]): string {
  return "#" + channels.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("");
}

/** OKLab → gamma-encoded sRGB channels 0–1 (Björn Ottosson's matrices). */
function oklabToSrgb(l: number, a: number, b: number): number[] {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return linear.map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055));
}

/**
 * A resolved CSS colour as Stripe's Appearance takes it (#rrggbb: no rgba(), oklch() or var()):
 * rgb()/rgba(), color(srgb …), oklab() and oklch() (what browsers report for modern theme
 * colours). Null when unreadable or see-through (alpha < 1).
 */
export function cssColorToHex(css: string): string | null {
  const m = /^(rgba?|color|oklab|oklch)\(([^()]*)\)$/.exec(css.trim().toLowerCase());
  if (!m) return null;
  const fn = m[1] ?? "";
  const [main = "", alphaPart] = (m[2] ?? "").split("/");
  let parts = main.split(/[\s,]+/).filter(Boolean);
  let alpha = alphaPart;
  if (fn === "color") {
    if (parts[0] !== "srgb") return null;
    parts = parts.slice(1);
  }
  if (alpha === undefined && parts.length === 4 && (fn === "rgba" || fn === "rgb")) alpha = parts.pop();
  if (parts.length !== 3) return null;
  if (alpha !== undefined) {
    const a = cssNumber(alpha.trim());
    if (a === null || a < 1) return null;
  }
  if (fn === "rgb" || fn === "rgba") {
    const rgb = parts.map((p) => cssNumber(p, 255));
    return rgb.every((n): n is number => n !== null) ? srgbHex(rgb.map((n) => n / 255)) : null;
  }
  if (fn === "color") {
    const rgb = parts.map((p) => cssNumber(p));
    return rgb.every((n): n is number => n !== null) ? srgbHex(rgb) : null;
  }
  const l = cssNumber(parts[0]);
  if (l === null) return null;
  if (fn === "oklab") {
    const a = cssNumber(parts[1], 0.4), b = cssNumber(parts[2], 0.4);
    return a === null || b === null ? null : srgbHex(oklabToSrgb(l, a, b));
  }
  const c = cssNumber(parts[1], 0.4), h = cssNumber((parts[2] ?? "").replace(/deg$/, ""));
  if (c === null || h === null) return null;
  const rad = (h * Math.PI) / 180;
  return srgbHex(oklabToSrgb(l, c * Math.cos(rad), c * Math.sin(rad)));
}

const GENERIC_FONTS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif", "ui-monospace", "-apple-system", "blinkmacsystemfont", "inherit", "initial"]);

/** The page's own font family (first of a font stack) when it's a web font, else null. */
export function webFontFamily(stack: string): string | null {
  const first = (stack.split(",")[0] ?? "").replace(/["']/g, "").trim();
  return first && /^[A-Za-z0-9 ]{1,40}$/.test(first) && !GENERIC_FONTS.has(first.toLowerCase()) ? first : null;
}

/** Two #rrggbb colours mixed: `amount` of `b` over `a` (what a see-through tint looks like). */
function mixHex(a: string, b: string, amount: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * amount).toString(16).padStart(2, "0")).join("");
}

/**
 * The payment form's look from the page's own colours and font, so it reads like the section's
 * own fields. `colors.background` is the colour really visible behind the form (null when that
 * is an image or a gradient: then a neutral near-black, or white for dark text). Never the
 * theme's `--background` alone: a section with its own image (a red photo on a green theme)
 * would get fields in a colour nobody sees. The fields take the section's see-through tints
 * (card 7% + field 10% of the text colour) mixed onto that, since Stripe takes opaque colours
 * only. Light text = Stripe's night theme. `fieldOverride` (the section's "Payment form fields"
 * colour) replaces all that: the fields take it exactly and the theme follows it. Colours are
 * resolved CSS colours.
 */
export function checkoutFormAppearance(colors: { background: string | null; text: string; primary: string; danger: string }, fontStack: string, fieldOverride?: string | null): { appearance: CheckoutAppearance; fonts: { cssSrc: string }[] } {
  const visible = colors.background ? cssColorToHex(colors.background) : null;
  const text = cssColorToHex(colors.text);
  const primary = cssColorToHex(colors.primary);
  const danger = cssColorToHex(colors.danger);
  const font = webFontFamily(fontStack);
  const override = fieldOverride && /^#[0-9a-f]{6}$/i.test(fieldOverride.trim()) ? fieldOverride.trim().toLowerCase() : fieldOverride ? cssColorToHex(fieldOverride) : null;
  let lightText = text ? !isDark(text) : visible ? isDark(visible) : false;
  let colorText = text;
  let field: string;
  if (override) {
    // The section's own field colour, exactly: the theme and the text follow it, so the text
    // stays readable (the page's text colour when it reads on it, else white or near-black).
    field = override;
    lightText = isDark(override);
    if (!colorText || isDark(colorText) !== !lightText) colorText = lightText ? "#fafafa" : "#1a1a1a";
  } else {
    const base = visible ?? (lightText ? "#141414" : "#ffffff");
    field = text ? mixHex(mixHex(base, text, 0.07), text, 0.1) : base;
  }
  const variables: Record<string, string> = { borderRadius: "8px", fontSizeBase: "16px", colorBackground: field };
  if (colorText) variables.colorText = colorText;
  if (primary) variables.colorPrimary = primary;
  if (danger) variables.colorDanger = danger;
  if (font) variables.fontFamily = `"${font}", system-ui, sans-serif`;
  return {
    appearance: { theme: lightText ? "night" : "stripe", labels: "above", variables },
    fonts: font ? [{ cssSrc: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font).replace(/%20/g, "+")}:wght@400;500;600&display=swap` }] : [],
  };
}

/** Is a #rrggbb colour dark (relative luminance under 0.18)? Picks Stripe's night theme. */
function isDark(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0) < 0.18;
}

type StripeFactory = (publishableKey: string, options?: { stripeAccount?: string }) => StripeLike;

let stripeScript: Promise<StripeFactory> | null = null;

/** Load Stripe.js once, from js.stripe.com (never bundled), only when a buyer goes to payment. */
export function loadStripeJs(): Promise<StripeFactory> {
  const existing = (window as unknown as { Stripe?: StripeFactory }).Stripe;
  if (existing) return Promise.resolve(existing);
  stripeScript ??= new Promise<StripeFactory>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = TICKET_STRIPE_JS_URL;
    script.async = true;
    script.onload = () => {
      const factory = (window as unknown as { Stripe?: StripeFactory }).Stripe;
      if (factory) resolve(factory);
      else reject(new Error("Stripe.js did not load"));
    };
    script.onerror = () => {
      stripeScript = null;
      script.remove();
      reject(new Error("Stripe.js could not be loaded"));
    };
    document.head.appendChild(script);
  });
  return stripeScript;
}

/** A Stripe publishable key (the only Stripe key a page may carry). */
export function isPublishableKey(value: unknown): value is string {
  return typeof value === "string" && /^pk_(live|test)_[A-Za-z0-9]{10,250}$/.test(value);
}

/** A Stripe Connect account id. */
export function isConnectedAccount(value: unknown): value is string {
  return typeof value === "string" && /^acct_[A-Za-z0-9]{1,64}$/.test(value);
}
