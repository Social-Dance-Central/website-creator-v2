/**
 * @file format.ts
 * @description Small shared formatters for editor-chrome (sidebar) text. Editor-only —
 * these strings are chrome, never exported to a published site.
 */

import { i18nextEditor } from "@/i18n/i18n";

/**
 * `"3 sections"` / `"1 section"` / `"0 sections"`. Pass `zero` to render a word instead
 * of "0 noun(s)" at count 0 (e.g. `pluralize(0, "button", { zero: "None" })` → "None").
 * Pass `plural` for irregular plurals; otherwise the plural is `noun + "s"`.
 */
export function pluralize(
  count: number,
  noun: string,
  opts?: { zero?: string; plural?: string },
): string {
  if (count === 0 && opts?.zero !== undefined) return opts.zero;
  const word = count === 1 ? noun : opts?.plural ?? `${noun}s`;
  return `${String(count)} ${word}`;
}

/**
 * The editor's one "how long ago" text: "just now", "5m ago", "3h ago" or "2d ago", in the
 * editor language. Used by the backup indicator and the backup recovery dialog.
 */
export function relativeTime(from: Date, now: number = Date.now()): string {
  const seconds = Math.floor((now - from.getTime()) / 1000);
  if (seconds < 45) return i18nextEditor.t("just now");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return i18nextEditor.t("{{minutes}}m ago", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return i18nextEditor.t("{{hours}}h ago", { hours });
  return i18nextEditor.t("{{days}}d ago", { days: Math.floor(hours / 24) });
}
