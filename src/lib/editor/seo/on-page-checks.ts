/**
 * @file on-page-checks.ts
 * @description Checks on every published page of the website, for the "Details" of the Search & AI
 * visibility panel: grades the facts from `site-facts.ts` (what the website publishes) with fixed
 * rules, no network and no model. What the SEO score already grades on the home page (its title,
 * description, focus keyword, address and indexing) is not repeated here.
 */
import type { SiteFacts } from "./site-facts";
import { foldText } from "./text-utils";

export type CheckStatus = "pass" | "warn" | "fail";

export type OnPageCheckId =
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
  /** The number behind the status (pages, images, questions), when it has one. */
  count?: number;
}

/** A page with fewer words than this gives a search engine or an assistant little to quote. */
export const THIN_PAGE_WORDS = 120;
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

/** A check that passes while nothing is counted against it. */
const none = (id: OnPageCheckId, count: number): OnPageCheck => ({ id, count, status: count > 0 ? "warn" : "pass" });

export function runOnPageChecks(facts: SiteFacts): OnPageCheck[] {
  const indexable = facts.routes.filter((route) => route.indexable);
  const { hasBlock, hasContact, hasAddress } = facts.identity;
  const faqItems = facts.routes.reduce((sum, route) => sum + route.faqItems, 0);
  return [
    {
      id: "brand-in-title",
      status: !facts.name || foldText(facts.routes[0]?.title ?? "").includes(foldText(facts.name)) ? "pass" : "warn",
    },
    { id: "business-identity", status: !hasBlock ? "fail" : hasContact && hasAddress ? "pass" : "warn" },
    { id: "faq", count: faqItems, status: faqItems >= FAQ_MIN_ITEMS ? "pass" : "warn" },
    none("thin-pages", indexable.filter((route) => route.words < THIN_PAGE_WORDS).length),
    none("duplicate-titles", sharedCount(indexable.map((route) => route.title))),
    none("duplicate-descriptions", sharedCount(indexable.map((route) => route.description))),
    none("image-alt", facts.routes.reduce((sum, route) => sum + route.imagesWithoutAlt, 0)),
  ];
}
