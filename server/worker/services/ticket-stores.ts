/**
 * @file ticket-stores.ts
 * @description The export's Ticket store configs (Ticket store plugin): every visible
 * `ticket_store` section of the site → the public config server.js bakes as TICKET_STORES
 * (buildTicketStoreServerConfig in server/shared/ticket-store.ts: passes in cents, capacity,
 * roles, the email template), with the site's payment settings from Admin → Ticket store
 * (Stripe money model, connected account, platform fee). A section that cannot sell (no valid
 * pass, a bad currency, Connect without an account) is left out and logged: server.js then
 * answers 404 for it and the section shows "not open yet", never a half-right checkout.
 * Never reads or bakes a secret.
 */
import { buildTicketStoreServerConfig, type TicketStoreServerConfig } from "../../shared/ticket-store.js";
import { getLogger } from "../../shared/logger.js";

type Rec = Record<string, unknown>;

/** The published theme's defaults (src/index.css `--primary`; use-style-settings.ts `fontBody`). */
const SITE_DEFAULT_PRIMARY = "#1b5cf3";
const SITE_DEFAULT_BODY_FONT = "Inter";

/**
 * A stored site colour as #rrggbb, or undefined: `#rrggbb`, `#rgb`, or the editor's bare HSL
 * triplet ("222 90% 53%", optionally wrapped in hsl()). The email needs hex (mail apps).
 */
export function hexColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return "#" + v.slice(1, 2).repeat(2) + v.slice(2, 3).repeat(2) + v.slice(3, 4).repeat(2);
  const inner = v.replace(/^hsla?\(/, "").replace(/\)$/, "");
  const parts = inner.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || !/^-?[\d.]+(deg)?$/.test(parts[0] ?? "") || !/^[\d.]+%$/.test(parts[1] ?? "") || !/^[\d.]+%$/.test(parts[2] ?? "")) return undefined;
  const h = ((parseFloat(parts[0] ?? "") % 360) + 360) % 360;
  const sat = Math.min(parseFloat(parts[1] ?? ""), 100) / 100;
  const lig = Math.min(parseFloat(parts[2] ?? ""), 100) / 100;
  if (![h, sat, lig].every(Number.isFinite)) return undefined;
  const a = sat * Math.min(lig, 1 - lig);
  const channel = (n: number): string => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1))).toString(16).padStart(2, "0");
  };
  return "#" + channel(0) + channel(8) + channel(4);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Day { y: string; m: string; d: string }

function parseDay(value: unknown): Day | null {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim()) : null;
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? { y: match[1] ?? "", m: month, d: String(Number(match[3])) } : null;
}

const MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

/**
 * The site's event dates (hero Start/End date, YYYY-MM-DD…) as printed: "27 – 29 Nov 2026",
 * in Spanish "27 – 29 nov 2026"; any other language prints the English months.
 */
export function eventDatesLine(start: unknown, end: unknown, language?: string): string {
  const spanish = (language ?? "").split("-")[0] === "es";
  const local = (x: Day | null): Day | null => (x && spanish ? { ...x, m: MONTHS_ES[MONTHS.indexOf(x.m)] ?? x.m } : x);
  const a = local(parseDay(start));
  const b = local(parseDay(end));
  if (!a) return "";
  const full = (x: Day): string => [x.d, x.m, x.y].join(" ");
  if (!b || (b.y === a.y && b.m === a.m && b.d === a.d)) return full(a);
  if (a.y === b.y && a.m === b.m) return a.d + " – " + full(b);
  if (a.y === b.y) return a.d + " " + a.m + " – " + full(b);
  return full(a) + " – " + full(b);
}

/** Section content passes (`pass_kind`, `online_capacity`, `sold_out`) → the shared builder's shape. */
function passesOf(raw: unknown): unknown[] {
  return (Array.isArray(raw) ? raw : []).map((p) => {
    const pass = p && typeof p === "object" ? (p as Rec) : {};
    return {
      id: pass.id,
      name: pass.name,
      price: pass.price,
      passKind: pass.pass_kind,
      capacity: pass.capacity ?? undefined,
      onlineCapacity: pass.online_capacity ?? undefined,
      soldOut: pass.sold_out === true,
    };
  });
}

/** The page's default language code ("en" when unset). */
function defaultLanguageOf(pageData: Rec): string {
  return typeof pageData.default_language === "string" && pageData.default_language ? pageData.default_language : "en";
}

