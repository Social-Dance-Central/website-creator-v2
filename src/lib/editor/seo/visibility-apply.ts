/**
 * @file visibility-apply.ts
 * @description Which fields a proposed change from the Search & AI visibility check may write,
 * and how a proposal is checked before the owner can apply it. A change names its target as
 * `page.<field>` (the fields in `PAGE_TARGETS`), `section:<id>.label` / `section:<id>.description`
 * (a section's heading or subtitle) or `manual` (an edit the owner makes by hand in the editor:
 * a new section, an FAQ, a new page; the prompt forbids advice outside the editor, such as
 * listings on other sites). `resolveChange` turns one into
 * something the panel can show and apply, or says why it cannot: an unknown target, a missing
 * or over-long value, a section that no longer exists. Nothing is truncated or guessed. The
 * same table is printed into the prompt (`visibility-prompt.ts`) so the assistant only proposes
 * targets that exist.
 */
import type { Page, Section } from "@/types";
import { SEARCH_SETUP_LIMITS } from "@shared/search-setup";
import type { ReportChange } from "./visibility-report";
import { visibleText } from "./text-utils";

interface PageTarget {
  /** Longest value accepted, in characters. */
  max: number;
  /** What the field is, in the prompt's words. */
  what: string;
}

/**
 * Page fields a proposal may write. `title` is listed because the home page's `<title>` is the
 * headline itself (`buildRouteHead`), not `seo_title`.
 */
export const PAGE_TARGETS = {
  seo_description: { max: 160, what: "Meta description of the home page: the snippet under the link in search results" },
  title: { max: 70, what: "Home page headline (the H1). It is also the home page's <title>" },
  tagline: { max: 300, what: "The line under the home page headline" },
  seo_title: {
    max: SEARCH_SETUP_LIMITS.seo_title,
    what: 'Site name: the suffix of every sub-page title ("Page | Site name"), the heading of llms.txt and the name in structured data. It does NOT change the home page <title>',
  },
  og_title: { max: 90, what: "Title shown when the home page is shared on social media or in a chat" },
  og_description: { max: 200, what: "Description shown when the home page is shared" },
  focus_keyword: { max: SEARCH_SETUP_LIMITS.focus_keyword, what: "The main search phrase the site wants to be found for" },
  seo_keywords: { max: SEARCH_SETUP_LIMITS.seo_keywords, what: "Other search phrases, comma-separated" },
  business_description: { max: 300, what: "Business description, shown in the footer and in structured data" },
} as const satisfies Record<string, PageTarget>;

export type PageTargetField = keyof typeof PAGE_TARGETS;

export const SECTION_TARGETS = {
  label: { max: 120, what: "the section's heading" },
  description: { max: 300, what: "the section's subtitle" },
} as const satisfies Record<string, PageTarget>;

export type SectionTargetField = keyof typeof SECTION_TARGETS;

export const MANUAL_TARGET = "manual";

export type ChangeProblem = "unknown-target" | "missing-value" | "too-long" | "unknown-section";

export type ResolvedChange =
  | { kind: "page"; field: PageTargetField; current: string; value: string }
  | { kind: "section"; sectionId: string; field: SectionTargetField; sectionLabel: string; current: string; value: string }
  | { kind: "manual"; title: string }
  | { kind: "invalid"; problem: ChangeProblem; max?: number };

function isPageTarget(field: string): field is PageTargetField {
  return Object.hasOwn(PAGE_TARGETS, field);
}

function isSectionTarget(field: string): field is SectionTargetField {
  return Object.hasOwn(SECTION_TARGETS, field);
}

/**
 * The proposed text as plain words: markup is stripped and whitespace collapsed, so a pasted
 * answer can never put tags into a field, whatever page the assistant read them on.
 */
function checkedValue(change: ReportChange, max: number): { value: string } | { problem: ChangeProblem; max?: number } {
  // `visibleText` strips tags, then decodes entities, so "&lt;a&gt;" would come out as a real tag.
  // Angle brackets never belong in these fields: drop them, so what is shown is what is applied.
  const value = visibleText(change.value).replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  if (!value) return { problem: "missing-value" };
  if (Array.from(value).length > max) return { problem: "too-long", max };
  return { value };
}

export function resolveChange(page: Page, change: ReportChange): ResolvedChange {
  const target = change.target.trim();
  if (target === MANUAL_TARGET) {
    return { kind: "manual", title: visibleText(change.title ?? change.value) };
  }

  if (target.startsWith("page.")) {
    const field = target.slice("page.".length);
    if (!isPageTarget(field)) return { kind: "invalid", problem: "unknown-target" };
    const checked = checkedValue(change, PAGE_TARGETS[field].max);
    if ("problem" in checked) return { kind: "invalid", ...checked };
    return { kind: "page", field, current: visibleText(page[field]), value: checked.value };
  }

  const sectionTarget = /^section:([^.\s]+)\.(\w+)$/.exec(target);
  if (sectionTarget) {
    const [, sectionId = "", field = ""] = sectionTarget;
    if (!isSectionTarget(field)) return { kind: "invalid", problem: "unknown-target" };
    const section: Section | undefined = (page.sections ?? []).find((candidate) => candidate.id === sectionId);
    if (!section) return { kind: "invalid", problem: "unknown-section" };
    const checked = checkedValue(change, SECTION_TARGETS[field].max);
    if ("problem" in checked) return { kind: "invalid", ...checked };
    return {
      kind: "section",
      sectionId,
      field,
      sectionLabel: visibleText(section.label),
      current: visibleText(section[field]),
      value: checked.value,
    };
  }

  return { kind: "invalid", problem: "unknown-target" };
}

/** True once the page already carries the proposed value. */
export function isApplied(resolved: ResolvedChange): boolean {
  return (resolved.kind === "page" || resolved.kind === "section") && resolved.current === resolved.value;
}
