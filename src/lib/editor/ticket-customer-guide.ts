/**
 * @file ticket-customer-guide.ts
 * @description The organizer's downloadable Ticket store guide (owner 2026-12-02): one
 * self-contained, printable HTML document (English or Spanish) with only THEIR tasks, assuming
 * their Stripe account already exists — connect their Stripe (Connect onboarding, or their keys +
 * webhook for their own Stripe), set up the section, and run sales day to day (payments,
 * payouts, refunds, emails). Loaded only when an admin downloads it (Admin → Ticket store).
 * Everything put into the HTML is escaped.
 */
import { TICKET_WEBHOOK_EVENTS, ticketWebhookUrl, type TicketMoneyMode } from "./ticket-guides";

export type GuideLanguage = "en" | "es";

export interface CustomerGuideOptions {
  siteName: string;
  mode: TicketMoneyMode;
  /** The site's https origin ("" when unknown), for the webhook address (own Stripe). */
  origin: string;
  /** Our fee per ticket in cents (Connect). */
  feeFixed?: number;
  /** Our fee in percent (Connect). */
  feePercent?: number;
  language: GuideLanguage;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function money(cents: number, language: GuideLanguage): string {
  return new Intl.NumberFormat(language === "es" ? "es-ES" : "en-GB", { style: "currency", currency: "EUR" }).format(cents / 100);
}

interface Section {
  title: string;
  items: string[];
  note?: string;
}

/** The guide's sections, in the reader's language. Items are trusted text with `{{…}}` already filled and escaped. */
function guideSections(o: CustomerGuideOptions): { title: string; intro: string; money: string; sections: Section[]; footer: string } {
  const site = escapeHtml(o.siteName || (o.language === "es" ? "tu web" : "your site"));
  const webhook = `<code>${escapeHtml(ticketWebhookUrl(o.origin))}</code>`;
  const events = TICKET_WEBHOOK_EVENTS.map((e) => `<code>${e}</code>`).join(", ");
  const feeParts = [
    o.feePercent ? `${String(o.feePercent)}%` : "",
    o.feeFixed ? `${money(o.feeFixed, o.language)} ${o.language === "es" ? "por entrada" : "per ticket"}` : "",
  ].filter(Boolean).join(" + ");
  if (o.language === "es") {
    const link: Section = o.mode === "connect"
      ? {
          title: "1. Conecta tu cuenta de Stripe",
          items: [
            "Te enviaremos un enlace de Stripe para <strong>configurar los cobros con Social Dance Central</strong>. Ábrelo en un ordenador.",
            "Inicia sesión con <strong>tu usuario de Stripe de siempre</strong> (email, contraseña y verificación en dos pasos). Stripe añade la cuenta de las entradas a ese mismo usuario y puede reutilizar los datos de tu negocio.",
            "Revisa los datos que pide Stripe (negocio, representante, web) y añade la <strong>cuenta bancaria</strong> donde quieres recibir el dinero.",
            "Acepta las condiciones y termina. Cuando Stripe muestre los pagos con tarjeta como <em>activos</em>, avísanos: nosotros conectamos la cuenta a la web.",
          ],
          note: feeParts
            ? `Cada venta se ingresa en tu cuenta de Stripe; Stripe descuenta su comisión y Social Dance Central cobra ${feeParts}. Puedes trasladar estos gastos al comprador con la opción <em>Pass fees on to buyers</em> (paso 2).`
            : "En cada venta, Stripe descuenta su comisión. Puedes trasladarla al comprador con la opción <em>Pass fees on to buyers</em> (paso 2).",
        }
      : {
          title: "1. Conecta tu Stripe con la web",
          items: [
            "En tu panel de Stripe → <strong>Desarrolladores → Claves de API</strong>, copia la <strong>clave publicable</strong> (<code>pk_live_…</code>) y envíanosla para añadirla a la web. No es secreta.",
            "En la misma página, revela la <strong>clave secreta</strong> (<code>sk_live_…</code>). La web la usa solo para cobrar las entradas; tú sigues teniendo el control de tu Stripe y puedes revocarla cuando quieras. <strong>Es secreta</strong>: compártela solo por un canal seguro (un enlace de un solo uso que te indiquemos), nunca por email ni chat.",
            `En <strong>Desarrolladores → Webhooks → Añadir destino</strong>: eventos de <em>Tu cuenta</em>, los eventos ${events}, y como dirección ${webhook}.`,
            "Revela el <strong>secreto de firma</strong> de ese destino (<code>whsec_…</code>) y compártelo también por el canal seguro: así la web confirma cada pago con Stripe.",
          ],
          note: "El dinero de las entradas llega directamente a tu cuenta de Stripe, que sigue siendo tuya y gestionas tú; Stripe descuenta su comisión en cada pago.",
        };
    return {
      title: `Venta de entradas en ${site}: guía para la organización`,
      intro: `Esta guía explica lo que necesitas hacer tú para vender entradas en ${site} con Stripe, sin que el comprador salga de la web. Damos por hecho que ya tienes una cuenta de Stripe.`,
      money: "<strong>El dinero de las entradas va directamente a tu cuenta de Stripe</strong> y de ahí a tu banco. Social Dance Central nunca retiene tu dinero.",
      sections: [
        link,
        {
          title: "2. Prepara la tienda de entradas en el editor",
          items: [
            "Abre la sección <strong>Ticket store</strong> → <strong>Contenido</strong>.",
            "<strong>Event name</strong> (nombre del evento): aparece en el email y en cada pago de Stripe («Evento - Full pass»).",
            "<strong>Passes</strong> (pases): nombre, precio, plazas (<em>Seats</em>; vacío = sin límite), tipo de pase (<em>Pass type</em>, lo que verá la puerta) y descripción. <em>Sold out</em> cierra la venta de un pase al momento.",
            "<strong>Pass fees on to buyers</strong> (gastos de gestión, opcional): el comprador paga un extra por entrada para que tú recibas el precio íntegro. <em>Use recommended</em> cubre la comisión de Stripe con tarjetas europeas y la de la plataforma.",
            "<strong>Ticket email</strong> (email de las entradas): asunto, texto, nombre del remitente y email de respuesta. Pulsa <strong>Preview email</strong> para ver exactamente lo que recibirá el comprador.",
            "Cada entrada pide siempre nombre y rol de baile (Leader, Follower o RoleRotation).",
            "<strong>Publica</strong> la web después de cada cambio de pases o precios.",
          ],
        },
        {
          title: "3. Antes de abrir la venta",
          items: [
            "Compra una entrada barata tú mismo y comprueba que recibes el email con el código QR.",
            "Después, reembólsala desde Stripe (ver abajo).",
          ],
        },
        {
          title: "4. Día a día en tu panel de Stripe",
          items: [
            "<strong>Pagos</strong>: cada venta aparece con la descripción «Evento - pases» y el email del comprador.",
            "<strong>Transferencias</strong>: Stripe envía el dinero a tu banco según tu calendario de pagos (normalmente cada pocos días).",
            "<strong>Reembolsos</strong>: abre el pago → Reembolsar. Un reembolso <strong>total</strong> anula automáticamente las entradas de ese pedido; uno parcial las deja válidas.",
            "<strong>Disputas</strong> (contracargos): las gestionas en Stripe; responde a tiempo con la prueba de la compra.",
            "<strong>Lista de puerta</strong>: en la sección Ticket store → Contenido → <em>Door list</em>, descarga todas las entradas en CSV o imprime la lista por pase (guárdala como PDF).",
          ],
        },
        {
          title: "5. Lo que reciben los compradores",
          items: [
            "Un email con una tarjeta por entrada: nombre, pase, rol y código QR. Quien tenga email propio en su entrada la recibe también.",
            "En la puerta basta con enseñar el código QR.",
            "Si alguien no encuentra su email, que revise el correo no deseado; si no aparece, escríbenos.",
          ],
        },
      ],
      footer: "¿Dudas? Escríbenos y te ayudamos. Social Dance Central · socialdancecentral.com",
    };
  }
  const link: Section = o.mode === "connect"
    ? {
        title: "1. Connect your Stripe account",
        items: [
          "We send you a Stripe link to <strong>set up payments with Social Dance Central</strong>. Open it on a computer.",
          "Sign in with <strong>your existing Stripe login</strong> (email, password and two-step verification). Stripe adds the ticket account under the same login and can reuse your business details.",
          "Check the details Stripe asks for (business, representative, website) and add the <strong>bank account</strong> where you want to be paid.",
          "Accept the terms and finish. When Stripe shows card payments as <em>active</em>, tell us: we connect the account to the site.",
        ],
        note: feeParts
          ? `Every sale is paid into your Stripe account; Stripe takes its fee and Social Dance Central charges ${feeParts}. You can pass these costs on to buyers with the “Pass fees on to buyers” option (step 2).`
          : "On every sale Stripe takes its fee. You can pass it on to buyers with the “Pass fees on to buyers” option (step 2).",
      }
    : {
        title: "1. Connect your Stripe to the site",
        items: [
          "In your Stripe dashboard → <strong>Developers → API keys</strong>, copy the <strong>publishable key</strong> (<code>pk_live_…</code>) and send it to us to add to the site. It is not secret.",
          "On the same page, reveal the <strong>secret key</strong> (<code>sk_live_…</code>). The site uses it only to take ticket payments; you stay in control of your Stripe and can revoke it at any time. <strong>It is secret</strong>: share it only through a secure channel (a one-time link we give you), never by email or chat.",
          `In <strong>Developers → Webhooks → Add destination</strong>: events from <em>Your account</em>, the events ${events}, and the address ${webhook}.`,
          "Reveal that destination's <strong>signing secret</strong> (<code>whsec_…</code>) and share it through the secure channel too: it lets the site confirm each payment with Stripe.",
        ],
        note: "Ticket money goes straight to your Stripe account, which stays yours and under your control; Stripe takes its fee on every payment.",
      };
  return {
    title: `Selling tickets on ${site}: organizer guide`,
    intro: `This guide covers what you need to do to sell tickets on ${site} with Stripe, without buyers ever leaving the site. It assumes you already have a Stripe account.`,
    money: "<strong>Ticket money goes directly to your Stripe account</strong> and from there to your bank. Social Dance Central never holds your money.",
    sections: [
      link,
      {
        title: "2. Set up the ticket store in the editor",
        items: [
          "Open the <strong>Ticket store</strong> section → <strong>Content</strong>.",
          "<strong>Event name</strong>: shown in the email and on every Stripe payment (\"Event - Full pass\").",
          "<strong>Passes</strong>: name, price, seats (empty = no limit), pass type (what the door sees) and description. \"Sold out\" stops selling a pass at once.",
          "<strong>Pass fees on to buyers</strong> (optional): buyers pay a booking fee per ticket so you receive the full price. \"Use recommended\" covers Stripe's fee on European cards and the platform fee.",
          "<strong>Ticket email</strong>: subject, text, sender name and reply-to address. Press <strong>Preview email</strong> to see exactly what buyers get.",
          "Every ticket always asks the holder's name and dance role (Leader, Follower or RoleRotation).",
          "<strong>Publish</strong> the site after changing passes or prices.",
        ],
      },
      {
        title: "3. Before you open sales",
        items: [
          "Buy one cheap ticket yourself and check that the email with the QR code arrives.",
          "Then refund it in Stripe (see below).",
        ],
      },
      {
        title: "4. Day to day in your Stripe dashboard",
        items: [
          "<strong>Payments</strong>: every sale shows the description \"Event - passes\" and the buyer's email.",
          "<strong>Payouts</strong>: Stripe sends the money to your bank on your payout schedule (usually every few days).",
          "<strong>Refunds</strong>: open the payment → Refund. A <strong>full</strong> refund voids that order's tickets automatically; a partial one keeps them valid.",
          "<strong>Disputes</strong> (chargebacks): handled in Stripe; answer in time with the proof of purchase.",
          "<strong>Door list</strong>: in the Ticket store section → Content → <em>Door list</em>, download every ticket as CSV or print the list by pass (save it as PDF).",
        ],
      },
      {
        title: "5. What buyers receive",
        items: [
          "An email with one card per ticket: name, pass, role and QR code. A holder with their own email on the ticket gets it too.",
          "At the door, showing the QR code is enough.",
          "If someone can't find their email, they should check spam; if it isn't there, write to us.",
        ],
      },
    ],
    footer: "Questions? Write to us and we'll help. Social Dance Central · socialdancecentral.com",
  };
}

/** The customer guide as one self-contained HTML document (open it, or print it to PDF). */
export function customerGuideHtml(o: CustomerGuideOptions): string {
  const g = guideSections(o);
  const body = g.sections.map((s) => [
    `<section><h2>${s.title}</h2><ol>`,
    ...s.items.map((item) => `<li>${item}</li>`),
    "</ol>",
    s.note ? `<p class="note">${s.note}</p>` : "",
    "</section>",
  ].join("")).join("\n");
  return `<!doctype html>
<html lang="${o.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${g.title}</title>
<style>
  body { font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 0; background: #f4f4f5; }
  main { max-width: 760px; margin: 32px auto; background: #fff; padding: 40px 48px; border-radius: 16px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
  h1 { font-size: 26px; line-height: 1.25; margin: 0 0 12px; }
  h2 { font-size: 19px; margin: 32px 0 8px; color: #1d4ed8; }
  p.intro { color: #374151; margin: 0 0 8px; }
  ol { padding-left: 22px; margin: 8px 0; }
  li { margin: 6px 0; }
  code { font: 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; background: #f3f4f6; padding: 1px 5px; border-radius: 4px; word-break: break-all; }
  .money { background: #ecfdf5; border: 2px solid #059669; color: #064e3b; padding: 14px 16px; border-radius: 10px; font-size: 17px; margin: 16px 0 4px; }
  .note { background: #eff6ff; border-left: 4px solid #1d4ed8; padding: 10px 14px; border-radius: 6px; color: #1e3a8a; }
  footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #e5e7eb; color: #6b7280; font-size: 14px; }
  @media print { body { background: #fff; } main { box-shadow: none; margin: 0; padding: 0; max-width: none; } h2 { break-after: avoid; } section { break-inside: avoid; } }
</style>
</head>
<body>
<main>
<h1>${g.title}</h1>
<p class="intro">${g.intro}</p>
<p class="money">${g.money}</p>
${body}
<footer>${g.footer}</footer>
</main>
</body>
</html>
`;
}

/** A file name for the guide: "ticket-store-guide-<site>-<lang>.html". */
export function customerGuideFileName(siteName: string, language: GuideLanguage): string {
  const slug = siteName.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "site";
  return `ticket-store-guide-${slug}-${language}.html`;
}
