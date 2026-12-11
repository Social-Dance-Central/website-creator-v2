/**
 * @file schema-org.ts
 * @description Pure, shared builders for the public site's SEO metadata: the
 * Schema.org JSON-LD payload and the Open Graph locale mapping. Extracted from
 * `use-schema-org.ts` / `use-document-head.ts` so the static export prerender
 * (`route-head.ts` → `head-serialize.ts`) and the client hooks emit byte-identical
 * output — no DOM, no React, safe to ship into exported sites.
 */
import { decodeEntities } from "@/lib/public/decode-entities";
import { toPlainText } from "@/lib/public/rich-text";
import { buildClassListSchema } from "@/lib/public/class-schedule-schema";
import { buildEventPageSchema } from "@/lib/public/event-page-schema";
import { toFaqItems } from "@/lib/public/section-items";
import { normalizeWebsiteUrl } from "@shared/website-url";
import { readArr, sectionFields } from "@/lib/public/section-fields";
import type { Page, Section } from "@/types";

/** Strip HTML tags and decode common entities for JSON-LD text content. */
function stripHtmlTags(html: string): string {
  if (!html) return "";
  // Decode first (the one decoder, `&amp;` last) then strip tags: an escaped "&amp;lt;b&amp;gt;" stays literal text.
  const text = decodeEntities(html).replace(/<[^>]*>/g, "");
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Build a FAQPage schema from the visible `info` sections of ONE route, or null when
 * the route has none (or none yields a valid Q&A). Items from several info sections
 * are concatenated in the order given. Callers pass the sections that render on the
 * route (see `sectionsForRoute` in section-navigation.ts) — never the whole document,
 * or every route would emit the first info section's FAQ.
 */
function buildFaqSchema(sections: Section[]): Record<string, unknown> | null {
  const mainEntity = sections
    .filter((s) => s.show && s.type === "info")
    .flatMap((infoSection) => {
      // `sectionFields` + `readArr` check the key against `infoContentSchema` at compile time
      // and the value at runtime (an exported site renders its stored JSON raw, so the
      // declared type is not a guarantee). `toFaqItems` then drops entries whose title or
      // content is not a string — exactly what the per-item guards here used to do.
      const rawItems = readArr(sectionFields(infoSection, "info"), "items");
      if (!rawItems || rawItems.length === 0) return [];
      return toFaqItems(rawItems).flatMap((item) => {
        const question = stripHtmlTags(item.title);
        const answer = stripHtmlTags(item.content);
        if (!question || !answer) return [];
        return [{
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        }];
      });
    });

  if (mainEntity.length === 0) return null;

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity,
  };
}

/** Weekday names accepted by `business_opening_hours` (schema.org `DayOfWeek`), Monday-first. */
export const OPENING_HOURS_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const OPENING_HOURS_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/**
 * Parse a coordinate (string from the editor or number from an import) in [-limit, limit];
 * null when blank, non-numeric or out of range. Shared with the editor for inline validation.
 */
export function parseCoordinate(value: unknown, limit: number): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value.trim().replace(",", "."))
        : Number.NaN;
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

/** schema.org `GeoCoordinates`, only when BOTH coordinates are valid. */
function buildGeo(latitude: unknown, longitude: unknown): Record<string, unknown> | null {
  const lat = parseCoordinate(latitude, 90);
  const lng = parseCoordinate(longitude, 180);
  if (lat === null || lng === null) return null;
  return { "@type": "GeoCoordinates", latitude: lat, longitude: lng };
}

/**
 * `OpeningHoursSpecification[]` from `business_opening_hours` rows. Tolerant like the
 * rest of this module (exported sites render stored JSON raw): non-array input, non-object
 * rows, rows without a valid weekday, or without valid "HH:MM" opens/closes are skipped.
 * Returns null when no row survives.
 */
function buildOpeningHours(rows: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(rows)) return null;
  const specs: Record<string, unknown>[] = [];
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null) continue;
    const { days, opens, closes } = row as { days?: unknown; opens?: unknown; closes?: unknown };
    if (typeof opens !== "string" || !OPENING_HOURS_TIME.test(opens)) continue;
    if (typeof closes !== "string" || !OPENING_HOURS_TIME.test(closes)) continue;
    const validDays = OPENING_HOURS_DAYS.filter(
      (d) => Array.isArray(days) && (days as unknown[]).includes(d),
    );
    if (validDays.length === 0) continue;
    specs.push({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: validDays,
      opens,
      closes,
    });
  }
  return specs.length > 0 ? specs : null;
}

/**
 * Business-type selector options and their schema.org `@type`. Single source of
 * truth shared by the JSON-LD builder (below) and the editor's business-type
 * picker (`FooterInfoEditor`). Most mapped types are valid `LocalBusiness`
 * subtypes (so Google inherits local-business semantics like address), and the
 * default `organization` keeps output byte-identical to legacy sites that never
 * pick a type. Event types (`isEvent: true`) are NOT businesses — picking one
 * makes the builder emit a separate `DanceEvent` block from the page's hero
 * dates/location instead of upgrading the Organization block's `@type`.
 */
