/**
 * @file ticket-store.ts
 * @description The Ticket store's rules, shared by the editor (section settings, Admin money
 * model), the export (what server.js gets baked: `TicketStoreServerConfig`) and the published
 * section. Pure and browser-safe (no imports): on the eslint allow-list of `@shared/*` modules
 * the client may import.
 *
 * Payments run in Stripe's EMBEDDED checkout (Stripe's iframe), so card data never touches the
 * site; the published server (server/worker/templates/server/tickets.mjs) creates the session,
 * fulfils paid orders into the SITE'S OWN Turso database (independent of the festival app
 * backend and /manage) and sends the ticket email. Secrets never live here or on the page:
 * STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, TURSO_DATABASE_URL, TURSO_AUTH_TOKEN and
 * RESEND_API_KEY are env vars of the site's Railway service, next to STRIPE_PUBLISHABLE_KEY
 * (public: with Stripe Connect the platform's key, the same for every site, so a page only
 * carries the connected account).
 */

/**
 * The Turso database name of a site's Ticket store: one database per site, named after the
 * page id so creating it twice finds the same one. Turso names: lower-case letters, digits
 * and dashes.
 */
export function ticketDatabaseName(pageId: string): string {
  const id = pageId.toLowerCase().replace(/[^0-9a-f]/g, "");
  return "sdc-tickets-" + id.slice(0, 32);
}

/**
 * A site's Ticket store database URL as stored on the page (`ticket_db_url`) and baked into
 * server.js: `libsql://<host>.turso.io` (an https URL of the same host is accepted and
 * normalised). Anything else is null, so a hand-edited value can never point server.js at an
 * arbitrary host.
 */
export function parseTicketDbUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().toLowerCase();
  if (!text.startsWith("libsql://") && !text.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL("https://" + text.slice(text.indexOf("://") + 3));
  } catch {
    return null;
  }
  const host = url.hostname;
  const labels = host.split(".");
  const tidy = labels.length >= 3 && host.endsWith(".turso.io") && labels.every((label) => /^[a-z0-9-]{1,99}$/.test(label));
  if (!tidy || url.port || url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
  if (text.slice(text.indexOf("://") + 3).replace(/\/$/, "") !== host) return null;
  return "libsql://" + host;
}

/** Who takes the money (Admin → Ticket store, per site). */
export type TicketMoneyModel = "direct" | "connect";

/**
 * Stripe.js for the Checkout API version server.js pins (`STRIPE_API_VERSION` in
 * server/worker/templates/server/tickets.mjs): always loaded from js.stripe.com, never bundled (PCI).
 *
 * @internal parity seam: the client keeps its own copy (`TICKET_STRIPE_JS_URL`) and a test keeps them equal.
 */
export const STRIPE_JS_URL = "https://js.stripe.com/endive/stripe.js";

/**
 * The dance roles a ticket holder picks from: ALWAYS asked, always these three (owner decision
 * 2026-12-02). Stored as these English values; the section shows them translated.
 */
export const TICKET_DANCE_ROLES = ["Leader", "Follower", "RoleRotation"] as const;

/** What the platform (Social Dance Central) charges per ticket, in cents, on top of Stripe's fee. */
export const TICKET_PLATFORM_FEE_CENTS = 50;

/**
 * Stripe's standard card fee by currency (percent + fixed cents per payment), the base of the
 * recommended booking fee. Standard domestic cards; premium or international cards cost Stripe
 * more, which is why the organizer may set any value.
 */
const STRIPE_CARD_FEES: Record<string, { percent: number; fixed: number }> = {
  eur: { percent: 1.5, fixed: 25 },
  gbp: { percent: 1.5, fixed: 20 },
  usd: { percent: 2.9, fixed: 30 },
};

/**
 * The recommended "pass fees on to buyers" value per ticket: Stripe's card fee plus the
 * platform's €0.50, GROSSED UP — Stripe takes its percent of the whole payment, booking fee
 * included, so the fee must cover its own share: percent p/(1−p) and fixed (f + €0.50)/(1−p),
 * rounded up (EUR: 1.53% + €0.77; on €45 the buyer pays €1.46 and the organizer nets €45.00).
 * Other currencies use Stripe's US rate as a safe guess. Non-European cards cost Stripe more.
 */
