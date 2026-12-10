/**
 * @file visibility-apply.ts
 * @description Which fields a proposed change from the Search & AI visibility panel may write,
 * and how a proposal is checked before the owner can apply it. A change names its target as
 * `page.<field>` (the fields in `PAGE_TARGETS`) or `manual` (an edit the owner makes by hand in the
 * editor: a new section, an FAQ, a new page). Only fields that visitors do not see are listed: SEO
 * work never changes how the page looks or reads (server/shared/draft-fields.ts). `resolveChange`
 * turns one into something the panel can show and apply, or says why it cannot: an unknown target, a
 * missing or over-long value. Nothing is truncated or guessed.
 * Claude normally edits the draft itself; a result carries proposals only when it could not. The
 * connector's brief (server/web/mcp/improve.ts) names the same targets.
 */
import type { Page } from "@/types";
import { SEARCH_SETUP_LIMITS } from "@shared/search-setup";
import type { ReportChange } from "./visibility-report";
import { visibleText } from "./text-utils";

interface PageTarget {
  /** Longest value accepted, in characters. */
  max: number;
}

/** Page fields a proposal may write. */
export const PAGE_TARGETS = {
  seo_description: { max: 160 },
  home_seo_title: { max: 70 },
  seo_title: { max: SEARCH_SETUP_LIMITS.seo_title },
  og_title: { max: 90 },
  og_description: { max: 200 },
  focus_keyword: { max: SEARCH_SETUP_LIMITS.focus_keyword },
  seo_keywords: { max: SEARCH_SETUP_LIMITS.seo_keywords },
} as const satisfies Record<string, PageTarget>;

export type PageTargetField = keyof typeof PAGE_TARGETS;

export const MANUAL_TARGET = "manual";

export type ChangeProblem = "unknown-target" | "missing-value" | "too-long";

export type ResolvedChange =
  | { kind: "page"; field: PageTargetField; current: string; value: string }
  | { kind: "manual"; title: string }
  | { kind: "invalid"; problem: ChangeProblem; max?: number };

function isPageTarget(field: string): field is PageTargetField {
  return Object.hasOwn(PAGE_TARGETS, field);
}

/**
 * The proposed text as plain words: markup is stripped and whitespace collapsed, so a
 * result can never put tags into a field, whatever page the assistant read them on.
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

  return { kind: "invalid", problem: "unknown-target" };
}

/** True once the page already carries the proposed value. */
export function isApplied(resolved: ResolvedChange): boolean {
  return resolved.kind === "page" && resolved.current === resolved.value;
}