export const BUSINESS_TYPE_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  schemaType: string;
  isEvent?: boolean;
}> = [
  { value: "organization", label: "Organization (default)", schemaType: "Organization" },
  { value: "local_business", label: "Local business (generic)", schemaType: "LocalBusiness" },
  { value: "medical", label: "Medical practice / clinic", schemaType: "MedicalBusiness" },
  { value: "physiotherapy", label: "Physiotherapy", schemaType: "Physiotherapy" },
  { value: "dance_school", label: "Dance school", schemaType: "DanceSchool" },
  { value: "dance_event", label: "Dance festival / event", schemaType: "DanceEvent", isEvent: true },
  { value: "restaurant", label: "Restaurant", schemaType: "Restaurant" },
  { value: "cafe", label: "Cafe / coffee shop", schemaType: "CafeOrCoffeeShop" },
  { value: "store", label: "Shop / store", schemaType: "Store" },
  { value: "health_club", label: "Gym / fitness studio", schemaType: "HealthClub" },
  { value: "beauty_salon", label: "Beauty / hair salon", schemaType: "BeautySalon" },
  { value: "professional_service", label: "Professional service", schemaType: "ProfessionalService" },
];

/** Selector value → schema.org `@type`. Unknown/unset falls back to `Organization`. */
export const BUSINESS_TYPE_TO_SCHEMA: Record<string, string> = Object.fromEntries(
  BUSINESS_TYPE_OPTIONS.map((o) => [o.value, o.schemaType]),
);

/** Selector values that represent an Event (schema.org `Event` subtype), not a business. */
export const EVENT_BUSINESS_TYPES: ReadonlySet<string> = new Set(
  BUSINESS_TYPE_OPTIONS.filter((o) => o.isEvent).map((o) => o.value),
);

export interface SchemaOrgArgs {
  page: Page;
  /**
   * The sections rendered on THIS route (home: the main-page sections; sub-page: its
   * anchor + hidden children; see `sectionsForRoute`). The FAQPage block is built only
   * from the visible `info` sections in this list. Omitted or empty → no FAQPage, which
   * is what blog routes pass.
   */
  sections?: Section[];
  /** The sub-page's own node: its "Event details" become this route's Event. */
  pageNode?: Section;
  logo?: string;
  currentLanguage?: string;
  enabledLanguages?: string[];
  /** Absolute site origin used for the `url` fields (e.g. the canonical base). */
  origin?: string;
}

/**
 * Build the Schema.org JSON-LD payload: an Organization block (only when a business
 * name is present), a WebSite block (always), a FAQPage block (from the visible
 * info sections of the route's `sections`) and an ItemList of the route's weekly classes. Mirrors the v1 editor's field-presence
 * conditions exactly.
 */
