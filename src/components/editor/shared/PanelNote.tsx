/**
 * @file PanelNote.tsx
 * @description The one helper / note line in an editor panel body: the small
 * secondary text under a control group, an empty-state hint, an inline status or
 * a blocking reason. It uses the chrome kit's `--chrome-help-size` token (the same
 * size as `FieldRow` help) and the kit's ink colours, so panels never hard-code
 * `text-[11px] text-chrome-ink-*` themselves. Tones mirror the literals the panels
 * already used: `muted` (ink-3, the default helper), `strong` (ink-2, a lead-in
 * sentence) and `danger` (an error). `as` picks the element (`p` by default, `span`
 * / `div` for inline or wrapper cases); every other prop (`id`, `role`,
 * `data-testid`, `className`) passes through. For a non-text element that must
 * share the style (a `<ul>`, `<details>`) use `panelNoteClass(tone)`. Chrome-only
 * tokens.
 */

import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/utils";

export type PanelNoteTone = "muted" | "strong" | "danger";

const TONE_CLASS: Record<PanelNoteTone, string> = {
  muted: "text-chrome-ink-3",
  strong: "text-chrome-ink-2",
  danger: "text-chrome-danger",
};

/** The class cluster behind <PanelNote>; reuse it only on elements PanelNote can't be. */
export function panelNoteClass(tone: PanelNoteTone = "muted"): string {
  return `text-[length:var(--chrome-help-size)] ${TONE_CLASS[tone]}`;
}

export type PanelNoteProps = ComponentPropsWithoutRef<"p"> & {
  tone?: PanelNoteTone;
  as?: "p" | "span" | "div";
};

export function PanelNote({ tone = "muted", as: Tag = "p", className, ...rest }: PanelNoteProps) {
  return <Tag className={cn(panelNoteClass(tone), className)} {...rest} />;
}
