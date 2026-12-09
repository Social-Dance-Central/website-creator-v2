// @vitest-environment node
import { describe, expect, it } from "vitest";
import { collectTicketStores, eventDatesLine, hexColor } from "../ticket-stores.js";

const section = (id: string, content: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id, type: "ticket_store", content, ...extra });
const content = {
  ticket_event_name: "Tickets",
  ticket_currency: "eur",
  ticket_passes: [
    { id: "full", name: "Full pass", price: 15000, pass_kind: "Full", capacity: 200, online_capacity: 150 },
    { id: "party", name: "Party", price: 4000, sold_out: true, capacity: null },
  ],
  ticket_roles: ["Leader", "Follower"],
  ticket_ask_holder_email: true,
  ticket_max_tickets: 6,
  ticket_pass_fees: true,
  ticket_booking_fee_percent: 1.5,
  ticket_booking_fee_fixed: 75,
  ticket_email_subject: "Your tickets",
  ticket_email_body: "Hi {{name}}",
  ticket_email_from_name: "Fest",
  ticket_email_reply_to: "info@fest.test",
};

describe("collectTicketStores", () => {
  it("bakes every visible ticket store section with the site's payment settings", () => {
    const stores = collectTicketStores({
      title: "Bachata Fest",
      color_primary: "#ff0066",
      logo: "https://media.example/logo.png",
      ticket_stripe_mode: "connect",
      ticket_stripe_account: "acct_1Fest",
      ticket_fee_percent: 2,
      sections: [
        section("11111111-1111-4111-8111-111111111111", content),
        section("22222222-2222-4222-8222-222222222222", content, { show: false }),
        { id: "x", type: "form", content: {} },
      ],
    });
    expect(Object.keys(stores)).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(stores["11111111-1111-4111-8111-111111111111"]).toEqual({
      storeId: "11111111-1111-4111-8111-111111111111",
      title: "Tickets",
      siteName: "Bachata Fest",
      currency: "eur",
      mode: "connect",
      account: "acct_1Fest",
      feePercent: 2,
      roles: ["Leader", "Follower", "RoleRotation"],
      askHolderEmail: true,
      maxTickets: 6,
      bookingFee: { percent: 1.5, fixed: 75 },
      passes: [
        { id: "full", name: "Full pass", price: 15000, passKind: "Full", capacity: 200, onlineCapacity: 150 },
        { id: "party", name: "Party", price: 4000, soldOut: true },
      ],
      email: { subject: "Your tickets", body: "Hi {{name}}", fromName: "Fest", replyTo: "info@fest.test", accent: "#ff0066", logoUrl: "https://media.example/logo.png", defaultLanguage: "en" },
      // Stripe's fallback page: the Pay button in the ticket (here: the site's) colour, the theme's Inter.
      checkout: { button: "#ff0066", font: "inter" },
    });
  });

  it("bakes the consent boxes the section switches on, with their pages", () => {
    const consents = (extra: Record<string, unknown>) => collectTicketStores({ sections: [section("s1", { ...content, ...extra })] }).s1?.consents;
    expect(consents({})).toBeUndefined();
    expect(consents({ ticket_terms: true, ticket_terms_url: "/legal/terms", ticket_non_refundable: true }))
      .toEqual({ terms: { url: "/legal/terms" }, nonRefundable: {} });
    // A link left behind after switching the box off is not baked.
    expect(consents({ ticket_terms: false, ticket_terms_url: "/legal/terms" })).toBeUndefined();
  });

  it("bakes the fallback page's look as the published site resolves it: colours, then the theme's defaults", () => {
    const look = (extra: Record<string, unknown>, page: Record<string, unknown> = {}) =>
      collectTicketStores({ ...page, sections: [section("s1", { ...content, ...extra })] }).s1?.checkout;
    // The body font is kept when Stripe has it; unset or blank = the theme's Inter (never the heading font).
    expect(look({}, { font_body: "Lato", font_heading: "Montserrat" })).toEqual({ button: "#1b5cf3", font: "lato" });
    expect(look({}, { font_body: "   ", font_heading: "Lato" })).toEqual({ button: "#1b5cf3", font: "inter" });
    expect(look({}, { font_heading: "Lato" })).toEqual({ button: "#1b5cf3", font: "inter" });
    // A body font Stripe lacks: Stripe's own font.
    expect(look({}, { font_body: "Bebas Neue" })).toEqual({ button: "#1b5cf3" });
    // The ticket colour (shorthand too) wins over the site's main colour.
    expect(look({ ticket_email_color: "#0A8" }, { color_primary: "#ff0066" })).toEqual({ button: "#00aa88", font: "inter" });
    expect(look({}, { color_primary: "222 90% 53%" })).toEqual({ button: "#1b5cf3", font: "inter" });
  });

  it("leaves out a store that cannot sell", () => {
    expect(collectTicketStores({ sections: [section("a", { ticket_passes: [] })] })).toEqual({});
    expect(collectTicketStores({ ticket_stripe_mode: "connect", sections: [section("b", content)] })).toEqual({});
  });
});

