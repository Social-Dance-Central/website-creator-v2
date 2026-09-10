/**
 * @file color-maintenance-group.tsx
 * @description Builds AdvancedPanel's "Colour maintenance" PanelGroup (bulk-apply
 * the theme text color, with a confirming AlertDialog nested inside — matching
 * the original layout). Returned as a plain `<PanelGroup>` element for the same
 * reason as `import-group.tsx` (see its header comment).
 */
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Palette } from "lucide-react";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import type { useThemeColorMaintenance } from "./color-maintenance";

export function buildColorMaintenanceGroup({
  themeTextColor,
  handleApplyThemeColors,
}: ReturnType<typeof useThemeColorMaintenance>) {
  return (
    <PanelGroup
      key="color-maintenance"
      title="Colour maintenance"
      summary="Bulk-rewrites stored section colours"
      icon={Palette}
      tone="danger"
      badge={{ label: "CARE", tone: "danger" }}
    >
      <div className="rounded-[var(--chrome-control-r)] border border-chrome-danger bg-chrome-danger-bg p-3 space-y-2">
        <p className="text-[12px] text-chrome-danger">
          Apply the current theme text color to all uncolored text across this
          page&apos;s sections. Custom colors are preserved.
        </p>
        <AlertDialog>
          <AlertDialogTrigger render={
            <Button variant="secondary" size="sm" className="h-[30px] w-full">
              Apply theme color to all text
            </Button>
          } />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apply theme color to all text?</AlertDialogTitle>
              <AlertDialogDescription>
                This sets the current theme text color ({themeTextColor}) on all
                text that doesn&apos;t have a custom color. Custom-colored text is
                not changed. You can undo this with Ctrl+Z.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleApplyThemeColors}>Apply</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </PanelGroup>
  );
}
