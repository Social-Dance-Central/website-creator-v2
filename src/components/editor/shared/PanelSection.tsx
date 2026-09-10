/**
 * @file PanelSection.tsx
 * @description Editor-sidebar empty-state block. Despite the filename this module
 * exports exactly one thing — the chrome-only `EmptyState` — and has one consumer,
 * EditorSidebar, which renders it for every tab with no page loaded.
 *
 * Disclosure/heading structure lives elsewhere: use <PanelList> + <PanelGroup> for
 * a panel's top-level groups and <PanelDivision> for stacked groups inside one
 * PanelGroup body. Nothing new belongs in this file.
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { FileQuestion } from "lucide-react";

/**
 * Empty-state block for a panel with nothing to show yet — a glyph in a small
 * chrome-surface circle, a title, an optional one-line explanation of what will
 * appear once the state is filled, and an optional action. Replaces bare
 * "{name} panel / No page loaded" placeholders. Chrome-only (lives under
 * [data-editor]), so it uses the chrome token layer.
 */
export function EmptyState({
  icon: Icon = FileQuestion,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-chrome-surface-3 text-chrome-ink-3">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <p className="text-[13px] font-semibold text-chrome-ink">{title}</p>
      {description && (
        <p className="max-w-[26ch] text-xs text-chrome-ink-2">{description}</p>
      )}
      {action}
    </div>
  );
}
