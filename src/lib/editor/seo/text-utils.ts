/**
 * @file text-utils.ts
 * @description The small text helpers the Search & AI visibility check shares: plain text out
 * of rich text, word counts, accent-free comparison and a URL's host. A leaf module with no
 * page-model imports, so the part of the check the Analytics tab loads up front (the stored
 * answer and its schema) does not pull the page analysis in with it.
 */
import { toPlainText } from "@/lib/public/rich-text";

/**
 * Plain text of a rich-text or plain value, keeping words in separate blocks apart
 * (`toPlainText` alone would glue "<p>a</p><p>b</p>" into "ab").
 */
export function visibleText(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const withoutCode = value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  return toPlainText(withoutCode.replace(/<\/?(p|li|ul|ol|h[1-6]|div|br|tr|td|th|blockquote)\b[^>]*>/gi, " "));
}

/** Whitespace-separated words; 0 for blank text. */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Lower-case, accent-free form for "does this text contain that name" comparisons. */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// One rule for "which site is this URL on", shared with the Claude connector.
export { hostOf } from "@shared/visibility-report";
