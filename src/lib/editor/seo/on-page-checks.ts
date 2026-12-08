/**
 * @file on-page-checks.ts
 * @description The free half of the Search & AI visibility check: grades the facts from
 * `site-facts.ts` (what the page publishes) with fixed rules, no network and no model. Each
 * check returns a status and an English `detail` sentence carrying the specifics; the detail
 * goes into the prompt (`visibility-prompt.ts`) so the assistant fixes real findings instead
 * of re-auditing the page, and the panel shows a translated label per check id.
 */
import type { RouteFacts, SiteFacts } from "./site-facts";
import { foldText } from "./text-utils";

export type CheckStatus = "pass" | "warn" | "fail";

export type OnPageCheckId =
  | "site-address"
  | "indexable"
  | "focus-keyword"
  | "home-description"
  | "brand-in-title"
  | "business-identity"
  | "faq"
  | "thin-pages"
  | "duplicate-titles"
  | "duplicate-descriptions"
  | "image-alt";

export interface OnPageCheck {
  id: OnPageCheckId;
  status: CheckStatus;
  /** The number behind the status (pages, images, characters), when it has one. */
  count?: number;
  /** English sentence with the specifics, written for the prompt. */
  detail: string;
}

/** A page with fewer words than this gives a search engine or an assistant little to quote. */
export const THIN_PAGE_WORDS = 120;
export const DESCRIPTION_MIN = 70;
export const DESCRIPTION_MAX = 160;
/** Fewer question-and-answer entries than this is too few to count as a FAQ. */
export const FAQ_MIN_ITEMS = 3;

/** How many of `values` (ignoring empty ones) also appear on another route. */
function sharedCount(values: string[]): number {
  const seen = new Map<string, number>();
  for (const value of values) {
    const key = foldText(value);
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return values.filter((value) => (seen.get(foldText(value)) ?? 0) > 1).length;
}

function paths(routes: RouteFacts[], limit = 6): string {
  const shown = routes.slice(0, limit).map((route) => route.path);
  return routes.length > limit ? `${shown.join(", ")} and ${String(routes.length - limit)} more` : shown.join(", ");
}

export function runOnPageChecks(facts: SiteFacts): OnPageCheck[] {
  const home = facts.routes[0];
  const indexable = facts.routes.filter((route) => route.indexable);
  const checks: OnPageCheck[] = [];

  checks.push(
    facts.baseUrl
      ? { id: "site-address", status: "pass", detail: `The site address is ${facts.baseUrl}.` }
      : {
          id: "site-address",
          status: "fail",
          detail: "No site address (canonical URL) is set, so the site publishes no sitemap and no canonical links.",
        },
  );

  checks.push(
    home?.indexable
      ? { id: "indexable", status: "pass", detail: "Search engines are allowed to index the site." }
      : { id: "indexable", status: "fail", detail: "The site asks search engines not to index it (noindex)." },
  );

  checks.push(
    facts.focusKeyword
      ? { id: "focus-keyword", status: "pass", detail: `The focus keyword is "${facts.focusKeyword}".` }
      : { id: "focus-keyword", status: "warn", detail: "No focus keyword is set." },
  );

  const descriptionLength = home?.description.length ?? 0;
  checks.push({
    id: "home-description",
    count: descriptionLength,
    status:
      descriptionLength === 0
        ? "fail"
        : descriptionLength < DESCRIPTION_MIN || descriptionLength > DESCRIPTION_MAX
          ? "warn"
          : "pass",
    detail:
      descriptionLength === 0
        ? "The home page has no meta description."
        : `The home page meta description is ${String(descriptionLength)} characters (recommended ${String(DESCRIPTION_MIN)}-${String(DESCRIPTION_MAX)}).`,
  });

  const homeTitle = home?.title ?? "";
  const brandInTitle = !facts.name || foldText(homeTitle).includes(foldText(facts.name));
  checks.push({
    id: "brand-in-title",
    status: brandInTitle ? "pass" : "warn",
    detail: brandInTitle
      ? `The home page title is "${homeTitle}".`
      : `The home page title is "${homeTitle}". It does not contain the business name "${facts.name}".`,
  });

  const { hasBlock, hasContact, hasAddress } = facts.identity;
  const missingIdentity = [!hasContact && "a phone number or email", !hasAddress && "an address"].filter(Boolean);
  checks.push({
    id: "business-identity",
    status: !hasBlock ? "fail" : missingIdentity.length > 0 ? "warn" : "pass",
    detail: !hasBlock
      ? "The site publishes no business structured data (no business name is set in the footer details)."
      : missingIdentity.length > 0
        ? `The business structured data is missing ${missingIdentity.join(" and ")}.`
        : "The business structured data has a name, a contact and an address.",
  });

  const faqItems = facts.routes.reduce((sum, route) => sum + route.faqItems, 0);
  checks.push({
    id: "faq",
    count: faqItems,
    status: faqItems >= FAQ_MIN_ITEMS ? "pass" : "warn",
    detail:
      faqItems === 0
        ? "No page publishes question-and-answer (FAQ) content."
        : `The site publishes ${String(faqItems)} question-and-answer entr${faqItems === 1 ? "y" : "ies"} as FAQ structured data.`,
  });

  const thin = indexable.filter((route) => route.words < THIN_PAGE_WORDS);
  checks.push({
    id: "thin-pages",
    count: thin.length,
    status: thin.length > 0 ? "warn" : "pass",
    detail:
      thin.length > 0
        ? `${String(thin.length)} of ${String(indexable.length)} pages have fewer than ${String(THIN_PAGE_WORDS)} words: ${paths(thin)}.`
        : `Every page has at least ${String(THIN_PAGE_WORDS)} words.`,
  });

  const duplicateTitles = sharedCount(indexable.map((route) => route.title));
  checks.push({
    id: "duplicate-titles",
    count: duplicateTitles,
    status: duplicateTitles > 0 ? "warn" : "pass",
    detail:
      duplicateTitles > 0
        ? `${String(duplicateTitles)} pages share their title with another page.`
        : "Every page has its own title.",
  });

  const duplicateDescriptions = sharedCount(indexable.map((route) => route.description));
  checks.push({
    id: "duplicate-descriptions",
    count: duplicateDescriptions,
    status: duplicateDescriptions > 0 ? "warn" : "pass",
    detail:
      duplicateDescriptions > 0
        ? `${String(duplicateDescriptions)} pages share their meta description with another page (a sub-page without its own text uses the home page's).`
        : "Every page has its own meta description.",
  });

  const imagesWithoutAlt = facts.routes.reduce((sum, route) => sum + route.imagesWithoutAlt, 0);
  checks.push({
    id: "image-alt",
    count: imagesWithoutAlt,
    status: imagesWithoutAlt > 0 ? "warn" : "pass",
    detail:
      imagesWithoutAlt > 0
        ? `${String(imagesWithoutAlt)} image${imagesWithoutAlt === 1 ? " has" : "s have"} no alt text.`
        : "Every image has alt text.",
  });

  return checks;
}