/**
 * Each other language's own ticket email texts, from the section's translation (what the
 * organizer wrote with the editor in that language) and the page's: subject, body, event name,
 * dates (in that language's months unless the section prints its own) and place (the section's
 * translated place, else the page's translated location unless the section prints its own).
 */
export function emailLanguageTexts(section: Rec, c: Rec, pageData: Rec): Record<string, Rec> {
  const defaultLanguage = defaultLanguageOf(pageData);
  const translations = pageData.translations && typeof pageData.translations === "object" ? (pageData.translations as Record<string, Rec>) : {};
  const enabled = Array.isArray(pageData.enabled_languages) ? pageData.enabled_languages.filter((l): l is string => typeof l === "string") : [];
  const id = typeof section.id === "string" ? section.id : "";
  const baseWhen = ownText(c.ticket_email_dates) || eventDatesLine(pageData.start_date, pageData.end_date, defaultLanguage);
  const out: Record<string, Rec> = {};
  for (const language of new Set([...enabled, ...Object.keys(translations)])) {
    if (language === defaultLanguage) continue;
    const page = translations[language] && typeof translations[language] === "object" ? translations[language] : {};
    const sections = page.sections && typeof page.sections === "object" ? (page.sections as Record<string, Rec>) : {};
    const own = sections[id]?.content && typeof sections[id].content === "object" ? (sections[id].content as Rec) : {};
    const texts: Rec = {};
    if (ownText(own.ticket_email_subject)) texts.subject = own.ticket_email_subject;
    if (ownText(own.ticket_email_body)) texts.body = own.ticket_email_body;
    if (ownText(own.ticket_event_name)) texts.event = own.ticket_event_name;
    const when = ownText(own.ticket_email_dates)
      || (ownText(c.ticket_email_dates) ? "" : eventDatesLine(pageData.start_date, pageData.end_date, language));
    if (when && when !== baseWhen) texts.when = when;
    const where = ownText(own.ticket_email_location) || (ownText(c.ticket_email_location) ? "" : ownText(page.location_text));
    if (where) texts.where = where;
    if (Object.keys(texts).length) out[language] = texts;
  }
  return out;
}

/** A section's own text override, or "" (then the page's value applies). */
function ownText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The band behind the email's logo, from the section's "Logo background": a card background (the
 * `card_*` keys' shape under `ticket_email_logo_*`) without video: theme default (the site's
 * background), transparent, solid, gradient (unset ends = the site's main / background color) or
 * image (overlay %, focal point). A section with only `ticket_email_logo_bg` set (#865, before the
 * type existed) is solid.
 */
export function logoBandOf(c: Rec, pageData: Rec): {
  logoBackground?: string;
  logoTransparent?: boolean;
  logoBackgroundEnd?: string;
  logoBackgroundImage?: string;
  logoOverlay?: number;
  logoImagePosition?: string;
} {
  const siteBg = hexColor(pageData.color_background);
  const color = hexColor(c.ticket_email_logo_background_color) ?? hexColor(c.ticket_email_logo_bg);
  const type = typeof c.ticket_email_logo_background_type === "string"
    ? c.ticket_email_logo_background_type
    : hexColor(c.ticket_email_logo_bg) ? "solid" : "default";
  switch (type) {
    case "transparent":
      return { logoTransparent: true };
    case "solid":
      return { logoBackground: color ?? siteBg };
    case "gradient":
      return {
        logoBackground: hexColor(c.ticket_email_logo_gradient_start) ?? hexColor(pageData.color_primary) ?? siteBg,
        logoBackgroundEnd: hexColor(c.ticket_email_logo_gradient_end) ?? siteBg ?? "#ffffff",
      };
    case "image": {
      const image = ownText(c.ticket_email_logo_background_image);
      if (!image) return { logoBackground: siteBg };
      const f = c.ticket_email_logo_background_image_focal as { x?: unknown; y?: unknown } | undefined;
      const pct = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), 1) * 100) : 50);
      return {
        logoBackground: siteBg,
        logoBackgroundImage: image,
        logoOverlay: typeof c.ticket_email_logo_overlay_opacity === "number" ? c.ticket_email_logo_overlay_opacity : 50,
        logoImagePosition: `${String(pct(f?.x))}% ${String(pct(f?.y))}%`,
      };
    }
    default:
      return { logoBackground: siteBg };
  }
}

