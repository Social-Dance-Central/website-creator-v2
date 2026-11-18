/**
 * @file AddSectionGap.tsx
 * @description Editor-preview-only "+" affordance rendered between sections.
 * Hidden by default; appears only when you hover the seam (same pattern as the
 * per-section Edit button). Never rendered on the published/exported site
 * (only mounted when isPreview && onAddSectionAfter).
 *
 * It is a ZERO-HEIGHT overlay: the hover zone is absolutely positioned across the
 * seam between two blocks, so the preview's vertical spacing is exactly the
 * published spacing (an in-flow strip used to add 48px to every gap). The zone is
 * a narrow centred strip so it never covers a section's corner Edit button.
 */

import { Plus } from "lucide-react";

export function AddSectionGap({ onClick }: { onClick: () => void }) {
  return (
    <div className="group pointer-events-none relative z-20 h-0 w-full">
      {/* Connector line — revealed on hover */}
      <div className="absolute inset-x-0 top-0 border-t border-dashed border-primary/60 opacity-0 transition-opacity group-hover:opacity-100" />
      <div className="pointer-events-auto absolute left-1/2 top-0 flex h-8 w-56 max-w-full -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          aria-label="Add section here"
          title="Add a section here"
          className="relative flex h-7 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground opacity-0 shadow-md transition-opacity hover:bg-primary/90 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Plus className="h-3.5 w-3.5" />
          Add section
        </button>
      </div>
    </div>
  );
}
