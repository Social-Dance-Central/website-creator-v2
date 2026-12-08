/**
 * @file site-facts.ts
 * @description Deterministic read of what a page publishes, for the Search & AI visibility
 * check (Analytics tab). For the home page and every published sub-page it reports the `<head>`
 * the export prerender bakes (the title here is the title that ships) and an outline of the
 * text that renders there: headings, word count, FAQ entries, images without alt text.
 * `on-page-checks.ts` grades these facts and `visibility-prompt.ts` hands them to the
 * assistant, so no paid search is spent rediscovering what the editor already knows. Blog
 * posts are not part of the page model and are left out. Pure: no React, no network, no store.
 *
 * The head follows `buildRouteHead` (src/lib/public/route-head.ts) field for field without
 * importing it: that module also carries the staff app's strings (about 50 kB of source),
 * which the editor has no reason to load. `__tests__/site-facts.parity.test.ts` holds the two
 * together, so a change to the export's head that this file misses fails a test.
 */
import type { Page, Section } from "@/types";
import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";
import { toStr } from "@/lib/public/coerce";
import { normalizeSiteBaseUrl } from "@/lib/public/normalize-site-base-url";
import { publishedSections, sectionsForRoute } from "@/lib/public/section-navigation";
import { sectionOwnsPageUrl } from "@/lib/public/page-url";
import { buildSchemaOrgSchemas } from "@/lib/public/schema-org";
import { isAdvancedSeoEnabled, subPageHeadFields } from "@/lib/public/subpage-head";
import { withRenderableTypes } from "@/lib/public/app-config";
import { countWords, hostOf, visibleText } from "./text-utils";

export interface SectionFacts {
  id: string;
  type: Section["type"];
  /** The section's heading (its label) as plain text; "" when it has none. */
  heading: string;
  /** Words of text a visitor reads in this section, heading included. */
  words: number;
  /** The start of the section's body text, for the prompt. */
  excerpt: string;
}

export interface RouteFacts {
  /** "/" for the home page, "/<slug>" for a sub-page. */
  path: string;
  /** The `<title>` the published site emits for this route. */
  title: string;
  /** The meta description the published site emits for this route. */
  description: string;
  /** False when the route (or the whole site) asks search engines not to index it. */
  indexable: boolean;
  /** JSON-LD `@type` values emitted on this route. */
  schemaTypes: string[];
  /** Headings in render order as plain text (the home page starts with the hero headline). */
  headings: string[];
  words: number;
  /** Question-and-answer entries published as FAQPage structured data on this route. */
  faqItems: number;
  imagesWithoutAlt: number;
  sections: SectionFacts[];
}

/** What the home page's business block (Organization / LocalBusiness JSON-LD) carries. */
export interface IdentityFacts {
  hasBlock: boolean;
  hasContact: boolean;
  hasAddress: boolean;
}

export interface SiteFacts {
  /** Normalized site address ("https://example.com"); "" when none is set. */
  baseUrl: string;
  /** Host of the site address without a leading "www."; "" when none is set. */
  domain: string;
  /** Business name, falling back to the page title. */
  name: string;
  language: string;
  languages: string[];
  /** Town or city the business or event is in; "" when unknown. */
  locality: string;
  focusKeyword: string;
  keywords: string[];
  identity: IdentityFacts;
  /** Home first, then every published sub-page. */
  routes: RouteFacts[];
}

/** Section types whose content is code, an embed or app-only UI rather than page text. */
const NO_TEXT_TYPES: ReadonlySet<Section["type"]> = new Set<Section["type"]>([
  "script",
  "shortcode",
  "ticket_tailor",
  "spotify",
  "metadata",
  "empty",
]);

/** Content keys whose string values are words a visitor reads. */
const TEXT_KEY =
  /(title|subtitle|text|label|description|name|caption|quote|content|question|answer|heading|tagline|address|city|country|styles|instructors|djs|dresscode|features)$/i;