/**
 * One Ticket store section's server.js config (or why it can't sell). `siteUrl`: the site's own
 * address, linked in the ticket email's footer. Also the editor's email preview.
 */
export function ticketStoreConfigOf(section: Rec, pageData: Rec, siteUrl?: string): ReturnType<typeof buildTicketStoreServerConfig> {
  const c = section.content && typeof section.content === "object" ? (section.content as Rec) : {};
  return buildTicketStoreServerConfig({
    storeId: typeof section.id === "string" ? section.id : "",
    title: c.ticket_event_name,
    siteName: pageData.title,
    currency: typeof c.ticket_currency === "string" && c.ticket_currency ? c.ticket_currency : "eur",
    passes: passesOf(c.ticket_passes),
    roles: c.ticket_roles,
    askHolderEmail: c.ticket_ask_holder_email,
    maxTickets: c.ticket_max_tickets,
    mode: pageData.ticket_stripe_mode,
    account: pageData.ticket_stripe_account,
    feePercent: pageData.ticket_fee_percent,
    feeFixed: pageData.ticket_fee_fixed,
    // "Pass fees on to buyers" (section setting): a booking fee per paid ticket.
    bookingFee: c.ticket_pass_fees === true
      ? { percent: c.ticket_booking_fee_percent ?? 0, fixed: c.ticket_booking_fee_fixed ?? 0 }
      : undefined,
    email: {
      subject: c.ticket_email_subject,
      body: c.ticket_email_body,
      fromName: c.ticket_email_from_name,
      fromEmail: c.ticket_email_from_email,
      replyTo: c.ticket_email_reply_to,
      // The section's own email colour (pass bands, buttons), else the site's main colour.
      accent: hexColor(c.ticket_email_color) ?? hexColor(pageData.color_primary),
      // The section's own email logo, else the site's logo.
      logoUrl: ownText(c.ticket_email_logo) || (typeof pageData.logo === "string" ? pageData.logo : undefined),
      ...logoBandOf(c, pageData),
      // A banner under the logo only when the section switches it on: its own image, else the share image.
      imageUrl: c.ticket_email_banner === true
        ? ownText(c.ticket_email_banner_image) || (typeof pageData.seo_image === "string" ? pageData.seo_image : undefined)
        : undefined,
      // The section's own dates/place (one page may sell several events), else the hero's.
      when: ownText(c.ticket_email_dates) || eventDatesLine(pageData.start_date, pageData.end_date, defaultLanguageOf(pageData)),
      where: ownText(c.ticket_email_location) || pageData.location_text,
      siteUrl,
      font: pageData.font_heading,
      defaultLanguage: defaultLanguageOf(pageData),
      languages: emailLanguageTexts(section, c, pageData),
    },
    // Stripe's payment page, when it is the fallback for the payment form: the Pay button in the
    // ticket colour (else the site's main colour, else the theme's default one) and the site's
    // text font (unset or blank = the theme's Inter), as the published site resolves them.
    // Boxes the buyer ticks before paying (section switches), each linking to its page when set.
    consents: {
      terms: c.ticket_terms === true ? { url: c.ticket_terms_url } : undefined,
      nonRefundable: c.ticket_non_refundable === true ? { url: c.ticket_non_refundable_url } : undefined,
    },
    checkout: {
      button: hexColor(c.ticket_email_color) ?? hexColor(pageData.color_primary) ?? SITE_DEFAULT_PRIMARY,
      font: ownText(pageData.font_body) || SITE_DEFAULT_BODY_FONT,
    },
  });
}

/** `siteUrl`: the site's own address (canonical host), linked in the ticket email's footer. */
export function collectTicketStores(pageData: Rec, siteUrl?: string): Record<string, TicketStoreServerConfig> {
  const sections = Array.isArray(pageData.sections) ? (pageData.sections as Rec[]) : [];
  const out: Record<string, TicketStoreServerConfig> = {};
  for (const section of sections) {
    if (section.type !== "ticket_store" || section.show === false || typeof section.id !== "string") continue;
    const built = ticketStoreConfigOf(section, pageData, siteUrl);
    if (built.ok) out[section.id] = built.config;
    else getLogger().warn({ sectionId: section.id, problems: built.problems }, "ticket store section not baked: it cannot sell");
  }
  return out;
}
