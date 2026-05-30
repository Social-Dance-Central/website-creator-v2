/**
 * @file PanelSection.tsx
 * @description Kinetic Flow section wrapper for sidebar panels — an uppercase
 * Unbounded heading over a consistently spaced content block. Use for plain
 * (non-Accordion) groupings such as "Social Links" / "Footer Links". Panels that
 * already use Accordion get the same heading treatment via the accordion trigger.
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

/** Shared className for an uppercase Unbounded panel heading. */
export const panelHeadingClass =
  "font-heading text-xs font-bold uppercase tracking-wide text-foreground";

/**
 * Top-level section/division heading with a leading lucide icon — the shared
 * style used across tabs (Hero Section, Call to Action, Design, SEO Settings…).
 */
export function PanelDivisionHeading({
  icon: Icon,
  title,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  className?: string;
}) {
  return (
    <h3 className={`${panelDivisionClass} flex items-center gap-2 ${className}`}>
      <Icon className="h-5 w-5 text-muted-foreground" />
      {title}
    </h3>
  );
}

/**
 * Top-level division header for the Content tab (Hero Section, Call to Action,
 * Social Links, Footer Links). Matches the V1 editor: Unbounded heading at
 * normal case (no uppercase / letter-spacing) so it reads cleanly above the
 * card of collapsible items.
 */
export const panelDivisionClass =
  "font-heading text-lg font-bold text-foreground";

/**
 * Collapsible section division — a clickable icon + title header with a chevron
 * that collapses its content, matching the SEO panel's card collapse behavior.
 * Uses a <span> (not a heading) inside the trigger button to keep valid markup.
 * Collapsed by default.
 */
export function CollapsibleDivision({
  icon: Icon,
  title,
  defaultOpen = false,
  children,
}: {
  icon: LucideIcon;
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="space-y-3">
      <CollapsibleTrigger className="group flex w-full items-center justify-between">
        <span className={`${panelDivisionClass} flex items-center gap-2`}>
          <Icon className="h-5 w-5 text-muted-foreground" />
          {title}
        </span>
        <ChevronDown className="h-5 w-5 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
}

interface PanelSectionProps {
  title: string;
  children: ReactNode;
  /** Optional right-aligned adornment (e.g. an action or count). */
  action?: ReactNode;
  className?: string;
}

export function PanelSection({ title, children, action, className = "" }: PanelSectionProps) {
  return (
    <section className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between">
        <h3 className={panelHeadingClass}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
