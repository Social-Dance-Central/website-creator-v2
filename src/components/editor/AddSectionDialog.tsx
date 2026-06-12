/**
 * @file AddSectionDialog.tsx
 * @description Section-type picker dialog — lists all section types grouped by
 * category. Shared by the sidebar "Add Section" button (SectionsPanel) and the
 * inter-section "+" gaps in the live preview (EditorLayout).
 */

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import type { SectionType } from "@/types";

export function AddSectionDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (type: SectionType) => void;
}) {
  const categories = Object.entries(SECTION_TYPES_BY_CATEGORY);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Section</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          {categories.map(([category, types]) => (
            <div key={category}>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {category}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {types.map((st) => (
                  <button
                    key={st.value}
                    onClick={() => {
                      onAdd(st.value as SectionType);
                      onOpenChange(false);
                    }}
                    className="flex flex-col items-start gap-1 p-3 rounded-lg border bg-card hover:bg-accent hover:text-accent-foreground text-left transition-colors"
                  >
                    <span className="text-sm font-medium">{st.label}</span>
                    <span className="text-xs text-muted-foreground">{st.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
