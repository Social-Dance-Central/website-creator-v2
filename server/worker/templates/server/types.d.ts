/**
 * Types of the exported site's server.js template modules (this directory). Type-check
 * only: the modules use them through `@import` / JSDoc, which never ships (see the
 * assembly contract in core.mjs).
 *
 * The baked values (`/*SCAFFOLD:...*\/`) are typed as what server.js may receive: the
 * defaults are `""`, `[]` and `{}`, so every field of a baked object is optional here.
 * __tests__/server-template.test.ts checks that the generator's own types
 * (AppBackendServerConfig, ProfilePageConfig, ReminderPlan in scaffold.ts and
 * reminder-plan.ts) still fit these.
 */
import type { createECDH } from "node:crypto";
import type { WebPush } from "web-push";

/** The process environment (`process.env`), injected so tests can pass their own. */
export type Env = Record<string, string | undefined>;

// ── forms ──────────────────────────────────────────────────────────────────────

/** One field of a form section, as authored in the editor. */
export interface FormField {
  id: string;
  label?: unknown;
  required?: boolean;
}

/** A form section's content, baked per section id (FORM_CONFIGS). */
export interface FormConfig {
  notificationEmail?: unknown;
  emailSubject?: unknown;
  formTitle?: string;
  pageTitle?: string;
  fields?: FormField[];
}

// ── scheduled blog posts (SCHEDULED_BLOG) ─────────────────────────────────────

/** One scheduled blog post (scaffold.ts `scheduledBlogServerEntries`). */
export interface ScheduledBlogEntry {
  slug: string;
  /** `published_at` in ms: served from then on. */
  at: number;
  /** The post as the site bundle would carry it. */
  post: Record<string, unknown>;
  /** Its sitemap.xml `<url>`, "" for none. */
  sitemap: string;
  /** Its llms.txt line, "" for none. */
  llms: string;
}

// ── app backend (APP_BACKEND) ──────────────────────────────────────────────────

/** The festival app backend's PUBLIC settings; `{}` without a valid backend. */
export interface AppBackendConfig {
  url?: string;
  anonKey?: string;
  pushPublicKey?: string;
  notifications?: boolean;
  /** Teams & scores reads the scoreboard from this festival project (live-scores.mjs). */
  liveScores?: boolean;
  expectedSchemaVersion?: number;
  tables?: readonly string[];
}

export interface HealthDeps {
  fetch: typeof fetch;
  createECDH: typeof createECDH;
}

export type HealthStatus = "ok" | "fail" | "skip";

export interface HealthItem {
  id: string;
  status: HealthStatus;
  code: string;
  message: string;
  detail?: string;
}

export interface HealthResult {
  configured: boolean;
  notifications: boolean;
  expectedSchemaVersion: number | null;
  checkedAt: string;
  items: HealthItem[];
}

/** One time-boxed call to the festival project (status 0 = unreachable). `json` is the parsed, untrusted body. */
export interface HealthCallResult {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untrusted JSON, narrowed at each use
  json: any;
  error?: "timeout" | "network";
}

// ── push + reminders ───────────────────────────────────────────────────────────

/** The part of web-push the dispatcher uses (declared in web-push.d.ts). */
export type { WebPush };

export interface PushLimits {
  sendTimeoutMs: number;
  sendDeadlineMs: number;
  passDeadlineMs: number;
}

/** What the push code needs from its surroundings (tests inject their own). */
export interface PushDeps {
  fetch: typeof fetch;
  webpush?: WebPush | null;
  reminders?: ReminderPlan;
  now?: () => number;
  log?: (line: string) => void;
  limits?: Partial<PushLimits>;
}

/** One time-boxed call to the festival project: `{ status, json, headers }` (status 0 = unreachable). */
export interface PushCallResult {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- untrusted JSON, narrowed at each use
  json: any;
  headers: Headers | null;
  error?: "timeout" | "network";
}

/** A push_subscriptions row. */
export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failed_count?: number | null;
  user_id?: string;
  /** The push public key the subscription was made with (schema 9); null/absent = unknown (stored before). */
  push_public_key?: string | null;
}

/** One row claim_session_reminders returned: a reminder this server now owns (send at most once). */
export interface ClaimedReminder {
  user_id: string;
  session_id: string;
}

/** One message to one subscription. */
export interface PushJob {
  sub: PushSubscriptionRow;
  payload: string;
  ttl: number;
}

export interface SendSummary {
  total: number;
  sent: number;
  failed: number;
  removed: number;
  /** Subscriptions a push service refused (401/403) that were not pruned as stale (another or a replaced push key); never counted toward pruning. */
  authRejected?: number;
  /** Our VAPID credentials were refused: the fan-out stopped (or every telling subscription was refused). With `sent === 0`, nothing was delivered. */
  stopped?: boolean;
}

