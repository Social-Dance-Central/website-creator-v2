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

/** The site's event dates (hero Start/End date, YYYY-MM-DD…) as printed: "27 – 29 Nov 2026". */
export function eventDatesLine(start: unknown, end: unknown): string {
  const a = parseDay(start);
  const b = parseDay(end);
  if (!a) return "";
  const full = (x: Day): string => [x.d, x.m, x.y].join(" ");
  if (!b || (b.y === a.y && b.m === a.m && b.d === a.d)) return full(a);
  if (a.y === b.y && a.m === b.m) return a.d + " – " + full(b);
  if (a.y === b.y) return a.d + " " + a.m + " – " + full(b);
  return full(a) + " – " + full(b);
}

/** Section content passes (`pass_kind`, `sold_out`) → the shared builder's shape. */
function passesOf(raw: unknown): unknown[] {
  return (Array.isArray(raw) ? raw : []).map((p) => {
    const pass = p && typeof p === "object" ? (p as Rec) : {};
    return {
      id: pass.id,
      name: pass.name,
      price: pass.price,
      passKind: pass.pass_kind,
      capacity: pass.capacity ?? undefined,
      soldOut: pass.sold_out === true,
    };
  });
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
      when: ownText(c.ticket_email_dates) || eventDatesLine(pageData.start_date, pageData.end_date),
      where: ownText(c.ticket_email_location) || pageData.location_text,
      siteUrl,
      font: pageData.font_heading,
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
