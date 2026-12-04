/**
 * @file ticket-store-demo.ts
 * @description Dev harness `?tickets=1` (/dev/editor): a Ticket store section with three passes
 * (one with seats, one sold out), both consent boxes (terms, non-refundable) and the Ticket store plugin on, with a made-up publishable key
 * and Turso database address so Admin → Ticket store shows a configured site. The editor
 * preview never opens a payment ("Payments open on the published site"). Dev-only.
 */
import type { Section } from "@/types";

export function ticketStoreDemoEnabled(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tickets") != null;
}

/** The page fields of a site with the Ticket store set up (public values only). */
export const TICKET_STORE_DEMO_PAGE = {
  app_tickets: true,
  ticket_db_url: "libsql://sdc-tickets-demo-socialdance.aws-eu-west-1.turso.io",
  ticket_stripe_mode: "direct",
  ticket_stripe_publishable_key: "pk_test_51DemoPublishableKey0000",
} as const;

export function buildTicketStoreSection(): Section | null {
  if (!ticketStoreDemoEnabled()) return null;
  return {
    id: "section-ticket-store-demo",
    type: "ticket_store",
    label: "Get your tickets",
    description: "Three days of workshops, socials and shows. Choose your pass and tell us who's coming.",
    show: true,
    sort_order: 2,
    layout: "full-width",
    content: {
      ticket_event_name: "Bachata Fest 2027",
      ticket_currency: "eur",
      ticket_passes: [
        { id: "pass-full01", name: "Full pass", description: "All workshops, parties and shows", price: 15000, pass_kind: "Full", capacity: 200 },
        { id: "pass-party1", name: "Party pass", description: "Friday and Saturday nights", price: 4500, pass_kind: "Party" },
        { id: "pass-vip001", name: "VIP pass", description: "Full pass + private class", price: 29000, sold_out: true },
      ],
      ticket_roles: ["Leader", "Follower", "Both"],
      ticket_ask_holder_email: true,
      ticket_max_tickets: 6,
      ticket_terms: true,
      ticket_terms_url: "/legal/terms",
      ticket_non_refundable: true,
      ticket_non_refundable_url: "/legal/refunds",
      ticket_email_subject: "Your tickets for {{event}}",
    },
  } as unknown as Section;
}
