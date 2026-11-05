/**
 * @file PanelCallout.tsx
 * @description The one boxed warning / alert / notice in an editor panel body: a bordered, tinted
 * box with an optional icon, for "this needs your attention" content that a `PanelNote` line is too
 * quiet for (a non-square favicon, a missing canonical URL, a one-time secret, a temporary address,
 * a destructive bulk action). Same radius, padding and `--chrome-help-size` text everywhere, so the
 * boxes never drift apart. Tones: `warn` (amber), `danger` (red) and `info` (accent). The body text
 * is always `text-chrome-ink` (the tone colours are too low-contrast for sentences); only the icon and
 * the optional `lead` line take the tone colour.
 *
 * - `icon`: a lucide icon; default `AlertTriangle` (`Info` for `info`); `false` for none.
 * - `lead`: a bold first line beside the icon, with `children` as the body below it.
 * - `role`: pass `"alert"` when the box appears in response to what the user just did; none otherwise.
 * Chrome-only tokens. Guarded by `panel-note-guard.test.ts` (no hand-rolled `border-chrome-warn
 * bg-chrome-warn-bg` clusters in the editor).
 */

import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { AlertTriangle, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type PanelCalloutTone = "warn" | "danger" | "info";

const BOX_CLASS: Record<PanelCalloutTone, string> = {
  warn: "border-chrome-warn bg-chrome-warn-bg",
  danger: "border-chrome-danger bg-chrome-danger-bg",
  info: "border-chrome-accent bg-chrome-accent-bg",
};

const ACCENT_CLASS: Record<PanelCalloutTone, string> = {
  warn: "text-chrome-warn",
  danger: "text-chrome-danger",
  info: "text-chrome-accent-ink",
};

const DEFAULT_ICON: Record<PanelCalloutTone, LucideIcon> = {
  warn: AlertTriangle,
  danger: AlertTriangle,
  info: Info,
};

export type PanelCalloutProps = Omit<ComponentPropsWithoutRef<"div">, "children"> & {
  tone?: PanelCalloutTone;
  icon?: LucideIcon | false;
  lead?: ReactNode;
  children?: ReactNode;
};

export function PanelCallout({ tone = "warn", icon, lead, className, children, ...rest }: PanelCalloutProps) {
  const Icon = icon === false ? null : (icon ?? DEFAULT_ICON[tone]);
  const iconEl = Icon ? <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", ACCENT_CLASS[tone])} aria-hidden /> : null;
  return (
    <div
      className={cn(
        "space-y-2 rounded-chrome border p-3 text-[length:var(--chrome-help-size)] text-chrome-ink",
        BOX_CLASS[tone],
        className,
      )}
      {...rest}
    >
      {lead !== undefined ? (
        <>
          <p className={cn("flex items-start gap-2 font-semibold", ACCENT_CLASS[tone])}>
            {iconEl}
            {lead}
          </p>
          {children}
        </>
      ) : iconEl ? (
        <div className="flex items-start gap-2">
          {iconEl}
          <div className="min-w-0 space-y-1">{children}</div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
