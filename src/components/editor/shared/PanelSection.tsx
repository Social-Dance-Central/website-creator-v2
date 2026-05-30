/**
 * @file PanelSection.tsx
 * @description Kinetic Flow section wrapper for sidebar panels — an uppercase
 * Unbounded heading over a consistently spaced content block. Use for plain
 * (non-Accordion) groupings such as "Social Links" / "Footer Links". Panels that
 * already use Accordion get the same heading treatment via the accordion trigger.
 */

import type { ReactNode } from "react";

/** Shared className for an uppercase Unbounded panel heading. */
export const panelHeadingClass =
  "font-heading text-xs font-bold uppercase tracking-wide text-foreground";

/**
 * Top-level division header for the Content tab (Hero Section, Call to Action,
 * Social Links, Footer Links). Matches the V1 editor: Unbounded heading at
 * normal case (no uppercase / letter-spacing) so it reads cleanly above the
 * card of collapsible items.
 */
export const panelDivisionClass =
  "font-heading text-lg font-bold text-foreground";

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
