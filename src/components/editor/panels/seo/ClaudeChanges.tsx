/**
 * @file ClaudeChanges.tsx
 * @description The "Changed by Claude" block of the Search & AI visibility panel. Claude's
 * `edit_draft` (Claude connector) writes changes straight into this page's draft; this block
 * lists them, newest call first, with the old and new text and an Undo per change. Undo is
 * offered only while the field still holds Claude's text, so a later hand edit is never
 * overwritten. Nothing here publishes: the block reminds the owner to press Publish before the
 * visibility check, which measures the published website.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Check, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { useAuthStore } from "@/store/auth-store";
import { useDraftEdits } from "@/hooks/editor/use-draft-edits";
import {
  draftEditState,
  fieldsByTarget,
  groupDraftEdits,
  type DraftEdit,
} from "@/lib/editor/seo/draft-edits";
import { toPlainText } from "@/lib/public/rich-text";
import type { DraftField } from "@shared/draft-fields";
import type { Page } from "@/types";

type T = TFunction<"editor">;

export type RestoreDraftFields = (edits: { target: string; value: string }[]) => boolean[];

/** A page field's name, as the panel names it elsewhere. */
function pageFieldName(t: T, key: string): string | null {
  switch (key) {
    case "title": return t("Home page headline");
    case "tagline": return t("Home page tagline");
    case "seo_description": return t("Meta description");
    case "og_title": return t("Social title");
    case "og_description": return t("Social description");
    case "seo_title": return t("Site name");
    case "focus_keyword": return t("Focus keyword");
    case "seo_keywords": return t("Other search phrases");
    case "business_description": return t("Business description");
    case "business_email": return t("Email");
    case "business_phone": return t("Phone");
    case "business_address": return t("Street address");
    case "business_postal_code": return t("Postcode");
    case "business_locality": return t("Town or city");
    case "business_region": return t("Region");
    case "business_country": return t("Country");
    case "business_website": return t("Website");
    case "location_text": return t("Location");
    case "hero_image_alt": return t("Header image alt text");
    case "logo_alt": return t("Logo alt text");
    case "og_image_alt": return t("Share image alt text");
    default: return null;
  }
}

/** What a target is, in the owner's words: "Meta description", "Schedule: subtitle". */
export function draftTargetLabel(t: T, target: string, field: DraftField | undefined): string {
  if (target.startsWith("page.")) return pageFieldName(t, target.slice("page.".length)) ?? target;
  const section = field?.section ? toPlainText(field.section.label) || field.section.type : t("A section");
  const path = target.replace(/^section:[\w-]+\./, "");
  const part = path === "label"
    ? t("heading")
    : path === "description"
      ? t("subtitle")
      : path === "seo_description"
        ? t("meta description")
        : /alt(Text)?$|_alt$/.test(path)
          ? t("image alt text")
          : t("text");
  return t("{{section}}: {{part}}", { section, part });
}

function shown(t: T, value: string): string {
  return toPlainText(value) || t("(empty)");
}

interface ClaudeChangesProps {
  page: Page;
  restore: RestoreDraftFields;
}

export function ClaudeChanges({ page, restore }: ClaudeChangesProps) {
  const { t } = useTranslation("editor");
  const userId = useAuthStore((state) => state.user?.id);
  const { edits, undo, clear } = useDraftEdits(page.id, userId, restore);
  const fields = useMemo(() => fieldsByTarget(page), [page]);
  const batches = useMemo(() => groupDraftEdits(edits), [edits]);
  if (batches.length === 0) return null;

  const undoEdit = (edit: DraftEdit) => {
    void undo(edit).then(
      (done) => { if (!done) toast.error(t("This change could not be undone. Change the field by hand.")); },
      () => { toast.error(t("This change could not be undone. Change the field by hand.")); },
    );
  };
  const clearList = () => {
    void clear().catch(() => { toast.error(t("The list could not be cleared. Try again.")); });
  };
  const pending = edits.some((edit) => !edit.undoneAt);

  return (
    <>
      <PanelEyebrow>{t("Changed by Claude")}</PanelEyebrow>
      {pending ? (
        <PanelCallout tone="info" lead={t("These changes are in the draft, not on the website yet")}>
          <p>{t("Look them over, undo any you do not want, then press Publish. Run the visibility check after publishing: it measures the published website.")}</p>
        </PanelCallout>
      ) : null}
      {batches.map((batch) => (
        <section key={batch.batchId} className="space-y-1" aria-label={t("Changes from {{date}}", { date: new Date(batch.editedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) })}>
          <PanelNote>
            {new Date(batch.editedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
          </PanelNote>
          {batch.reason ? <PanelNote tone="strong">{batch.reason}</PanelNote> : null}
          <ul className="divide-y divide-chrome-line">
            {batch.edits.map((edit) => {
              const state = draftEditState(edit, fields);
              const field = state.kind === "undoable" ? state.field : fields.get(edit.target);
              return (
                <li key={edit.id} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                  <p className={fieldLabelClass}>{draftTargetLabel(t, edit.target, field)}</p>
                  <PanelNote className="line-through">{shown(t, edit.before)}</PanelNote>
                  <PanelNote tone="strong">{shown(t, edit.after)}</PanelNote>
                  {state.kind === "undoable" ? (
                    <Button type="button" size="sm" variant="secondary" onClick={() => { undoEdit(edit); }}>
                      <Undo2 className="mr-2 h-4 w-4" aria-hidden />
                      {t("Undo")}
                    </Button>
                  ) : state.kind === "undone" ? (
                    <PanelNote className="flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      {t("Undone")}
                    </PanelNote>
                  ) : (
                    <PanelNote>{t("Changed again since, so it cannot be undone from here.")}</PanelNote>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Button type="button" size="sm" variant="ghost" onClick={clearList}>
        {t("Clear this list")}
      </Button>
    </>
  );
}
