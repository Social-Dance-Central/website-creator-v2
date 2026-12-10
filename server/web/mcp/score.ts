/**
 * @file server/web/mcp/score.ts
 * @description The editor's "SEO score & preview" (server/shared/seo-score.ts) as Claude reads it:
 * the score of the live draft, what is still open and how to close it, and, after `edit_draft`, the
 * new score. The texts come from the draft's own fields, so the score counts edits that are not
 * published yet, as the editor's ring does; the pictures, the icon and the address come from the
 * saved website (`site-facts.ts`). Claude is told to write for a person first: points are never a
 * reason to drop a fact, pad a text or repeat a phrase.
 */
import { toPlainText } from "../../shared/plain-text.js";
import type { DraftField } from "../../shared/draft-fields.js";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  TITLE_MAX,
  TITLE_MIN,
  scoreSeo,
  type SeoCheck,
  type SeoScore,
} from "../../shared/seo-score.js";
import type { SiteFacts } from "./site-facts.js";

/** The draft fields the score is made of. */
const SCORED_TARGETS = new Set(
  ["home_seo_title", "title", "tagline", "seo_description", "focus_keyword", "hero_image_alt", "logo_alt", "og_title", "og_description"].map((key) => `page.${key}`),
);

export function changesScore(targets: readonly string[]): boolean {
  return targets.some((target) => SCORED_TARGETS.has(target));
}

/** The score of the draft as these fields have it. */
export function draftScore(fields: readonly Pick<DraftField, "target" | "value">[], facts: SiteFacts): SeoScore {
  const values = new Map(fields.map((field) => [field.target, toPlainText(field.value)]));
  const text = (key: string) => values.get(`page.${key}`) ?? "";
  return scoreSeo({
    title: text("home_seo_title") || text("title"),
    headline: text("title"),
    description: text("seo_description"),
    tagline: text("tagline"),
    focusKeyword: text("focus_keyword"),
    hasHeroImage: facts.hasHeroImage,
    heroImageAlt: text("hero_image_alt"),
    hasLogo: facts.hasLogo,
    logoAlt: text("logo_alt"),
    hasShareImage: facts.hasShareImage,
    hasFavicon: facts.hasFavicon,
    hasSiteAddress: facts.site !== "",
    indexable: facts.indexable,
    hasShareText: text("og_title") !== "" || text("og_description") !== "",
  });
}

const range = (min: number, max: number) => `${String(min)} to ${String(max)} characters`;

/** How to close one open check; null for what only the owner can do. */
function howToFix(check: SeoCheck): string | null {
  switch (check.id) {
    case "title-length":
      return `The title in Google has ${String(check.length ?? 0)} characters; ${range(TITLE_MIN, TITLE_MAX)} show whole. Write it in \`page.home_seo_title\`. Leave it longer rather than drop a service or a fact, and shorter rather than pad it.`;
    case "title-keyword":
      return "The title in Google does not hold every word of the focus keyword. Write it in `page.home_seo_title`.";
    case "description-length":
      return `\`page.seo_description\` has ${String(check.length ?? 0)} characters; aim for ${range(DESCRIPTION_MIN, DESCRIPTION_MAX)}.`;
    case "description-keyword":
      return "`page.seo_description` does not hold every word of the focus keyword.";
    case "hero-alt":
      return "`page.hero_image_alt` is empty: say what the picture shows, only as far as the website's texts tell you.";
    case "logo-alt":
      return "`page.logo_alt` is empty: the business name is enough.";
    case "share-text":
      return "`page.og_title` and `page.og_description` are empty: what people see when the website is shared in a chat.";
    default:
      return null;
  }
}

/** What only the owner can do, in the words to tell them. */
function forTheOwner(check: SeoCheck): string | null {
  switch (check.id) {
    case "visible-keyword":
      return "the focus keyword's words in the headline or the line under it (visitors see that text, so leave it alone; mention it only as an idea)";
    case "share-image":
      return "an image for social media (Analytics → Social media sharing)";
    case "favicon":
      return "a favicon, the small icon of the browser tab (Analytics → Social media sharing)";
    case "site-address":
      return "the website's address (Analytics → Search engine optimization → Canonical URL)";
    case "indexable":
      return "letting search engines show the website (Analytics → Search engine crawling)";
    default:
      return null;
  }
}

/** What is still open in the score, one line per check with the points it would add. */
function openLines(score: SeoScore, focusKeyword: string): string[] {
  const open = score.checks.filter((check) => check.points < check.max);
  const yours = open.flatMap((check) => {
    const fix = howToFix(check);
    return fix ? [`- ${fix} (+${String(check.max - check.points)})`] : [];
  });
  const owners = open.flatMap((check) => forTheOwner(check) ?? []);
  return [
    ...(focusKeyword ? [] : ["- `page.focus_keyword` is empty, and the checks on the title and the description need it: set it first."]),
    ...yours,
    ...(owners.length > 0 ? [`- Only the owner can add: ${owners.join("; ")}.`] : []),
  ];
}

const keywordOf = (fields: readonly Pick<DraftField, "target" | "value">[]) =>
  toPlainText(fields.find((field) => field.target === "page.focus_keyword")?.value).trim();

/** The score section of a brief: today's score of the draft and how to raise it. */
export function scoreBrief(fields: readonly Pick<DraftField, "target" | "value">[], facts: SiteFacts): string {
  const score = draftScore(fields, facts);
  const open = openLines(score, keywordOf(fields));
  return [
    `## SEO score & preview: ${String(score.total)} of 100`,
    "The owner sees this score in the editor (Analytics tab), with a picture of the website's result in Google made of `page.home_seo_title` (the headline while that is empty) and `page.seo_description`. A text holds the focus keyword when it has all its words, in any order: write a natural sentence, never a list of words.",
    ...(open.length > 0 ? ["Still open, with the points each adds:", ...open] : ["Nothing is open."]),
  ].join("\n");
}

/** One paragraph after an edit: the score before and now, and what is still open. */
export function scoreAfterEdits(
  before: readonly Pick<DraftField, "target" | "value">[],
  applied: readonly { target: string; after: string }[],
  facts: SiteFacts,
): string {
  const changed = new Map(applied.map((edit) => [edit.target, edit.after]));
  const now = before.map((field) => ({ target: field.target, value: changed.get(field.target) ?? field.value }));
  const score = draftScore(now, facts);
  const open = openLines(score, keywordOf(now));
  return [
    `SEO score & preview: ${String(draftScore(before, facts).total)} before, ${String(score.total)} of 100 now.${open.length > 0 ? " Still open:" : ""}`,
    ...open,
  ].join("\n");
}
