/**
 * @file format.ts
 * @description Small shared formatters for editor-chrome (sidebar) text. Editor-only —
 * these strings are chrome, never exported to a published site.
 */

import { pad2 } from "@/lib/utils";

/** `datetime-local` input value (the editor's local time) for a Date. */
export function toLocalInput(date: Date): string {
  return `${String(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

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
