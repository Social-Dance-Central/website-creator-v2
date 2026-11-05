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
import { i18nextEditor } from "@/i18n/i18n";
import type { useThemeColorMaintenance } from "./color-maintenance";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";

export function buildColorMaintenanceGroup({
  themeTextColor,
  handleApplyThemeColors,
}: ReturnType<typeof useThemeColorMaintenance>) {
  return (
    <PanelGroup id="color-maintenance-group"
      key="color-maintenance"
      title={i18nextEditor.t("Colour maintenance")}
      summary={i18nextEditor.t("Bulk-rewrites stored section colours")}
      icon={Palette}
      tone="danger"
      badge={{ label: i18nextEditor.t("CARE"), tone: "danger" }}
    >
      <PanelCallout tone="danger" icon={false}>
        <PanelNote tone="danger">
          {i18nextEditor.t(
            "Apply the current theme text color to all uncolored text across this page's sections. Custom colors are preserved.",
          )}
        </PanelNote>
        <AlertDialog>
          <AlertDialogTrigger render={
            <Button variant="secondary" size="sm" className="h-[30px] w-full">
              {i18nextEditor.t("Apply theme color to all text")}
            </Button>
          } />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{i18nextEditor.t("Apply theme color to all text?")}</AlertDialogTitle>
              <AlertDialogDescription>
                {i18nextEditor.t(
                  "This sets the current theme text color ({{themeTextColor}}) on all text that doesn't have a custom color. Custom-colored text is not changed. You can undo this with Ctrl+Z.",
                  { themeTextColor },
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{i18nextEditor.t("Cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={handleApplyThemeColors}>
                {i18nextEditor.t("Apply")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PanelCallout>
    </PanelGroup>
  );
}