export function recommendedBookingFee(currency: string): { percent: number; fixed: number } {
  const stripe = STRIPE_CARD_FEES[currency.toLowerCase()] ?? { percent: 2.9, fixed: 30 };
  const keep = 1 - stripe.percent / 100;
  return {
    percent: Math.ceil((stripe.percent / keep) * 100 - 1e-9) / 100,
    fixed: Math.ceil((stripe.fixed + TICKET_PLATFORM_FEE_CENTS) / keep - 1e-9),
  };
}

/** The most tickets one order may carry (server.js refuses more). */
export const TICKET_MAX_PER_ORDER = 20;

/** One pass as server.js gets it. */
export interface TicketPassServerConfig {
  id: string;
  name: string;
  /** In the currency's smallest unit (cents). */
  price: number;
  passKind?: string;
  capacity?: number;
  /** Seats the web may sell (cash passes don't count); absent = only `capacity`. */
  onlineCapacity?: number;
  soldOut?: boolean;
}

export interface TicketEmailServerConfig {
  subject?: string;
  body?: string;
  fromName?: string;
  /** The sender address of every ticket email of the store (sales and free passes). */
  fromEmail?: string;
  replyTo?: string;
  /** #rrggbb: the site's main colour (pass bands, headings). */
  accent?: string;
  /** The site's logo (https), shown on `logoBackground`, the site's own background colour. */
  logoUrl?: string;
  /** #rrggbb behind the logo: the solid colour, the gradient's start, or the fallback under an image. */
  logoBackground?: string;
  /** The band behind the logo: none of its own (the email's card shows through). */
  logoTransparent?: boolean;
  /** #rrggbb: the gradient's end (135°, from `logoBackground`). */
  logoBackgroundEnd?: string;
  /** An image behind the logo (https), covering the band, darkened by `logoOverlay` (0–100 %). */
  logoBackgroundImage?: string;
  logoOverlay?: number;
  /** Where the image is cropped from, as CSS ("50% 30%"). */
  logoImagePosition?: string;
  /** The site's share image (https): the email's banner. */
  imageUrl?: string;
  /** The event's dates and place as printed ("27 – 29 Nov 2026", "CanDance, Amsterdam"). */
  when?: string;
  where?: string;
  /** The site's address (https), linked in the footer. */
  siteUrl?: string;
  /** The site's heading font (a Google Fonts family name). */
  font?: string;
  /** The page's default language ("en", "es"): the language of the texts above. */
  defaultLanguage?: string;
  /** The other languages' own texts (the section's translations), by language code. */
  languages?: Record<string, TicketEmailLanguageTexts>;
}

/** One language's ticket email texts; anything missing falls back to the default language's. */
export interface TicketEmailLanguageTexts {
  subject?: string;
  body?: string;
  /** The event's name ({{event}}). */
  event?: string;
  when?: string;
  where?: string;
}

const LANGUAGE_CODE_RE = /^[a-z]{2,3}$|^[a-z]{2,3}-[A-Za-z]{2,4}$/;

/** The languages' texts as server.js holds them: valid codes only, one-line fields trimmed. */
function emailLanguagesOf(raw: unknown, defaultLanguage: string | undefined): Record<string, TicketEmailLanguageTexts> {
  const out: Record<string, TicketEmailLanguageTexts> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [code, value] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    if (!LANGUAGE_CODE_RE.test(code) || code === defaultLanguage || !value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const texts: TicketEmailLanguageTexts = {};
    const subject = line(v.subject, 200);
    if (subject) texts.subject = subject;
    if (typeof v.body === "string" && v.body.trim()) texts.body = v.body.slice(0, 10_000);
    const event = line(v.event, 120);
    if (event) texts.event = event;
    const when = line(v.when, 80);
    if (when) texts.when = when;
    const where = line(v.where, 160);
    if (where) texts.where = where;
    if (Object.keys(texts).length) out[code] = texts;
  }
  return out;
}

/** A Ticket store section as server.js holds it (types.d.ts `TicketStoreConfig`). */
export interface TicketStoreServerConfig {
  storeId: string;
  title?: string;
  siteName?: string;
  currency: string;
  passes: TicketPassServerConfig[];
  roles?: string[];
  askHolderEmail?: boolean;
  maxTickets?: number;
  mode: TicketMoneyModel;
  account?: string;
  feePercent?: number;
  /** Platform fee per ticket, in cents (Connect). */
  feeFixed?: number;
  /** "Pass fees on to buyers": per paid ticket, a percent of its price plus a fixed amount (cents). */
  bookingFee?: { percent: number; fixed: number };
  returnPath?: string;
  email?: TicketEmailServerConfig;
  /** The fallback Stripe payment page's branding (types.d.ts `TicketCheckoutLook`). */
  checkout?: TicketCheckoutLook;
  /** The boxes a buyer must tick before paying (types.d.ts `TicketConsents`). */
  consents?: TicketConsents;
}

