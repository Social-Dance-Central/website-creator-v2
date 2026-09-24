/**
 * @file FooterLinksEditor.tsx
 * @description Add/remove/reorder footer links (label, type: url/internal, target),
 * rendered through the shared ChromeItemList control.
 */

import { Input } from "@/components/ui/input";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link, FileText } from "lucide-react";
import { sectionOwnsPageUrl } from "@/lib/page-nodes";
import { useTranslation } from "react-i18next";
import type { Page, FooterLink, Section } from "@/types";
import type { EditorStoreApi } from "@/store";

interface FooterLinksEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
  /** Hide the internal "Footer Links" heading (used when embedded in a
   * PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

export function FooterLinksEditor({ page, storeApi, hideHeading = false }: FooterLinksEditorProps) {
  const { t } = useTranslation("editor");
  const links: FooterLink[] = page.footer_links ?? [];

  // Sections available as internal link targets: any section that owns its own
  // URL — a normal page, or a hidden page pinned to its own slug.
  const pageSections: Section[] = (page.sections ?? []).filter(sectionOwnsPageUrl);
  const visiblePages = pageSections.filter((s) => s.navigation_mode === "page");
  const hiddenPages = pageSections.filter((s) => s.navigation_mode === "hidden");

  const save = (updated: FooterLink[]) => {
    storeApi.getState().updatePage({ footer_links: updated });
  };

  const addLink = () => {
    save([...links, { id: crypto.randomUUID(), label: "", type: "url", target: "" }]);
  };

  const updateLink = (index: number, field: keyof FooterLink, value: string) => {
    const updated = links.map((l, i) => {
      if (i !== index) return l;
      const next = { ...l, [field]: value };
      if (field === "type") next.target = "";
      return next;
    });
    save(updated);
  };

  const removeLink = (index: number) => {
    save(links.filter((_, i) => i !== index));
  };

  const reorder = (from: number, to: number) => {
    const updated = [...links];
    const [moved] = updated.splice(from, 1);
    if (moved) updated.splice(to, 0, moved);
    save(updated);
  };

  return (
    <div className="space-y-3">
      {!hideHeading && <PanelFieldLabel>{t("Footer Links")}</PanelFieldLabel>}

      <p className="text-xs text-chrome-ink-3">
        {t("Add links like Terms & Conditions or Privacy Policy to your footer.")}
      </p>

      <ChromeItemList
        items={links}
        getKey={(_, i) => String(i)}
        onReorder={reorder}
        onAdd={addLink}
        addLabel={t("Add link")}
        emptyLabel={t("No footer links added yet.")}
        renderItem={(link, index) => ({
          icon: link.type === "url" ? <Link /> : <FileText />,
          label: link.label || t("Footer link {{n}}", { n: index + 1 }),
          onDelete: () => { removeLink(index); },
          name: (
            <InlineTitleInput
              value={link.label}
              onChange={(e) => { updateLink(index, "label", e.target.value); }}
              placeholder={t("e.g., Terms & Conditions")}
              aria-label={t("Footer link {{n}} label", { n: index + 1 })}
            />
          ),
          control: (
            <div className="space-y-1.5">
              <Select
                value={link.type}
                onValueChange={(v) => { updateLink(index, "type", v ?? ""); }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t("Footer link {{n}} type", { n: index + 1 })}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="url">{t("External URL")}</SelectItem>
                  <SelectItem value="internal">{t("Internal Page")}</SelectItem>
                </SelectContent>
              </Select>

              {link.type === "url" ? (
                <Input
                  value={link.target}
                  onChange={(e) => { updateLink(index, "target", e.target.value); }}
                  placeholder="https://example.com/terms"
                  aria-label={t("Footer link {{n}} URL", { n: index + 1 })}
                  className="h-[30px]"
                />
              ) : (
                <Select
                  value={link.target}
                  onValueChange={(v) => { updateLink(index, "target", v ?? ""); }}
                  disabled={pageSections.length === 0}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={t("Footer link {{n}} page", { n: index + 1 })}
                  >
                    <SelectValue placeholder={t("Select a page")}>
                      {(v) => {
                        // base-ui renders the raw stored value (slug or
                        // section-<uuid>); resolve it to the page's label.
                        const target = pageSections.find(
                          (s) => (s.page_slug ?? `section-${s.id}`) === v,
                        );
                        return target ? target.label : t("Select a page");
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {pageSections.length === 0 && (
                      <SelectItem value="__none__" disabled>
                        {t("No pages available")}
                      </SelectItem>
                    )}
                    {visiblePages.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>{t("Pages")}</SelectLabel>
                        {visiblePages.map((s) => (
                          <SelectItem key={s.id} value={s.page_slug ?? `section-${s.id}`}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    {hiddenPages.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>{t("Hidden pages")}</SelectLabel>
                        {hiddenPages.map((s) => (
                          <SelectItem key={s.id} value={s.page_slug ?? `section-${s.id}`}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              )}
              {link.type === "internal" && pageSections.length === 0 && (
                <p className="text-xs text-amber-600">
                  {t('Create a section with "Separate Page" navigation mode to link to it')}
                </p>
              )}
            </div>
          ),
        })}
      />
    </div>
  );
}