/** An announcement row, or the reminder dressed as one. */
export interface Announcement {
  id: string;
  title: string;
  body?: string | null;
  url?: string | null;
  /** Schema 10: "info" | "schedule" | "urgent", schema 25 also "team"; absent on a schema-9 project. */
  kind?: string | null;
  /** Schema 25, a house announcement: the house's name and colour. */
  team?: string | null;
  team_color?: string | null;
  /** Schema 25: the names the house goes by (lower-cased), and "only this house". */
  team_keys?: string[] | null;
  team_only?: boolean | null;
}

export interface AnnouncementResult extends SendSummary {
  id: string;
  title: string;
}

export interface ReminderTotals {
  sessions: number;
  claimed: number;
  sent: number;
  failed: number;
  removed: number;
}

/** A dispatch pass: due announcements, with the reminder pass folded in when there is a plan. */
export interface DispatchResult {
  ok: boolean;
  error?: string;
  results: AnnouncementResult[];
  errors?: string[];
  reminders?: ReminderTotals;
}

export interface ReminderResult extends ReminderTotals {
  ok: boolean;
  error?: string;
  errors?: string[];
}

export interface PruneResult {
  ok: boolean;
  error?: string;
  removed?: number;
  remaining?: number | null;
}

/** One session to remind about (bookmark key, start instant, notification text). */
export interface ReminderSession {
  key: string;
  at: number;
  title: string;
  body: string;
  url: string;
}

/** The bookmark-reminder plan (APP_REMINDERS); `{}` when reminders are off. */
export interface ReminderPlan {
  leadMinutes?: number;
  sessions?: ReminderSession[];
}

// ── wristband profile ──────────────────────────────────────────────────────────

/** The profile page's look (PROFILE_PAGE); `{}` unless the QR code wristbands plugin is on. */
export interface ProfileTeam {
  name?: string;
  fullName?: string;
  color?: string;
  emblem?: string;
  background?: string;
}

export interface ProfilePage {
  siteName?: string;
  /** The site's logo (an https URL; anything else is ignored). */
  logo?: string;
  lang?: string;
  accent?: string;
  /** The site's heading font (a Google Fonts family). */
  fontHeading?: string;
  /** The festival's teams (the Schedule section's Teams), to dress a profile in its team. */
  teams?: ProfileTeam[];
  /**
   * The festival's artists with a photo (the Schedule section's Artists): a profile matched by
   * name (`keys` = name + aliases) shows the artist photo (the same picture as the schedule card
   * and the poster), and — when both are set — a tappable `linkImage` card opening `linkUrl`.
   */
  artists?: { keys?: string[]; photo?: string; linkImage?: string; linkUrl?: string }[];
}

export interface PublicProfile {
  name: string;
  photoUrl: string;
  bio: string;
  instagram: string;
  website: string;
  /** Schema 26: the artist's clickable link-box image (an https URL; "" when unset). Opens `website`. */
  linkImage: string;
  /** Schema 15/16: the person's team, by name ("" when unknown). */
  team: string;
}

export type ProfileLookup =
  | { status: "ok"; profile: PublicProfile }
  | { status: "none" }
  | { status: "error"; http?: number };

export type ProfileState = "ok" | "none" | "error";

/** What makeWindowLimiter (core.mjs) takes: the window, the budget per window, the table size. */
export interface WindowLimiterOptions {
  windowMs: number;
  max: number;
  maxKeys: number;
}

/** A per-IP fixed-window counter. */
export interface RateWindow {
  count: number;
  resetAt: number;
}

// ── Ticket store (TICKET_STORES) ───────────────────────────────────────────────

/** One pass a store sells (price in the currency's smallest unit). */
export interface TicketPass {
  id: string;
  name: string;
  price: number;
  /** The pass kind the door sees (tickets.pass_kind), e.g. "Full". */
  passKind?: string;
  /** Seats to sell; absent = unlimited. */
  capacity?: number;
  /** Seats the WEB may sell (passes paid in cash don't count); absent = only `capacity`. */
  onlineCapacity?: number;
  /** Closed by the organizer: refused on the web even with seats left (cash passes still can). */
  soldOut?: boolean;
}

/** The ticket email of a store: a subject and a body with {{placeholders}}. */
export interface TicketEmailTemplate {
  subject?: string;
  body?: string;
  fromName?: string;
  /** The sender address (its domain verified in Resend); unset = RESEND_FROM_EMAIL or the default. */
  fromEmail?: string;
  replyTo?: string;
  /** #rrggbb: the site's main colour (pass bands, headings). */
  accent?: string;
  logoUrl?: string;
  /** #rrggbb behind the logo (the site's own background): the solid colour, gradient start, or image fallback. */
  logoBackground?: string;
  /** No band of its own: the email's card shows through. */
  logoTransparent?: boolean;
  /** #rrggbb: the gradient's end (135°, from logoBackground). */
  logoBackgroundEnd?: string;
  /** An image covering the band (https, no quotes/brackets), darkened by logoOverlay (0–100). */
  logoBackgroundImage?: string;
  logoOverlay?: number;
  /** CSS background-position of the image ("50% 30%"). */
  logoImagePosition?: string;
  /** The email's banner (the site's share image). */
  imageUrl?: string;
  /** The event's dates and place as printed. */
  when?: string;
  where?: string;
  siteUrl?: string;
  /** A Google Fonts family for the headings. */
  font?: string;
  /** The page's default language: the language of the texts above. */
  defaultLanguage?: string;
  /** The other languages' own texts, by language code; missing fields = the default's. */
  languages?: Record<string, { subject?: string; body?: string; event?: string; when?: string; where?: string }>;
}

