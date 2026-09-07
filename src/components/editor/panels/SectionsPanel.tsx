/**
 * @file SectionsPanel.tsx
 * @description Sections tab — a master → detail editor. The LIST view shows compact
 * rows grouped by page (Main page / each sub-page / hidden pages) with a category
 * tile, meta line, visibility switch and a kebab menu. Selecting a row opens the
 * DETAIL view: title, status row, and collapsible groups (Type & layout, Title &
 * subtitle, Content, Navigation, Background). Redesign of the former flat card list.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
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
  GripVertical,
  Plus,
  Trash2,
  ChevronRight,
  ChevronDown,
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
  CornerDownRight,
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
import { getSectionCategory, getCategoryTileStyle } from "@/components/editor/panels/sectionVisual";
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import {
  getAllowedLayouts,
  isCardGridLayout,
  getLineSectionIds,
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
import { useUIStore } from "@/store";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { Page, Section, SectionType } from "@/types";
import type { EditorStoreApi } from "@/store";

// Layout options for the visual picker in the detail view. `bars` drives the
// mini glyph (N bars of the given width) so the option reads at a glance.
const LAYOUT_DEFS: { value: Section["layout"]; label: string; icon: typeof Square; bars: number[] }[] = [
  { value: "card", label: "Card", icon: Square, bars: [26] },
  { value: "card-half", label: "2 Cards", icon: Columns2, bars: [12, 12] },
  { value: "card-third", label: "3 Cards", icon: Columns3, bars: [8, 8, 8] },
  { value: "card-quarter", label: "4 Cards", icon: Columns4, bars: [6, 6, 6, 6] },
  { value: "full-width", label: "Full", icon: LayoutGrid, bars: [30] },
];
const LAYOUT_LABELS: Record<string, string> = {
  card: "Card",
  "card-half": "2 Cards",
  "card-third": "3 Cards",
  "card-quarter": "4 Cards",
  "full-width": "Full width",
};

// "Spacing to next section" options for the visual picker (mirrors LAYOUT_DEFS).
// `gap` drives the mini glyph: two stacked bars whose vertical gap grows with the
// spacing, so Minimal reads as flush and Large as a big break.
const SPACING_DEFS: { value: "minimal" | "default" | "large"; label: string; gap: number }[] = [
  { value: "minimal", label: "Minimal", gap: 0 },
  { value: "default", label: "Default", gap: 4 },
  { value: "large", label: "Large", gap: 9 },
];

interface SectionsPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

// ── Category tile ───────────────────────────────────────────────────────────
// Small rounded square, tinted by the section's category, holding its type icon.

function SectionTile({ type, size = 26 }: { type: string; size?: number }) {
  const Icon = getSectionTypeIcon(type);
  const style = getCategoryTileStyle(getSectionCategory(type));
  return (
    <div
      className="flex items-center justify-center rounded-[7px] shrink-0"
      style={{ width: size, height: size, background: style.bg, color: style.fg }}
    >
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </div>
  );
}

// ── List row ────────────────────────────────────────────────────────────────

interface SectionRowProps {
  section: Section;
  storeApi: EditorStoreApi;
  isChild: boolean;
  onSelect: (id: string) => void;
}

function SectionRow({ section, storeApi, isChild, onSelect }: SectionRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isHiddenOnPage =
    section.navigation_mode === "hidden" &&
    section.hidden_location === "page" &&
    !!section.page_slug;
  const typeLabel = getSectionTypeLabel(section.type);
  const meta = `${typeLabel} · ${LAYOUT_LABELS[section.layout] ?? "Card"}${
    isHiddenOnPage ? ` · /${section.page_slug ?? ""}` : ""
  }`;

  const act = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-section-id={section.id}
      onClick={() => { onSelect(section.id); }}
      className={cn(
        "group flex items-center gap-2 rounded-lg border px-1.5 py-1.5 cursor-pointer transition-colors",
        "border-transparent hover:bg-chrome-surface-3",
        !section.show && "opacity-60",
        isDragging && "bg-chrome-surface-3",
      )}
    >
      <span
        {...attributes}
        {...listeners}
        onClick={(e) => { e.stopPropagation(); }}
        className="shrink-0 cursor-grab touch-none text-chrome-ink-3 opacity-0 transition-opacity group-hover:opacity-100 hover:text-chrome-ink-2 active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </span>
      {isChild && <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-chrome-accent/70" />}
      <SectionTile type={section.type} />
      <div className="flex-1 min-w-0">
        <div className={cn("text-[13px] font-semibold truncate", !section.show && "text-muted-foreground")}>
          {section.label || typeLabel}
        </div>
        <div className="text-[10.5px] text-muted-foreground truncate">{meta}</div>
      </div>
      {isHiddenOnPage && (
        <span className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-700">
          Hidden URL
        </span>
      )}
      {!section.show && (
        <span className="shrink-0 rounded-md bg-chrome-surface-3 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-chrome-ink-2">
          Off
        </span>
      )}
      <Switch
        checked={section.show}
        onClick={(e) => { e.stopPropagation(); }}
        onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
        aria-label={section.show ? "Hide section" : "Show section"}
        className="scale-90 shrink-0"
      />
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger
          render={
            <button
              onClick={(e) => { e.stopPropagation(); }}
              className="shrink-0 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Section actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          }
        />
        <PopoverContent align="end" className="w-44 p-1" onClick={(e) => { e.stopPropagation(); }}>
          <MenuItem icon={Copy} onClick={() => { act(() => { storeApi.getState().duplicateSection(section.id); }); }}>
            Duplicate
          </MenuItem>
          <MenuItem icon={ArrowUpToLine} onClick={() => { act(() => { moveTo(storeApi, section.id, "top"); }); }}>
            Move to top
          </MenuItem>
          <MenuItem icon={ArrowDownToLine} onClick={() => { act(() => { moveTo(storeApi, section.id, "bottom"); }); }}>
            Move to bottom
          </MenuItem>
          <div className="my-1 h-px bg-border" />
          <MenuItem
            icon={Trash2}
            destructive
            onClick={() => { act(() => { storeApi.getState().removeSection(section.id); }); }}
          >
            Delete
          </MenuItem>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function MenuItem({
  icon: Icon,
  children,
  onClick,
  destructive,
}: {
  icon: typeof Copy;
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

// ── Detail view ─────────────────────────────────────────────────────────────

interface DetailViewProps {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
  pageId: string;
  onBack: () => void;
}

type PanelKey = "type" | "title" | "content" | "nav" | "cardBg" | "bg";

function DetailView({ section, page, storeApi, pageId, onBack }: DetailViewProps) {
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

  const [panels, setPanels] = useState<Record<PanelKey, boolean>>({
    type: true,
    title: false,
    content: false,
    nav: false,
    cardBg: false,
    bg: false,
  });
  const togglePanel = (k: PanelKey) => { setPanels((p) => ({ ...p, [k]: !p[k] })); };
  const [pendingType, setPendingType] = useState<SectionType | null>(null);

  const upSection = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(section.id, updates);
  };
  const handleMetaChange = (field: "label" | "description", value: string) => {
    if (isDefaultLanguage) {
      upSection({ [field]: value });
      return;
    }
    const newPage = updateSectionField(page, section.id, field, value);
    storeApi.getState().updatePage({ translations: newPage.translations });
  };
  const handleContentChange = (updates: Record<string, unknown>) => {
    if (isDefaultLanguage) {
      storeApi.getState().updateSectionContent(section.id, updates);
      return;
    }
    let newPage = page;
    for (const [field, value] of Object.entries(updates)) {
      newPage = updateSectionTranslation(newPage, section.id, field, value);
    }
    storeApi.getState().updatePage({ translations: newPage.translations });
  };

  const isEmpty = section.type === "empty";
  const typeLabel = getSectionTypeLabel(section.type);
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

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="px-1 pt-1">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-chrome-surface-3 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All sections
        </button>
        <div className="mt-2 flex items-center gap-2.5">
          <SectionTile type={section.type} size={34} />
          {isEmpty ? (
            // Empty sections have no "Title & subtitle" accordion, so keep the
            // title editable here; every other type edits it inside the accordion.
            <Input
              value={displayLabel}
              onChange={(e) => { handleMetaChange("label", e.target.value); }}
              placeholder="Section title"
              className="flex-1 h-9 text-[15px] font-bold"
            />
          ) : (
            <div className="flex h-9 flex-1 items-center truncate text-[15px] font-bold">
              {displayLabel || (
                <span className="font-medium text-muted-foreground">Untitled section</span>
              )}
            </div>
          )}
        </div>
        {/* Status / quick actions */}
        <div className="mt-2.5 flex items-center gap-2 rounded-[10px] border bg-muted/40 px-2.5 py-2">
          <Switch
            checked={section.show}
            onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
            aria-label={section.show ? "Hide section" : "Show section"}
          />
          <span className={cn("text-xs font-semibold", section.show ? "text-emerald-600" : "text-muted-foreground")}>
            {section.show ? "Visible on site" : "Hidden from site"}
          </span>
          <div className="flex-1" />
          <button
            onClick={() => {
              useUIStore.getState().setPreviewSlug(sectionPageSlug(section, page.sections ?? []));
              useUIStore.getState().setActiveSectionId(section.id);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-semibold text-muted-foreground hover:bg-muted hover:text-chrome-accent"
            title="Show this section in the preview"
          >
            <ExternalLink className="h-3 w-3" />
            Preview
          </button>
          <button
            onClick={() => { storeApi.getState().duplicateSection(section.id); }}
            className="rounded-md px-2 py-1 text-[11.5px] font-semibold text-muted-foreground hover:bg-muted"
          >
            Duplicate
          </button>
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

      {/* Accordions */}
      <div className="mt-3 flex flex-col gap-2 px-1 pb-6">
        {/* Type & layout */}
        <AccordionCard
          title="Type & layout"
          summary={`${typeLabel} · ${LAYOUT_LABELS[section.layout] ?? "Card"}`}
          open={panels.type}
          onToggle={() => { togglePanel("type"); }}
        >
          <div className="flex flex-col gap-3">
            <div>
              <FieldLabel>Section type</FieldLabel>
              <Select value={section.type} onValueChange={(v) => { if (v) handleTypeSelect(v); }}>
                <SelectTrigger className="h-10">
                  <div className="flex items-center gap-2 min-w-0">
                    <SectionTile type={section.type} size={20} />
                    <span className="truncate text-[12.5px] font-semibold">{typeLabel}</span>
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(SECTION_TYPES_BY_CATEGORY).map(([category, types]) => (
                    <SelectGroup key={category}>
                      <SelectLabel className="uppercase tracking-wide text-[10px]">{category}</SelectLabel>
                      {types.map((st) => {
                        const ItemIcon = getSectionTypeIcon(st.value);
                        return (
                          <SelectItem key={st.value} value={st.value} label={st.label}>
                            <div className="flex items-center gap-2">
                              <ItemIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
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
                <FieldLabel>Layout</FieldLabel>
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
                          "flex flex-col items-center gap-1 rounded-lg border px-1 pb-1.5 pt-2 transition-colors",
                          on ? "border-primary bg-chrome-accent/[0.07]" : "border-border hover:border-primary/60",
                          !enabled && "opacity-35 cursor-not-allowed hover:border-border",
                        )}
                        title={lo.label}
                      >
                        <span className="flex h-3.5 items-end gap-[2px]">
                          {lo.bars.map((w, i) => (
                            <span
                              key={i}
                              className={cn("h-3.5 rounded-[2px]", on ? "bg-chrome-accent" : "bg-muted-foreground/40")}
                              style={{ width: w }}
                            />
                          ))}
                        </span>
                        <span
                          className={cn(
                            "text-[9.5px] font-semibold whitespace-nowrap",
                            on ? "text-chrome-accent" : "text-muted-foreground",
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
              <FieldLabel>Spacing to next section</FieldLabel>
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
                        "flex flex-col items-center gap-1 rounded-lg border px-1 pb-1.5 pt-2 transition-colors",
                        on ? "border-primary bg-chrome-accent/[0.07]" : "border-border hover:border-primary/60",
                      )}
                      title={sp.label}
                    >
                      <span className="flex h-3.5 w-6 flex-col justify-center" style={{ gap: sp.gap }}>
                        <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-muted-foreground/40")} />
                        <span className={cn("h-[3px] rounded-[2px]", on ? "bg-chrome-accent" : "bg-muted-foreground/40")} />
                      </span>
                      <span
                        className={cn(
                          "text-[9.5px] font-semibold whitespace-nowrap",
                          on ? "text-chrome-accent" : "text-muted-foreground",
                        )}
                      >
                        {sp.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1 text-[10.5px] leading-tight text-muted-foreground">
                Minimal merges this with the next section; Large adds a big gap.
              </p>
            </div>
          </div>
        </AccordionCard>

        {/* Title & subtitle */}
        {!isEmpty && (
          <AccordionCard
            title="Title & subtitle"
            summary={`${(section.title_heading_level ?? "h2").toUpperCase()} · ${section.title_alignment ?? "left"}`}
            open={panels.title}
            onToggle={() => { togglePanel("title"); }}
          >
            <div className="flex flex-col gap-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <FieldLabel>Title</FieldLabel>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { upSection({ show_title: section.show_title === false }); }}
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                    aria-label={section.show_title === false ? "Show title" : "Hide title"}
                    title={section.show_title === false ? "Show title" : "Hide title"}
                  >
                    {section.show_title === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>
                <Input
                  value={displayLabel}
                  onChange={(e) => { handleMetaChange("label", e.target.value); }}
                  placeholder="Section title"
                  className="h-9 font-semibold"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <Segmented
                  options={[
                    { value: "h1", label: "H1" },
                    { value: "h2", label: "H2" },
                    { value: "h3", label: "H3" },
                  ]}
                  value={section.title_heading_level ?? "h2"}
                  onChange={(v) => { upSection({ title_heading_level: v as "h1" | "h2" | "h3" }); }}
                />
                <Segmented
                  options={[
                    { value: "left", icon: AlignLeft },
                    { value: "center", icon: AlignCenter },
                    { value: "right", icon: AlignRight },
                  ]}
                  value={section.title_alignment ?? "left"}
                  onChange={(v) => { upSection({ title_alignment: v as "left" | "center" | "right" }); }}
                />
                <div className="flex-1" />
                <ColorPickerPopover
                  value={section.title_color || undefined}
                  defaultColor={toHexDefault(effectiveColors.heading)}
                  onChange={(color) => { upSection({ title_color: color }); }}
                  onReset={() => { upSection({ title_color: "" }); }}
                  label="Title color"
                  size="md"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <FieldLabel>Subtitle</FieldLabel>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { upSection({ show_subtitle: section.show_subtitle === false }); }}
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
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
            </div>
          </AccordionCard>
        )}

        {/* Content */}
        {!isEmpty && (
          <AccordionCard
            title="Content"
            summary={`${typeLabel} editor`}
            open={panels.content}
            onToggle={() => { togglePanel("content"); }}
          >
            <div className="flex flex-col gap-2">
              <div
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold",
                  isDefaultLanguage ? "bg-muted/40" : "border-primary/20 bg-chrome-accent/[0.07] text-chrome-accent",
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
            </div>
          </AccordionCard>
        )}

        {/* Navigation */}
        {!isEmpty && (
          <AccordionCard
            title="Navigation"
            summary={navSummary(section, page)}
            open={panels.nav}
            onToggle={() => { togglePanel("nav"); }}
          >
            <NavigationAssign section={section} page={page} storeApi={storeApi} />
          </AccordionCard>
        )}

        {/* Card background — only for layouts that have a card box (not full-width). */}
        {!isEmpty && layoutHasCard && (
          <AccordionCard
            title="Card background"
            summary={
              section.card_background_type && section.card_background_type !== "default"
                ? section.card_background_type
                : "Theme card color"
            }
            open={panels.cardBg}
            onToggle={() => { togglePanel("cardBg"); }}
          >
            <CardBackgroundEditor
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
          </AccordionCard>
        )}

        {/* Background — the section/line background. For a card-grid row this is the
            shared band behind the whole row, sourced from the row's first card. */}
        {!isEmpty && (
          <AccordionCard
            title={isGridLine ? "Background (line)" : "Background"}
            summary={lineFirst.background_type && lineFirst.background_type !== "default" ? lineFirst.background_type : "Theme default"}
            open={panels.bg}
            onToggle={() => { togglePanel("bg"); }}
          >
            {isGridLine && (
              <p className="text-xs text-muted-foreground mb-3">
                Shared by every card in this row.
              </p>
            )}
            <SectionBackgroundEditor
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
          </AccordionCard>
        )}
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
    <div className="flex overflow-hidden rounded-lg border">
      {options.map((o, i) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            onClick={() => { onChange(o.value); }}
            className={cn(
              "flex items-center justify-center px-2.5 py-1.5 text-[11px] font-bold transition-colors",
              i > 0 && "border-l",
              on ? "bg-chrome-accent text-primary-foreground" : "bg-card text-muted-foreground hover:bg-chrome-surface-3",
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
    if (kind === "submenu") return false;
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
            "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
            o.active ? "border-primary bg-chrome-accent/[0.06]" : "border-border hover:border-primary/50",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2",
              o.active ? "border-primary" : "border-muted-foreground/40",
            )}
          >
            {o.active && <span className="h-1.5 w-1.5 rounded-full bg-chrome-accent" />}
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold">{o.label}</span>
            <span className="block text-[10.5px] text-muted-foreground">{o.desc}</span>
          </span>
        </button>
      ))}
      <p className="mt-1 text-[10.5px] text-muted-foreground">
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
    if (kind === "submenu") continue;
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

export function SectionsPanel({ storeApi, pageId }: SectionsPanelProps) {
  const [page, setPage] = useState<Page | null>(() => storeApi.getState().page);
  const [allSections, setAllSections] = useState<Section[]>(
    () => storeApi.getState().page?.sections ?? [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsub = storeApi.subscribe((state) => {
      setPage(state.page);
      setAllSections(state.page?.sections ?? []);
    });
    return unsub;
  }, [storeApi]);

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
  // dnd: reorder against the full content-row order (across groups).
  const rowIds = useMemo(() => groups.flatMap((g) => g.sections.map((s) => s.id)), [groups]);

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
        toast.success(`Imported ${imported.length.toString()} section${imported.length !== 1 ? "s" : ""}`);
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
      />
    );
  }

  // ── LIST ──
  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 pb-2.5">
        <h2 className="text-[15px] font-bold">Sections</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
          {contentCount}
        </span>
        <div className="flex-1" />
        {groups.length > 1 && (
          <button
            onClick={toggleAllGroups}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-chrome-surface-3 hover:text-foreground"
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
        <Button size="sm" onClick={() => { setAddOpen(true); }}>
          <Plus className="mr-1 h-4 w-4" />
          Add section
        </Button>
      </div>

      {contentCount === 0 && groups.length === 1 ? (
        <Card className="p-8 text-center">
          <p className="mb-4 text-muted-foreground">No sections yet</p>
          <div className="flex flex-col items-center gap-2">
            <Button variant="outline" onClick={() => { setAddOpen(true); }}>
              <Plus className="mr-2 h-4 w-4" />
              Create your first section
            </Button>
            <Button variant="outline" onClick={() => { importInputRef.current?.click(); }}>
              <Plus className="mr-2 h-4 w-4" />
              Import from JSON
            </Button>
          </div>
        </Card>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-1">
              {groups.map((g) => (
                <div key={g.key} className="mt-1.5">
                  <button
                    onClick={() => { toggleGroup(g.key); }}
                    className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-chrome-surface-3"
                  >
                    {groupOpen(g.key) ? (
                      <ChevronDown className="h-3 w-3 text-muted-foreground/70" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-muted-foreground/70" />
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {g.name}
                    </span>
                    {g.badge && (
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold text-muted-foreground">
                        {g.badge}
                      </span>
                    )}
                    <span className="text-[10.5px] text-muted-foreground/70">{g.sections.length}</span>
                    <span className="ml-1 h-px flex-1 bg-border" />
                  </button>
                  {groupOpen(g.key) && (
                    <div className="mt-1 flex flex-col gap-0.5">
                      {g.sections.length === 0 ? (
                        <p className="px-2 py-1.5 text-[11px] text-muted-foreground/70">
                          {g.key === "main"
                            ? "No sections on the main page yet."
                            : "No sections yet — preview this page, then Add section."}
                        </p>
                      ) : (
                        g.sections.map((s) => (
                          <SectionRow
                            key={s.id}
                            section={s}
                            storeApi={storeApi}
                            isChild={s.navigation_mode === "submenu"}
                            onSelect={handleSelect}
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
      <div className="mt-3 flex items-center gap-3 border-t pt-2.5">
        <button
          onClick={() => { importInputRef.current?.click(); }}
          className="text-[11.5px] text-muted-foreground underline underline-offset-2 hover:text-chrome-accent"
        >
          Import JSON
        </button>
        <button
          onClick={handleExport}
          disabled={contentCount === 0}
          className="text-[11.5px] text-muted-foreground underline underline-offset-2 hover:text-chrome-accent disabled:opacity-40"
        >
          Export JSON
        </button>
        <div className="flex-1" />
        <span className="text-[11px] text-muted-foreground/70">Drag rows to reorder</span>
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
