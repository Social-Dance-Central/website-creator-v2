import { describe, expect, it } from "vitest";
import { buildEventPageSchema, missingEventFields, parseEventPrice } from "@/lib/public/event-page-schema";
import { buildRouteHead } from "@/lib/public/route-head";
import type { Page, Section } from "@/types";

const DETAILS = {
  event_enabled: true,
  event_start_date: "2027-03-05",
  event_street: "Calle Ejemplo 1",
  event_city: "Madrid",
};

const node = (content: Record<string, unknown>, label = "Spring Social") =>
  ({ id: "n1", type: "metadata", label, show: true, navigation_mode: "page", page_slug: "spring", content }) as unknown as Section;

const page = (extra: Partial<Page> = {}, sections: Section[] = []) =>
  ({
    id: "p1", title: "Demo School", seo_description: "Site description", canonical_url: "https://example.com",
    business_name: "Demo School", business_website: "www.example.com", seo_image: "https://cdn.example/site.jpg",
    sections, ...extra,
  }) as unknown as Page;

const build = (content: Record<string, unknown>) => buildEventPageSchema(page(), node(content), "https://example.com");

describe("buildEventPageSchema", () => {
  it("builds a full event", () => {
    expect(build({
      ...DETAILS, event_name: "Spring Social 2027", event_start_time: "21:00", event_end_time: "23:30",
      event_venue: "Sala Demo", event_postal_code: "28001", event_country: "ES",
      event_price: "12,50", event_currency: "EUR", event_ticket_url: "tickets.example.com/spring",
    })).toEqual({
      "@context": "https://schema.org",
      "@type": "Event",
      name: "Spring Social 2027",
      description: "Site description",
      startDate: "2027-03-05T21:00:00",
      endDate: "2027-03-05T23:30:00",
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: "Sala Demo",
        address: { "@type": "PostalAddress", streetAddress: "Calle Ejemplo 1", addressLocality: "Madrid", postalCode: "28001", addressCountry: "ES" },
      },
      image: "https://cdn.example/site.jpg",
      url: "https://example.com/spring",
      offers: { "@type": "Offer", price: 12.5, priceCurrency: "EUR", url: "https://tickets.example.com/spring" },
      organizer: { "@type": "Organization", name: "Demo School", url: "https://www.example.com" },
    });
  });

  it("takes the name from the page and leaves out what is unknown", () => {
    const event = build(DETAILS);
    expect(event).toMatchObject({ name: "Spring Social", startDate: "2027-03-05" });
    expect(event).not.toHaveProperty("endDate");
    expect(event).not.toHaveProperty("offers");
  });

  it.each([
    ["ends the next morning", { event_start_time: "22:00", event_end_time: "04:00" }, "2027-03-06T04:00:00"],
    ["crosses the end of a month", { event_start_date: "2027-02-28", event_start_time: "22:00", event_end_time: "04:00" }, "2027-03-01T04:00:00"],
    ["lasts several days", { event_end_date: "2027-03-07" }, "2027-03-07"],
    ["ends before it starts (typing mistake)", { event_end_date: "2027-03-01" }, undefined],
    ["has an end time but no start time", { event_end_time: "04:00" }, undefined],
  ])("an event that %s", (_name, extra, endDate) => {
    expect(build({ ...DETAILS, ...extra })?.endDate).toBe(endDate);
  });

  it("publishes a free event with price 0", () => {
    expect(build({ ...DETAILS, event_price: "0" })?.offers).toMatchObject({ price: 0, priceCurrency: "EUR" });
  });

  it("publishes nothing when off, incomplete or malformed", () => {
    expect(build({ ...DETAILS, event_enabled: false })).toBeNull();
    expect(build({ ...DETAILS, event_start_date: "" })).toBeNull();
    expect(build({ ...DETAILS, event_start_date: "2027-13-45" })).toBeNull();
    expect(build({ ...DETAILS, event_start_date: 5 })).toBeNull();
    expect(build({ ...DETAILS, event_street: "", event_city: "" })).toBeNull();
    expect(buildEventPageSchema(page(), undefined, "")).toBeNull();
  });
});

it("lists what is missing", () => {
  expect(missingEventFields(node({}, ""))).toEqual(["name", "date", "address"]);
  expect(missingEventFields(node(DETAILS))).toEqual([]);
});

it.each([["25", 25], ["12.5", 12.5], ["12,50", 12.5], ["0", 0], ["", undefined], ["€25", undefined], ["1.000", undefined], [25, undefined]])(
  "reads the price %s",
  (raw, expected) => { expect(parseEventPrice(raw)).toBe(expected); },
);

describe("event on the published routes", () => {
  const types = (route: string, site: Page) => buildRouteHead(route, site, []).schemas.map((s) => s["@type"]);

  it("is on its own page only, and replaces the site-wide event there", () => {
    const site = page({ business_type: "dance_event", start_date: "2027-06-01" }, [node(DETAILS)]);
    expect(types("/spring", site)).toEqual(["Organization", "Event", "WebSite"]);
    expect(types("/", site)).toEqual(["Organization", "DanceEvent", "WebSite"]);
  });

  it("leaves a page without event details as it was", () => {
    expect(types("/spring", page({}, [node({})]))).toEqual(["Organization", "WebSite"]);
  });
});