/** A Ticket store section as server.js holds it (scaffold.ts `TicketStoreServerConfig`). */
export interface TicketStoreConfig {
  storeId: string;
  title?: string;
  siteName?: string;
  currency: string;
  passes: TicketPass[];
  /** The dance roles a holder picks from; empty = no role asked. */
  roles?: string[];
  askHolderEmail?: boolean;
  maxTickets?: number;
  /** direct = the festival's own Stripe keys; connect = the platform's, with `account`. */
  mode: "direct" | "connect";
  account?: string;
  feePercent?: number;
  /** Platform fee per ticket, in cents (Connect). */
  feeFixed?: number;
  /** "Pass fees on to buyers": per paid ticket, a percent of its price plus a fixed amount (cents). */
  bookingFee?: { percent?: number; fixed?: number };
  /** The page the store is on, where an off-page payment method returns. */
  returnPath?: string;
  email?: TicketEmailTemplate;
  /** The fallback Stripe payment page's branding (the checkout opens Stripe's payment form first). */
  checkout?: TicketCheckoutLook;
  /** Boxes the buyer must tick before paying; each with its page's link when set. */
  consents?: TicketConsents;
}

/** server/shared/ticket-store.ts `TicketConsents`: "terms" = accept the terms; "nonRefundable" = tickets are non-refundable, only transferable. */
export interface TicketConsents {
  terms?: { url?: string };
  nonRefundable?: { url?: string };
}

/** server/shared/ticket-store.ts `TicketCheckoutLook`: what paints Stripe's payment page when it is the fallback. */
export interface TicketCheckoutLook {
  /** #rrggbb of Stripe's Pay button (the ticket colour, else the site's main colour). */
  button?: string;
  /** One of Stripe's checkout fonts (`branding_settings.font_family`), e.g. "inter". */
  font?: string;
}

/** What the ticket store functions get (tests pass their own). */
/** A promo code: a fixed amount off each ticket of its passes (null = every pass). */
export interface TicketPromo {
  code: string;
  /** Off each ticket, in the currency's smallest unit. */
  amount: number;
  passIds: string[] | null;
  maxUses: number | null;
  /** Epoch ms; null = no end. */
  expiresAt: number | null;
  active: boolean;
  /** Paid orders + checkouts holding seats that used it. */
  uses: number;
}

export interface TicketDeps {
  fetch: (url: string, init?: RequestInit) => Promise<globalThis.Response>;
  env: Env;
  now: () => number;
  uuid: () => string;
  random: (size: number) => Buffer;
  log: (line: string) => void;
  /** Loads the QR encoder: text → modules (true = dark). */
  qr: () => Promise<(text: string) => boolean[][]>;
}

export interface TicketCallResult {
  status: number;
  json: unknown;
  error?: "timeout" | "network";
}

/** One Hrana statement (Turso's HTTP API). */
export interface TursoStmt {
  sql: string;
  args?: ({ type: "null" } | { type: "integer"; value: string } | { type: "float"; value: number } | { type: "text"; value: string })[];
}

/** tursoExecute(): one { rows, affected } per statement, or an error (nothing committed). */
export interface TursoResult {
  ok: boolean;
  results: { rows: Record<string, unknown>[]; affected: number }[];
  error?: string;
}

/** One ticket of an order (ticketOrderSummary). */
export interface TicketSummaryTicket {
  number: string;
  holder_name: string | null;
  holder_email: string | null;
  pass_id: string | null;
  pass_name: string | null;
  pass_kind: string | null;
  dance_role: string | null;
  status: "valid" | "void";
}

/** An order with its tickets (ticketOrderSummary). */
export interface TicketOrderSummary {
  order_id: string;
  store_id: string;
  status: "pending" | "paid" | "expired" | "refunded";
  buyer_name: string;
  buyer_email: string;
  amount_total: number;
  amount_paid: number | null;
  currency: string;
  session_id: string | null;
  email_sent: boolean;
  /** The language the buyer ordered in ("" = unknown: an older order). */
  language?: string;
  /** A free pass given from the editor (its email says so). */
  free_pass?: boolean;
  /** A pass paid in cash, given from the editor (its email says "paid in cash"). */
  cash_pass?: boolean;
  tickets: TicketSummaryTicket[];
}

/** One rendered ticket email. */
export interface TicketEmail {
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; content: string; content_type: string; content_id: string }[];
}
