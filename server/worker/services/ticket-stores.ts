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

function hexColor(value: unknown): string | undefined {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : undefined;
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

export function collectTicketStores(pageData: Rec): Record<string, TicketStoreServerConfig> {
  const sections = Array.isArray(pageData.sections) ? (pageData.sections as Rec[]) : [];
  const out: Record<string, TicketStoreServerConfig> = {};
  for (const section of sections) {
    if (section.type !== "ticket_store" || section.show === false || typeof section.id !== "string") continue;
    const c = section.content && typeof section.content === "object" ? (section.content as Rec) : {};
    const built = buildTicketStoreServerConfig({
      storeId: section.id,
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
        accent: hexColor(pageData.color_primary),
        logoUrl: typeof pageData.logo === "string" ? pageData.logo : undefined,
      },
    });
    if (built.ok) out[section.id] = built.config;
    else getLogger().warn({ sectionId: section.id, problems: built.problems }, "ticket store section not baked: it cannot sell");
  }
  return out;
}
