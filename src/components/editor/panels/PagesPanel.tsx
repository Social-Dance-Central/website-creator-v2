/**
 * @file PagesPanel.tsx
 * @description The "Pages" tab — a master → detail editor mirroring the Sections
 * tab. The LIST view shows the virtual Main page plus each page node as a compact,
 * drag-to-reorder row (page tile + label + meta + kebab). Selecting a row opens the
 * DETAIL view (name, page settings, assigned sections, delete). Each page node is a
 * `metadata` section (or an auto-adopted legacy anchor); structure round-trips
 * through the existing navigation fields — no DB shape change (see @/lib/page-nodes).
 */

import { useState, useEffect, useMemo, useCallback } from "react";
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
import { Switch } from "@/components/ui/switch";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
  GripVertical,
  FileText,
  ChevronRight,
  ChevronDown,
  EyeOff,
  Home,
  ExternalLink,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpToLine,
  ArrowDownToLine,
  MoreHorizontal,
  CornerDownRight,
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

// Small tinted tile holding a page-kind icon — mirrors the Sections tab's tile.
function PageTile({ icon: Icon, size = 26 }: { icon: typeof FileText; size?: number }) {
  return (
    <div
      className="flex items-center justify-center rounded-[7px] shrink-0 bg-chrome-accent/10 text-chrome-accent"
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </div>
  );
}

function MenuItem({
  icon: Icon,
  children,
  onClick,
  destructive,
}: {
  icon: typeof Trash2;
  children: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[12.5px] text-left transition-colors",
        destructive ? "text-destructive hover:bg-destructive/10" : "hover:bg-chrome-surface-3",
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      {children}
    </button>
  );
}

function AccordionCard({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-[10px] border">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-2 bg-card px-3 py-2.5 text-left transition-colors hover:bg-chrome-surface-3"
      >
        <span className="flex-1 text-[12.5px] font-bold">{title}</span>
        {summary && <span className="truncate text-[11px] text-muted-foreground">{summary}</span>}
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        )}
      </button>
      {open && <div className="border-t px-3 pb-3.5 pt-3">{children}</div>}
    </div>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">{children}</div>;
}

