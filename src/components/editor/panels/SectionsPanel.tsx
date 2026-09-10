/**
 * @file SectionsPanel.tsx
 * @description Sections tab — a master → detail editor. The LIST view shows compact
 * <ObjectRow>s grouped by page (Main page / each sub-page / hidden pages) with a type
 * tile, meta line, and a kebab menu. Selecting a row opens the DETAIL view: identity
 * header, status strip, and the shared <PanelList>/<PanelGroup> disclosure groups
 * (Content, Type & layout, Title & subtitle, Navigation, Card background, Background).
 */

import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from "react";
import { pluralize } from "@/lib/editor/format";
import { toast } from "sonner";
import { exportSectionsToJson, parseSectionsFromJson } from "@/lib/section-transfer";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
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
  Copy,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUpToLine,
  ArrowDownToLine,
  MoreHorizontal,
  ArrowLeft,
  ExternalLink,
  Eye,
  EyeOff,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  Upload,
  Download,
  Square,
  Columns2,
  Columns3,
  Columns4,
  LayoutGrid,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SectionEditorRegistry } from "@/components/editor/section-editors/SectionEditorRegistry";
import { SectionBackgroundEditor } from "@/components/editor/shared/SectionBackgroundEditor";
import { CardBackgroundEditor } from "@/components/editor/shared/CardBackgroundEditor";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import { AddSectionDialog } from "@/components/editor/AddSectionDialog";
import { getSectionTypeIcon, getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import {
  getAllowedLayouts,
  isCardGridLayout,
  getLineSectionIds,
  LAYOUT_LABELS,
} from "@/lib/section-layout-matrix";
import {
  isPageNodeSection,
  pageNodeKind,
  groupContentByPage,
  getSectionAssignment,
  assignToPageNodePatch,
  MAIN_PAGE_ID,
  type GroupedContent,
} from "@/lib/page-nodes";
import { useStore } from "zustand";
import { useUIStore } from "@/store";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import {
  PanelGroup,
  PanelFieldLabel,
} from "@/components/editor/shared/PanelGroup";
import { PanelList } from "@/components/editor/shared/PanelList";
import { EditorLanguageChip } from "@/components/editor/shared/EditorLanguageChip";
import { ChromeSearchField } from "@/components/editor/shared/ChromeSearchField";
import { ObjectRow, ObjectRowMenuItem, type ObjectRowRelationship } from "@/components/editor/shared/ObjectRow";
import {
  sectionTypeSummary,
  sectionContentSummary,
  titleStyleSummary,
  cardBackgroundSummary,
} from "@/lib/editor/panel-summaries";
import type { Page, Section, SectionType } from "@/types";
import type { EditorStore, EditorStoreApi } from "@/store";

// Layout options for the visual picker in the detail view. `bars` drives the
// mini glyph (N bars of the given width) so the option reads at a glance.
const LAYOUT_DEFS: { value: Section["layout"]; label: string; icon: typeof Square; bars: number[] }[] = [
  { value: "card", label: "Card", icon: Square, bars: [26] },
  { value: "card-half", label: "2 Cards", icon: Columns2, bars: [12, 12] },
  { value: "card-third", label: "3 Cards", icon: Columns3, bars: [8, 8, 8] },
  { value: "card-quarter", label: "4 Cards", icon: Columns4, bars: [6, 6, 6, 6] },
  { value: "full-width", label: "Full", icon: LayoutGrid, bars: [30] },
];

// "Spacing to next section" options for the visual picker (mirrors LAYOUT_DEFS).
// `gap` drives the mini glyph: two stacked bars whose vertical gap grows with the
// spacing, so Minimal reads as flush and Large as a big break.
const SPACING_DEFS: { value: "minimal" | "default" | "large"; label: string; gap: number }[] = [
  { value: "minimal", label: "Minimal", gap: 0 },
  { value: "default", label: "Default", gap: 4 },
  { value: "large", label: "Large", gap: 9 },
];

// "Side margins" options for full-width sections only (mirrors SPACING_DEFS). `pad`
// drives the mini glyph: a bar that shrinks inward as the inset grows, so None reads
// edge-to-edge and Large reads as pulled off the edges.
const INSET_DEFS: { value: "none" | "small" | "large"; label: string; pad: number }[] = [
  { value: "none", label: "None", pad: 0 },
  { value: "small", label: "Small", pad: 4 },
  { value: "large", label: "Large", pad: 9 },
];

interface SectionsPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

// ── List row ────────────────────────────────────────────────────────────────
// Hosts the per-row `useSortable` hook and renders the shared <ObjectRow>.

function SortableSectionRow({
  section,
  storeApi,
  relationship,
  onSelect,
  onDuplicate,
}: {
  section: Section;
  storeApi: EditorStoreApi;
  relationship?: ObjectRowRelationship;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const typeLabel = getSectionTypeLabel(section.type);
  const isHiddenOnPage =
    section.navigation_mode === "hidden" &&
    section.hidden_location === "page" &&
    !!section.page_slug;
  const layoutLabel = LAYOUT_LABELS[section.layout] ?? "Card";
  const meta = `${typeLabel} · ${layoutLabel}${
    isHiddenOnPage ? ` · /${section.page_slug ?? ""}` : ""
  }`;

  return (
    <ObjectRow
      ref={setNodeRef}
      icon={getSectionTypeIcon(section.type)}
      tileClassName={getSectionTileClass(section.type)}
      title={section.label || typeLabel}
      meta={meta}
      off={!section.show}
      relationship={relationship}
      style={style}
      dragHandleProps={{ ...attributes, ...listeners }}
      onSelect={() => { onSelect(section.id); }}
      onMoveUp={() => { moveByOne(storeApi, section.id, -1); }}
      onMoveDown={() => { moveByOne(storeApi, section.id, 1); }}
      menu={
        <>
          <ObjectRowMenuItem
            icon={section.show ? EyeOff : Eye}
            onClick={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
          >
            {section.show ? "Hide" : "Show"}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={Copy}
            onClick={() => { onDuplicate(section.id); }}
          >
            Duplicate
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowUpToLine}
            onClick={() => { moveTo(storeApi, section.id, "top"); }}
          >
            Move to top
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowDownToLine}
            onClick={() => { moveTo(storeApi, section.id, "bottom"); }}
          >
            Move to bottom
          </ObjectRowMenuItem>
          <div className="my-1 h-px bg-chrome-line" />
          <ObjectRowMenuItem
            icon={Trash2}
            destructive
            onClick={() => { storeApi.getState().removeSection(section.id); }}
          >
            Delete
          </ObjectRowMenuItem>
        </>
      }
    />
  );
}

// Move a section to the top or bottom of the full section array.
function moveTo(storeApi: EditorStoreApi, id: string, where: "top" | "bottom") {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  if (i === -1) return;
  ids.splice(i, 1);
  if (where === "top") ids.unshift(id);
  else ids.push(id);
  storeApi.getState().reorderSections(ids);
}

// Single-step keyboard reorder (⌘/Ctrl+↑/↓ via ObjectRow): swap with the adjacent
// section in the full section array, mirroring the drag reorder's global model.
function moveByOne(storeApi: EditorStoreApi, id: string, dir: -1 | 1) {
  const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i === -1 || j < 0 || j >= ids.length) return;
  const swapped = ids[i];
  const target = ids[j];
  if (swapped === undefined || target === undefined) return;
  ids[i] = target;
  ids[j] = swapped;
  storeApi.getState().reorderSections(ids);
}

