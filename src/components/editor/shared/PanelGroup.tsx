/**
 * @file PanelGroup.tsx
 * @description The single disclosure primitive for the editor sidebar. A collapsible
 * card that shows its title AND its current value (`summary`) when collapsed, an
 * optional icon tile / state badge / header switch, and a FLAT body when open (no
 * bordered box, no heading inside — sub-structure uses <PanelEyebrow>). Promoted from
 * the local `AccordionCard` duplicated in PagesPanel/SectionsPanel. Chrome-only: reads
 * `--chrome-*` tokens exclusively.
 *
 * Rules (spec, not suggestions): `summary` is required and never empty; exactly one
 * group open per list (owned by <PanelList>); a PanelGroup never contains a PanelGroup;
 * the header switch (`toggle`) does NOT toggle open and, when off, renders the body
 * disabled rather than hidden. The chevron SWAPS glyph (ChevronRight→ChevronDown), it
 * does not rotate; body height animates 180ms ease-out, 0ms under prefers-reduced-motion.
 */

import { useContext, useId, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import { PanelGroupContext } from "./panel-list-context";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export type PanelGroupTone = "default" | "danger";
export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "accent";

export interface PanelGroupProps {
  /**
   * Stable identity used by <PanelList> for single-open state, persistence (and the dev
   * harness' `&open=<scope>:<id>`) and filtering. REQUIRED, and never the translated title:
   * a title-derived key would lose the persisted open state whenever the editor language
   * changes. Use a short kebab-case English name ("plugins-group", "main-hero-section").
   */
  id: string;
  /** Group title. Sentence case, matching the panel's own label. 12.5px/700. */
  title: string;
  /** REQUIRED. Current value, right-aligned + truncated. Never empty — fall back
   * to "Default" / "Off" / "None". */
  summary: string;
  /** Optional 14px lucide icon in a 26px tinted tile. */
  icon?: LucideIcon;
  /** Optional trailing state chip. */
  badge?: { label: string; tone?: BadgeTone };
  /**
   * Optional header switch for groups that are wholly switchable (Language
   * Switcher, Cookie Consent, PostHog…). Clicking it must NOT toggle the group
   * open; when off the body renders disabled (not hidden). `disabled` makes the
   * switch itself non-interactive (e.g. an analytics group gated behind a
   * cookie banner that is turned off).
   */
  toggle?: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean };
  tone?: PanelGroupTone;
  /** Controlled open state. When omitted, resolved from the surrounding <PanelList>. */
  open?: boolean;
  /** Controlled toggle handler. When omitted, resolved from the surrounding <PanelList>. */
  onToggle?: () => void;
  children: ReactNode;
}

const badgeTone: Record<BadgeTone, string> = {
  neutral: "bg-chrome-surface-3 text-chrome-ink-2",
  success: "bg-chrome-confirm-bg text-chrome-confirm",
  warning: "bg-chrome-warn-bg text-chrome-warn",
  danger: "bg-chrome-danger-bg text-chrome-danger",
  accent: "bg-chrome-accent-bg text-chrome-accent-ink",
};

const rootTone = cva(
  "group/pg relative overflow-hidden rounded-chrome-lg border bg-chrome-surface transition-colors has-[button:hover]:border-chrome-line-strong",
  {
    variants: {
      tone: {
        default: "border-chrome-line",
        danger: "border-chrome-danger-bg border-l-[3px] border-l-chrome-danger",
      },
      // The open group is the "current" one in a single-open list: per §3.4C it
      // carries the brand-gradient left edge (the biggest of the four marks) +
      // line-strong border, never colour alone. The edge itself is a mark-v strip
      // rendered below; here we just strengthen the border when open.
      current: { true: "border-chrome-line-strong", false: "" },
    },
    defaultVariants: { tone: "default", current: false },
  },
);

export function PanelGroup({
  id,
  title,
  summary,
  icon: Icon,
  badge,
  toggle,
  tone = "default",
  open: openProp,
  onToggle: onToggleProp,
  children,
}: PanelGroupProps) {
  const ctx = useContext(PanelGroupContext);
  const reactId = useId();
  const groupId = id;
  // Controlled props win; otherwise fall back to the PanelList context.
  const open = openProp ?? (ctx ? ctx.isOpen(groupId) : false);
  const onToggle = onToggleProp ?? (ctx ? () => { ctx.toggle(groupId); } : () => {});
  const panelId = `pg-${reactId}`;

  // A danger group keeps its own left border; otherwise the open group shows the
  // brand-gradient current marker.
  const showMark = open && tone !== "danger";
  return (
    <div
      data-slot="panel-group"
      data-open={open}
      aria-current={showMark ? true : undefined}
      className={rootTone({ tone, current: open && tone !== "danger" })}
    >
      {showMark && (
        <span
          aria-hidden
          className="chrome-mark-v pointer-events-none absolute inset-y-0 left-0 w-[3px]"
        />
      )}
      <div
        className={cn(
          "flex items-center gap-2 px-2.5 py-2 transition-colors",
          showMark && "pl-[calc(0.625rem+3px)]",
          open
            // Open-card marker (turn 21a / rule 05): Emotion 8% (#FDF1FD via
            // --chrome-open) — the one tint that says which card is open.
            ? "border-b border-chrome-line bg-chrome-open"
            : "group-has-[button:hover]/pg:bg-chrome-hover",
        )}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-chrome-sm text-left outline-none",
            "hover:text-chrome-ink focus-visible:ring-3 focus-visible:ring-chrome-ring",
          )}
        >
          {Icon && (
            <span className="flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg">
              <Icon className="size-3.5 text-chrome-accent" />
            </span>
          )}
          <span
            className={cn(
              "flex-1 truncate text-[12.5px] font-bold",
              tone === "danger" ? "text-chrome-danger" : "text-chrome-ink",
            )}
          >
            {title}
          </span>
          <PanelNote as="span" className="max-w-[45%] truncate">
            {summary}
          </PanelNote>
        </button>
        {badge && (
          <span
            className={cn(
              "inline-flex h-[17px] shrink-0 items-center rounded-[5px] px-1.5 text-[9.5px] font-bold",
              badgeTone[badge.tone ?? "neutral"],
            )}
          >
            {badge.label}
          </span>
        )}
        {toggle && (
          <Switch
            checked={toggle.checked}
            onCheckedChange={toggle.onChange}
            disabled={toggle.disabled}
            aria-label={toggle.label}
            className="shrink-0"
          />
        )}
        <button
          type="button"
          onClick={onToggle}
          tabIndex={-1}
          aria-hidden
          className="shrink-0 text-chrome-ink-3"
        >
          {open ? (
            <ChevronDown className="size-3.5" />
          ) : (
            <ChevronRight className="size-3.5" />
          )}
        </button>
      </div>
      {open && (
        <div
          id={panelId}
          data-slot="panel-group-body"
          aria-disabled={toggle && !toggle.checked ? true : undefined}
          className={cn(
            "flex flex-col gap-[var(--chrome-field-gap)] px-2.5 pt-2.5 pb-3",
            showMark && "pl-[calc(0.625rem+3px)]",
            toggle && !toggle.checked && "pointer-events-none opacity-50",
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Uppercase eyebrow — the ONLY way to sub-divide a group body. */
export function PanelEyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="pt-1.5 text-[10.5px] font-bold tracking-[0.08em] uppercase text-chrome-ink-3">
      {children}
    </div>
  );
}

/** Field label inside a group body — replaces the panels' local `FieldLabel`. */
export function PanelFieldLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-1.5 text-[11px] font-semibold text-chrome-ink-2">{children}</div>
  );
}
