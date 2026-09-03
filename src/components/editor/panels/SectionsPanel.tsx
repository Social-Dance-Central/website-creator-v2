/**
 * @file SectionsPanel.tsx
 * @description Section list with drag-and-drop reordering, add/delete, visibility
 * toggle, and per-section editor via SectionEditorRegistry.
 */

import { memo, useState, useEffect, useCallback, useMemo, useRef } from "react";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  ChevronDown,
  ChevronUp,
  Copy,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Download,
  Upload,
  Square,
  Columns2,
  Columns3,
  Columns4,
  LayoutGrid,
  Filter,
  ChevronsUpDown,
  ChevronsDownUp,
  Eye,
  EyeOff,
  CornerDownRight,
  ExternalLink,
} from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { SectionEditorRegistry } from "@/components/editor/section-editors/SectionEditorRegistry";
import { SectionBackgroundEditor } from "@/components/editor/shared/SectionBackgroundEditor";
import { ColorPickerPopover } from "@/components/editor/shared/ColorPickerPopover";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { NavigationModeSelector, type SectionNavMeta } from "@/components/editor/shared/NavigationModeSelector";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { hslToHex } from "@/lib/colors";
import { AddSectionDialog } from "@/components/editor/AddSectionDialog";
import { getSectionTypeIcon, getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import { getAllowedLayouts, isCardGridLayout } from "@/lib/section-layout-matrix";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { getLanguageByCode } from "@/lib/public/languages";
import { LanguageFlag } from "@/lib/public/LanguageFlag";
import type { EffectiveColors, Page, Section, SectionType, Translation } from "@/types";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";

// Layout option → glyph (mirrors the v1 editor's getLayoutIcon).
const LAYOUT_ICONS = {
  card: Square,
  "card-half": Columns2,
  "card-third": Columns3,
  "card-quarter": Columns4,
  "full-width": LayoutGrid,
} as const;

const LAYOUT_LABELS: Record<string, string> = {
  card: "Card",
  "card-half": "2 Cards",
  "card-third": "3 Cards",
  "card-quarter": "4 Cards",
  "full-width": "Full Width",
};

// Page-filter SelectItem values are namespaced so a user page slugged "all" or
// "main" can't collide with the built-in filter sentinels of the same name.
const PAGE_FILTER_PREFIX = "page:";

// Must be a stable reference: dnd-kit's useSensor memoizes on the options
// object's identity, so an inline literal would rebuild the sensors array on
// every render — that churns DndContext's InternalContext value and re-renders
// every sortable card, defeating SortableSectionCard's React.memo.
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 5 } };

interface SectionsPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

// ── Identity-stable derived values ─────────────────────────────────────────
// Every store update replaces `page` (and its `sections` array), so anything
// derived from them gets a fresh identity on every keystroke even when its
// contents are unchanged. These helpers reuse the previous reference while the
// contents are equivalent, so derived values can be passed to the memoized
// cards without defeating React.memo's shallow prop comparison.

function useStableValue<T>(value: T, isEqual: (a: T, b: T) => boolean): T {
  const ref = useRef(value);
  if (ref.current !== value && isEqual(ref.current, value)) {
    return ref.current;
  }
  ref.current = value;
  return value;
}

function shallowRecordEqual<T extends object>(a: T, b: T): boolean {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = Object.keys(ra);
  if (keys.length !== Object.keys(rb).length) return false;
  return keys.every((k) => Object.is(ra[k], rb[k]));
}

const stringArrayEqual = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const metaArrayEqual = (a: SectionNavMeta[], b: SectionNavMeta[]): boolean =>
  a.length === b.length && a.every((m, i) => shallowRecordEqual(m, b[i] as SectionNavMeta));

/** One section's overrides under `page.translations[lang].sections`. */
type SectionTranslationSlice = NonNullable<Translation["sections"]>[string];

// ── Sortable section card ──────────────────────────────────────────────────

interface SortableSectionCardProps {
  section: Section;
  /** Narrow projection of ALL sections (parent badges, nav-selector candidates,
   * cross-section pickers). Identity-stable across content-only edits. */
  sectionMetas: SectionNavMeta[];
  /** This section's overrides for the active non-default language; undefined on
   * the default language. Changes identity only when THIS section's translation
   * changes. */
  translation: SectionTranslationSlice | undefined;
  effectiveColors: EffectiveColors;
  storeApi: EditorStoreApi;
  pageId: string;
  visibleSectionIds: string[];
  isExpanded: boolean;
  onExpandedChange: (id: string, open: boolean) => void;
}

