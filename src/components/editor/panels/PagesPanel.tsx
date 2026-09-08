/**
 * @file PagesPanel.tsx
 * @description The "Pages" tab — a master → detail editor mirroring the Sections
 * tab. The LIST view shows the virtual Main page plus each page node as a compact,
 * drag-to-reorder <ObjectRow> (page tile + label + meta + kebab). Selecting a row
 * opens the DETAIL view (name, page settings, assigned sections, delete) built from
 * the shared <PanelList>/<PanelGroup> primitives. Each page node is a `metadata`
 * section (or an auto-adopted legacy anchor); structure round-trips through the
 * existing navigation fields — no DB shape change (see @/lib/page-nodes).
 */

import { useState, useEffect, useMemo, useCallback, type CSSProperties } from "react";
import { pluralize } from "@/lib/editor/format";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DragMoveEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Plus,
  Trash2,
  Copy,
  FileText,
  ChevronRight,
  EyeOff,
  Home,
  ExternalLink,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  ArrowDownToLine,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isReservedSlug } from "@/lib/slug";
import { isAdvancedSeoEnabled } from "@/lib/public/subpage-head";
import { isValidCanonicalUrl } from "@/lib/public/url-utils";
import {
  isPageNodeSection,
  pageNodeKind,
  getParentCandidates,
  newPageNodeOverrides,
  groupContentByPage,
  type PageNodeKind,
} from "@/lib/page-nodes";
import {
  PanelGroup,
  PanelFieldLabel,
} from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { EditorLanguageChip } from "@/components/editor/shared/EditorLanguageChip";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { ObjectRow, ObjectRowMenuItem } from "@/components/editor/shared/ObjectRow";
import { getSectionTypeIcon } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import {
  pageSettingsSummary,
  advancedSeoSummary,
  assignedSectionsSummary,
} from "@/lib/editor/panel-summaries";
import { useUIStore } from "@/store";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { EditorStoreApi } from "@/store";
import type { Page, Section } from "@/types";

interface PagesPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

const KIND_META: Record<PageNodeKind, { label: string; icon: typeof FileText }> = {
  page: { label: "Sub-page", icon: FileText },
  submenu: { label: "Submenu", icon: ChevronRight },
  hidden: { label: "Hidden page", icon: EyeOff },
};

// Move a page node to the top/bottom of the full section array (= nav order).
function moveTo(storeApi: EditorStoreApi, id: string, where: "top" | "bottom") {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  if (i === -1) return;
  ids.splice(i, 1);
  if (where === "top") ids.unshift(id);
  else ids.push(id);
  storeApi.getState().reorderSections(ids);
}

// ── Slug input with reserved + duplicate validation ─────────────────────────

