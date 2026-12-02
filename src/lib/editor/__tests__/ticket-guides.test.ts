import { describe, expect, it } from "vitest";
import { platformSetupSteps, ticketWebhookUrl } from "../ticket-guides";
import { customerGuideFileName, customerGuideHtml } from "../ticket-customer-guide";

describe("platformSetupSteps", () => {
  it("walks us through Stripe Connect: connected account, onboarding link, webhook on connected accounts, our keys", () => {
    const steps = platformSetupSteps("connect", "https://fest.example");
    const text = steps.map((s) => `${s.title} ${s.body}`).join("\n");
    expect(steps.map((s) => s.title)).toContain("Send them the onboarding link");
    expect(text).toMatch(/Events from: Connected accounts/);
    expect(text).toMatch(/never an sk_ key/);
    expect(steps.find((s) => s.copy)?.copy).toBe("https://fest.example/api/v1/tickets/stripe-webhook");
  });

  it("walks us through the organizer's own Stripe: their keys by a secure channel, webhook in their account", () => {
    const text = platformSetupSteps("direct", "").map((s) => `${s.title} ${s.body}`).join("\n");
    expect(text).toMatch(/secure channel/);
    expect(text).toMatch(/events from Your account/);
    expect(text).not.toMatch(/Connected accounts/);
    expect(ticketWebhookUrl("")).toBe("https://<site address>/api/v1/tickets/stripe-webhook");
  });
});

describe("customerGuideHtml", () => {
  it("is the organizer's own tasks for Connect, with our fee, the site name escaped", () => {
    const html = customerGuideHtml({ siteName: "Fest <b>2027</b>", mode: "connect", origin: "https://fest.example", feeFixed: 50, language: "en" });
    expect(html).toContain("Selling tickets on Fest &lt;b&gt;2027&lt;/b&gt;");
    expect(html).not.toContain("<b>2027</b>");
    expect(html).toContain("Connect your Stripe account");
    expect(html).toContain("existing Stripe login");
    expect(html).toContain("€0.50 per ticket");
    expect(html).toContain("Ticket money goes directly to your Stripe account");
    expect(html).toContain("Preview email");
    expect(html).not.toContain("sk_live_");
    expect(html).not.toMatch(/access to your Stripe/i);
  });

  it("asks for keys and the webhook with their own Stripe, in Spanish", () => {
    const html = customerGuideHtml({ siteName: "Fiesta", mode: "direct", origin: "https://fest.example", language: "es" });
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("Conecta tu Stripe con la web");
    expect(html).toContain("El dinero de las entradas va directamente a tu cuenta de Stripe");
    expect(html).not.toMatch(/acceso/i);
    expect(html).toContain("https://fest.example/api/v1/tickets/stripe-webhook");
    expect(html).toContain("canal seguro");
    expect(html).toContain("charge.refunded");
  });

  it("names the file after the site and language", () => {
    expect(customerGuideFileName("Bachata Fest 2027!", "es")).toBe("ticket-store-guide-bachata-fest-2027-es.html");
    expect(customerGuideFileName("", "en")).toBe("ticket-store-guide-site-en.html");
  });
});
