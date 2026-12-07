/**
 * @file PagesPanel.tsx
 * @description The "Pages" tab — a master → detail editor mirroring the Sections
 * tab. The LIST view shows the virtual Main page plus each page node as a compact,
 * drag-to-reorder <ObjectRow> (page tile + label + meta + kebab). Selecting a row
 * opens the DETAIL view (name, page settings, assigned sections, delete) built from
 * the shared <PanelList>/<PanelGroup> primitives. Each page node is a `metadata`
 * section (or an auto-adopted legacy anchor); structure round-trips through the
 * existing navigation fields — no DB shape change (see @/lib/page-nodes).
 *
 * Responsibility split — see `./pages/*`:
 * - `use-page-tree.ts` — store mirror + grouping/tree derivation
 * - `use-page-dnd.ts` — drag state + re-parent/reorder-on-drop resolution
 * - `use-page-actions.ts` — add/select/indent/outdent/duplicate callbacks
 * - `PageTreeList.tsx` — the DndContext-wrapped tree + drag overlay render
 * - `PageDetail.tsx`, `AddPageDialog.tsx`, `SortablePageRow.tsx` — the other
 *   views/rows this panel switches between
 */

import { useState } from "react";
import { pluralize } from "@/lib/editor/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Plus, Home, ExternalLink } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import { PageDetail } from "./pages/PageDetail";
import { AddPageDialog } from "./pages/AddPageDialog";
import { PageTreeList } from "./pages/PageTreeList";
import { usePageTree } from "./pages/use-page-tree";
import { usePageDnd } from "./pages/use-page-dnd";
import { usePageActions } from "./pages/use-page-actions";
import { useTranslation } from "react-i18next";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface PagesPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

export function PagesPanel({ storeApi }: PagesPanelProps) {
  const { t } = useTranslation("editor");
  const [addOpen, setAddOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const {
    page,
    pageNodes,
    grouped,
    filteredPageNodes,
    visibleTree,
    hiddenNodes,
    visibleIds,
    hiddenIds,
    flatVisible,
    leafIds,
  } = usePageTree(storeApi, query);

  const dnd = usePageDnd({ storeApi, visibleIds, hiddenIds, flatVisible, leafIds });

  const { handleAddKind, handleSelect, handleIndent, handleOutdent, handleDuplicate } =
    usePageActions({ storeApi, visibleTree, pageNodes, leafIds, setSelectedId });

  if (!page) return null;

  const selected = selectedId ? pageNodes.find((n) => n.id === selectedId) : undefined;

  // ── DETAIL ──
  if (selected) {
    return (
      <PageDetail
        node={selected}
        page={page}
        allNodes={pageNodes}
        attachedContent={grouped.byNodeId.get(selected.id) ?? []}
        storeApi={storeApi}
        onBack={() => { setSelectedId(null); }}
        onDuplicate={() => { handleDuplicate(selected.id); }}
      />
    );
  }

  // ── LIST ──
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h2 className="text-[15px] font-bold text-chrome-ink">{t("Pages")}</h2>
        <span className="rounded-full bg-chrome-surface-3 px-2 py-0.5 text-[11px] font-semibold text-chrome-ink-2">
          {pageNodes.length + 1}
        </span>
        <div className="flex-1" />
        <Button size="sm" onClick={() => { setAddOpen(true); }}>
          <Plus className="mr-1 h-4 w-4" />
          {t("Add page")}
        </Button>
      </div>
      <PanelNote className="mt-1">
        {t("Pages, submenus & the navigation order. Assign sections to a page in the Sections tab.")}
      </PanelNote>

      {/* Main (home) page — virtual root, always present, never deletable.
          Also hosts the optional "Home" navbar-link toggle for this page. */}
      <div className="mt-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface">
        <div className="flex items-center gap-2.5 px-2.5 py-2">
          <span className="flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
            <Home className="size-3.5" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-chrome-ink">{t("Main page")}</p>
            <p className="text-[10.5px] text-chrome-ink-3">
              {grouped.main.length === 0
                ? t("No sections yet")
                // TODO(i18n): plural — pluralize() concatenates a raw English noun.
                : pluralize(grouped.main.length, "section")}
            </p>
          </div>
          <button
            onClick={() => { useUIStore.getState().setPreviewSlug(null); }}
            className="shrink-0 flex h-6 w-6 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-accent"
            aria-label={t("Open the main page in the preview")}
            title={t("Open the main page in the preview")}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <span className="rounded-full bg-chrome-surface-3 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-chrome-ink-2">
            {t("Home")}
          </span>
        </div>

        <div className="h-px bg-chrome-line" />

        <div className="px-2.5 py-1">
          <ChromeSwitchRow
            label={t("Show Home link in menu")}
            help={t("Adds a navigation item that links back to the main page.")}
            checked={page.show_home_nav_link === true}
            onChange={(v) => { storeApi.getState().updatePage({ show_home_nav_link: v }); }}
          />
          {page.show_home_nav_link === true && (
            <Input
              value={page.home_nav_label ?? ""}
              placeholder={t("Home")}
              onChange={(e) => { storeApi.getState().updatePage({ home_nav_label: e.target.value }); }}
              className="mb-2 h-9"
            />
          )}
          <ChromeSwitchRow
            label={t("Show parent page in dropdowns")}
            help={t("Each dropdown menu lists its parent page as the first option.")}
            checked={page.nav_dropdown_parent_link === true}
            onChange={(v) => { storeApi.getState().updatePage({ nav_dropdown_parent_link: v }); }}
          />
        </div>
      </div>

      {pageNodes.length > 0 && (
        <div className="mt-3 flex">
          <ChromeSearchField value={query} onChange={setQuery} placeholder={t("Search pages by title or URL")} />
        </div>
      )}

      {pageNodes.length === 0 ? (
        <Card className="mt-2 rounded-chrome-lg p-6 text-center">
          <p className="text-sm text-chrome-ink-3 mb-1">{t("No extra pages")}</p>
          <p className="text-xs text-chrome-ink-3/70">
            {t("Everything lives on the Main page. Add sub-pages, submenus, or hidden pages here.")}
          </p>
        </Card>
      ) : filteredPageNodes.length === 0 ? (
        <div className="mt-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
          <p className="text-sm text-chrome-ink-3">{t("No pages match “{{query}}”.", { query })}</p>
        </div>
      ) : (
        <PageTreeList
          storeApi={storeApi}
          visibleTree={visibleTree}
          hiddenNodes={hiddenNodes}
          visibleIds={visibleIds}
          hiddenIds={hiddenIds}
          flatVisible={flatVisible}
          pageNodes={pageNodes}
          leafIds={leafIds}
          grouped={grouped}
          dnd={dnd}
          onSelect={handleSelect}
          onIndent={handleIndent}
          onOutdent={handleOutdent}
          onDuplicate={handleDuplicate}
        />
      )}

      <AddPageDialog open={addOpen} onOpenChange={setAddOpen} onAdd={handleAddKind} />
    </div>
  );
}
