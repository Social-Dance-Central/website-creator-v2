/**
 * @file AddPageDialog.tsx
 * @description Lets the user select a sub-page, submenu or hidden-page kind to
 * create, rendered from the PagesPanel list view's "Add page" button.
 */
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PageNodeKind } from "@/lib/page-nodes";
import { KIND_META } from "./page-node-presentation";

export function AddPageDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (kind: PageNodeKind) => void;
}) {
  const { t } = useTranslation("editor");
  const kinds: { kind: PageNodeKind; description: string }[] = [
    { kind: "page", description: t("A page with its own URL, listed in the nav") },
    { kind: "submenu", description: t("A dropdown item nested under a parent") },
    { kind: "external", description: t("A link to another website, listed in the nav") },
    { kind: "hidden", description: t("Reachable only by its own direct URL, not shown in the nav") },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Add page")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 mt-2">
          {kinds.map(({ kind, description }) => {
            const { label, icon: Icon } = KIND_META[kind];
            return (
              <button
                key={kind}
                onClick={() => { onAdd(kind); onOpenChange(false); }}
                className="w-full flex items-start gap-3 p-3 rounded-lg border bg-chrome-surface hover:bg-chrome-accent-bg text-left transition-colors"
              >
                <Icon className="h-5 w-5 mt-0.5 shrink-0 text-chrome-accent" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{t(label)}</span>
                  <span className="text-xs text-chrome-ink-3">{description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