// Uppercase divider header that separates the row groups (mirrors the Sections tab).
function GroupHeader({ label }: { label: string }) {
  return (
    <div className="mt-3 mb-1 flex items-center gap-1.5 px-1.5">
      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
      <span className="ml-1 h-px flex-1 bg-border" />
    </div>
  );
}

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
      <FieldLabel>Page URL</FieldLabel>
      <div className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">/</span>
        <Input
          value={value}
          onChange={(e) => { onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-")); }}
          placeholder="page-url"
          className={cn("h-9", error && "border-destructive focus-visible:ring-destructive")}
        />
      </div>
      {error && (
        <div className="mt-1 flex items-center gap-1 text-xs text-destructive">
          <AlertCircle className="h-3 w-3" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}

// ── List row ────────────────────────────────────────────────────────────────

function PageRow({
  node,
  attachedCount,
  depth,
  dragDepth,
  storeApi,
  onSelect,
}: {
  node: Section;
  attachedCount: number;
  depth: number;
  /** Projected depth while this row is the active drag target (overrides `depth`). */
  dragDepth?: number;
  storeApi: EditorStoreApi;
  onSelect: (id: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });
  const effectiveDepth = dragDepth ?? depth;
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    marginLeft: effectiveDepth > 0 ? effectiveDepth * INDENT_WIDTH : undefined,
  };

  const kind = pageNodeKind(node);
  const { label: kindLabel, icon: KindIcon } = KIND_META[kind];
  const hasUrl = kind === "page" || (kind === "hidden" && node.hidden_location === "page");
  const meta = `${kindLabel}${hasUrl && node.page_slug ? ` · /${node.page_slug}` : ""} · ${attachedCount.toString()} section${attachedCount !== 1 ? "s" : ""}`;

  const act = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => { onSelect(node.id); }}
      className={cn(
        "group flex items-center gap-2 rounded-lg border border-transparent px-1.5 py-1.5 cursor-pointer transition-colors hover:bg-chrome-surface-3",
        isDragging && "bg-muted",
      )}
    >
      <span
        {...attributes}
        {...listeners}
        onClick={(e) => { e.stopPropagation(); }}
        className="shrink-0 cursor-grab active:cursor-grabbing touch-none text-muted-foreground/60 hover:text-muted-foreground"
        title="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </span>
      {effectiveDepth > 0 && <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-chrome-accent/60" />}
      <PageTile icon={KindIcon} />
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-semibold truncate">{node.label || kindLabel}</div>
        <div className="text-[10.5px] text-muted-foreground truncate">{meta}</div>
      </div>
      {hasUrl && node.page_slug && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            useUIStore.getState().setPreviewSlug(node.page_slug ?? null);
          }}
          className="shrink-0 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-chrome-accent"
          aria-label="Open this page in the preview"
          title="Open this page in the preview"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      )}
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger
          render={
            <button
              onClick={(e) => { e.stopPropagation(); }}
              className="shrink-0 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Page actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          }
        />
        <PopoverContent align="end" className="w-44 p-1" onClick={(e) => { e.stopPropagation(); }}>
          <MenuItem icon={ArrowUpToLine} onClick={() => { act(() => { moveTo(storeApi, node.id, "top"); }); }}>
            Move to top
          </MenuItem>
          <MenuItem icon={ArrowDownToLine} onClick={() => { act(() => { moveTo(storeApi, node.id, "bottom"); }); }}>
            Move to bottom
          </MenuItem>
          <div className="my-1 h-px bg-border" />
          <MenuItem
            icon={Trash2}
            destructive
            onClick={() => { act(() => { storeApi.getState().deletePageNode(node.id, false); }); }}
          >
            Delete
          </MenuItem>
        </PopoverContent>
      </Popover>
    </div>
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
}: {
  node: Section;
  page: Page | null;
  allNodes: Section[];
  attachedContent: Section[];
  storeApi: EditorStoreApi;
  onBack: () => void;
}) {
  const kind = pageNodeKind(node);
  const { isDefaultLanguage, getTranslatedSectionContent, updateSectionTranslation } =
    useEditorLanguage();
  const { label: kindLabel, icon: KindIcon } = KIND_META[kind];
  // Sub-pages and hidden pages both own a direct URL (a hidden page is only ever
  // reachable by its own link — never "on the main page").
  const hasUrl = kind === "page" || kind === "hidden";
  const [panels, setPanels] = useState({ settings: true, seo: false, sections: false });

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
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-chrome-surface-3 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All pages
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <PageTile icon={KindIcon} size={34} />
          <Input
            value={node.label}
            onChange={(e) => { update({ label: e.target.value }); }}
            placeholder="Page name"
            className="flex-1 h-9 text-[15px] font-bold"
          />
        </div>
        {/* Status / quick actions */}
        <div className="mt-2.5 flex items-center gap-2 rounded-[10px] border bg-muted/40 px-2.5 py-2">
          <span className="inline-flex items-center rounded-full bg-chrome-accent/10 px-2 py-0.5 text-[11px] font-semibold text-chrome-accent">
            {kindLabel}
          </span>
          <div className="flex-1" />
          {hasUrl && node.page_slug && (
            <button
              onClick={() => { useUIStore.getState().setPreviewSlug(node.page_slug ?? null); }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold text-muted-foreground hover:bg-muted"
            >
              <ExternalLink className="h-3 w-3" />
              Preview
            </button>
          )}
          <AlertDialog>
            <AlertDialogTrigger
              render={
                <button className="rounded-md px-2 py-1 text-[11.5px] font-semibold text-destructive hover:bg-destructive/10">
                  Delete
                </button>
              }
            />
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete “{node.label}”?</AlertDialogTitle>
                <AlertDialogDescription>
                  {attachedContent.length > 0
                    ? `This page has ${attachedContent.length.toString()} assigned section${attachedContent.length !== 1 ? "s" : ""}. Choose what to do with them. You can undo with Ctrl+Z.`
                    : "The page will be removed. You can undo with Ctrl+Z."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                {attachedContent.length > 0 && (
                  <AlertDialogAction onClick={() => { onBack(); storeApi.getState().deletePageNode(node.id, false); }}>
                    Move sections to Main
                  </AlertDialogAction>
                )}
                <AlertDialogAction
                  onClick={() => { onBack(); storeApi.getState().deletePageNode(node.id, true); }}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {attachedContent.length > 0 ? "Delete page + sections" : "Delete page"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 px-1 pb-6">
        <AccordionCard
          title="Page settings"
          summary={hasUrl && node.page_slug ? `/${node.page_slug}` : kindLabel}
          open={panels.settings}
          onToggle={() => { setPanels((p) => ({ ...p, settings: !p.settings })); }}
        >
          <div className="flex flex-col gap-3">
            {kind === "hidden" && (
              <p className="rounded-md bg-muted/50 px-2.5 py-2 text-[11px] text-muted-foreground">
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
                <FieldLabel>{kind === "page" ? "Nest under (optional)" : "Parent"}</FieldLabel>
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
                      <span className="text-muted-foreground">Top level (none)</span>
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
              <div className="flex flex-col gap-2 border-t pt-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5 pr-2">
                    <FieldLabel>Hide navigation header</FieldLabel>
                    <p className="text-[11px] text-muted-foreground">
                      Remove the top navigation bar on this page.
                    </p>
                  </div>
                  <Switch
                    checked={content.hide_nav === true}
                    onCheckedChange={(v) => { updateContent({ hide_nav: v }); }}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5 pr-2">
                    <FieldLabel>Hide footer</FieldLabel>
                    <p className="text-[11px] text-muted-foreground">
                      Remove the site footer on this page.
                    </p>
                  </div>
                  <Switch
                    checked={content.hide_footer === true}
                    onCheckedChange={(v) => { updateContent({ hide_footer: v }); }}
                  />
                </div>
              </div>
            )}
          </div>
        </AccordionCard>

        {hasUrl && (
          <AccordionCard
            title="Advanced SEO"
            summary={advancedSeoEnabled ? "On" : "Off"}
            open={panels.seo}
            onToggle={() => { setPanels((p) => ({ ...p, seo: !p.seo })); }}
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5 pr-2">
                  <FieldLabel>Enable Advanced SEO</FieldLabel>
                  <p className="text-[11px] text-muted-foreground">
                    Off by default — this page uses your site-wide SEO. Turn on to give
                    it its own title, description, and search-engine visibility.
                  </p>
                </div>
                <Switch
                  checked={advancedSeoEnabled}
                  onCheckedChange={(v) => { updateContent({ advanced_seo: v }); }}
                />
              </div>

              {advancedSeoEnabled && (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <div>
                    <FieldLabel>Page Title</FieldLabel>
                    <Input
                      value={seoTitle}
                      onChange={(e) => { setSeo("seo_title", e.target.value); }}
                      placeholder={node.label || "This page's title"}
                      maxLength={60}
                      className="h-9"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {seoTitle.length}/60 chars • Recommended: 50–60
                    </p>
                  </div>
                  <div>
                    <FieldLabel>Meta Description</FieldLabel>
                    <Textarea
                      value={seoDescription}
                      onChange={(e) => { setSeo("seo_description", e.target.value); }}
                      placeholder="Describe this page in 1–2 sentences"
                      maxLength={160}
                      rows={3}
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {seoDescription.length}/160 chars • Recommended: 150–160
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5 pr-2">
                      <FieldLabel>Hide from search engines</FieldLabel>
                      <p className="text-[11px] text-muted-foreground">
                        Add a noindex tag and drop this page from the sitemap.
                      </p>
                    </div>
                    <Switch
                      checked={content.noindex === true}
                      onCheckedChange={(v) => { updateContent({ noindex: v }); }}
                    />
                  </div>
                  <div>
                    <FieldLabel>Canonical URL</FieldLabel>
                    <Input
                      value={(content.canonical_url as string | undefined) ?? ""}
                      onChange={(e) => { updateContent({ canonical_url: e.target.value }); }}
                      placeholder="https://example.com/this-page"
                      className="h-9"
                    />
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Overrides the site-wide canonical for this page only. Enter the full
                      absolute URL (it may point to another domain). Leave blank to use your
                      site's default.
                    </p>
                    {typeof content.canonical_url === "string" &&
                      content.canonical_url.trim() !== "" &&
                      !isValidCanonicalUrl(content.canonical_url) && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-destructive">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          Enter a full URL starting with http:// or https://
                        </p>
                      )}
                  </div>
                </div>
              )}
            </div>
          </AccordionCard>
        )}

        <AccordionCard
          title="Sections on this page"
          summary={`${attachedContent.length.toString()} assigned`}
          open={panels.sections}
          onToggle={() => { setPanels((p) => ({ ...p, sections: !p.sections })); }}
        >
          {attachedContent.length === 0 ? (
            <p className="text-[11.5px] text-muted-foreground">
              No sections assigned yet. Add or assign sections to this page from the Sections tab.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {attachedContent.map((s) => (
                <div key={s.id} className="rounded-md border px-2.5 py-1.5 text-[12px] font-medium">
                  {s.label || s.type}
                </div>
              ))}
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            className="mt-2.5 w-full"
            onClick={() => { useUIStore.getState().setActiveTab("sections"); }}
          >
            Go to the Sections tab
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </AccordionCard>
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
                className="w-full flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-chrome-surface-3 hover:text-accent-foreground text-left transition-colors"
              >
                <Icon className="h-5 w-5 mt-0.5 shrink-0 text-chrome-accent" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-xs text-muted-foreground">{description}</span>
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
  // Nav-visible pages/submenus (ordered as a tree) vs. standalone hidden pages.
  const visibleTree = useMemo(
    () => orderTree(pageNodes.filter((n) => pageNodeKind(n) !== "hidden")),
    [pageNodes],
  );
  const hiddenNodes = useMemo(
    () => pageNodes.filter((n) => pageNodeKind(n) === "hidden"),
    [pageNodes],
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
      />
    );
  }

  // ── LIST ──
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2">
        <h2 className="text-[15px] font-bold">Pages</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {pageNodes.length + 1}
        </span>
        <div className="flex-1" />
        <Button size="sm" onClick={() => { setAddOpen(true); }}>
          <Plus className="mr-1 h-4 w-4" />
          Add page
        </Button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Pages, submenus &amp; the navigation order. Assign sections to a page in the Sections tab.
      </p>

      {/* Main (home) page — virtual root, always present, never deletable. */}
      <div className="mt-3 flex items-center gap-2.5 rounded-[10px] border bg-card px-2.5 py-2">
        <PageTile icon={Home} />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold">Main page</p>
          <p className="text-[10.5px] text-muted-foreground">
            {grouped.main.length === 0
              ? "No sections yet"
              : `${grouped.main.length.toString()} section${grouped.main.length !== 1 ? "s" : ""}`}
          </p>
        </div>
        <button
          onClick={() => { useUIStore.getState().setPreviewSlug(null); }}
          className="shrink-0 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-chrome-accent"
          aria-label="Open the main page in the preview"
          title="Open the main page in the preview"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
          Home
        </span>
      </div>

      {pageNodes.length === 0 ? (
        <Card className="mt-2 rounded-[10px] p-6 text-center">
          <p className="text-sm text-muted-foreground mb-1">No extra pages</p>
          <p className="text-xs text-muted-foreground/70">
            Everything lives on the Main page. Add sub-pages, submenus, or hidden pages here.
          </p>
        </Card>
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
                <GroupHeader label="Pages & submenus" />
                <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-0.5">
                    {visibleTree.map(({ node, depth }) => (
                      <PageRow
                        key={node.id}
                        node={node}
                        depth={depth}
                        dragDepth={activeDragId === node.id ? projected?.depth : undefined}
                        attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                        storeApi={storeApi}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </SortableContext>
              </>
            )}
            {hiddenNodes.length > 0 && (
              <>
                <GroupHeader label="Hidden pages" />
                <SortableContext items={hiddenIds} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-0.5">
                    {hiddenNodes.map((node) => (
                      <PageRow
                        key={node.id}
                        node={node}
                        depth={0}
                        attachedCount={(grouped.byNodeId.get(node.id) ?? []).length}
                        storeApi={storeApi}
                        onSelect={handleSelect}
                      />
                    ))}
                  </div>
                </SortableContext>
              </>
            )}
          </DndContext>
          <p className="mt-3 border-t pt-2.5 text-[11px] text-muted-foreground/70">Drag rows to reorder — drag right to nest under the row above, left to un-nest</p>
        </>
      )}

      <AddPageDialog open={addOpen} onOpenChange={setAddOpen} onAdd={handleAddKind} />
    </div>
  );
}