/** Keys the rule above matches that are not text on the page. */
const NOT_TEXT_KEY = /(alttext|alt_text|filename|scriptcontent|shortcodecontent)$/i;
/** A value that is a single address, anchor or colour rather than words. */
const DATA_TOKEN = /^(https?:\/\/\S+|\/\S*|#[\w-]*|mailto:\S+|tel:\S+)$/i;
const EXCERPT_LENGTH = 160;
/** The staff app's route: the export serves the organizer screen there, never a content page. */
const STAFF_ROUTE_SLUG = "manage";

function collectText(value: unknown, key: string, out: string[]): void {
  if (typeof value === "string") {
    if (!TEXT_KEY.test(key) || NOT_TEXT_KEY.test(key)) return;
    const text = visibleText(value);
    if (text && !DATA_TOKEN.test(text)) out.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, key, out);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [childKey, child] of Object.entries(value)) collectText(child, childKey, out);
  }
}

function sectionBodyText(section: Section): string {
  if (NO_TEXT_TYPES.has(section.type)) return "";
  const parts: string[] = [];
  if (section.show_subtitle !== false) {
    const subtitle = visibleText(section.description);
    if (subtitle) parts.push(subtitle);
  }
  collectText(section.content, "", parts);
  return parts.join(" ");
}

function countImagesWithoutAlt(section: Section): number {
  if (section.type === "image") {
    return section.content.image && !visibleText(section.content.altText) ? 1 : 0;
  }
  if (section.type === "enhanced_gallery") {
    return (section.content.enhancedGalleryImages ?? []).filter((image) => !visibleText(image.altText)).length;
  }
  return 0;
}

function sectionFacts(section: Section): SectionFacts {
  const heading = visibleText(section.label);
  const body = sectionBodyText(section);
  return {
    id: section.id,
    type: section.type,
    heading,
    words: countWords(heading) + countWords(body),
    excerpt: body.length > EXCERPT_LENGTH ? `${body.slice(0, EXCERPT_LENGTH).trimEnd()}…` : body,
  };
}

function schemaTypes(schemas: Record<string, unknown>[]): string[] {
  return schemas.map((schema) => schema["@type"]).filter((type): type is string => typeof type === "string");
}

function faqItemCount(schemas: Record<string, unknown>[]): number {
  const faq = schemas.find((schema) => schema["@type"] === "FAQPage");
  return Array.isArray(faq?.mainEntity) ? faq.mainEntity.length : 0;
}

/**
 * The business block is the Organization / LocalBusiness one: not the WebSite or FAQPage
 * block, and not an event (which carries a start date and describes the festival instead).
 */
function identityFacts(schemas: Record<string, unknown>[]): IdentityFacts {
  const block = schemas.find((schema) => {
    const type = schema["@type"];
    return typeof type === "string" && type !== "WebSite" && type !== "FAQPage" && !("startDate" in schema);
  });
  return {
    hasBlock: block !== undefined,
    hasContact: Boolean(block?.telephone ?? block?.email),
    hasAddress: Boolean(block?.address),
  };
}

interface PublishedHead {
  title: string;
  description: string;
  indexable: boolean;
  schemas: Record<string, unknown>[];
}

/**
 * The head the export bakes for a route: the same precedence as `buildRouteHead`'s home and
 * sub-page branches (see the file header for why it is not imported).
 */
