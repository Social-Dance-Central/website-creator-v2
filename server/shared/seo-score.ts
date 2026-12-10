/**
 * @file server/shared/seo-score.ts
 * @description The 0-100 SEO score of a website's home page, as one set of rules for both sides:
 * the editor's Analytics → "SEO score & preview" (the ring, the checklist and the group's summary)
 * and the Claude connector (server/web/mcp/score.ts), which shows Claude what is still open and
 * tells it the new score after its edits. So what Claude improves is exactly what the owner sees
 * graded. Every point belongs to one check, and the checks add up to 100.
 *
 * The title graded is the one the site publishes (`buildRouteHead`): `home_seo_title`, or the home
 * page's headline while that is empty. Not `seo_title`, which only names the site on the sub-pages. A text holds the focus keyword when it
 * has every word of it, in any order and accent-blind ("Clases de bachata en Madrid" holds "clases
 * bachata madrid"): search engines read it that way, and a literal match would reward clumsy text.
 * Pure and browser-safe: allow-listed for the editor in `eslint.config.js`
 * (`EDITOR_SHARED_MODULES`), not shipped in exported sites.
 */
import { foldText } from "./search-setup.js";

export const TITLE_MIN = 50;
export const TITLE_MAX = 60;
export const DESCRIPTION_MIN = 120;
export const DESCRIPTION_MAX = 160;

/** What is graded, as plain text in one language. */
export interface SeoScoreInput {
  /** The home page's `<title>`. */
  title: string;
  /** The big headline at the top of the home page. */
  headline: string;
  /** The home page's meta description. */
  description: string;
  /** The line under the headline. */
  tagline: string;
  focusKeyword: string;
  hasHeroImage: boolean;
  heroImageAlt: string;
  hasLogo: boolean;
  logoAlt: string;
  hasShareImage: boolean;
  hasFavicon: boolean;
  hasSiteAddress: boolean;
  /** False when the owner asks search engines to leave the site out. */
  indexable: boolean;
  /** A title or description of its own for social media and chats. */
  hasShareText: boolean;
}

export type SeoCheckId =
  | "title-length"
  | "title-keyword"
  | "description-length"
  | "description-keyword"
  | "visible-keyword"
  | "hero-alt"
  | "logo-alt"
  | "share-image"
  | "favicon"
  | "site-address"
  | "indexable"
  | "share-text";

export type SeoCategory = "title" | "description" | "content" | "technical";

export interface SeoCheck {
  id: SeoCheckId;
  category: SeoCategory;
  points: number;
  max: number;
  status: "pass" | "warning" | "fail";
  /** Characters of the title or description, for the two length checks. */
  length?: number;
}

export interface SeoScore {
  total: number;
  /** Points per category, 25 at most each. */
  breakdown: Record<SeoCategory, number>;
  checks: SeoCheck[];
}

const words = (text: string): string[] => foldText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** True when `text` holds every word of `keyword` that carries meaning ("de", "en", "in" do not). */
export function holdsKeyword(text: string, keyword: string): boolean {
  const all = words(keyword);
  const meaningful = all.filter((word) => word.length > 2);
  const wanted = meaningful.length > 0 ? meaningful : all;
  if (wanted.length === 0) return false;
  const present = new Set(words(text));
  return wanted.every((word) => present.has(word));
}

export function scoreSeo(input: SeoScoreInput): SeoScore {
  const title = input.title.trim().length;
  const description = input.description.trim().length;
  const keyword = input.focusKeyword.trim();

  const held = (id: SeoCheckId, category: SeoCategory, text: string, max: number): SeoCheck => {
    const holds = holdsKeyword(text, keyword);
    return { id, category, points: holds ? max : 0, max, status: holds ? "pass" : keyword ? "fail" : "warning" };
  };
  const given = (id: SeoCheckId, category: SeoCategory, met: boolean, max: number, missing: "warning" | "fail" = "warning"): SeoCheck =>
    ({ id, category, points: met ? max : 0, max, status: met ? "pass" : missing });

  const titleFits = title >= TITLE_MIN && title <= TITLE_MAX;
  const descriptionFits = description >= DESCRIPTION_MIN && description <= DESCRIPTION_MAX;
  const checks: SeoCheck[] = [
    {
      id: "title-length",
      category: "title",
      points: titleFits ? 15 : title > 30 ? 10 : title > 0 ? 5 : 0,
      max: 15,
      status: titleFits ? "pass" : title > 0 ? "warning" : "fail",
      length: title,
    },
    held("title-keyword", "title", input.title, 10),
    {
      id: "description-length",
      category: "description",
      points: descriptionFits ? 15 : description >= 80 ? 10 : description > 0 ? 5 : 0,
      max: 15,
      status: descriptionFits ? "pass" : description >= 80 ? "warning" : "fail",
      length: description,
    },
    held("description-keyword", "description", input.description, 10),
    held("visible-keyword", "content", `${input.headline} ${input.tagline}`, 15),
    given("hero-alt", "content", !input.hasHeroImage || input.heroImageAlt.trim() !== "", 5),
    given("logo-alt", "content", !input.hasLogo || input.logoAlt.trim() !== "", 5),
    given("share-image", "technical", input.hasShareImage, 8, "fail"),
    given("favicon", "technical", input.hasFavicon, 5),
    given("site-address", "technical", input.hasSiteAddress, 4, "fail"),
    given("indexable", "technical", input.indexable, 4, "fail"),
    given("share-text", "technical", input.hasShareText, 4),
  ];
  const sum = (category: SeoCategory) =>
    checks.reduce((points, check) => points + (check.category === category ? check.points : 0), 0);
  const breakdown = { title: sum("title"), description: sum("description"), content: sum("content"), technical: sum("technical") };
  return { total: breakdown.title + breakdown.description + breakdown.content + breakdown.technical, breakdown, checks };
}
