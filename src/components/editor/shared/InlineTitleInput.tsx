/**
 * @file InlineTitleInput.tsx
 * @description The borderless, bold, 26px inline text input used as an item's
 * title/label field inside repeatable-list rows (Details items, Downloads files,
 * Form options, Footer links). Extracted from the identical class cluster that was
 * inlined at five call sites. Forwards every `Input` prop (value/onChange/
 * placeholder/aria-label/onKeyDown/onPaste/…); the fixed chrome styling is baked in
 * and merged ahead of any caller `className`, so rendering is unchanged. Chrome-only.
 */

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const INLINE_TITLE_CLASS =
  "h-[26px] border-0 bg-transparent px-0 text-[13px] font-semibold text-chrome-ink shadow-none focus-visible:ring-2 focus-visible:ring-chrome-ring";

export function InlineTitleInput({ className, ...props }: ComponentProps<typeof Input>) {
  return <Input className={cn(INLINE_TITLE_CLASS, className)} {...props} />;
}
