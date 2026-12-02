/**
 * @file ticket-email-preview.ts
 * @description The ticket email exactly as a published site sends it, for the editor's
 * "Preview email" (owner 2026-12-02): runs the email code of the assembled server.js
 * (`renderTicketEmail` in ./server/tickets.mjs, the same text every site ships) on made-up
 * tickets for the section's passes, and inlines the `cid:` images (QR codes, the Social
 * Dance Central logo) as data: URLs so a browser can show the HTML on its own.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { encode } from "uqr";
import type { TicketStoreServerConfig } from "../../shared/ticket-store.js";
import { EXPRESS_SERVER_TEMPLATE } from "./scaffold.js";

interface PreviewTicket {
  number: string;
  holder_name: string | null;
  holder_email: string | null;
  pass_id: string | null;
  pass_name: string | null;
  pass_kind: string | null;
  dance_role: string | null;
  status: "valid" | "void";
}

interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; content: string; content_type: string; content_id: string }[];
}

type RenderTicketEmail = (
  store: TicketStoreServerConfig,
  summary: Record<string, unknown>,
  recipientName: string,
  tickets: PreviewTicket[],
  qr: (text: string) => boolean[][],
  forBuyer?: boolean,
) => RenderedEmail;

let render: RenderTicketEmail | null = null;

/** server.js's renderTicketEmail, cut from the assembled template once (as its tests do). */
function renderer(): RenderTicketEmail {
  if (render) return render;
  const template = EXPRESS_SERVER_TEMPLATE;
  const start = template.indexOf("// ---TICKETS_START---");
  const end = template.indexOf("// ---TICKETS_END---");
  const escapeStart = template.indexOf("function escapeHtml(value) {");
  const readStart = template.indexOf("// ---READ_CAPPED_START---");
  const readEnd = template.indexOf("// ---READ_CAPPED_END---");
  if (start < 0 || end < start || escapeStart < 0 || readStart < 0 || readEnd < readStart) {
    throw new Error("server.js template: ticket email code not found");
  }
  const escapeSource = template.slice(escapeStart, template.indexOf("\n}\n", escapeStart) + 3);
  const source = `${escapeSource}\n${template.slice(readStart, readEnd)}\n${template.slice(start, end)}\nreturn renderTicketEmail;`;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- our own server.js template text (a constant), never input
  const load = new Function("createHmac", "timingSafeEqual", "deflateSync", "crc32", source) as (
    hmac: typeof createHmac, equal: typeof timingSafeEqual, deflate: typeof deflateSync, crc: typeof crc32,
  ) => RenderTicketEmail;
  render = load(createHmac, timingSafeEqual, deflateSync, crc32);
  return render;
}

const SAMPLE_PEOPLE = [
  { name: "Alex Dancer", role: "Leader" },
  { name: "Sam Dancer", role: "Follower" },
  { name: "Robin Dancer", role: "RoleRotation" },
] as const;

/**
 * The buyer's email for a made-up order: up to three tickets, one per pass in order (the
 * first pass repeated when there is only one), fictional names, sample ticket numbers.
 */
export function renderTicketEmailPreview(store: TicketStoreServerConfig): { subject: string; html: string } {
  const passes = store.passes.length ? store.passes : [];
  const count = Math.min(3, Math.max(2, passes.length));
  const tickets: PreviewTicket[] = Array.from({ length: count }, (_, i) => {
    const pass = passes[i % passes.length];
    const person = SAMPLE_PEOPLE[i] ?? SAMPLE_PEOPLE[0];
    return {
      number: `PREVW${String(i + 1).padStart(5, "0")}`,
      holder_name: person.name,
      holder_email: null,
      pass_id: pass?.id ?? null,
      pass_name: pass?.name ?? null,
      pass_kind: pass?.passKind ?? null,
      dance_role: person.role,
      status: "valid",
    };
  });
  // The order total the buyer reads: ticket prices plus the booking fee (server.js ticketBookingFee).
  const fee = store.bookingFee;
  const total = tickets.reduce((sum, t) => {
    const price = passes.find((p) => p.id === t.pass_id)?.price ?? 0;
    const booking = fee && price > 0 ? Math.round(price * Math.min(fee.percent, 50) / 100) + Math.floor(fee.fixed) : 0;
    return sum + price + booking;
  }, 0);
  const summary = {
    order_id: "preview",
    store_id: store.storeId,
    status: "paid",
    buyer_name: SAMPLE_PEOPLE[0].name,
    buyer_email: "buyer@example.com",
    amount_total: total,
    amount_paid: total,
    currency: store.currency,
    session_id: null,
    email_sent: false,
    tickets,
  };
  const qr = (text: string) => encode(text, { ecc: "M", border: 0 }).data;
  const email = renderer()(store, summary, SAMPLE_PEOPLE[0].name, tickets, qr, true);
  let html = email.html;
  for (const a of email.attachments) {
    html = html.split(`cid:${a.content_id}`).join(`data:${a.content_type};base64,${a.content}`);
  }
  return { subject: email.subject, html };
}