/**
 * Boxes the buyer must tick before paying: "I accept the terms and conditions" and "Tickets are
 * non-refundable, only transferable". Each links to the organizer's page when a URL is set. The
 * page asks, server.js refuses an order without them and records what was accepted.
 */
export interface TicketConsents {
  terms?: { url?: string };
  nonRefundable?: { url?: string };
}

/**
 * A consent box's link: an https URL or a path on the site ("/legal/terms"), else undefined (the
 * box shows its text without a link). No quotes, spaces or brackets; never protocol-relative.
 */
export function consentLink(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if (/^https:\/\/[^\s"'<>()\\]{1,2000}$/.test(v)) return v;
  return /^\/(?!\/)[^\s"'<>()\\]{0,300}$/.test(v) ? v : undefined;
}

/**
 * The checkout opens Stripe's payment form alone (styled in the browser from the site's colours
 * and font). When Stripe refuses the form, server.js opens Stripe's embedded payment page instead,
 * painted white with `branding_settings`: `button` (the ticket colour) and `font`.
 */
export interface TicketCheckoutLook {
  button?: string;
  font?: StripeCheckoutFont;
}

/** The fonts Stripe's checkout page can use (`branding_settings.font_family`). */
export const STRIPE_CHECKOUT_FONTS = [
  "be_vietnam_pro", "bitter", "chakra_petch", "hahmlet", "inconsolata", "inter", "lato", "lora",
  "m_plus_1_code", "montserrat", "noto_sans", "noto_sans_jp", "noto_serif", "nunito", "open_sans",
  "pridi", "pt_sans", "pt_serif", "raleway", "roboto", "roboto_slab", "source_sans_pro",
  "titillium_web", "ubuntu_mono", "zen_maru_gothic",
] as const;
export type StripeCheckoutFont = (typeof STRIPE_CHECKOUT_FONTS)[number];

/** A site font ("Open Sans", "Montserrat") as Stripe's checkout font, or null when Stripe has no such font. */
export function stripeCheckoutFont(value: unknown): StripeCheckoutFont | null {
  if (typeof value !== "string") return null;
  const first = value.split(",")[0] ?? "";
  const key = first.replace(/["']/g, "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (STRIPE_CHECKOUT_FONTS as readonly string[]).includes(key) ? (key as StripeCheckoutFont) : null;
}

const HEX6_RE = /^#[0-9a-fA-F]{6}$/;

const STORE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PASS_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** A Stripe publishable key (`pk_live_…` / `pk_test_…`): the only Stripe key a page may carry. */
export function isStripePublishableKey(value: unknown): value is string {
  return typeof value === "string" && /^pk_(live|test)_[A-Za-z0-9]{10,250}$/.test(value);
}

/** A Stripe Connect account id (`acct_…`). */
export function isStripeAccountId(value: unknown): value is string {
  return typeof value === "string" && /^acct_[A-Za-z0-9]{1,64}$/.test(value);
}

/** Is a Stripe SECRET key (sk_/rk_) pasted where only public values belong? */
export function looksLikeStripeSecret(value: unknown): boolean {
  return typeof value === "string" && /(^|[^A-Za-z0-9])(sk|rk)_(live|test)_/.test(value);
}

/** Money as authored ("150", "149.90", "150,5") → cents, or null. */
export function parsePriceToCents(input: string | number): number | null {
  const [whole = "", cents = "", ...rest] = String(input).trim().replace(",", ".").split(".");
  if (rest.length || !/^\d{1,7}$/.test(whole) || !/^\d{0,2}$/.test(cents)) return null;
  return Number(whole) * 100 + Number(cents.padEnd(2, "0"));
}

/** One line of text, as the store keeps it. */
function line(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, max) : "";
}

export type TicketStoreProblem =
  | "no_passes"
  | "bad_currency"
  | "bad_pass"
  | "duplicate_pass"
  | "bad_account"
  | "bad_fee"
  | "bad_booking_fee";

/**
 * The server config of one store, or the problems that keep it from selling. The export bakes
 * only a config without problems (a broken store ships unsellable rather than half-right).
 */
export function buildTicketStoreServerConfig(input: {
  storeId: string;
  title?: unknown;
  siteName?: unknown;
  currency?: unknown;
  passes?: unknown;
  roles?: unknown;
  askHolderEmail?: unknown;
  maxTickets?: unknown;
  mode?: unknown;
  account?: unknown;
  feePercent?: unknown;
  feeFixed?: unknown;
  returnPath?: unknown;
  email?: unknown;
  bookingFee?: unknown;
  checkout?: unknown;
  consents?: unknown;
}): { ok: true; config: TicketStoreServerConfig } | { ok: false; problems: TicketStoreProblem[] } {
  const problems: TicketStoreProblem[] = [];
  if (!STORE_ID_RE.test(input.storeId)) problems.push("bad_pass");
  const currency = typeof input.currency === "string" ? input.currency.trim().toLowerCase() : "";
  if (!/^[a-z]{3}$/.test(currency)) problems.push("bad_currency");

  const passes: TicketPassServerConfig[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(input.passes) ? input.passes : []) {
    const p = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const id = typeof p.id === "string" ? p.id : "";
    const name = line(p.name, 120);
    const price = typeof p.price === "number" ? p.price : NaN;
    if (!PASS_ID_RE.test(id) || !name || !Number.isInteger(price) || price < 0 || price > 100_000_000) {
      problems.push("bad_pass");
      continue;
    }
    if (seen.has(id)) {
      problems.push("duplicate_pass");
      continue;
    }
    seen.add(id);
    const pass: TicketPassServerConfig = { id, name, price };
    const kind = line(p.passKind, 40);
    if (kind) pass.passKind = kind;
    if (typeof p.capacity === "number" && Number.isInteger(p.capacity) && p.capacity >= 0) pass.capacity = p.capacity;
    if (typeof p.onlineCapacity === "number" && Number.isInteger(p.onlineCapacity) && p.onlineCapacity >= 0) pass.onlineCapacity = p.onlineCapacity;
    if (p.soldOut === true) pass.soldOut = true;
    passes.push(pass);
  }
  if (!passes.length) problems.push("no_passes");

  const mode: TicketMoneyModel = input.mode === "connect" ? "connect" : "direct";
  const config: TicketStoreServerConfig = { storeId: input.storeId, currency, passes, mode };
  if (mode === "connect") {
    if (!isStripeAccountId(input.account)) problems.push("bad_account");
    else config.account = input.account;
    const percent = input.feePercent === undefined || input.feePercent === null ? 0 : input.feePercent;
    const fixed = input.feeFixed === undefined || input.feeFixed === null ? 0 : input.feeFixed;
    if (typeof percent !== "number" || !(percent >= 0 && percent <= 100) || typeof fixed !== "number" || !Number.isInteger(fixed) || fixed < 0) {
      problems.push("bad_fee");
    } else {
      if (percent > 0) config.feePercent = percent;
      if (fixed > 0) config.feeFixed = fixed;
    }
  }
  const title = line(input.title, 120);
  if (title) config.title = title;
  const siteName = line(input.siteName, 120);
  if (siteName) config.siteName = siteName;
  // The dance role is always asked, from the fixed list (whatever older content stored).
  config.roles = [...TICKET_DANCE_ROLES];
  if (input.askHolderEmail === true) config.askHolderEmail = true;
  if (typeof input.maxTickets === "number" && Number.isInteger(input.maxTickets)) {
    config.maxTickets = Math.min(Math.max(input.maxTickets, 1), TICKET_MAX_PER_ORDER);
  }
  if (typeof input.returnPath === "string" && /^\/[A-Za-z0-9/_-]{0,200}$/.test(input.returnPath)) config.returnPath = input.returnPath;

  if (input.bookingFee && typeof input.bookingFee === "object") {
    const fee = input.bookingFee as Record<string, unknown>;
    const percent = fee.percent === undefined || fee.percent === null ? 0 : fee.percent;
    const fixed = fee.fixed === undefined || fee.fixed === null ? 0 : fee.fixed;
    if (typeof percent !== "number" || !(percent >= 0 && percent <= 50) || typeof fixed !== "number" || !Number.isInteger(fixed) || fixed < 0 || fixed > 100_000) {
      problems.push("bad_booking_fee");
    } else if (percent > 0 || fixed > 0) {
      config.bookingFee = { percent, fixed };
    }
  }

  const e = input.email && typeof input.email === "object" ? (input.email as Record<string, unknown>) : {};
  const email: TicketEmailServerConfig = {};
  const subject = line(e.subject, 200);
  if (subject) email.subject = subject;
  if (typeof e.body === "string" && e.body.trim()) email.body = e.body.slice(0, 10_000);
  const fromName = line(e.fromName, 80);
  if (fromName) email.fromName = fromName;
  const replyTo = typeof e.replyTo === "string" ? e.replyTo.trim().toLowerCase() : "";
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo) && replyTo.length <= 320) email.replyTo = replyTo;
  const fromEmail = typeof e.fromEmail === "string" ? e.fromEmail.trim().toLowerCase() : "";
  if (/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(fromEmail) && fromEmail.length <= 320) email.fromEmail = fromEmail;
  if (typeof e.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(e.accent)) email.accent = e.accent;
  if (typeof e.logoUrl === "string" && /^https:\/\/\S{1,2000}$/.test(e.logoUrl)) email.logoUrl = e.logoUrl;
  if (typeof e.logoBackground === "string" && /^#[0-9a-fA-F]{6}$/.test(e.logoBackground)) email.logoBackground = e.logoBackground;
  if (e.logoTransparent === true) email.logoTransparent = true;
  else if (typeof e.logoBackgroundEnd === "string" && /^#[0-9a-fA-F]{6}$/.test(e.logoBackgroundEnd)) email.logoBackgroundEnd = e.logoBackgroundEnd;
  else if (typeof e.logoBackgroundImage === "string" && /^https:\/\/[^\s"'()<>\\]{1,2000}$/.test(e.logoBackgroundImage)) {
    // Goes inside a CSS url() in a style attribute: no quotes, brackets or spaces.
    email.logoBackgroundImage = e.logoBackgroundImage;
    if (typeof e.logoOverlay === "number" && e.logoOverlay >= 0 && e.logoOverlay <= 100) email.logoOverlay = Math.round(e.logoOverlay);
    if (typeof e.logoImagePosition === "string" && /^\d{1,3}% \d{1,3}%$/.test(e.logoImagePosition)) email.logoImagePosition = e.logoImagePosition;
  }
  if (typeof e.imageUrl === "string" && /^https:\/\/\S{1,2000}$/.test(e.imageUrl)) email.imageUrl = e.imageUrl;
  if (typeof e.siteUrl === "string" && /^https:\/\/[^\s"'<>]{1,300}$/.test(e.siteUrl)) email.siteUrl = e.siteUrl;
  const when = line(e.when, 80);
  if (when) email.when = when;
  const where = line(e.where, 160);
  if (where) email.where = where;
  if (typeof e.font === "string" && /^[A-Za-z0-9 ]{1,40}$/.test(e.font.trim())) email.font = e.font.trim();
  if (typeof e.defaultLanguage === "string" && LANGUAGE_CODE_RE.test(e.defaultLanguage)) email.defaultLanguage = e.defaultLanguage;
  const languages = emailLanguagesOf(e.languages, email.defaultLanguage ?? "en");
  if (Object.keys(languages).length) email.languages = languages;
  if (Object.keys(email).length) config.email = email;

  const k = input.checkout && typeof input.checkout === "object" ? (input.checkout as Record<string, unknown>) : {};
  const look: TicketCheckoutLook = {};
  if (typeof k.button === "string" && HEX6_RE.test(k.button)) look.button = k.button.toLowerCase();
  const font = stripeCheckoutFont(k.font);
  if (font) look.font = font;
  if (Object.keys(look).length) config.checkout = look;

  const c = input.consents && typeof input.consents === "object" ? (input.consents as Record<string, unknown>) : {};
  const consents: TicketConsents = {};
  for (const kind of ["terms", "nonRefundable"] as const) {
    const box = c[kind] && typeof c[kind] === "object" ? (c[kind] as Record<string, unknown>) : null;
    if (!box) continue;
    const url = consentLink(box.url);
    consents[kind] = url ? { url } : {};
  }
  if (Object.keys(consents).length) config.consents = consents;

  return problems.length ? { ok: false, problems: [...new Set(problems)] } : { ok: true, config };
}
