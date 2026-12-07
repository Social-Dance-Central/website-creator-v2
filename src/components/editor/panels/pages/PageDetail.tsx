/**
 * @file PageDetail.tsx
 * @description Edit a page node's navigation, kind (page type), translated SEO and
 * display overrides, with duplicate and confirmed-delete actions.
 *
 * The PanelGroup bodies (Page settings / Advanced SEO / Sections on this page)
 * are built by `./page-settings-group.tsx`, `./advanced-seo-group.tsx` and
 * `./sections-on-page-group.tsx` — this file owns the header, the translated-SEO
 * field derivation and the PanelList assembly.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ArrowLeft, Copy, ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PanelList } from "@/components/editor/shared/PanelList";
import { EditorLanguageChip } from "@/components/editor/shared/EditorLanguageChip";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { useUIStore } from "@/store";
import {
  pageNodeKind,
  getParentCandidates,
  hiddenAncestor,
  routeSlugsOf,
  pageKindChoices,
  pageKindOwnsUrl,
  planPageKindChange,
  type PageNodeKind,
} from "@/lib/page-nodes";
import { isAdvancedSeoEnabled } from "@/lib/public/subpage-head";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";
import { KIND_META } from "./page-node-presentation";
import { PageDeleteDialog } from "./PageDeleteDialog";
import { buildPageSettingsGroup } from "./page-settings-group";
import { buildAdvancedSeoGroup } from "./advanced-seo-group";
import { buildPageTitleGroup } from "./page-title-group";
import { buildFloatingCtaGroup } from "./floating-cta-group";
import { buildSectionsOnPageGroup } from "./sections-on-page-group";

export function PageDetail({
  node,
  page,
  allNodes,
  attachedContent,
  storeApi,
  onBack,
  onDuplicate,
}: {
  node: Section;
  page: Page | null;
  allNodes: Section[];
  attachedContent: Section[];
  storeApi: EditorStoreApi;
  onBack: () => void;
  /** Duplicate this page and navigate to the copy. */
  onDuplicate: () => void;
}) {
  const { t } = useTranslation("editor");
  const kind = pageNodeKind(node);
  const { isDefaultLanguage, getTranslatedValue, getTranslatedSectionContent, updateSectionTranslation } =
    useEditorLanguage();
  const { label: kindLabel, icon: KindIcon } = KIND_META[kind];
  // Sub-pages and hidden pages both own a direct URL (a hidden page is only ever
  // reachable by its own link — never "on the main page").
  const hasUrl = pageKindOwnsUrl(kind);

  const update = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(node.id, updates);
  };
  // Page-node overrides (hide_nav / hide_footer) live in the metadata
  // section's `content` bag, not the top-level fields `update` patches.
  const content = node.content as Record<string, unknown>;
  const updateContent = (patch: Record<string, unknown>) => {
    update({ content: { ...content, ...patch } });
  };

  // Per-page SEO overrides also live on the page-node section's `content`
  // (seo_title / seo_description), but are translation-aware: the default
  // language writes to section content, other languages write a per-section
  // translation override — same pattern as SectionsPanel's content editor.
  const seoTitle = page
    ? ((getTranslatedSectionContent(page, node.id, "seo_title") as string | undefined) ?? "")
    : "";
  const seoDescription = page
    ? ((getTranslatedSectionContent(page, node.id, "seo_description") as string | undefined) ?? "")
    : "";
  // Translation-aware writer for the page-node's translatable content fields (SEO
  // title/description and the floating-button override label/target). Default
  // language writes straight to section content; other languages write a per-section
  // translation override — same mechanism as SectionsPanel's content editor.
  const setContentField = (
    field: "seo_title" | "seo_description" | "floating_cta_label" | "floating_cta_target" | "page_subtitle",
    value: string,
  ) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSectionContent(node.id, { [field]: value });
      return;
    }
    // Derive from the LIVE page — `page` is a render snapshot and the whole
    // `translations` object is written back (C8).
    storeApi.getState().updatePage((live) => ({
      translations: updateSectionTranslation(live, node.id, field, value).translations,
    }));
  };
  // Per-sub-page floating-button override (opt-in). Translated label/target mirror
  // the SEO fields above; the override values live in the same content bag.
  const floatingOverrideEnabled = content.floating_cta_override === true;
  const floatingLabel = page
    ? ((getTranslatedSectionContent(page, node.id, "floating_cta_label") as string | undefined) ?? "")
    : "";
  const floatingTarget = page
    ? ((getTranslatedSectionContent(page, node.id, "floating_cta_target") as string | undefined) ?? "")
    : "";
  // The link this page's floating button ends up with, in the language being edited: its
  // own, else the site-wide floating button's, else the main button's (the chain
  // buildFloatingCtaProps follows). The icon switch says which network it leads to.
  const siteTarget = (field: "floating_cta_target" | "main_cta_target") =>
    page ? (getTranslatedValue(page, field) as string | undefined) : undefined;
  const floatingAction = resolveInheritedCta(
    (typeof content.floating_cta_type === "string" && content.floating_cta_type) || page?.floating_cta_type,
    floatingTarget || siteTarget("floating_cta_target"),
    page?.main_cta_type,
    siteTarget("main_cta_target"),
  );
  // The page-title subtitle is translatable like the SEO fields above.
  const pageSubtitle = page
    ? ((getTranslatedSectionContent(page, node.id, "page_subtitle") as string | undefined) ?? "")
    : "";
  const visibleSections = (page?.sections ?? []).filter((s) => s.show);
  // Per-page SEO is opt-in ("Advanced SEO"). When off, the overrides above are
  // ignored at render time and the page falls back to the site-wide SEO.
  const advancedSeoEnabled = isAdvancedSeoEnabled(content);
  const otherSlugs = routeSlugsOf(allNodes, node.id);
  const parentCandidates = getParentCandidates(node, allNodes);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // The kinds this page can be switched to. One that can't hold the sections placed
  // on the page is listed but off (planPageKindChange returns null for it).
  const allSections = page?.sections ?? allNodes;
  const kindOptions = pageKindChoices(node).map((option) => ({
    kind: option,
    blocked: option !== kind && planPageKindChange(node, option, allSections) === null,
  }));
  const changeKind = (next: PageNodeKind) => {
    const plan = planPageKindChange(node, next, allSections);
    if (!plan) return;
    storeApi.getState().changePageNodeKind(node.id, next);
    // A type without a URL takes the page out of the preview: show the main page again.
    const ui = useUIStore.getState();
    if (!pageKindOwnsUrl(next) && node.page_slug && ui.previewSlug === node.page_slug) {
      ui.setPreviewSlug(null);
    }
    if (plan.movedUpIds.length === 0) return;
    // The pages nested under this one changed place too: say which.
    const moved = allSections
      .filter((s) => plan.movedUpIds.includes(s.id))
      .map((s) => s.label || t("Untitled"));
    toast.message(t("Moved up one level: {{pages}}", { pages: moved.join(", ") }), {
      description: t("Nothing can be nested under this page type. You can undo with Ctrl+Z."),
    });
  };

  return (
    <div className="flex flex-col">
      <div className="px-1 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("All pages")}
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
            <KindIcon className="size-[18px]" />
          </span>
          <Input
            value={node.label}
            onChange={(e) => { update({ label: e.target.value }); }}
            placeholder={t("Page name")}
            className="h-8 flex-1 text-[14px] font-bold"
          />
        </div>
        {/* Status / quick actions */}
        <div className="mt-2.5 flex items-center gap-2 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 px-2.5 py-2">
          <span className="inline-flex items-center rounded-full bg-chrome-accent-bg px-2 py-0.5 text-[11px] font-semibold text-chrome-accent-ink">
            {t(kindLabel)}
          </span>
          <div className="flex-1" />
          {hasUrl && node.page_slug && (
            <button
              onClick={() => { useUIStore.getState().setPreviewSlug(node.page_slug ?? null); }}
              className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
            >
              <ExternalLink className="h-3 w-3" />
              {t("Preview")}
            </button>
          )}
          <button
            onClick={onDuplicate}
            className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
          >
            <Copy className="h-3 w-3" />
            {t("Duplicate")}
          </button>
          <button
            onClick={() => { setDeleteOpen(true); }}
            className="rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-danger hover:bg-chrome-danger-bg"
          >
            {t("Delete")}
          </button>
          <PageDeleteDialog
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            label={node.label}
            attachedCount={attachedContent.length}
            onDelete={(deleteSections) => { onBack(); storeApi.getState().deletePageNode(node.id, deleteSections); }}
          />
        </div>
      </div>

      <div className="mt-3 px-1 pb-6">
        <PanelList
          scope="pages-detail"
          language={page ? <EditorLanguageChip page={page} storeApi={storeApi} /> : undefined}
        >
          {buildPageSettingsGroup({
            node,
            kind,
            kindOptions,
            onKindChange: changeKind,
            hasUrl,
            hiddenParent: hiddenAncestor(node, allNodes),
            otherSlugs,
            parentCandidates,
            content,
            update,
            updateContent,
          })}

          {hasUrl && page &&
            buildPageTitleGroup({
              page,
              content,
              updateContent,
              subtitle: pageSubtitle,
              onSubtitleChange: (value) => { setContentField("page_subtitle", value); },
              updatePage: (updates) => { storeApi.getState().updatePage(updates); },
            })}

          {hasUrl &&
            buildAdvancedSeoGroup({
              advancedSeoEnabled,
              updateContent,
              seoTitle,
              setSeo: setContentField,
              seoDescription,
              content,
              nodeLabel: node.label,
              pageId: page?.id,
            })}

          {hasUrl &&
            buildFloatingCtaGroup({
              enabled: floatingOverrideEnabled,
              updateContent,
              content,
              label: floatingLabel,
              target: floatingTarget,
              setContentField,
              sections: visibleSections,
              siteSocialIcon: page?.floating_cta_social_icon ?? false,
              action: floatingAction,
            })}

          {kind !== "external" && buildSectionsOnPageGroup(attachedContent)}
        </PanelList>
      </div>
    </div>
  );
}