function publishedHead(page: Page, slug: string | null, routeSections: Section[], baseUrl: string): PublishedHead {
  const language = page.default_language || "en";
  const schemas = buildSchemaOrgSchemas({
    page,
    sections: routeSections,
    logo: page.logo ?? SDC_DEFAULTS.logo,
    currentLanguage: language,
    enabledLanguages: page.enabled_languages?.length ? page.enabled_languages : [language],
    origin: baseUrl,
  });
  const siteIndexable = page.robots_index !== false;

  if (slug === null) {
    return {
      title: toStr(page.title) || "Website",
      description: toStr(page.seo_description, toStr(page.tagline)),
      indexable: siteIndexable,
      schemas,
    };
  }

  // The sub-page's "main" section: the shown section that claims the slug as its own page.
  const mainSection = (page.sections ?? []).find(
    (section) => section.page_slug === slug && section.show && sectionOwnsPageUrl(section),
  );
  const fields = subPageHeadFields(page, mainSection);
  const pageNode = mainSection?.type === "metadata" ? mainSection.content : undefined;
  const ownNoindex = isAdvancedSeoEnabled(pageNode) && pageNode?.noindex === true;
  return {
    title: fields.title ?? "",
    description: fields.description ?? "",
    indexable: siteIndexable && !ownNoindex,
    schemas,
  };
}

function routeFacts(page: Page, slug: string | null, baseUrl: string): { facts: RouteFacts; schemas: Record<string, unknown>[] } {
  const path = slug === null ? "/" : `/${slug}`;
  const routeSections = sectionsForRoute(page.sections ?? [], slug);
  const head = publishedHead(page, slug, routeSections, baseUrl);
  // What visitors see: app-only sections render nothing while app mode (or their plugin) is off,
  // so they count neither words nor headings. The head above keeps the export's own inputs.
  const sections = withRenderableTypes(routeSections, page).map((section) => ({
    section,
    facts: sectionFacts(section),
  }));

  const headings = sections.map(({ facts }) => facts.heading).filter(Boolean);
  let words = sections.reduce((sum, { facts }) => sum + facts.words, 0);
  let imagesWithoutAlt = sections.reduce((sum, { section }) => sum + countImagesWithoutAlt(section), 0);

  if (slug === null) {
    // The home page opens with the hero: its headline is the page's H1.
    const headline = visibleText(page.title);
    if (headline) headings.unshift(headline);
    words += countWords(headline) + countWords(visibleText(page.tagline));
    if (page.hero_image && !visibleText(page.hero_image_alt)) imagesWithoutAlt += 1;
    if (page.logo && !visibleText(page.logo_alt)) imagesWithoutAlt += 1;
  }

  return {
    facts: {
      path,
      title: head.title,
      description: head.description,
      indexable: head.indexable,
      schemaTypes: schemaTypes(head.schemas),
      headings,
      words,
      faqItems: faqItemCount(head.schemas),
      imagesWithoutAlt,
      sections: sections.map(({ facts }) => facts),
    },
    schemas: head.schemas,
  };
}

/** Published sub-page slugs, in page order, each once. */
function subPageSlugs(sections: Section[]): string[] {
  const slugs = publishedSections(sections)
    .filter((section) => sectionOwnsPageUrl(section))
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((section) => section.page_slug)
    .filter((slug): slug is string => Boolean(slug) && slug !== STAFF_ROUTE_SLUG);
  return [...new Set(slugs)];
}

export function collectSiteFacts(page: Page): SiteFacts {
  const baseUrl = normalizeSiteBaseUrl(page.canonical_url);
  const language = page.default_language || "en";
  const home = routeFacts(page, null, baseUrl);
  const subPages = subPageSlugs(page.sections ?? []).map((slug) => routeFacts(page, slug, baseUrl).facts);
  // "Valencia, Spain" → "Valencia": the town is what people add to a search.
  const locality = (page.business_locality ?? page.location_text ?? "").split(",")[0]?.trim() ?? "";

  return {
    baseUrl,
    domain: baseUrl ? hostOf(baseUrl) : "",
    name: (page.business_name ?? "").trim() || visibleText(page.title),
    language,
    languages: page.enabled_languages?.length ? page.enabled_languages : [language],
    locality,
    focusKeyword: (page.focus_keyword ?? "").trim(),
    keywords: (page.seo_keywords ?? "")
      .split(",")
      .map((keyword) => keyword.trim())
      .filter(Boolean),
    identity: identityFacts(home.schemas),
    routes: [home.facts, ...subPages],
  };
}