describe("ticket email look", () => {
  it("reads the site colour as hex from hex or the editor's HSL triplet", () => {
    expect(hexColor("#FF0066")).toBe("#ff0066");
    expect(hexColor("#f06")).toBe("#ff0066");
    expect(hexColor("222 90% 53%")).toBe("#1b5cf3");
    expect(hexColor("hsl(0 100% 50%)")).toBe("#ff0000");
    expect(hexColor("red; x")).toBeUndefined();
    expect(hexColor(undefined)).toBeUndefined();
  });

  it("bakes each language's own email texts from the section's and the page's translations", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const email = collectTicketStores({
      default_language: "en", enabled_languages: ["en", "es", "fr"],
      start_date: "2026-11-27", end_date: "2026-11-29", location_text: "CanDance, Amsterdam",
      translations: {
        es: { location_text: "CanDance, Ámsterdam", sections: { [id]: { content: { ticket_email_subject: "Tus entradas", ticket_email_body: "Hola {{name}}", ticket_event_name: "Fiesta" } } } },
        fr: { sections: {} },
      },
      sections: [section(id, content)],
    })[id]?.email;
    expect(email?.defaultLanguage).toBe("en");
    expect(email?.when).toBe("27 – 29 Nov 2026");
    expect(email?.languages).toEqual({
      es: { subject: "Tus entradas", body: "Hola {{name}}", event: "Fiesta", when: "27 – 29 nov 2026", where: "CanDance, Ámsterdam" },
    });
  });

  it("prints a Spanish default language's dates in Spanish; a section's own place wins over the page's translation", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const email = collectTicketStores({
      default_language: "es", start_date: "2026-12-31", end_date: "2027-01-02",
      translations: { en: { location_text: "Old town", sections: { [id]: { content: {} } } } },
      sections: [section(id, { ...content, ticket_email_location: "Sala Norte" })],
    })[id]?.email;
    expect(email).toMatchObject({ defaultLanguage: "es", when: "31 dic 2026 – 2 ene 2027", where: "Sala Norte" });
    expect(email?.languages).toEqual({ en: { when: "31 Dec 2026 – 2 Jan 2027" } });
  });

  it("prints the event dates", () => {
    expect(eventDatesLine("2026-11-27", "2026-11-29")).toBe("27 – 29 Nov 2026");
    expect(eventDatesLine("2026-11-30", "2026-12-02")).toBe("30 Nov – 2 Dec 2026");
    expect(eventDatesLine("2026-12-31", "2027-01-02")).toBe("31 Dec 2026 – 2 Jan 2027");
    expect(eventDatesLine("2026-11-27", "")).toBe("27 Nov 2026");
    expect(eventDatesLine("", "2026-11-29")).toBe("");
  });

  it("shows only the logo unless the section switches the banner on; the section's own logo wins", () => {
    const page = { logo: "https://media.example/logo.png", seo_image: "https://media.example/share.jpg" };
    const id = "11111111-1111-4111-8111-111111111111";
    const off = collectTicketStores({ ...page, sections: [section(id, content)] })[id]?.email;
    expect(off?.logoUrl).toBe("https://media.example/logo.png");
    expect(off?.imageUrl).toBeUndefined();
    const on = collectTicketStores({
      ...page,
      sections: [section(id, { ...content, ticket_email_banner: true, ticket_email_logo: "https://media.example/email-logo.png" })],
    })[id]?.email;
    expect(on?.logoUrl).toBe("https://media.example/email-logo.png");
    expect(on?.imageUrl).toBe("https://media.example/share.jpg");
    const own = collectTicketStores({
      ...page,
      sections: [section(id, { ...content, ticket_email_banner: true, ticket_email_banner_image: "https://media.example/banner.jpg" })],
    })[id]?.email;
    expect(own?.imageUrl).toBe("https://media.example/banner.jpg");
    const ownButOff = collectTicketStores({ ...page, sections: [section(id, { ...content, ticket_email_banner_image: "https://media.example/banner.jpg" })] })[id]?.email;
    expect(ownButOff?.imageUrl).toBeUndefined();
  });

  it("uses the section's own logo background over the site's background", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const page = { color_background: "140 100% 95%" };
    expect(collectTicketStores({ ...page, sections: [section(id, content)] })[id]?.email?.logoBackground).toBe("#e5ffee");
    expect(collectTicketStores({ ...page, sections: [section(id, { ...content, ticket_email_logo_bg: "#111111" })] })[id]?.email?.logoBackground).toBe("#111111");
  });

  it("bakes the logo band as a card background: theme default, transparent, solid, gradient, image", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const page = { color_background: "#e5ffee", color_primary: "#ff0066" };
    const band = (extra: Record<string, unknown>) => collectTicketStores({ ...page, sections: [section(id, { ...content, ...extra })] })[id]?.email;
    expect(band({})?.logoBackground).toBe("#e5ffee");
    expect(band({ ticket_email_logo_background_type: "transparent" })).toMatchObject({ logoTransparent: true });
    expect(band({ ticket_email_logo_background_type: "solid", ticket_email_logo_background_color: "#111111" })?.logoBackground).toBe("#111111");
    expect(band({ ticket_email_logo_background_type: "gradient", ticket_email_logo_gradient_end: "#2f6bff" }))
      .toMatchObject({ logoBackground: "#ff0066", logoBackgroundEnd: "#2f6bff" });
    expect(band({
      ticket_email_logo_background_type: "image", ticket_email_logo_background_image: "https://media.example/band.jpg",
      ticket_email_logo_overlay_opacity: 30, ticket_email_logo_background_image_focal: { x: 0.5, y: 0.2 },
    })).toMatchObject({ logoBackground: "#e5ffee", logoBackgroundImage: "https://media.example/band.jpg", logoOverlay: 30, logoImagePosition: "50% 20%" });
    // An image type with no image yet: the site's background.
    expect(band({ ticket_email_logo_background_type: "image" })?.logoBackgroundImage).toBeUndefined();
  });

  it("bakes the store's Sender email, dropping one that isn't an address", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const from = (value: unknown) => collectTicketStores({ sections: [section(id, { ...content, ticket_email_from_email: value })] })[id]?.email?.fromEmail;
    expect(from(" Tickets@Fest.test ")).toBe("tickets@fest.test");
    expect(from("Fest <tickets@fest.test>")).toBeUndefined();
    expect(from("nope")).toBeUndefined();
  });

  it("uses the section's own email colour over the site's", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const page = { color_primary: "222 90% 53%" };
    expect(collectTicketStores({ ...page, sections: [section(id, content)] })[id]?.email?.accent).toBe("#1b5cf3");
    expect(collectTicketStores({ ...page, sections: [section(id, { ...content, ticket_email_color: "#E11D48" })] })[id]?.email?.accent).toBe("#e11d48");
  });

  it("lets a section print its own dates and place (several events on one page)", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const page = { start_date: "2026-11-27", end_date: "2026-11-29", location_text: "CanDance, Amsterdam" };
    expect(collectTicketStores({ ...page, sections: [section(id, { ...content, ticket_email_dates: " ", ticket_email_location: "" })] })[id]?.email)
      .toMatchObject({ when: "27 – 29 Nov 2026", where: "CanDance, Amsterdam" });
    expect(collectTicketStores({ ...page, sections: [section(id, { ...content, ticket_email_dates: "12 – 14 Jun 2027", ticket_email_location: "Sala X, Madrid" })] })[id]?.email)
      .toMatchObject({ when: "12 – 14 Jun 2027", where: "Sala X, Madrid" });
  });

  it("bakes the site's logo background, share image, dates, place, address and font", () => {
    const stores = collectTicketStores({
      title: "Fest", color_primary: "222 90% 53%", color_background: "140 100% 95%", logo: "https://media.example/logo.png",
      seo_image: "https://media.example/share.jpg", start_date: "2026-11-27", end_date: "2026-11-29", location_text: "CanDance, Amsterdam",
      font_heading: "Outfit", sections: [section("11111111-1111-4111-8111-111111111111", { ...content, ticket_email_banner: true })],
    }, "https://fest.test");
    expect(stores["11111111-1111-4111-8111-111111111111"]?.email).toMatchObject({
      accent: "#1b5cf3", logoBackground: "#e5ffee", imageUrl: "https://media.example/share.jpg",
      when: "27 – 29 Nov 2026", where: "CanDance, Amsterdam", siteUrl: "https://fest.test", font: "Outfit",
    });
  });
});