export function buildSchemaOrgSchemas({
  page,
  sections,
  pageNode,
  logo,
  currentLanguage,
  enabledLanguages,
  origin = "",
}: SchemaOrgArgs): Record<string, unknown>[] {
  const schemas: Record<string, unknown>[] = [];

  const isEvent = page.business_type ? EVENT_BUSINESS_TYPES.has(page.business_type) : false;
  // The website is typed by hand ("www.example.com"); schema.org wants an absolute URL.
  const website = normalizeWebsiteUrl(page.business_website) || origin;

  // A schema.org PostalAddress from the free-text + structured address fields, or
  // null when none are set. Reused by both the Organization block and (for events)
  // the DanceEvent's location.
  const postalAddress = ((): Record<string, unknown> | null => {
    const hasStructured = Boolean(
      page.business_locality ||
        page.business_region ||
        page.business_postal_code ||
        page.business_country,
    );
    if (!page.business_address && !hasStructured) return null;
    const address: Record<string, unknown> = { "@type": "PostalAddress" };
    if (page.business_address) address.streetAddress = page.business_address;
    if (page.business_locality) address.addressLocality = page.business_locality;
    if (page.business_region) address.addressRegion = page.business_region;
    if (page.business_postal_code) address.postalCode = page.business_postal_code;
    if (page.business_country) address.addressCountry = page.business_country;
    return address;
  })();

  // Organization / LocalBusiness schema — only when a business name is present.
  // The @type upgrades to a LocalBusiness subtype when the owner picks one; unset
  // stays "Organization" so legacy sites emit byte-identical output. Event types
  // are NOT businesses, so they never change this @type (they add a DanceEvent
  // block below instead) — the org block still describes the organiser.
  if (page.business_name) {
    const orgSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": page.business_type && !isEvent
        ? BUSINESS_TYPE_TO_SCHEMA[page.business_type] ?? "Organization"
        : "Organization",
      name: page.business_name,
      description: page.business_description ?? page.seo_description,
      url: website,
    };

    if (logo) {
      orgSchema.logo = logo;
    }
    if (page.business_email) {
      orgSchema.email = page.business_email;
    }
    if (page.business_phone) {
      orgSchema.telephone = page.business_phone;
    }
    if (postalAddress) {
      orgSchema.address = postalAddress;
    }
    // Geo + opening hours describe the physical business, so they live on this
    // LocalBusiness block only — skipped for event business types (their org block is
    // a plain Organization and the event carries its own location).
    const geo = isEvent ? null : buildGeo(page.business_latitude, page.business_longitude);
    if (geo) {
      orgSchema.geo = geo;
    }
    const openingHours = isEvent ? null : buildOpeningHours(page.business_opening_hours);
    if (openingHours) {
      orgSchema.openingHoursSpecification = openingHours;
    }

    // Tolerant like section-items.ts: exported sites render page JSON raw (never
    // Zod-parsed), so `social_links` can be a non-array or hold non-object/url-less
    // entries at runtime even though the type says `SocialLink[]`. Drop the bad
    // entries instead of throwing. An "email" link is an address, not a profile URL.
    const rawSocialLinks: unknown = page.social_links;
    const socialUrls = (Array.isArray(rawSocialLinks) ? rawSocialLinks : [])
      .map((link) => (typeof link === "object" && link !== null && (link as { platform?: unknown }).platform !== "email"
        ? (link as { url?: unknown }).url
        : undefined))
      .filter((url): url is string => typeof url === "string" && url.length > 0);
    if (socialUrls.length > 0) {
      orgSchema.sameAs = socialUrls;
    }

    schemas.push(orgSchema);
  }

  // DanceEvent schema — emitted when an event business type is chosen and the page
  // carries a start date. Populated from the hero/page event fields (title, dates,
  // location) the editor already exposes.
  // A page about its own event carries that one instead: search engines want a single
  // event per page.
  const pageEvent = buildEventPageSchema(page, pageNode, origin);
  if (pageEvent !== null) {
    schemas.push(pageEvent);
  } else if (isEvent && page.start_date) {
    const eventSchema: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": page.business_type
        ? BUSINESS_TYPE_TO_SCHEMA[page.business_type] ?? "DanceEvent"
        : "DanceEvent",
      name: page.business_name ?? page.seo_title ?? toPlainText(page.title),
      startDate: page.start_date,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    };

    if (page.end_date) {
      eventSchema.endDate = page.end_date;
    }
    const eventDescription =
      page.business_description ?? page.seo_description ?? toPlainText(page.tagline);
    if (eventDescription) {
      eventSchema.description = eventDescription;
    }
    if (website) {
      eventSchema.url = website;
    }
    if (logo) {
      eventSchema.image = logo;
    }

    // Location: a Place named after the hero location, with the structured address
    // attached when present.
    if (page.location_text || postalAddress) {
      const place: Record<string, unknown> = { "@type": "Place" };
      if (page.location_text) place.name = page.location_text;
      if (postalAddress) place.address = postalAddress;
      eventSchema.location = place;
    }

    if (page.business_name) {
      eventSchema.organizer = { "@type": "Organization", name: page.business_name };
    }

    schemas.push(eventSchema);
  }

  // WebSite schema — always emitted.
  const websiteSchema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: page.seo_title ?? toPlainText(page.title),
    description: page.seo_description ?? toPlainText(page.tagline),
    url: origin,
  };

  if (currentLanguage) {
    websiteSchema.inLanguage = currentLanguage;
  }
  if (enabledLanguages && enabledLanguages.length > 1) {
    websiteSchema.availableLanguage = enabledLanguages.map((lang) => ({
      "@type": "Language",
      name: lang,
    }));
  }

  schemas.push(websiteSchema);

  // FAQPage schema — built from the visible info sections of THIS route only.
  const faqSchema = buildFaqSchema(sections ?? []);
  if (faqSchema !== null) {
    schemas.push(faqSchema);
  }

  // Weekly classes — the classes of THIS route's visible timetables.
  const classList = buildClassListSchema(sections ?? [], page.business_name ?? (page.seo_title || toPlainText(page.title)));
  if (classList !== null) {
    schemas.push(classList);
  }

  return schemas;
}

/** Map a language code to its Open Graph locale (`en` → `en_US`, …). */
export function getOgLocale(langCode: string): string {
  const localeMap: Record<string, string> = {
    en: "en_US",
    es: "es_ES",
    pt: "pt_BR",
    fr: "fr_FR",
    de: "de_DE",
    it: "it_IT",
    nl: "nl_NL",
    pl: "pl_PL",
    ru: "ru_RU",
    ja: "ja_JP",
    ko: "ko_KR",
    zh: "zh_CN",
    ar: "ar_SA",
    he: "he_IL",
    tr: "tr_TR",
    sv: "sv_SE",
    no: "nb_NO",
    da: "da_DK",
    fi: "fi_FI",
    el: "el_GR",
  };
  return localeMap[langCode] || `${langCode}_${langCode.toUpperCase()}`;
}
