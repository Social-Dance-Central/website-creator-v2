/**
 * @file ticket-guides.ts
 * @description What WE (Social Dance Central admins) do to open ticket sales on a site, for the
 * selected money model (Stripe Connect or the organizer's own Stripe), shown in Admin → Ticket
 * store in the editor's language (owner 2026-12-02). The organizer's own downloadable guide is
 * ./ticket-customer-guide.ts (loaded on demand).
 */

import { i18nextEditor } from "@/i18n/i18n";

const t = (key: string, options?: Record<string, unknown>) => i18nextEditor.t(key, options);

export type TicketMoneyMode = "direct" | "connect";

export interface PlatformStep {
  title: string;
  body: string;
  /** A value to copy (e.g. the webhook address). */
  copy?: string;
}

export const TICKET_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "charge.refunded",
] as const;

/** The site's webhook address, or a placeholder when the site has no address yet. */
export function ticketWebhookUrl(origin: string): string {
  return `${origin || "https://<site address>"}/api/v1/tickets/stripe-webhook`;
}

/** Our steps to open ticket sales on a site, for the selected money model. */
export function platformSetupSteps(mode: TicketMoneyMode, origin: string): PlatformStep[] {
  const webhook = ticketWebhookUrl(origin);
  const events = TICKET_WEBHOOK_EVENTS.join(", ");
  const common: PlatformStep[] = [
    {
      title: t("Database"),
      body: t("Create the database above and paste the token into the site's Railway service as TURSO_AUTH_TOKEN (shown once)."),
    },
  ];
  if (mode === "connect") {
    return [
      ...common,
      {
        title: t("Create the organizer's connected account"),
        body: t("Platform Stripe dashboard → Connect → Connected accounts → Create. Choose: the organizer collects payments, the connected account pays Stripe's fees, full Stripe dashboard access, Stripe collects the requirements. Pick their country and business type."),
      },
      {
        title: t("Send them the onboarding link"),
        body: t("On the new account → Share onboarding link. Send it with the organizer guide (download below). They sign in with their existing Stripe login and finish the details and the bank account. Wait until Card payments is Active."),
      },
      {
        title: t("Fill in Payments above"),
        body: t("Who takes the money: Stripe Connect. Connected account: their acct_… id. Fee: 0% and 50 cents per ticket (our €0.50). Nothing else: our publishable key comes from Railway (next step)."),
      },
      {
        title: t("Webhook (once per site)"),
        body: t("Platform dashboard → Developers → Webhooks → Add destination. Events from: Connected accounts. Payload: snapshot. Events: {{events}}. Endpoint URL below. Then reveal its signing secret (whsec_…).", { events, interpolation: { escapeValue: false } }),
        copy: webhook,
      },
      {
        title: t("Railway variables on the site's service"),
        body: t("STRIPE_SECRET_KEY = OUR platform secret key (sk_live_…). STRIPE_PUBLISHABLE_KEY = OUR platform publishable key (pk_live_…; both pk_test_/sk_test_ to test). STRIPE_WEBHOOK_SECRET = the destination's signing secret (whsec_…, never an sk_ key). RESEND_API_KEY (RESEND_FROM_EMAIL optional). TURSO_AUTH_TOKEN from step 1."),
      },
      {
        title: t("Publish and test"),
        body: t("Publish the site, then buy one ticket. In test mode use card 4242 4242 4242 4242 (a US card: Stripe charges it the international rate). Check: the ticket appears, the email arrives, the payment shows the €0.50 application fee, and Railway's HTTP logs show the webhook answering 200."),
      },
    ];
  }
  return [
    ...common,
    {
      title: t("Get the organizer's keys"),
      body: t("They send their publishable key (pk_live_…) and, through a secure channel only (a one-time secret link, never plain email or chat), their secret key (sk_live_…). The organizer guide (download below) explains how."),
    },
    {
      title: t("Fill in Payments above"),
      body: t("Who takes the money: Organizer's Stripe. Publishable key: theirs (pk_…). The secret key never goes in the editor."),
    },
    {
      title: t("Webhook in THEIR Stripe account"),
      body: t("They add a destination in their dashboard → Developers → Webhooks: events from Your account, events {{events}}, endpoint URL below, and share its signing secret (whsec_…) securely.", { events, interpolation: { escapeValue: false } }),
      copy: webhook,
    },
    {
      title: t("Railway variables on the site's service"),
      body: t("STRIPE_SECRET_KEY = their secret key. STRIPE_WEBHOOK_SECRET = their webhook's signing secret (whsec_…). RESEND_API_KEY (RESEND_FROM_EMAIL optional). TURSO_AUTH_TOKEN from step 1."),
    },
    {
      title: t("Publish and test"),
      body: t("Publish, buy one ticket and refund it in their Stripe dashboard. Check: the ticket appears, the email arrives, and the full refund voids the ticket."),
    },
  ];
}