function NodeSlugInput({
  value,
  otherSlugs,
  onChange,
}: {
  value: string;
  otherSlugs: string[];
  onChange: (slug: string) => void;
}) {
  const error = useMemo(() => {
    if (!value) return "A page URL is required";
    if (isReservedSlug(value)) return `"${value}" is reserved for system use`;
    if (otherSlugs.includes(value)) return `"${value}" is already used by another page`;
    return null;
  }, [value, otherSlugs]);

  return (
    <div>
      <PanelFieldLabel>Page URL</PanelFieldLabel>
      <div className="flex items-center gap-1">
        <span className="text-xs text-chrome-ink-3">/</span>
        <Input
          value={value}
          onChange={(e) => { onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-")); }}
          placeholder="page-url"
          className={cn("h-9", error && "border-chrome-danger focus-visible:ring-chrome-danger")}
        />
      </div>
      {error && (
        <div className="mt-1 flex items-center gap-1 text-xs text-chrome-danger">
          <AlertCircle className="h-3 w-3" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

// ── List row ────────────────────────────────────────────────────────────────
// Hosts the per-row `useSortable` hook and renders the shared <ObjectRow>.

function SortablePageRow({
  node,
  attachedCount,
  depth,
  dragDepth,
  storeApi,
  onSelect,
  onDuplicate,
}: {
  node: Section;
  attachedCount: number;
  depth: number;
  /** Projected depth while this row is the active drag target (overrides `depth`). */
  dragDepth?: number;
  storeApi: EditorStoreApi;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });
  const effectiveDepth = dragDepth ?? depth;
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const kind = pageNodeKind(node);
  const { label: kindLabel, icon: KindIcon } = KIND_META[kind];
  const hasUrl = kind === "page" || (kind === "hidden" && node.hidden_location === "page");
  const meta = `${kindLabel}${hasUrl && node.page_slug ? ` · /${node.page_slug}` : ""} · ${pluralize(attachedCount, "section")}`;

  return (
    <ObjectRow
      ref={setNodeRef}
      icon={KindIcon}
      title={node.label || kindLabel}
      meta={meta}
      depth={effectiveDepth}
      style={style}
      dragHandleProps={{ ...attributes, ...listeners }}
      onSelect={() => { onSelect(node.id); }}
      onPreview={
        hasUrl && node.page_slug
          ? () => { useUIStore.getState().setPreviewSlug(node.page_slug ?? null); }
          : undefined
      }
      menu={
        <>
          <ObjectRowMenuItem
            icon={ArrowUpToLine}
            onClick={() => { moveTo(storeApi, node.id, "top"); }}
          >
            Move to top
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowDownToLine}
            onClick={() => { moveTo(storeApi, node.id, "bottom"); }}
          >
            Move to bottom
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={Copy}
            onClick={() => { onDuplicate(node.id); }}
          >
            Duplicate
          </ObjectRowMenuItem>
          <div className="my-1 h-px bg-chrome-line" />
          <ObjectRowMenuItem
            icon={Trash2}
            destructive
            onClick={() => { storeApi.getState().deletePageNode(node.id, false); }}
          >
            Delete
          </ObjectRowMenuItem>
        </>
      }
    />
  );
}

// ── Detail view ─────────────────────────────────────────────────────────────

function PageDetail({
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
  const kind = pageNodeKind(node);
  const { isDefaultLanguage, getTranslatedSectionContent, updateSectionTranslation } =
    useEditorLanguage();
  const { label: kindLabel, icon: KindIcon } = KIND_META[kind];
  // Sub-pages and hidden pages both own a direct URL (a hidden page is only ever
  // reachable by its own link — never "on the main page").
  const hasUrl = kind === "page" || kind === "hidden";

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
  const setSeo = (field: "seo_title" | "seo_description", value: string) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSectionContent(node.id, { [field]: value });
      return;
    }
    if (!page) return;
    const newPage = updateSectionTranslation(page, node.id, field, value);
    storeApi.getState().updatePage({ translations: newPage.translations });
  };
  // Per-page SEO is opt-in ("Advanced SEO"). When off, the overrides above are
  // ignored at render time and the page falls back to the site-wide SEO.
  const advancedSeoEnabled = isAdvancedSeoEnabled(content);
  const otherSlugs = allNodes
    .filter((n) => n.id !== node.id && n.page_slug)
    .map((n) => n.page_slug as string);
  const parentCandidates = getParentCandidates(node, allNodes);

  return (
    <div className="flex flex-col">
      <div className="px-1 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All pages
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
            <KindIcon className="size-[18px]" />
          </span>
          <Input
            value={node.label}
            onChange={(e) => { update({ label: e.target.value }); }}
            placeholder="Page name"
            className="h-8 flex-1 text-[14px] font-bold"
          />
        </div>
        {/* Status / quick actions */}
        <div className="mt-2.5 flex items-center gap-2 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 px-2.5 py-2">
          <span className="inline-flex items-center rounded-full bg-chrome-accent-bg px-2 py-0.5 text-[11px] font-semibold text-chrome-accent-ink">
            {kindLabel}
          </span>
          <div className="flex-1" />
          {hasUrl && node.page_slug && (
            <button
              onClick={() => { useUIStore.getState().setPreviewSlug(node.page_slug ?? null); }}
              className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
            >
              <ExternalLink className="h-3 w-3" />
              Preview
            </button>
          )}
          <button
            onClick={onDuplicate}
            className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
          >
            <Copy className="h-3 w-3" />
            Duplicate
          </button>
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <button className="rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-danger hover:bg-chrome-danger-bg">
                  Delete
                </button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{node.label}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  {attachedContent.length > 0
                    ? `This page has ${pluralize(attachedContent.length, "assigned section")}. Choose what to do with them. You can undo with Ctrl+Z.`
                    : "The page will be removed. You can undo with Ctrl+Z."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {/* Full-width stacked actions: the labels are long, so a row would
                  overflow the narrow dialog card. */}
              <AlertDialogFooter className="flex-col sm:flex-col sm:justify-stretch sm:gap-2">
                {attachedContent.length > 0 && (
                  <AlertDialogAction
                    className="w-full"
                    onClick={() => { onBack(); storeApi.getState().deletePageNode(node.id, false); }}
                  >
                    Move sections to Main
                  </AlertDialogAction>
                )}
                <AlertDialogAction
                  onClick={() => { onBack(); storeApi.getState().deletePageNode(node.id, true); }}
                  className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {attachedContent.length > 0 ? "Delete page + sections" : "Delete page"}
                </AlertDialogAction>
                <AlertDialogCancel className="w-full">Cancel</AlertDialogCancel>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div className="mt-3 px-1 pb-6">
        <PanelList
          scope="pages-detail"
          language={page ? <EditorLanguageChip page={page} storeApi={storeApi} /> : undefined}
        >
          <PanelGroup title="Page settings" summary={pageSettingsSummary(node)}>
            {kind === "hidden" && (
              <p className="rounded-chrome-sm bg-chrome-surface-3 px-2.5 py-2 text-[11px] text-chrome-ink-3">
                A hidden page isn’t shown in the navigation — it’s only reachable by its
                own direct URL below.
              </p>
            )}

            {hasUrl && (
              <NodeSlugInput
                value={node.page_slug ?? ""}
                otherSlugs={otherSlugs}
                onChange={(slug) => {
                  // Hidden pages always live on their own URL; keep the field consistent.
                  update(
                    kind === "hidden"
                      ? { page_slug: slug, hidden_location: "page" }
                      : { page_slug: slug },
                  );
                }}
              />
            )}

            {(kind === "submenu" || kind === "page") && (
              <div>
                <PanelFieldLabel>{kind === "page" ? "Nest under (optional)" : "Parent"}</PanelFieldLabel>
                <Select
                  value={node.parent_section_id ?? "__none__"}
                  onValueChange={(value) => {
                    update({ parent_section_id: value && value !== "__none__" ? value : undefined });
                  }}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue>
                      {(value) => {
                        const parent = parentCandidates.find((s) => s.id === value);
                        return parent ? parent.label : "Top level (none)";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">
                      <span className="text-chrome-ink-3">Top level (none)</span>
                    </SelectItem>
                    {parentCandidates.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Campaign landings: hide the shared nav/footer on this page only. */}
            {hasUrl && (
              <>
                <div className="h-px bg-chrome-line" />
                <ChromeSwitchRow
                  label="Hide navigation header"
                  help="Remove the top navigation bar on this page."
                  checked={content.hide_nav === true}
                  onChange={(v) => { updateContent({ hide_nav: v }); }}
                />
                <ChromeSwitchRow
                  label="Hide footer"
                  help="Remove the site footer on this page."
                  checked={content.hide_footer === true}
                  onChange={(v) => { updateContent({ hide_footer: v }); }}
                />
              </>
            )}
          </PanelGroup>

          {hasUrl && (
            <PanelGroup
              title="Advanced SEO"
              summary={advancedSeoSummary(advancedSeoEnabled)}
              toggle={{
                checked: advancedSeoEnabled,
                onChange: (v) => { updateContent({ advanced_seo: v }); },
                label: "Enable advanced SEO",
              }}
            >
              <div>
                <PanelFieldLabel>Page title</PanelFieldLabel>
                <Input
                  value={seoTitle}
                  onChange={(e) => { setSeo("seo_title", e.target.value); }}
                  placeholder={node.label || "This page's title"}
                  maxLength={60}
                  className="h-9"
                />
                <p className="mt-1 text-[11px] text-chrome-ink-3">
                  {seoTitle.length}/60 chars • Recommended: 50–60
                </p>
              </div>
              <div>
                <PanelFieldLabel>Meta description</PanelFieldLabel>
                <Textarea
                  value={seoDescription}
                  onChange={(e) => { setSeo("seo_description", e.target.value); }}
                  placeholder="Describe this page in 1–2 sentences"
                  maxLength={160}
                  rows={3}
                />
                <p className="mt-1 text-[11px] text-chrome-ink-3">
                  {seoDescription.length}/160 chars • Recommended: 150–160
                </p>
              </div>
              <ChromeSwitchRow
                label="Hide from search engines"
                help="Add a noindex tag and drop this page from the sitemap."
                checked={content.noindex === true}
                onChange={(v) => { updateContent({ noindex: v }); }}
              />
              <div>
                <PanelFieldLabel>Canonical URL</PanelFieldLabel>
                <Input
                  value={(content.canonical_url as string | undefined) ?? ""}
                  onChange={(e) => { updateContent({ canonical_url: e.target.value }); }}
                  placeholder="https://example.com/this-page"
                  className="h-9"
                />
                <p className="mt-1 text-[11px] text-chrome-ink-3">
                  Overrides the site-wide canonical for this page only. Enter the full
                  absolute URL (it may point to another domain). Leave blank to use your
                  site's default.
                </p>
                {typeof content.canonical_url === "string" &&
                  content.canonical_url.trim() !== "" &&
                  !isValidCanonicalUrl(content.canonical_url) && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-chrome-danger">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      Enter a full URL starting with http:// or https://
                    </p>
                  )}
              </div>
            </PanelGroup>
          )}

          <PanelGroup
            title="Sections on this page"
            summary={assignedSectionsSummary(attachedContent.length)}
          >
            {attachedContent.length === 0 ? (
              <p className="text-[11.5px] text-chrome-ink-3">
                No sections assigned yet. Add or assign sections to this page from the Sections tab.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {attachedContent.map((s) => {
                  const SectionIcon = getSectionTypeIcon(s.type);
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-2 rounded-chrome-sm border border-chrome-line px-2 py-1.5"
                    >
                      <span className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-[6px] [&_svg]:size-3.5", getSectionTileClass(s.type))}>
                        <SectionIcon />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-chrome-ink">
                        {s.label || s.type}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <Button
              variant="secondary"
              size="sm"
              className="gap-1.5"
              onClick={() => { useUIStore.getState().setActiveTab("sections"); }}
            >
              Go to the Sections tab
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </PanelGroup>
        </PanelList>
      </div>
    </div>
  );
}

// ── Add page dialog ─────────────────────────────────────────────────────────

function AddPageDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (kind: PageNodeKind) => void;
}) {
  const kinds: { kind: PageNodeKind; description: string }[] = [
    { kind: "page", description: "A page with its own URL, listed in the nav" },
    { kind: "submenu", description: "A dropdown item nested under a parent" },
    { kind: "hidden", description: "Reachable only by its own direct URL, not shown in the nav" },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add page</DialogTitle>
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
                  <span className="text-sm font-medium">{label}</span>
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

// ── Tree ordering ───────────────────────────────────────────────────────────
// Orders page nodes as a tree: each parent is immediately followed by its
// children (nested under `parent_section_id`), carrying a depth for indentation.
function orderTree(nodes: Section[]): { node: Section; depth: number }[] {
  const idSet = new Set(nodes.map((n) => n.id));
  const childrenOf = new Map<string, Section[]>();
  const roots: Section[] = [];
  for (const n of nodes) {
    const pid = n.parent_section_id;
    if (pid && idSet.has(pid)) {
      const arr = childrenOf.get(pid) ?? [];
      arr.push(n);
      childrenOf.set(pid, arr);
    } else {
      roots.push(n);
    }
  }
  const byOrder = (a: Section, b: Section) => a.sort_order - b.sort_order;
  const out: { node: Section; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (n: Section, depth: number) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    out.push({ node: n, depth });
    for (const k of (childrenOf.get(n.id) ?? []).slice().sort(byOrder)) walk(k, depth + 1);
  };
  for (const r of roots.slice().sort(byOrder)) walk(r, 0);
  // Cycle safety: append anything not reached at the root level.
  for (const n of nodes) if (!seen.has(n.id)) out.push({ node: n, depth: 0 });
  return out;
}

// ── Drag re-nest projection ─────────────────────────────────────────────────
// Horizontal-offset projection (dnd-kit "sortable tree" pattern): while dragging,
// the pointer's horizontal travel is quantised into indentation steps to decide
// the row's projected depth + parent. Depth is capped at 1 (two levels only:
// top-level pages and their direct children).
const INDENT_WIDTH = 18;
const MAX_DEPTH = 1;

interface FlatItem {
  id: string;
  depth: number;
  parentId: string | null;
}

function clampDepth(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getProjection(
  items: FlatItem[],
  activeId: string,
  overId: string,
  dragOffset: number,
): { depth: number; parentId: string | null } | null {
  const overIndex = items.findIndex((i) => i.id === overId);
  const activeIndex = items.findIndex((i) => i.id === activeId);
  if (overIndex === -1 || activeIndex === -1) return null;
  const activeItem = items[activeIndex];
  if (!activeItem) return null;

  const newItems = arrayMove(items, activeIndex, overIndex);
  const previousItem = newItems[overIndex - 1];
  const nextItem = newItems[overIndex + 1];

  const dragDepth = Math.round(dragOffset / INDENT_WIDTH);
  const projectedDepth = activeItem.depth + dragDepth;
  const maxDepth = previousItem ? Math.min(previousItem.depth + 1, MAX_DEPTH) : 0;
  const minDepth = nextItem ? nextItem.depth : 0;
  const depth = clampDepth(projectedDepth, minDepth, maxDepth);

  const parentId = ((): string | null => {
    if (depth === 0 || !previousItem) return null;
    if (depth === previousItem.depth) return previousItem.parentId;
    if (depth > previousItem.depth) return previousItem.id;
    // depth < previousItem.depth: reuse the parent of the closest prior item at depth.
    return (
      newItems
        .slice(0, overIndex)
        .reverse()
        .find((i) => i.depth === depth)?.parentId ?? null
    );
  })();

  return { depth, parentId };
}

// ── Main PagesPanel ─────────────────────────────────────────────────────────

export function PagesPanel({ storeApi }: PagesPanelProps) {
  const [page, setPage] = useState<Page | null>(() => storeApi.getState().page);
  const [sections, setSections] = useState<Section[]>(
    () => storeApi.getState().page?.sections ?? [],
  );
  const [addOpen, setAddOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const unsub = storeApi.subscribe((state) => {
      setPage(state.page);
      setSections(state.page?.sections ?? []);
    });
    return unsub;
  }, [storeApi]);

  const pageNodes = useMemo(
    () => sections.filter(isPageNodeSection).sort((a, b) => a.sort_order - b.sort_order),
    [sections],
  );
  const grouped = useMemo(() => groupContentByPage(sections), [sections]);
  // Filter the page-node list by page URL and title (both keys).
  const q = query.trim().toLowerCase();
  const filteredPageNodes = useMemo(
    () =>
      q
        ? pageNodes.filter(
            (n) =>
              (n.page_slug ?? "").toLowerCase().includes(q) ||
              n.label.toLowerCase().includes(q),
          )
        : pageNodes,
    [pageNodes, q],
  );
  // Nav-visible pages/submenus (ordered as a tree) vs. standalone hidden pages.
  const visibleTree = useMemo(
    () => orderTree(filteredPageNodes.filter((n) => pageNodeKind(n) !== "hidden")),
    [filteredPageNodes],
  );
  const hiddenNodes = useMemo(
    () => filteredPageNodes.filter((n) => pageNodeKind(n) === "hidden"),
    [filteredPageNodes],
  );
  const visibleIds = useMemo(() => visibleTree.map((t) => t.node.id), [visibleTree]);
  const hiddenIds = useMemo(() => hiddenNodes.map((n) => n.id), [hiddenNodes]);
  // Flattened view of the nav-visible tree, used to project drag re-nesting.
  const flatVisible = useMemo<FlatItem[]>(
    () =>
      visibleTree.map((t) => ({
        id: t.node.id,
        depth: t.depth,
        parentId: t.depth > 0 ? (t.node.parent_section_id ?? null) : null,
      })),
    [visibleTree],
  );

  // Live drag state for horizontal-offset re-nesting (visible tree only).
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [overDragId, setOverDragId] = useState<string | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const projected =
    activeDragId && overDragId && visibleIds.includes(activeDragId)
      ? getProjection(flatVisible, activeDragId, overDragId, dragOffsetX)
      : null;

  const handleAddKind = useCallback(
    (kind: PageNodeKind) => {
      const label =
        kind === "page" ? "New page" : kind === "submenu" ? "New submenu" : "Hidden page";
      storeApi.getState().addSection(
        "metadata" as Section["type"],
        undefined,
        newPageNodeOverrides(kind, { label, slug: "" }),
      );
    },
    [storeApi],
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const resetDrag = () => {
    setActiveDragId(null);
    setOverDragId(null);
    setDragOffsetX(0);
  };
  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as string);
    setOverDragId(event.active.id as string);
    setDragOffsetX(0);
  };
  const handleDragMove = (event: DragMoveEvent) => {
    setDragOffsetX(event.delta.x);
  };
  const handleDragOver = (event: DragOverEvent) => {
    setOverDragId((event.over?.id as string | undefined) ?? null);
  };

  // Reorder within the full section array AND (visible tree only) re-parent the
  // dragged node from the projected depth. Two-level cap keeps nav sane.
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const activeId = active.id as string;
    const overId = over?.id as string | undefined;
    // Capture the projection now — resetDrag clears the state it derives from.
    const isVisible = visibleIds.includes(activeId);
    const proj =
      isVisible && overId ? getProjection(flatVisible, activeId, overId, dragOffsetX) : null;
    resetDrag();
    if (!overId) return;

    const positionChanged = activeId !== overId;
    if (positionChanged) {
      const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
      const from = ids.indexOf(activeId);
      const to = ids.indexOf(overId);
      if (from === -1 || to === -1) return;
      const reordered = [...ids];
      reordered.splice(from, 1);
      reordered.splice(to, 0, activeId);
      storeApi.getState().reorderSections(reordered);
    }

    // Apply re-nesting for the nav-visible tree (a purely horizontal drag on the
    // same row still re-parents even though its position is unchanged).
    if (isVisible) {
      const newParentId = proj?.parentId ?? undefined;
      const current = (storeApi.getState().page?.sections ?? []).find((s) => s.id === activeId);
      if (current && (current.parent_section_id ?? undefined) !== newParentId) {
        storeApi.getState().updateSection(activeId, { parent_section_id: newParentId });
      }
    }
  };

  // Open a page's detail and move the live preview to that page (if it owns a URL).
  const handleSelect = (id: string) => {
    setSelectedId(id);
    const node = (storeApi.getState().page?.sections ?? []).find((s) => s.id === id);
    if (
      node?.page_slug &&
      (node.navigation_mode === "page" ||
        (node.navigation_mode === "hidden" && node.hidden_location === "page"))
    ) {
      useUIStore.getState().setPreviewSlug(node.page_slug);
    }
  };

  // Duplicate a page (node + its assigned sections), then open the copy's detail view.
  const handleDuplicate = (id: string) => {
    const newId = storeApi.getState().duplicatePageNode(id);
    if (newId) handleSelect(newId);
  };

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
        <h2 className="text-[15px] font-bold text-chrome-ink">Pages</h2>
        <span className="rounded-full bg-chrome-surface-3 px-2 py-0.5 text-[11px] font-semibold text-chrome-ink-2">
          {pageNodes.length + 1}
        </span>
        <div className="flex-1" />
        <Button size="sm" onClick={() => { setAddOpen(true); }}>
          <Plus className="mr-1 h-4 w-4" />
          Add page
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-chrome-ink-3">
        Pages, submenus &amp; the navigation order. Assign sections to a page in the Sections tab.
      </p>

      {/* Main (home) page — virtual root, always present, never deletable. */}
      <div className="mt-3 flex items-center gap-2.5 rounded-chrome-lg border border-chrome-line bg-chrome-surface px-2.5 py-2">
        <span className="flex size-[26px] shrink-0 items-center justify-center rounded-[7px] bg-chrome-accent-bg text-chrome-accent">
          <Home className="size-3.5" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-chrome-ink">Main page</p>
          <p className="text-[10.5px] text-chrome-ink-3">
            {grouped.main.length === 0
              ? "No sections yet"
              : pluralize(grouped.main.length, "section")}
          </p>
        </div>
        <button
          onClick={() => { useUIStore.getState().setPreviewSlug(null); }}
          className="shrink-0 flex h-6 w-6 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-accent"
          aria-label="Open the main page in the preview"
          title="Open the main page in the preview"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <span className="rounded-full bg-chrome-surface-3 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-chrome-ink-2">
          Home
        </span>
      </div>

      {pageNodes.length > 0 && (
        <div className="mt-3 flex">
          <ChromeSearchField value={query} onChange={setQuery} placeholder="Search pages by title or URL" />
        </div>
      )}

      {pageNodes.length === 0 ? (
        <Card className="mt-2 rounded-chrome-lg p-6 text-center">
          <p className="text-sm text-chrome-ink-3 mb-1">No extra pages</p>
          <p className="text-xs text-chrome-ink-3/70">
            Everything lives on the Main page. Add sub-pages, submenus, or hidden pages here.
          </p>
        </Card>
      ) : filteredPageNodes.length === 0 ? (
        <div className="mt-3 rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
          <p className="text-sm text-chrome-ink-3">No pages match “{query}”.</p>
        </div>
      ) : (
        <>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={resetDrag}
          >
            {visibleTree.length > 0 && (
              <>
                <div className="mt-3 mb-1 flex items-center gap-1.5 px-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
                    Pages &amp; submenus
                  </span>
                  <span className="ml-1 h-px flex-1 bg-chrome-line" />
                </div>
                <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-0.5">
                    {visibleTree.map(({ node, depth }) => (
                      <SortablePageRow
                        key={node.id}
                        node={node}
                        depth={depth}
                        dragDepth={activeDragId === node.id ? projected?.depth : undefined}
                        attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                        storeApi={storeApi}
                        onSelect={handleSelect}
                        onDuplicate={handleDuplicate}
                      />
                    ))}
                  </div>
                </SortableContext>
              </>
            )}
            {hiddenNodes.length > 0 && (
              <>
                <div className="mt-3 mb-1 flex items-center gap-1.5 px-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
                    Hidden pages
                  </span>
                  <span className="ml-1 h-px flex-1 bg-chrome-line" />
                </div>
                <SortableContext items={hiddenIds} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-0.5">
                    {hiddenNodes.map((node) => (
                      <SortablePageRow
                        key={node.id}
                        node={node}
                        depth={0}
                        attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                        storeApi={storeApi}
                        onSelect={handleSelect}
                        onDuplicate={handleDuplicate}
                      />
                    ))}
                  </div>
                </SortableContext>
              </>
            )}
          </DndContext>
          <p className="mt-3 border-t border-chrome-line pt-2.5 text-[11px] text-chrome-ink-3/70">Drag rows to reorder — drag right to nest under the row above, left to un-nest</p>
        </>
      )}

      <AddPageDialog open={addOpen} onOpenChange={setAddOpen} onAdd={handleAddKind} />
    </div>
  );
}
