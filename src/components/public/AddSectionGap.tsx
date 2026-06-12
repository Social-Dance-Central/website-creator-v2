/**
 * @file AddSectionGap.tsx
 * @description Editor-preview-only "+" affordance rendered between sections.
 * Hidden by default; appears only when you hover the gap (same pattern as the
 * per-section Edit button). Never rendered on the published/exported site
 * (only mounted when isPreview && onAddSectionAfter).
 */

import { Plus } from "lucide-react";

export function AddSectionGap({ onClick }: { onClick: () => void }) {
  return (
    <div className="group relative z-10 flex h-12 w-full cursor-pointer items-center justify-center">
      {/* Connector line — revealed on hover */}
      <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-dashed border-primary/60 opacity-0 transition-opacity group-hover:opacity-100" />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-label="Add section here"
        title="Add a section here"
        className="relative flex h-7 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground opacity-0 shadow-md transition-opacity hover:bg-primary/90 group-hover:opacity-100"
      >
        <Plus className="h-3.5 w-3.5" />
        Add section
      </button>
    </div>
  );
}