// ── Detail view ─────────────────────────────────────────────────────────────

interface DetailViewProps {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
  pageId: string;
  onBack: () => void;
  /** Duplicate this section and navigate to the copy. */
  onDuplicate: () => void;
}

function DetailView({ section, page, storeApi, pageId, onBack, onDuplicate }: DetailViewProps) {
  const {
    isDefaultLanguage,
    currentLanguage,
    getTranslatedSectionContent,
    getTranslatedSectionField,
    updateSectionTranslation,
    updateSectionField,
  } = useEditorLanguage();
  const currentLang = getLanguageByCode(currentLanguage);
  const effectiveColors = useEffectiveColors(page);
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));

  const [pendingType, setPendingType] = useState<SectionType | null>(null);

  const upSection = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(section.id, updates);
  };
  const handleMetaChange = (field: "label" | "description", value: string) => {
    if (isDefaultLanguage) {
      upSection({ [field]: value });
      return;
    }
    // `page` is a render snapshot; `translations` is written back whole, so it
    // must be derived from the LIVE page or concurrent edits are reverted (C8).
    storeApi.getState().updatePage((live) => ({
      translations: updateSectionField(live, section.id, field, value).translations,
    }));
  };
  const handleContentChange = (updates: Record<string, unknown>) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSectionContent(section.id, updates);
      return;
    }
    storeApi.getState().updatePage((live) => {
      let newPage = live;
      for (const [field, value] of Object.entries(updates)) {
        newPage = updateSectionTranslation(newPage, section.id, field, value);
      }
      return { translations: newPage.translations };
    });
  };

  const isEmpty = section.type === "empty";
  const typeLabel = getSectionTypeLabel(section.type);
  const HeaderIcon = getSectionTypeIcon(section.type);
  const allowedLayouts = getAllowedLayouts(section.type);

  // Card vs. line background wiring:
  // - "Card background" applies to layouts that HAVE a card box (card + grid).
  // - "Background" (line) is shared across a card-grid row, so it reads/writes the
  //   row's FIRST card. For non-grid layouts it edits this section directly.
  const layoutHasCard = section.layout === "card" || isCardGridLayout(section.layout);
  const isGridLine = isCardGridLayout(section.layout);
  const lineSectionIds = isGridLine
    ? getLineSectionIds(page.sections ?? [], section.id)
    : [section.id];
  const lineFirstId = lineSectionIds[0] ?? section.id;
  const lineFirst =
    (page.sections ?? []).find((s) => s.id === lineFirstId) ?? section;
  // Line background writes target the row's first card; divider fields stay on the
  // current section (the row divider is driven by the row's last card at render).
  const DIVIDER_KEYS = new Set(["divider_type", "divider_color", "divider_intensity"]);
  const onLineBackgroundChange = (updates: Record<string, unknown>) => {
    const own: Record<string, unknown> = {};
    const line: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (DIVIDER_KEYS.has(k)) own[k] = v;
      else line[k] = v;
    }
    if (Object.keys(own).length > 0) upSection(own);
    if (Object.keys(line).length > 0) {
      storeApi.getState().updateSection(lineFirstId, line);
    }
  };
  const displayLabel = getTranslatedSectionField(page, section.id, "label") ?? "";
  const displayDescription = getTranslatedSectionField(page, section.id, "description") ?? "";
  const defaultContent = section.content as Record<string, unknown>;
  const content = isDefaultLanguage
    ? defaultContent
    : Object.fromEntries(
        Object.keys(defaultContent).map((field) => [
          field,
          getTranslatedSectionContent(page, section.id, field),
        ]),
      );

  const handleTypeSelect = (next: SectionType) => {
    if (next === section.type) return;
    if (Object.keys(defaultContent).length > 0) setPendingType(next);
    else storeApi.getState().changeSectionType(section.id, next);
  };

  const lineBgSummary =
    lineFirst.background_type && lineFirst.background_type !== "default"
      ? lineFirst.background_type.charAt(0).toUpperCase() + lineFirst.background_type.slice(1)
      : "Theme default";

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="px-1 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-chrome-sm px-2 py-1 text-[11.5px] font-bold text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All sections
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <span className={cn("flex size-[34px] shrink-0 items-center justify-center rounded-[7px]", getSectionTileClass(section.type))}>
            <HeaderIcon className="size-[18px]" />
          </span>
          {isEmpty ? (
            // Empty sections have no "Title & subtitle" group, so keep the title
            // editable here; every other type edits it inside that group.
            <Input
              value={displayLabel}
              onChange={(e) => { handleMetaChange("label", e.target.value); }}
              placeholder="Section title"
              className="h-8 flex-1 text-[14px] font-bold"
            />
          ) : (
            <div className="flex h-8 flex-1 items-center truncate text-[14px] font-bold text-chrome-ink">
              {displayLabel || (
                <span className="font-medium text-chrome-ink-3">Untitled section</span>
              )}
            </div>
          )}
        </div>
        {/* Status / quick actions */}
        <div className="mt-2.5 flex items-center gap-2 rounded-chrome-lg border border-chrome-line bg-chrome-surface-2 px-2.5 py-2">
          <span className="inline-flex items-center rounded-full bg-chrome-accent-bg px-2 py-0.5 text-[11px] font-semibold text-chrome-accent-ink">
            {typeLabel}
          </span>
          <button
            onClick={() => {
              useUIStore.getState().setPreviewSlug(sectionPageSlug(section, page.sections ?? []));
              useUIStore.getState().setActiveSectionId(section.id);
            }}
            className="inline-flex items-center gap-1 rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
            title="Show this section in the preview"
          >
            <ExternalLink className="h-3 w-3" />
            Preview
          </button>
          <div className="flex-1" />
          <Switch
            checked={section.show}
            onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
            aria-label={section.show ? "Hide section" : "Show section"}
            className="shrink-0"
          />
          <button
            onClick={onDuplicate}
            className="rounded-chrome-sm px-2 py-1 text-[11.5px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
          >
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
                <AlertDialogTitle>Delete this section?</AlertDialogTitle>
                <AlertDialogDescription>
                  “{section.label || section.type}” will be removed. You can undo with Ctrl+Z.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => { onBack(); storeApi.getState().removeSection(section.id); }}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Groups */}
      <div className="mt-3 px-1 pb-6">
        <PanelList
          scope="sections-detail"
          language={<EditorLanguageChip page={page} storeApi={storeApi} />}
        >
          {/* Content */}
          {!isEmpty && (
            <PanelGroup title="Content" summary={sectionContentSummary(section)}>
              <div
                className={cn(
                  "flex items-center gap-2 rounded-chrome-sm px-2.5 py-1.5 text-[11.5px] font-semibold",
                  isDefaultLanguage
                    ? "bg-chrome-surface-3 text-chrome-ink-2"
                    : "bg-chrome-accent-bg text-chrome-accent-ink",
                )}
              >
                <LanguageFlag language={currentLang} />
                <span>Editing in {currentLang?.nativeName}</span>
              </div>
              <SectionEditorRegistry
                sectionType={section.type}
                sectionId={section.id}
                pageId={pageId}
                content={content}
                onContentChange={handleContentChange}
                sections={page.sections?.map((s) => ({
                  id: s.id,
                  label: s.label,
                  navigation_mode: s.navigation_mode,
                  page_slug: s.page_slug,
                  hidden_location: s.hidden_location,
                  show: s.show,
                }))}
              />
            </PanelGroup>
          )}

          {/* Type & layout */}
          <PanelGroup title="Type & layout" summary={sectionTypeSummary(section)}>
            <div>
              <PanelFieldLabel>Section type</PanelFieldLabel>
              <Select value={section.type} onValueChange={(v) => { if (v) handleTypeSelect(v); }}>
                <SelectTrigger className="h-10">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-[5px]", getSectionTileClass(section.type))}>
                      <HeaderIcon className="size-3.5" />
                    </span>
                    <span className="truncate text-[12.5px] font-semibold">{typeLabel}</span>
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(SECTION_TYPES_BY_CATEGORY).map(([category, types]) => (
                    <SelectGroup key={category}>
                      <SelectLabel className="text-[10px] uppercase tracking-wide">{category}</SelectLabel>
                      {types.map((st) => {
                        const ItemIcon = getSectionTypeIcon(st.value);
                        return (
                          <SelectItem key={st.value} value={st.value} label={st.label}>
                            <div className="flex items-center gap-2">
                              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-[5px]", getSectionTileClass(st.value))}>
                                <ItemIcon className="size-3.5" />
                              </span>
                              <span>{st.label}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!isEmpty && (
              <div>
                <PanelFieldLabel>Layout</PanelFieldLabel>
                <div className="grid grid-cols-5 gap-1.5">
                  {LAYOUT_DEFS.map((lo) => {
                    const on = section.layout === lo.value;
                    const enabled = allowedLayouts.includes(lo.value) || on;
                    return (
                      <button
                        key={lo.value}
                        disabled={!enabled}
                        onClick={() => { upSection({ layout: lo.value }); }}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                          on
                            ? "border-chrome-accent bg-chrome-accent-bg"
                            : "border-chrome-line hover:border-chrome-accent/60",
                          !enabled && "cursor-not-allowed opacity-35 hover:border-chrome-line",
                        )}
                        title={lo.label}
                      >
                        <span className="flex h-3.5 items-end gap-[2px]">
                          {lo.bars.map((w, i) => (
                            <span
                              key={i}
                              className={cn("h-3.5 rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")}
                              style={{ width: w }}
                            />
                          ))}
                        </span>
                        <span
                          className={cn(
                            "whitespace-nowrap text-[9.5px] font-semibold",
                            on ? "text-chrome-accent" : "text-chrome-ink-3",
                          )}
                        >
                          {lo.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div>
              <PanelFieldLabel>Spacing to next section</PanelFieldLabel>
              <div className="grid grid-cols-3 gap-1.5">
                {SPACING_DEFS.map((sp) => {
                  const on = (section.spacing_to_next ?? "default") === sp.value;
                  return (
                    <button
                      key={sp.value}
                      onClick={() => {
                        upSection({ spacing_to_next: sp.value === "default" ? undefined : sp.value });
                      }}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                        on
                          ? "border-chrome-accent bg-chrome-accent-bg"
                          : "border-chrome-line hover:border-chrome-accent/60",
                      )}
                      title={sp.label}
                    >
                      <span className="flex h-3.5 w-6 flex-col justify-center" style={{ gap: sp.gap }}>
                        <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")} />
                        <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")} />
                      </span>
                      <span
                        className={cn(
                          "whitespace-nowrap text-[9.5px] font-semibold",
                          on ? "text-chrome-accent" : "text-chrome-ink-3",
                        )}
                      >
                        {sp.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10.5px] leading-tight text-chrome-ink-3">
                Minimal merges this with the next section; Large adds a big gap.
              </p>
            </div>
            {section.layout === "full-width" && (
              <div>
                <PanelFieldLabel>Side margins</PanelFieldLabel>
                <div className="grid grid-cols-3 gap-1.5">
                  {INSET_DEFS.map((io) => {
                    const on = (section.full_width_inset ?? "none") === io.value;
                    return (
                      <button
                        key={io.value}
                        onClick={() => {
                          upSection({ full_width_inset: io.value === "none" ? undefined : io.value });
                        }}
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-chrome-sm border px-1 pb-1.5 pt-2 transition-colors",
                          on
                            ? "border-chrome-accent bg-chrome-accent-bg"
                            : "border-chrome-line hover:border-chrome-accent/60",
                        )}
                        title={io.label}
                      >
                        <span className="flex h-3.5 w-6 items-center justify-center">
                          <span
                            className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-chrome-ink-3/40")}
                            style={{ width: 24 - io.pad * 2 }}
                          />
                        </span>
                        <span
                          className={cn(
                            "whitespace-nowrap text-[9.5px] font-semibold",
                            on ? "text-chrome-accent" : "text-chrome-ink-3",
                          )}
                        >
                          {io.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[10.5px] leading-tight text-chrome-ink-3">
                  Keeps full-width content off the screen edges. Large stays wider than a card.
                </p>
              </div>
            )}
          </PanelGroup>

          {/* Title & subtitle */}
          {!isEmpty && (
            <PanelGroup title="Title & subtitle" summary={titleStyleSummary(section)}>
              <div>
                <PanelFieldLabel>Title</PanelFieldLabel>
                <div className="flex items-center gap-1.5">
                  <Input
                    value={displayLabel}
                    onChange={(e) => { handleMetaChange("label", e.target.value); }}
                    placeholder="Section title"
                    className="h-9 flex-1 font-semibold"
                  />
                  <Popover>
                    <PopoverTrigger
                      render={
                        <button
                          type="button"
                          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-chrome-sm border border-chrome-line px-2 text-[11px] font-semibold text-chrome-ink-2 hover:bg-chrome-surface-3"
                          title="Title style"
                          aria-label="Title style"
                        >
                          <SlidersHorizontal className="size-3.5" />
                          <span>{titleStyleSummary(section)}</span>
                          {/* Show the title colour + show/hide state at a glance, so
                              they read off the trigger without opening the popover. */}
                          <span
                            aria-hidden
                            className="size-3 shrink-0 rounded-full border border-chrome-line-strong"
                            style={{ backgroundColor: toHexDefault(section.title_color || effectiveColors.heading) }}
                          />
                          {section.show_title === false
                            ? <EyeOff aria-hidden className="size-3.5 shrink-0 text-chrome-ink-3" />
                            : <Eye aria-hidden className="size-3.5 shrink-0 text-chrome-ink-2" />}
                        </button>
                      }
                    />
                    <PopoverContent align="end" className="w-60">
                      <div className="flex flex-col gap-3">
                        <div>
                          <PanelFieldLabel>Heading level</PanelFieldLabel>
                          <Segmented
                            options={[
                              { value: "h1", label: "H1" },
                              { value: "h2", label: "H2" },
                              { value: "h3", label: "H3" },
                            ]}
                            value={section.title_heading_level ?? "h2"}
                            onChange={(v) => { upSection({ title_heading_level: v as "h1" | "h2" | "h3" }); }}
                          />
                        </div>
                        <div>
                          <PanelFieldLabel>Alignment</PanelFieldLabel>
                          <Segmented
                            options={[
                              { value: "left", icon: AlignLeft },
                              { value: "center", icon: AlignCenter },
                              { value: "right", icon: AlignRight },
                            ]}
                            value={section.title_alignment ?? "left"}
                            onChange={(v) => { upSection({ title_alignment: v as "left" | "center" | "right" }); }}
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-chrome-ink-2">Title colour</span>
                          <ColorPickerPopover
                            value={section.title_color || undefined}
                            defaultColor={toHexDefault(effectiveColors.heading)}
                            onChange={(color) => { upSection({ title_color: color }); }}
                            onReset={() => { upSection({ title_color: "" }); }}
                            label="Title color"
                            size="md"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-chrome-ink-2">Show title</span>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => { upSection({ show_title: section.show_title === false }); }}
                            className="h-7 w-7 shrink-0 text-chrome-ink-2 hover:text-chrome-ink"
                            aria-label={section.show_title === false ? "Show title" : "Hide title"}
                            title={section.show_title === false ? "Show title" : "Hide title"}
                          >
                            {section.show_title === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </Button>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <PanelFieldLabel>Subtitle</PanelFieldLabel>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { upSection({ show_subtitle: section.show_subtitle === false }); }}
                    className="h-7 w-7 shrink-0 text-chrome-ink-2 hover:text-chrome-ink"
                    aria-label={section.show_subtitle === false ? "Show subtitle" : "Hide subtitle"}
                    title={section.show_subtitle === false ? "Show subtitle" : "Hide subtitle"}
                  >
                    {section.show_subtitle === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
                <RichTextEditor
                  content={displayDescription}
                  onChange={(html) => { handleMetaChange("description", html); }}
                  minHeight="64px"
                  pageId={pageId}
                  themeTextColor={toHexDefault(effectiveColors.text)}
                />
              </div>
            </PanelGroup>
          )}

          {/* Navigation */}
          {!isEmpty && (
            <PanelGroup title="Navigation" summary={navSummary(section, page)}>
              <NavigationAssign section={section} page={page} storeApi={storeApi} />
            </PanelGroup>
          )}

          {/* Card background — only for layouts that have a card box (not full-width). */}
          {!isEmpty && layoutHasCard && (
            <PanelGroup title="Card background" summary={cardBackgroundSummary(section)}>
              <CardBackgroundEditor
                hideHeading
                backgroundType={section.card_background_type ?? "default"}
                backgroundColor={section.card_background_color}
                gradientStart={section.card_gradient_start}
                gradientEnd={section.card_gradient_end}
                gradientStartDefault={toHexDefault(effectiveColors.primary)}
                gradientEndDefault={toHexDefault(effectiveColors.gradientEnd)}
                backgroundImage={section.card_background_image}
                backgroundVideo={section.card_background_video}
                overlayOpacity={section.card_overlay_opacity}
                hideBorder={section.card_hide_border}
                pageId={pageId}
                onChange={(updates) => { upSection(updates); }}
              />
            </PanelGroup>
          )}

          {/* Background — the section/line background. For a card-grid row this is the
              shared band behind the whole row, sourced from the row's first card. */}
          {!isEmpty && (
            <PanelGroup title={isGridLine ? "Background (line)" : "Background"} summary={lineBgSummary}>
              {isGridLine && (
                <p className="text-[11px] text-chrome-ink-3">
                  Shared by every card in this row.
                </p>
              )}
              <SectionBackgroundEditor
                hideHeading
                backgroundType={lineFirst.background_type ?? "default"}
                backgroundColor={lineFirst.background_color}
                gradientStart={lineFirst.gradient_start}
                gradientEnd={lineFirst.gradient_end}
                gradientStartDefault={toHexDefault(effectiveColors.primary)}
                gradientEndDefault={toHexDefault(effectiveColors.gradientEnd)}
                backgroundImage={lineFirst.background_image}
                backgroundImageMobile={lineFirst.background_image_mobile}
                backgroundVideo={lineFirst.background_video}
                overlayOpacity={lineFirst.overlay_opacity}
                pageId={pageId}
                dividerType={section.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
                dividerColor={section.divider_color}
                dividerIntensity={section.divider_intensity}
                onChange={onLineBackgroundChange}
              />
            </PanelGroup>
          )}
        </PanelList>
      </div>

      {/* Type-change confirm */}
      <AlertDialog open={pendingType !== null} onOpenChange={(o) => { if (!o) setPendingType(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change section type?</AlertDialogTitle>
            <AlertDialogDescription>
              Switching to “{pendingType ? getSectionTypeLabel(pendingType) : ""}” will clear this
              section’s current content. Its title, position, colors, and background are kept. You can
              undo with Ctrl+Z.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingType) storeApi.getState().changeSectionType(section.id, pendingType);
                setPendingType(null);
              }}
            >
              Change type
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Detail sub-components ────────────────────────────────────────────────────

function Segmented({
  options,
  value,
  onChange,
}: {
  options: { value: string; label?: string; icon?: typeof AlignLeft }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded-chrome-sm border border-chrome-line">
      {options.map((o, i) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            onClick={() => { onChange(o.value); }}
            className={cn(
              "flex items-center justify-center px-2.5 py-1.5 text-[11px] font-bold transition-colors",
              i > 0 && "border-l border-chrome-line",
              // This Segmented lives in a Popover portal (outside [data-editor]), where
              // the scoped `--chrome-*` tokens fall back to the SITE accent (can be
              // violet). Use the raw var with a literal chrome-blue fallback — the same
              // portal-safe pattern as RoleBadge — so the active segment is always blue.
              on
                ? "bg-[var(--chrome-accent-bg,#E7EDFE)] text-[var(--chrome-accent-ink,#1748CB)]"
                : "bg-chrome-surface text-chrome-ink-2 hover:bg-chrome-surface-3",
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" /> : o.label}
          </button>
        );
      })}
    </div>
  );
}

// A short human-readable summary of the section's page placement.
function navSummary(section: Section, page: Page): string {
  const { target } = getSectionAssignment(section);
  if (target === MAIN_PAGE_ID) {
    return (section.navigation_mode ?? "menu") === "hidden" ? "On main page (no nav link)" : "In main menu";
  }
  const node = (page.sections ?? []).find((s) => s.id === target);
  return node ? `On ${node.label}` : "On a sub-page";
}

// Radio list that assigns a content section to a page (Main, or a page node with a URL).
function NavigationAssign({
  section,
  page,
  storeApi,
}: {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
}) {
  const { target, inNav } = getSectionAssignment(section);
  // A content section can be placed on Main, any sub-page (needs a URL), or any
  // hidden page. Submenus don't render content of their own, so they're excluded.
  const pageTargets = (page.sections ?? []).filter((s) => {
    if (!isPageNodeSection(s)) return false;
    const kind = pageNodeKind(s);
    // Submenus and external links hold no page content of their own.
    if (kind === "submenu" || kind === "external") return false;
    if (kind === "hidden") return true;
    return !!s.page_slug;
  });

  const options: { key: string; label: string; desc: string; active: boolean; apply: () => void }[] = [
    {
      key: "main-nav",
      label: "Main menu",
      desc: "Shown on the main page and linked in the navigation",
      active: target === MAIN_PAGE_ID && inNav,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, MAIN_PAGE_ID, true); },
    },
    {
      key: "main-hidden",
      label: "Main page, no nav link",
      desc: "On the main page but not shown in the navigation menu",
      active: target === MAIN_PAGE_ID && !inNav,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, MAIN_PAGE_ID, false); },
    },
    ...pageTargets.map((node) => ({
      key: node.id,
      label: `On ${node.label}`,
      desc: node.page_slug
        ? `Renders on the /${node.page_slug} page`
        : "On a hidden page (give it a URL to publish)",
      active: target === node.id,
      apply: () => { storeApi.getState().assignSectionToPage(section.id, node.id); },
    })),
  ];

  return (
    <div className="flex flex-col gap-1.5">
      {options.map((o) => (
        <button
          key={o.key}
          onClick={o.apply}
          className={cn(
            "flex items-start gap-2 rounded-chrome-sm border px-2.5 py-2 text-left transition-colors",
            o.active
              ? "border-chrome-accent bg-chrome-accent-bg"
              : "border-chrome-line hover:border-chrome-accent/50",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2",
              o.active ? "border-chrome-accent" : "border-chrome-ink-3/40",
            )}
          >
            {o.active && <span className="h-1.5 w-1.5 rounded-full bg-chrome-accent" />}
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-chrome-ink">{o.label}</span>
            <span className="block text-[10.5px] text-chrome-ink-3">{o.desc}</span>
          </span>
        </button>
      ))}
      <p className="mt-1 text-[10.5px] text-chrome-ink-3">
        Create and organise pages, sub-pages and hidden pages in the <strong>Pages</strong> tab.
      </p>
    </div>
  );
}

// ── Grouped list ────────────────────────────────────────────────────────────

interface GroupDef {
  key: string;
  name: string;
  badge?: string;
  sections: Section[];
}

function buildGroups(allSections: Section[], grouped: GroupedContent): GroupDef[] {
  const groups: GroupDef[] = [
    { key: "main", name: "Main page", sections: grouped.main },
  ];
  // One group per sub-page and per hidden page (even with 0 sections, so a freshly
  // created page is visible and targetable). Submenus hold no page content of their
  // own, so they don't get a group.
  const pageNodes = allSections
    .filter(isPageNodeSection)
    .sort((a, b) => a.sort_order - b.sort_order);
  for (const node of pageNodes) {
    const kind = pageNodeKind(node);
    // Submenus and external links render no content group of their own.
    if (kind === "submenu" || kind === "external") continue;
    const slug = node.page_slug;
    let badge: string;
    if (kind === "hidden") {
      badge = slug ? `HIDDEN /${slug}` : "HIDDEN";
    } else {
      // Sub-pages need a URL to be routable; skip until one is set.
      if (slug === undefined || slug === "") continue;
      badge = `/${slug}`;
    }
    const rows = grouped.byNodeId.get(node.id) ?? [];
    groups.push({ key: node.id, name: node.label, badge, sections: rows });
  }
  return groups;
}

// The URL slug of the page a content section renders on (null = the main page).
function sectionPageSlug(section: Section, allSections: Section[]): string | null {
  if (
    section.navigation_mode === "hidden" &&
    section.hidden_location === "parent" &&
    section.hidden_parent_id
  ) {
    const anchor = allSections.find((s) => s.id === section.hidden_parent_id);
    return anchor?.page_slug ?? null;
  }
  return null;
}

// ── Main SectionsPanel ──────────────────────────────────────────────────────

// Module-level so the selectors are stable identities, and so the "no sections"
// case returns the SAME array every time — a fresh `[]` in a selector is a new
// snapshot on every check and makes useSyncExternalStore loop forever.
const EMPTY_SECTIONS: Section[] = [];
/** Select the page currently being edited. */
const selectPage = (s: EditorStore) => s.page;
/** Select the page's sections, falling back to the shared EMPTY_SECTIONS identity. */
const selectSections = (s: EditorStore) => s.page?.sections ?? EMPTY_SECTIONS;

export function SectionsPanel({ storeApi, pageId }: SectionsPanelProps) {
  const page = useStore(storeApi, selectPage);
  const allSections = useStore(storeApi, selectSections);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  // Two-way sync with the live preview via the UI store's activeSectionId.
  const activeSectionId = useUIStore((s) => s.activeSectionId);
  const lastActiveRef = useRef<string | null>(null);

  // Editor → preview: open a section's detail, move the preview to its page, and
  // flag it active so the preview scrolls to it.
  const handleSelect = useCallback(
    (id: string) => {
      lastActiveRef.current = id;
      setSelectedId(id);
      const secs = storeApi.getState().page?.sections ?? [];
      const sec = secs.find((s) => s.id === id);
      useUIStore.getState().setPreviewSlug(sec ? sectionPageSlug(sec, secs) : null);
      useUIStore.getState().setActiveSectionId(id);
    },
    [storeApi],
  );

  const handleBack = useCallback(() => {
    lastActiveRef.current = null;
    setSelectedId(null);
    useUIStore.getState().setActiveSectionId(null);
  }, []);

  // Duplicate a section, then open the new copy's detail view.
  const handleDuplicate = useCallback(
    (id: string) => {
      const newId = storeApi.getState().duplicateSection(id);
      if (newId) handleSelect(newId);
    },
    [storeApi, handleSelect],
  );

  // Preview → editor: clicking a section in the preview opens its detail here.
  useEffect(() => {
    if (!activeSectionId || activeSectionId === lastActiveRef.current) return;
    lastActiveRef.current = activeSectionId;
    const sec = storeApi.getState().page?.sections?.find((s) => s.id === activeSectionId);
    if (sec && !isPageNodeSection(sec)) setSelectedId(activeSectionId);
  }, [activeSectionId, storeApi]);

  // Content sections only — page nodes (metadata) are managed in the Pages tab.
  const grouped = useMemo(() => groupContentByPage(allSections), [allSections]);
  const groups = useMemo(() => buildGroups(allSections, grouped), [allSections, grouped]);
  const contentCount = useMemo(
    () => allSections.filter((s) => !isPageNodeSection(s)).length,
    [allSections],
  );
  // Filter sections by title (label) within each page group; groups with no
  // matches are hidden entirely while a query is active.
  const q = query.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, sections: g.sections.filter((s) => (s.label || "").toLowerCase().includes(q)) }))
      .filter((g) => g.sections.length > 0);
  }, [groups, q]);
  // dnd: reorder against the (possibly filtered) content-row order rendered below.
  const rowIds = useMemo(
    () => filteredGroups.flatMap((g) => g.sections.map((s) => s.id)),
    [filteredGroups],
  );

  const groupOpen = (key: string) => openGroups[key] !== false; // default open
  const toggleGroup = (key: string) => {
    setOpenGroups((g) => ({ ...g, [key]: !groupOpen(key) }));
  };
  const allExpanded = groups.length > 0 && groups.every((g) => openGroups[g.key] !== false);
  const toggleAllGroups = () => {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.key] = !allExpanded; // collapse if all open, else expand
    setOpenGroups(next);
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
      const from = ids.indexOf(active.id as string);
      const to = ids.indexOf(over.id as string);
      if (from === -1 || to === -1) return;
      const reordered = [...ids];
      reordered.splice(from, 1);
      reordered.splice(to, 0, active.id as string);
      storeApi.getState().reorderSections(reordered);
    },
    [storeApi],
  );

  const handleAdd = useCallback(
    (type: SectionType) => {
      // Drop the new section onto whatever page the live preview is showing: if a
      // sub-page is being previewed (previewSlug), attach it there; otherwise Main.
      const slug = useUIStore.getState().previewSlug;
      if (slug) {
        const anchor = (storeApi.getState().page?.sections ?? []).find(
          (s) =>
            s.page_slug === slug &&
            (s.navigation_mode === "page" ||
              (s.navigation_mode === "hidden" && s.hidden_location === "page")),
        );
        if (anchor) {
          storeApi.getState().addSection(type, undefined, assignToPageNodePatch(anchor.id));
          return;
        }
      }
      storeApi.getState().addSection(type);
    },
    [storeApi],
  );
  const handleExport = useCallback(() => {
    const json = exportSectionsToJson(storeApi.getState().page?.sections ?? []);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sections-${pageId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [storeApi, pageId]);
  const handleImportFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>): void => {
      const file = e.target.files?.[0];
      if (importInputRef.current) importInputRef.current.value = "";
      if (!file) return;
      void file.text().then((text) => {
        const imported = parseSectionsFromJson(text);
        const existing = storeApi.getState().page?.sections ?? [];
        storeApi.getState().updatePage({
          sections: [...existing, ...imported.map((s, i) => ({ ...s, sort_order: existing.length + i }))],
        });
        toast.success(`Imported ${pluralize(imported.length, "section")}`);
      }).catch((err: unknown) => {
        toast.error(`Import failed: ${err instanceof Error ? err.message : "Unknown error"}`);
      });
    },
    [storeApi],
  );

  const selected = selectedId ? allSections.find((s) => s.id === selectedId) : undefined;

  if (!page) return null;

  // ── DETAIL ──
  if (selected && !isPageNodeSection(selected)) {
    return (
      <DetailView
        section={selected}
        page={page}
        storeApi={storeApi}
        pageId={pageId}
        onBack={handleBack}
        onDuplicate={() => { handleDuplicate(selected.id); }}
      />
    );
  }

  // ── LIST ──
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 pb-2.5">
        <h2 className="text-[15px] font-bold text-chrome-ink">Sections</h2>
        <span className="rounded-full bg-chrome-surface-3 px-2 py-0.5 text-[11px] font-semibold text-chrome-ink-2">
          {contentCount}
        </span>
        <div className="flex-1" />
        {groups.length > 1 && (
          <button
            onClick={toggleAllGroups}
            className="flex size-8 items-center justify-center rounded-chrome-sm text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
            title={allExpanded ? "Collapse all" : "Expand all"}
            aria-label={allExpanded ? "Collapse all groups" : "Expand all groups"}
          >
            {allExpanded ? (
              <ChevronsDownUp className="h-4 w-4" />
            ) : (
              <ChevronsUpDown className="h-4 w-4" />
            )}
          </button>
        )}
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="flex size-8 items-center justify-center rounded-chrome-sm text-chrome-ink-2 hover:bg-chrome-surface-3 hover:text-chrome-ink"
                aria-label="More section actions"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            }
          />
          <PopoverContent align="end" className="w-44 p-1">
            <ObjectRowMenuItem icon={Upload} onClick={() => { importInputRef.current?.click(); }}>
              Import JSON
            </ObjectRowMenuItem>
            <ObjectRowMenuItem icon={Download} onClick={handleExport} disabled={contentCount === 0}>
              Export JSON
            </ObjectRowMenuItem>
          </PopoverContent>
        </Popover>
        <Button size="sm" onClick={() => { setAddOpen(true); }}>
          <Plus className="mr-1 h-4 w-4" />
          Add section
        </Button>
      </div>

      {contentCount > 0 && (
        <div className="mb-2.5 flex">
          <ChromeSearchField value={query} onChange={setQuery} placeholder="Search sections by title" />
        </div>
      )}

      {contentCount === 0 && groups.length === 1 ? (
        <Card className="p-8 text-center">
          <p className="mb-4 text-chrome-ink-3">No sections yet</p>
          <div className="flex flex-col items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setAddOpen(true); }}>
              <Plus className="mr-2 h-4 w-4" />
              Create your first section
            </Button>
            <Button variant="secondary" size="sm" onClick={() => { importInputRef.current?.click(); }}>
              <Plus className="mr-2 h-4 w-4" />
              Import from JSON
            </Button>
          </div>
        </Card>
      ) : q && filteredGroups.length === 0 ? (
        <div className="rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
          <p className="text-sm text-chrome-ink-3">No sections match “{query}”.</p>
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-1">
              {filteredGroups.map((g) => (
                <div key={g.key} className="mt-1.5">
                  <button
                    onClick={() => { toggleGroup(g.key); }}
                    className="flex w-full items-center gap-1.5 rounded-chrome-sm px-1.5 py-1 hover:bg-chrome-surface-3"
                  >
                    {groupOpen(g.key) ? (
                      <ChevronDown className="h-3 w-3 text-chrome-ink-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-chrome-ink-3" />
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
                      {g.name}
                    </span>
                    {g.badge && (
                      <span className="rounded-full bg-chrome-surface-3 px-1.5 py-0.5 text-[9px] font-semibold text-chrome-ink-2">
                        {g.badge}
                      </span>
                    )}
                    <span className="text-[10.5px] text-chrome-ink-3">{g.sections.length}</span>
                    <span className="ml-1 h-px flex-1 bg-chrome-line" />
                  </button>
                  {groupOpen(g.key) && (
                    <div className="mt-1 flex flex-col gap-0.5">
                      {g.sections.length === 0 ? (
                        <p className="px-2 py-1.5 text-[11px] text-chrome-ink-3">
                          {g.key === "main"
                            ? "No sections on the main page yet."
                            : "No sections yet — preview this page, then Add section."}
                        </p>
                      ) : (
                        g.sections.map((s) => (
                          <SortableSectionRow
                            key={s.id}
                            section={s}
                            storeApi={storeApi}
                            relationship={
                              s.navigation_mode === "hidden" &&
                              s.hidden_location === "page" &&
                              !!s.page_slug
                                ? "hidden-url"
                                : s.navigation_mode === "submenu"
                                  ? "child"
                                  : undefined
                            }
                            onSelect={handleSelect}
                            onDuplicate={handleDuplicate}
                          />
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Footer */}
      <div className="mt-3 flex items-center gap-3 border-t border-chrome-line pt-2.5">
        <span className="text-[11px] text-chrome-ink-3">Drag rows to reorder</span>
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />
      <AddSectionDialog open={addOpen} onOpenChange={setAddOpen} onAdd={handleAdd} />
    </div>
  );
}
