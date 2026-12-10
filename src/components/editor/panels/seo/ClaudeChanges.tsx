/**
 * @file ClaudeChanges.tsx
 * @description The rows of the Search & AI visibility panel's change lists. Claude's `edit_draft`
 * (Claude connector) writes its changes straight into this page's draft; `ClaudeEditList` shows
 * them, one row per field with the new text first, and an Undo per row. Undo is offered only while
 * the field still holds Claude's text, so a later hand edit is never overwritten. Which changes are
 * listed (still to be published, or already online) is the panel's choice (`ImproveSeoPanel`).
 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Check, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { cn } from "@/lib/utils";
import { draftEditState, type DraftEdit } from "@/lib/editor/seo/draft-edits";
import { toPlainText } from "@/lib/public/rich-text";
import type { DraftField } from "@shared/draft-fields";

type T = TFunction<"editor">;

export type RestoreDraftFields = (edits: { target: string; value: string }[]) => boolean[];

/** A page field's name, as the panel names it elsewhere. */
function pageFieldName(t: T, key: string): string | null {
  switch (key) {
    case "home_seo_title": return t("Title in Google");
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
    case "hero_video_description": return t("Header video description");
    case "hero_image_alt": return t("Header image alt text");
    case "logo_alt": return t("Logo alt text");
    case "og_image_alt": return t("Share image alt text");
    default: return null;
  }
}

/** What a target is, in the owner's words: "Meta description", "Schedule: subtitle". */
export function draftTargetLabel(t: T, target: string, field: DraftField | undefined): string {
  if (target.startsWith("page.hero_slides.")) return t("Header image alt text");
  if (target.startsWith("page.")) return pageFieldName(t, target.slice("page.".length)) ?? target;
  const section = field?.section ? toPlainText(field.section.label) || field.section.type : t("A section");
  const path = target.replace(/^section:[\w-]+\./, "");
  const part = path === "label"
    ? t("heading")
    : path === "description"
      ? t("subtitle")
      : path === "seo_description"
        ? t("meta description")
        : path === "seo_title"
          ? t("title in Google")
          : path === "content.videoDescription"
            ? t("video description")
            : /alt(Text)?$|_alt$/.test(path)
              ? t("image alt text")
              : t("text");
  return t("{{section}}: {{part}}", { section, part });
}

function shown(t: T, value: string): string {
  return toPlainText(value) || t("(empty)");
}

interface ChangeLineProps {
  label: string;
  before: string;
  after: string;
  /** The row's button, or the note that stands in its place. */
  action?: ReactNode;
}

/** One change, the new text first: what is being approved. The old text is one quiet line below. */
export function ChangeLine({ label, before, after, action }: ChangeLineProps) {
  const { t } = useTranslation("editor");
  return (
    <li className="space-y-1 py-2.5 first:pt-0 last:pb-0">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <p className={cn(fieldLabelClass, "min-w-0 break-words")}>{label}</p>
        {action}
      </div>
      <PanelNote tone="strong" className="whitespace-pre-line break-words">{shown(t, after)}</PanelNote>
      <PanelNote className="line-clamp-2 break-words">{t("Before: {{text}}", { text: shown(t, before) })}</PanelNote>
    </li>
  );
}

interface ClaudeEditListProps {
  edits: readonly DraftEdit[];
  fields: ReadonlyMap<string, DraftField>;
  undo: (edit: DraftEdit) => Promise<boolean>;
}

/** Claude's changes, one row per field, with Undo while the field still holds Claude's text. */
export function ClaudeEditList({ edits, fields, undo }: ClaudeEditListProps) {
  const { t } = useTranslation("editor");
  const undoEdit = (edit: DraftEdit) => {
    void undo(edit).then(
      (done) => { if (!done) toast.error(t("This change could not be undone. Change the field by hand.")); },
      () => { toast.error(t("This change could not be undone. Change the field by hand.")); },
    );
  };
  return (
    <ul className="divide-y divide-chrome-line">
      {edits.map((edit) => {
        const state = draftEditState(edit, fields);
        const label = draftTargetLabel(t, edit.target, state.kind === "undoable" ? state.field : fields.get(edit.target));
        return (
          <ChangeLine
            key={edit.id}
            label={label}
            before={edit.before}
            after={edit.after}
            action={
              state.kind === "undoable" ? (
                <Button type="button" size="sm" variant="ghost" className="shrink-0" aria-label={t("Undo: {{change}}", { change: label })} onClick={() => { undoEdit(edit); }}>
                  <Undo2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  {t("Undo")}
                </Button>
              ) : state.kind === "undone" ? (
                <PanelNote as="span" className="flex shrink-0 items-center gap-1">
                  <Check className="h-3.5 w-3.5" aria-hidden />
                  {t("Undone")}
                </PanelNote>
              ) : (
                <PanelNote as="span" className="shrink-0">{t("You changed it since")}</PanelNote>
              )
            }
          />
        );
      })}
    </ul>
  );
}