// Memoized so a store update that only touches one section re-renders only that
// section's card. Every non-empty card mounts a live subtitle Tiptap editor even
// while collapsed, so an unmemoized list re-renders hundreds of editors on every
// keystroke on a large page (~667ms/keystroke observed at 265 sections).
// CONTRACT: every prop must be identity-stable across unrelated store updates.
// `section` comes straight out of the immer store (untouched sections keep their
// identity); the derived props are stabilized in SectionsPanel via
// useStableValue. Do not add a prop rebuilt fresh from `page`/`sections` on each
// parent render (and do not pass `page` itself) — that silently disables the
// memo. Event handlers that need the full page read it at event time via
// `storeApi.getState()`.
const SortableSectionCard = memo(function SortableSectionCard({ section, sectionMetas, translation, effectiveColors, storeApi, pageId, visibleSectionIds, isExpanded, onExpandedChange }: SortableSectionCardProps) {
  const {
    isDefaultLanguage,
    currentLanguage,
    updateSectionTranslation,
    updateSectionField,
  } = useEditorLanguage();
  const currentLang = getLanguageByCode(currentLanguage);

  // Type change clears the section's content (content is keyed per type), so a
  // pending type waits for confirmation when there is content to lose.
  const [pendingType, setPendingType] = useState<SectionType | null>(null);

  const handleTypeSelect = (next: SectionType) => {
    if (next === section.type) return;
    const hasContent = Object.keys(section.content as Record<string, unknown>).length > 0;
    if (hasContent) {
      setPendingType(next);
    } else {
      storeApi.getState().changeSectionType(section.id, next);
    }
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const handleContentChange = useCallback(
    (updates: Record<string, unknown>) => {
      if (isDefaultLanguage) {
        storeApi.getState().updateSectionContent(section.id, updates);
        return;
      }
      // Non-default language: fold each field into the nested section translation
      // and persist only the `translations` slice (keeps default content intact).
      // The page is read at event time — the card deliberately doesn't receive it.
      let newPage = storeApi.getState().page;
      if (!newPage) return;
      for (const [field, value] of Object.entries(updates)) {
        newPage = updateSectionTranslation(newPage, section.id, field, value);
      }
      storeApi.getState().updatePage({ translations: newPage.translations });
    },
    [isDefaultLanguage, section.id, storeApi, updateSectionTranslation],
  );

  const handleBackgroundChange = useCallback(
    (updates: Record<string, unknown>) => {
      storeApi.getState().updateSection(section.id, updates);
    },
    [section.id, storeApi],
  );

  // Title (label) and subtitle (description) are translatable top-level section
  // text. On the default language they update the section root; on a translation
  // they must write the per-language override instead of overwriting the default.
  const handleMetaChange = useCallback(
    (field: "label" | "description", value: string) => {
      if (isDefaultLanguage) {
        storeApi.getState().updateSection(section.id, { [field]: value });
        return;
      }
      const currentPage = storeApi.getState().page;
      if (!currentPage) return;
      const newPage = updateSectionField(currentPage, section.id, field, value);
      storeApi.getState().updatePage({ translations: newPage.translations });
    },
    [isDefaultLanguage, section.id, storeApi, updateSectionField],
  );

  const upSection = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(section.id, updates);
  };

  // Effective page colors supply the default shown in the title/subtitle pickers
  // (and the fallback used at render time) so an unset color tracks the theme.
  // Tokens may be hex or bare HSL triplets; the native color input needs hex.
  const toHexDefault = (c: string) => (c.startsWith("#") ? c : hslToHex(c));

  // Arrows operate on the visible (filtered) list: first/last disabled state and
  // the swap target are the visible siblings, not global neighbours that may be
  // hidden by the active filter. With no filter active this equals the global
  // adjacent swap. Drag-and-drop reorders against the full list separately.
  const visibleIndex = visibleSectionIds.indexOf(section.id);
  const isFirst = visibleIndex <= 0;
  const isLast = visibleIndex === -1 || visibleIndex >= visibleSectionIds.length - 1;

  const move = (dir: -1 | 1) => {
    const targetId = visibleSectionIds[visibleIndex + dir];
    if (targetId === undefined) return;
    const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
    const i = ids.indexOf(section.id);
    const j = ids.indexOf(targetId);
    if (i === -1 || j === -1) return;
    ids[i] = targetId;
    ids[j] = section.id;
    storeApi.getState().reorderSections(ids);
  };

  // For the editor view, show the active language's content: each known content
  // field resolved through the `translation` slice (with fallback to the default
  // value) — same semantics as EditorLanguageContext's read helpers, applied to
  // this card's own slice so the card doesn't need the whole page.
  const defaultContent = section.content as Record<string, unknown>;
  const content = isDefaultLanguage
    ? defaultContent
    : Object.fromEntries(
        Object.keys(defaultContent).map((field) => {
          const translated = translation?.content?.[field];
          return [field, translated !== undefined ? translated : defaultContent[field]];
        }),
      );
  // Active-language title/subtitle for the inputs (fall back to the default).
  const displayLabel = isDefaultLanguage ? section.label : translation?.label ?? section.label;
  const displayDescription = (isDefaultLanguage ? section.description : translation?.description ?? section.description) ?? "";
  // Background fields live on the section root (see schema + adapters), not in
  // `content`. handleBackgroundChange writes them via updateSection (root), so
  // they must be read from the section root too — otherwise the editor always
  // shows defaults and never reflects the saved background.
  const bgType = section.background_type ?? "default";

  const TypeIcon = getSectionTypeIcon(section.type);
  const typeLabel = getSectionTypeLabel(section.type);
  const isCardLayout = section.layout === "card" || isCardGridLayout(section.layout);
  // Spacer card: no title/subtitle/content/background — its form is trimmed to
  // just type + layout + the section actions.
  const isEmpty = section.type === "empty";
  const allowedLayouts = getAllowedLayouts(section.type);
  const LayoutTriggerIcon = LAYOUT_ICONS[section.layout];

  // Navigation-relationship flags drive the colored left border + badges that
  // flag sections hidden from the main nav (mirrors the v1 editor):
  //   amber = hidden section on its own URL, purple = hidden below a parent
  //   page, blue = submenu child.
  const isSubmenuChild = section.navigation_mode === "submenu" && !!section.parent_section_id;
  const isHiddenOnParent =
    section.navigation_mode === "hidden" &&
    section.hidden_location === "parent" &&
    !!section.hidden_parent_id;
  const isHiddenOnPage =
    section.navigation_mode === "hidden" &&
    section.hidden_location === "page" &&
    !!section.page_slug;
  const isChildSection = isSubmenuChild || isHiddenOnParent;

  const submenuParent = isSubmenuChild
    ? sectionMetas.find((s) => s.id === section.parent_section_id)
    : undefined;
  const hiddenParent = isHiddenOnParent
    ? sectionMetas.find((s) => s.id === section.hidden_parent_id)
    : undefined;

  return (
    <div ref={setNodeRef} style={style} data-section-id={section.id}>
      <Card className={cn(
        "p-3 sm:p-4 transition-all",
        !section.show && "opacity-60",
        isDragging && "shadow-lg ring-2 ring-primary/20",
        isChildSection && "ml-3 sm:ml-6 border-l-4",
        isSubmenuChild && "border-l-blue-500",
        isHiddenOnParent && "border-l-purple-500",
        isHiddenOnPage && "border-l-4 border-l-amber-500",
      )}>
        <div className="flex items-start gap-2 sm:gap-3">
          {/* Reorder column */}
          <div className="flex flex-col items-center gap-0 mt-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30"
              disabled={isFirst}
              onClick={() => { move(-1); }}
              aria-label="Move section up"
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
            <div
              {...attributes}
              {...listeners}
              className="cursor-grab active:cursor-grabbing touch-none p-0.5"
              aria-label="Drag to reorder"
            >
              <GripVertical className="h-5 w-5 text-muted-foreground" />
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground disabled:opacity-30"
              disabled={isLast}
              onClick={() => { move(1); }}
              aria-label="Move section down"
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex-1 space-y-3 min-w-0">
            {/* Parent-relationship badge: blue for submenu children, purple for
                hidden sections rendered below a parent page. */}
            {(isSubmenuChild || isHiddenOnParent) && (
              <div className={cn(
                "flex items-center gap-1.5 text-xs px-2 py-1 rounded-md w-fit",
                isSubmenuChild && "bg-blue-500/10 text-blue-600",
                isHiddenOnParent && "bg-purple-500/10 text-purple-600",
              )}>
                <CornerDownRight className="h-3 w-3 shrink-0" />
                {isSubmenuChild && (
                  <span className="truncate">Under: <strong>{submenuParent?.label ?? "Unknown"}</strong></span>
                )}
                {isHiddenOnParent && (
                  <span className="truncate">On page: <strong>{hiddenParent?.page_slug ? `/${hiddenParent.page_slug}` : "Unknown"}</strong></span>
                )}
                <button
                  onClick={() => { upSection({ navigation_mode: "menu", parent_section_id: undefined, hidden_location: undefined, hidden_parent_id: undefined }); }}
                  className="ml-1 hover:text-destructive transition-colors shrink-0"
                  aria-label="Remove from parent"
                  title="Remove from parent"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Amber badge: hidden section published on its own separate URL.
                The Preview button switches the live-preview pane to that URL
                (drives the shared previewSlug the LivePreview reads). */}
            {isHiddenOnPage && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex w-fit items-center gap-1.5 text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  <EyeOff className="h-3 w-3" />
                  Hidden page: /{section.page_slug}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 text-xs px-2 text-amber-700 hover:text-amber-900 hover:bg-amber-50"
                  onClick={() => { useUIStore.getState().setPreviewSlug(section.page_slug ?? null); }}
                >
                  <ExternalLink className="h-3 w-3 mr-1" />
                  Preview
                </Button>
              </div>
            )}

            {/* Header */}
            <div className="flex flex-col gap-2">
              <div className="flex items-start gap-2">
                <div className="p-1.5 rounded-md bg-primary/10 shrink-0">
                  <TypeIcon className="h-4 w-4 text-primary" />
                </div>
                {isEmpty ? (
                  <div className="flex-1 min-w-0 flex items-center">
                    <p className="text-sm text-muted-foreground">
                      Empty Card — blank spacer (no title, subtitle, or content).
                    </p>
                  </div>
                ) : (
                <div className="flex-1 space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Input
                      value={displayLabel}
                      onChange={(e) => { handleMetaChange("label", e.target.value); }}
                      placeholder="Section title"
                      className="font-medium h-8 flex-1"
                    />
                    <ColorPickerPopover
                      value={section.title_color || undefined}
                      defaultColor={toHexDefault(effectiveColors.heading)}
                      onChange={(color) => { upSection({ title_color: color }); }}
                      onReset={() => { upSection({ title_color: "" }); }}
                      label="Title color"
                      size="md"
                    />
                    <ToggleGroup
                      value={[section.title_heading_level ?? "h2"]}
                      onValueChange={(value) => {
                        const next = value[value.length - 1];
                        if (next) upSection({ title_heading_level: next as "h1" | "h2" | "h3" });
                      }}
                      className="shrink-0"
                    >
                      <ToggleGroupItem value="h1" aria-label="Heading 1" className="h-8 px-2 text-xs font-semibold">H1</ToggleGroupItem>
                      <ToggleGroupItem value="h2" aria-label="Heading 2" className="h-8 px-2 text-xs font-semibold">H2</ToggleGroupItem>
                      <ToggleGroupItem value="h3" aria-label="Heading 3" className="h-8 px-2 text-xs font-semibold">H3</ToggleGroupItem>
                    </ToggleGroup>
                    <ToggleGroup
                      value={[section.title_alignment ?? "left"]}
                      onValueChange={(value) => {
                        const next = value[value.length - 1];
                        if (next) upSection({ title_alignment: next as "left" | "center" | "right" });
                      }}
                      className="shrink-0"
                    >
                      <ToggleGroupItem value="left" aria-label="Align left" className="h-8 w-8 p-0">
                        <AlignLeft className="h-3.5 w-3.5" />
                      </ToggleGroupItem>
                      <ToggleGroupItem value="center" aria-label="Align center" className="h-8 w-8 p-0">
                        <AlignCenter className="h-3.5 w-3.5" />
                      </ToggleGroupItem>
                      <ToggleGroupItem value="right" aria-label="Align right" className="h-8 w-8 p-0">
                        <AlignRight className="h-3.5 w-3.5" />
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => { upSection({ show_title: section.show_title === false }); }}
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                      aria-label={section.show_title === false ? "Show title" : "Hide title"}
                      title={section.show_title === false ? "Show title" : "Hide title"}
                    >
                      {section.show_title === false ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground/60">
                    Title supports **bold**, *italic*, [link](url)
                  </p>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">Subtitle</span>
                      <div className="flex items-center gap-1 shrink-0">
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
                    </div>
                    <RichTextEditor
                      content={displayDescription}
                      onChange={(html) => { handleMetaChange("description", html); }}
                      minHeight="70px"
                      pageId={pageId}
                      themeTextColor={toHexDefault(effectiveColors.text)}
                    />
                  </div>
                </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <Switch
                  checked={section.show}
                  onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
                  aria-label={section.show ? "Hide section" : "Show section"}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => { storeApi.getState().duplicateSection(section.id); }}
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  aria-label="Duplicate section"
                  title="Duplicate section"
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive h-8 w-8"
                      aria-label="Delete section"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  } />
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this section?</AlertDialogTitle>
                      <AlertDialogDescription>
                        “{section.label || section.type}” will be removed. You can still undo this with Ctrl+Z.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => { storeApi.getState().removeSection(section.id); }}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>

            {/* Type + Layout */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Type</Label>
                <Select value={section.type} onValueChange={(v) => { handleTypeSelect(v as SectionType); }}>
                  <SelectTrigger className="h-9">
                    <div className="flex items-center gap-2 min-w-0">
                      <TypeIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{typeLabel}</span>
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
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Layout</Label>
                <Select value={section.layout} onValueChange={(v) => { upSection({ layout: v as Section["layout"] }); }}>
                  <SelectTrigger className="h-9">
                    <div className="flex items-center gap-2">
                      <LayoutTriggerIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <SelectValue />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    {allowedLayouts.includes("card") && (
                      <SelectItem value="card" label="Card">
                        <div className="flex items-center gap-2"><Square className="h-4 w-4" /><span>Card</span></div>
                      </SelectItem>
                    )}
                    {allowedLayouts.includes("card-half") && (
                      <SelectItem value="card-half" label="2 Cards">
                        <div className="flex items-center gap-2"><Columns2 className="h-4 w-4" /><span>2 Cards</span></div>
                      </SelectItem>
                    )}
                    {allowedLayouts.includes("card-third") && (
                      <SelectItem value="card-third" label="3 Cards">
                        <div className="flex items-center gap-2"><Columns3 className="h-4 w-4" /><span>3 Cards</span></div>
                      </SelectItem>
                    )}
                    {allowedLayouts.includes("card-quarter") && (
                      <SelectItem value="card-quarter" label="4 Cards">
                        <div className="flex items-center gap-2"><Columns4 className="h-4 w-4" /><span>4 Cards</span></div>
                      </SelectItem>
                    )}
                    {allowedLayouts.includes("full-width") && (
                      <SelectItem value="full-width" label="Full Width">
                        <div className="flex items-center gap-2"><LayoutGrid className="h-4 w-4" /><span>Full Width</span></div>
                      </SelectItem>
                    )}
                    {/* Keep the section's current layout selectable even if the
                        matrix no longer allows it (legacy data) — otherwise the
                        trigger shows blank and the value can't be displayed. */}
                    {!allowedLayouts.includes(section.layout) && (
                      <SelectItem value={section.layout}>
                        <div className="flex items-center gap-2">
                          <LayoutTriggerIcon className="h-4 w-4" />
                          <span>
                            {LAYOUT_LABELS[section.layout] ?? "Card"} (current)
                          </span>
                        </div>
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              {isCardLayout && !isEmpty && (
                <div className="col-span-2 flex items-center justify-between">
                  <Label className="text-xs text-muted-foreground">Borderless</Label>
                  <Switch
                    checked={section.card_style === "borderless"}
                    onCheckedChange={(c) => { upSection({ card_style: c ? "borderless" : "default" }); }}
                  />
                </div>
              )}
            </div>

            {/* Confirm a type change that will clear the section's content. */}
            <AlertDialog
              open={pendingType !== null}
              onOpenChange={(open) => { if (!open) setPendingType(null); }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Change section type?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Switching to “{pendingType ? getSectionTypeLabel(pendingType) : ""}” will clear
                    this section’s current content. Its title, position, colors, and background are
                    kept. You can still undo this with Ctrl+Z.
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

            {/* Navigation (the selector renders its own "Navigation" label) */}
            {!isEmpty && (
              <NavigationModeSelector
                section={section}
                allSections={sectionMetas}
                onUpdate={upSection}
              />
            )}

            {/* Edit Content — a spacer card has none. */}
            {!isEmpty && (
            <Collapsible open={isExpanded} onOpenChange={(open) => { onExpandedChange(section.id, open); }}>
              <CollapsibleTrigger render={
                <Button variant="outline" size="sm" className="w-full">
                  <ChevronDown className={cn("h-4 w-4 mr-2 transition-transform", isExpanded && "rotate-180")} />
                  Edit Content
                </Button>
              } />
              <CollapsibleContent className="pt-4 space-y-4">
                {/* base-ui's Collapsible.Panel already unmounts its children
                    while closed (keepMounted defaults to false), so this guard
                    changes nothing in the DOM — it only skips *building* the
                    heavy JSX below on every render of a collapsed card. The
                    real per-keystroke win is the React.memo on this card. */}
                {isExpanded && (
                  <>
                    <div className={cn(
                      "flex items-center gap-2 p-2 rounded-lg",
                      isDefaultLanguage ? "bg-muted/30 border" : "bg-primary/10 border border-primary/20",
                    )}>
                      <LanguageFlag language={currentLang} />
                      <span className="text-xs font-medium">Editing in {currentLang?.nativeName}</span>
                    </div>

                    <div className="border rounded-lg p-3 sm:p-4 bg-muted/30">
                      <h4 className="font-semibold mb-4 text-sm">Content</h4>
                      <SectionEditorRegistry
                        sectionType={section.type}
                        sectionId={section.id}
                        pageId={pageId}
                        content={content}
                        onContentChange={handleContentChange}
                        sections={sectionMetas}
                      />
                    </div>

                    <Separator />

                    <div className="border rounded-lg p-3 sm:p-4 bg-muted/30">
                      <h4 className="font-semibold mb-4 text-sm">Background</h4>
                      <SectionBackgroundEditor
                        backgroundType={bgType}
                        backgroundColor={section.background_color}
                        gradientStart={section.gradient_start}
                        gradientEnd={section.gradient_end}
                        gradientStartDefault={toHexDefault(effectiveColors.primary)}
                        gradientEndDefault={toHexDefault(effectiveColors.gradientEnd)}
                        backgroundImage={section.background_image}
                        backgroundVideo={section.background_video}
                        overlayOpacity={section.overlay_opacity}
                        pageId={pageId}
                        dividerType={section.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
                        dividerColor={section.divider_color}
                        dividerIntensity={section.divider_intensity}
                        onChange={handleBackgroundChange}
                      />
                    </div>
                  </>
                )}
              </CollapsibleContent>
            </Collapsible>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
});

// ── Main SectionsPanel ─────────────────────────────────────────────────────

export function SectionsPanel({ storeApi, pageId }: SectionsPanelProps) {
  const { isDefaultLanguage, currentLanguage } = useEditorLanguage();
  const [page, setPage] = useState<Page | null>(() => storeApi.getState().page);
  const [sections, setSections] = useState<Section[]>(
    () => storeApi.getState().page?.sections ?? [],
  );
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [pageFilter, setPageFilter] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const importInputRef = useRef<HTMLInputElement>(null);

  // Pages the filter can target: sections that own a URL slug (separate pages,
  // or hidden sections published on their own URL). Mirrors the v1 editor.
  const pageOptions = useMemo(
    () =>
      sections
        .filter(
          (s) =>
            (s.navigation_mode === "page" && s.page_slug) ||
            (s.navigation_mode === "hidden" &&
              s.hidden_location === "page" &&
              s.page_slug),
        )
        .map((s) => {
          const slug = s.page_slug as string;
          return { id: s.id, slug, label: s.label, value: `${PAGE_FILTER_PREFIX}${slug}` };
        }),
    [sections],
  );

  // Sections shown for the active filter. "main" = everything that lives on the
  // main page; a slug = the page section itself plus anything attached to it.
  const filteredSections = useMemo(() => {
    if (pageFilter === "all") return sections;

    if (pageFilter === "main") {
      return sections.filter((s) => {
        const mode = s.navigation_mode ?? "menu";
        return (
          mode === "menu" ||
          mode === "submenu" ||
          (mode === "hidden" && (!s.hidden_location || s.hidden_location === "main"))
        );
      });
    }

    const targetPage = pageOptions.find((p) => p.value === pageFilter);
    if (!targetPage) return sections;

    return sections.filter(
      (s) =>
        (s.navigation_mode === "page" && s.page_slug === targetPage.slug) ||
        (s.navigation_mode === "hidden" &&
          s.hidden_location === "page" &&
          s.page_slug === targetPage.slug) ||
        (s.navigation_mode === "hidden" &&
          s.hidden_location === "parent" &&
          s.hidden_parent_id === targetPage.id),
    );
  }, [sections, pageFilter, pageOptions]);

  // Visible section ids drive both DnD sorting and the per-card up/down arrows
  // so reordering stays scoped to what the active filter actually shows.
  // Identity-stabilized (content edits replace the sections array without
  // changing ids) so it doesn't defeat the cards' React.memo.
  const visibleSectionIds = useStableValue(
    useMemo(() => filteredSections.map((s) => s.id), [filteredSections]),
    stringArrayEqual,
  );

  // Narrow, identity-stable projection of ALL sections handed to every card
  // (parent badges, nav-selector candidates, cross-section pickers). Only
  // changes identity when one of the projected fields actually changes.
  const sectionMetas = useStableValue(
    useMemo(
      () =>
        sections.map((s) => ({
          id: s.id,
          label: s.label,
          navigation_mode: s.navigation_mode,
          parent_section_id: s.parent_section_id,
          page_slug: s.page_slug,
          hidden_location: s.hidden_location,
        })),
      [sections],
    ),
    metaArrayEqual,
  );

  // All cards share the same effective colors; compute once here (instead of
  // once per card) and stabilize so color-neutral edits don't re-render cards.
  const effectiveColors = useStableValue(useEffectiveColors(page ?? {}), shallowRecordEqual);

  // Active non-default language's per-section translation overrides. Each card
  // receives only its own slice, whose identity only changes when that
  // section's translation changes.
  const langSectionTranslations = isDefaultLanguage
    ? undefined
    : page?.translations?.[currentLanguage]?.sections;

  // If the page backing the active filter disappears (deleted / mode changed),
  // fall back to "all" so the trigger never shows a stale/blank value.
  useEffect(() => {
    if (pageFilter !== "all" && pageFilter !== "main") {
      const stillExists = pageOptions.some((p) => p.value === pageFilter);
      if (!stillExists) setPageFilter("all");
    }
  }, [pageFilter, pageOptions]);

  const allExpanded =
    filteredSections.length > 0 &&
    filteredSections.every((s) => expandedIds.has(s.id));

  const handleToggleExpandAll = useCallback(() => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (allExpanded) {
        filteredSections.forEach((s) => next.delete(s.id));
      } else {
        filteredSections.forEach((s) => next.add(s.id));
      }
      return next;
    });
  }, [allExpanded, filteredSections]);

  const handleExpandedChange = useCallback((id: string, open: boolean) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const handleExport = useCallback(() => {
    const currentSections = storeApi.getState().page?.sections ?? [];
    const json = exportSectionsToJson(currentSections);
    const blob = new Blob([json], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sections-${pageId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [storeApi, pageId]);

  const handleImportFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>): void => {
      const file = e.target.files?.[0];
      // Reset so the same file can be re-selected later
      if (importInputRef.current) importInputRef.current.value = "";
      if (!file) return;
      void file.text().then((text) => {
        const imported = parseSectionsFromJson(text);
        const existing = storeApi.getState().page?.sections ?? [];
        const merged = [
          ...existing,
          ...imported.map((s, i) => ({ ...s, sort_order: existing.length + i })),
        ];
        storeApi.getState().updatePage({ sections: merged });
        toast.success(`Imported ${imported.length.toString()} section${imported.length !== 1 ? "s" : ""}`);
      }).catch((err: unknown) => {
        toast.error(`Import failed: ${err instanceof Error ? err.message : "Unknown error"}`);
      });
    },
    [storeApi],
  );

  // Keep local page/sections in sync with store
  useEffect(() => {
    const unsub = storeApi.subscribe((state) => {
      setPage(state.page);
      setSections(state.page?.sections ?? []);
    });
    return unsub;
  }, [storeApi]);

  const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      // Reorder against the full section list so dropping next to a visible
      // (filtered) neighbour still yields a valid global order.
      const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
      const oldIndex = ids.indexOf(active.id as string);
      const newIndex = ids.indexOf(over.id as string);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = [...ids];
      reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, active.id as string);
      storeApi.getState().reorderSections(reordered);
    },
    [storeApi],
  );

  const handleAdd = useCallback(
    (type: SectionType) => {
      storeApi.getState().addSection(type);
    },
    [storeApi],
  );

  if (sections.length === 0) {
    return (
      <div className="space-y-4">
        <Card className="p-8 text-center">
          <p className="text-muted-foreground mb-4">No sections yet</p>
          <div className="flex flex-col items-center gap-2">
            <Button onClick={() => { setAddDialogOpen(true); }} variant="outline">
              <Plus className="h-4 w-4 mr-2" />
              Create Your First Section
            </Button>
            <Button
              variant="outline"
              onClick={() => { importInputRef.current?.click(); }}
              aria-label="Import sections from JSON"
            >
              <Upload className="h-4 w-4 mr-2" />
              Import from JSON
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleImportFile}
            />
          </div>
        </Card>
        <AddSectionDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} onAdd={handleAdd} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExport}
            disabled={sections.length === 0}
            aria-label="Export sections as JSON"
          >
            <Download className="h-4 w-4 mr-1" />
            Export
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => { importInputRef.current?.click(); }}
            aria-label="Import sections from JSON"
          >
            <Upload className="h-4 w-4 mr-1" />
            Import
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportFile}
          />
          <Button size="sm" variant="outline" onClick={() => { setAddDialogOpen(true); }}>
            <Plus className="h-4 w-4 mr-1" />
            Add Section
          </Button>
        </div>
      </div>

      {/* Page filter + expand/collapse-all + filtered count */}
      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
        <Select value={pageFilter} onValueChange={(v) => { setPageFilter(v ?? "all"); }}>
          <SelectTrigger className="h-8 flex-1">
            <SelectValue placeholder="Filter by page" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Pages</SelectItem>
            <SelectItem value="main">Main Page</SelectItem>
            {pageOptions.map((p) => (
              <SelectItem key={p.id} value={p.value}>/{p.slug}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="ghost"
          onClick={handleToggleExpandAll}
          disabled={filteredSections.length === 0}
          className="h-8 px-2"
          title={allExpanded ? "Collapse all sections" : "Expand all sections"}
          aria-label={allExpanded ? "Collapse all sections" : "Expand all sections"}
        >
          {allExpanded ? (
            <ChevronsDownUp className="h-4 w-4" />
          ) : (
            <ChevronsUpDown className="h-4 w-4" />
          )}
        </Button>
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {filteredSections.length === sections.length
            ? `${sections.length.toString()} section${sections.length !== 1 ? "s" : ""}`
            : `${filteredSections.length.toString()} of ${sections.length.toString()}`}
        </span>
      </div>

      {filteredSections.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-muted-foreground">No sections on this page</p>
        </Card>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={visibleSectionIds} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {page && filteredSections.map((section) => (
                <SortableSectionCard
                  key={section.id}
                  section={section}
                  sectionMetas={sectionMetas}
                  translation={langSectionTranslations?.[section.id]}
                  effectiveColors={effectiveColors}
                  storeApi={storeApi}
                  pageId={pageId}
                  visibleSectionIds={visibleSectionIds}
                  isExpanded={expandedIds.has(section.id)}
                  onExpandedChange={handleExpandedChange}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <AddSectionDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} onAdd={handleAdd} />
    </div>
  );
}
