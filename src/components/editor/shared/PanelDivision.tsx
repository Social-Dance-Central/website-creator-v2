/**
 * @file PanelDivision.tsx
 * @description A lightweight MULTI-open disclosure group for stacking several
 * collapsible field groups INSIDE a single {@link PanelGroup} body — e.g. a
 * section editor's "Content" panel, where the user commonly keeps more than one
 * group open at once (Layout + Text; Gallery settings + Images).
 *
 * It is deliberately NOT a {@link PanelGroup}: no card border, no icon tile, no
 * required summary, and no shared single-open context. That matters for two
 * spec rules — because the editor already renders inside a "Content" PanelGroup,
 * a second PanelGroup here would be a PanelGroup-inside-a-PanelGroup / card-in-a-
 * card (EPS §9.1). PanelDivision is instead a flat, hairline-divided header, so
 * it stays one visual level and never boxes a box.
 *
 * Multi-open by design: each division owns its own open state (uncontrolled via
 * `defaultOpen`, or controlled via `open`/`onToggle`). This is the ONE sanctioned
 * exception to the sidebar's single-open rule — see docs/editor-chrome-panel-
 * system.md §2 (list-level multi-open) + §11. It replaces the raw `ui/accordion`
 * the Hero + Enhanced-Gallery section editors used (C-D2). Chrome-only tokens.
 *
 * Behaviour mirrors the accordion it replaced: the header is a real
 * `<button aria-expanded aria-controls>` named by its title, the chevron SWAPS
 * glyph (ChevronRight→ChevronDown, no rotate), and the body UNMOUNTS when closed.
 */

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export interface PanelDivisionProps {
  /** Group title. Sentence case, 12.5px/700 — matches PanelGroup titles. */
  title: string;
  /** Optional current value, right-aligned + truncated (e.g. "Logged in", "5 phones"). */
  summary?: string;
  /** Uncontrolled initial open state (default false). Ignored when `open` is set. */
  defaultOpen?: boolean;
  /** Controlled open state. When provided, `onToggle` must drive it. */
  open?: boolean;
  /** Controlled toggle handler (pairs with `open`). */
  onToggle?: () => void;
  children: ReactNode;
}

/** A single flat, hairline-divided, multi-open group. Stack several as siblings. */
export function PanelDivision({
  title,
  summary,
  defaultOpen = false,
  open: openProp,
  onToggle,
  children,
}: PanelDivisionProps) {
  const reactId = useId();
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const toggle = onToggle ?? (() => { setOpenState((v) => !v); });
  const panelId = `pd-${reactId}`;

  return (
    <div
      data-slot="panel-division"
      className="border-b border-chrome-line-soft last:border-b-0"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        className={cn(
          "flex w-full items-center gap-2 rounded-chrome-sm py-2 text-left outline-none",
          "hover:text-chrome-ink focus-visible:ring-3 focus-visible:ring-chrome-ring",
        )}
      >
        <span className="flex-1 truncate text-[12.5px] font-bold text-chrome-ink">
          {title}
        </span>
        {summary && (
          <PanelNote as="span" className="max-w-[45%] truncate">
            {summary}
          </PanelNote>
        )}
        {open ? (
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-chrome-ink-3" />
        ) : (
          <ChevronRight aria-hidden className="size-3.5 shrink-0 text-chrome-ink-3" />
        )}
      </button>
      {open && (
        <div
          id={panelId}
          data-slot="panel-division-body"
          className="flex flex-col gap-[var(--chrome-field-gap)] pb-3"
        >
          {children}
        </div>
      )}
    </div>
  );
}
