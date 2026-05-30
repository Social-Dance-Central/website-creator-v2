/**
 * @file SectionsPanel.tsx
 * @description Section list with drag-and-drop reordering, add/delete, visibility
 * toggle, and per-section editor via SectionEditorRegistry.
 */

import { useState, useEffect, useCallback, useRef } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  SelectItem,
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
  ChevronRight,
  Copy,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
} from "lucide-react";
import { SectionEditorRegistry } from "@/components/editor/section-editors/SectionEditorRegistry";
import { SectionBackgroundEditor } from "@/components/editor/shared/SectionBackgroundEditor";
import { NavigationModeSelector } from "@/components/editor/shared/NavigationModeSelector";
import { SECTION_TYPES_BY_CATEGORY } from "@/constants/section-types";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import type { Page, Section, SectionType } from "@/types";
import type { EditorStoreApi } from "@/store";

interface SectionsPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

// ── Sortable section card ──────────────────────────────────────────────────

interface SortableSectionCardProps {
  section: Section;
  page: Page;
  storeApi: EditorStoreApi;
  pageId: string;
}

function SortableSectionCard({ section, page, storeApi, pageId }: SortableSectionCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { isDefaultLanguage, getTranslatedSectionContent, updateSectionTranslation } =
    useEditorLanguage();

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
      let newPage = page;
      for (const [field, value] of Object.entries(updates)) {
        newPage = updateSectionTranslation(newPage, section.id, field, value);
      }
      storeApi.getState().updatePage({ translations: newPage.translations });
    },
    [isDefaultLanguage, page, section.id, storeApi, updateSectionTranslation],
  );

  const handleBackgroundChange = useCallback(
    (updates: Record<string, unknown>) => {
      storeApi.getState().updateSection(section.id, updates);
    },
    [section.id, storeApi],
  );

  const upSection = (updates: Partial<Omit<Section, "type" | "id">>) => {
    storeApi.getState().updateSection(section.id, updates);
  };

  const sectionIndex = page.sections?.findIndex((s) => s.id === section.id) ?? -1;
  const totalSections = page.sections?.length ?? 0;
  const isFirst = sectionIndex <= 0;
  const isLast = sectionIndex === -1 || sectionIndex >= totalSections - 1;

  const move = (dir: -1 | 1) => {
    const ids = (storeApi.getState().page?.sections ?? []).map((s) => s.id);
    const i = ids.indexOf(section.id);
    const j = i + dir;
    if (i === -1 || j < 0 || j >= ids.length) return;
    const swapped = ids[j];
    ids[j] = ids[i];
    ids[i] = swapped;
    storeApi.getState().reorderSections(ids);
  };

  // For the editor view, show the active language's content: each known content
  // field resolved through the translation (with fallback to the default value).
  const defaultContent = section.content as Record<string, unknown>;
  const content = isDefaultLanguage
    ? defaultContent
    : Object.fromEntries(
        Object.keys(defaultContent).map((field) => [
          field,
          getTranslatedSectionContent(page, section.id, field),
        ]),
      );
  // Background fields live on the section root (see schema + adapters), not in
  // `content`. handleBackgroundChange writes them via updateSection (root), so
  // they must be read from the section root too — otherwise the editor always
  // shows defaults and never reflects the saved background.
  const bgType = section.background_type ?? "default";

  return (
    <div ref={setNodeRef} style={style} data-section-id={section.id}>
      <Card className="overflow-hidden">
        {/* Card header row */}
        <div className="flex items-center gap-2 px-3 py-2">
          {/* Drag handle */}
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0 touch-none"
            aria-label="Drag to reorder"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          {/* Expand trigger */}
          <Collapsible open={isOpen} onOpenChange={setIsOpen} className="flex-1 min-w-0">
            <CollapsibleTrigger asChild>
              <button className="flex items-center gap-2 flex-1 min-w-0 text-left">
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                )}
                <span className="text-sm font-medium truncate flex-1">
                  {section.label || section.type}
                </span>
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 flex-shrink-0">
                  {section.type}
                </Badge>
              </button>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <Separator className="my-3" />
              <div className="space-y-4 pb-3">
                {/* Section settings */}
                <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={isFirst} onClick={() => { move(-1); }} aria-label="Move up">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={isLast} onClick={() => { move(1); }} aria-label="Move down">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { storeApi.getState().duplicateSection(section.id); }} aria-label="Duplicate section">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`label-${section.id}`} className="text-xs">Section Label</Label>
                    <Input
                      id={`label-${section.id}`}
                      value={section.label}
                      onChange={(e) => { upSection({ label: e.target.value }); }}
                      placeholder="Section title"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`desc-${section.id}`} className="text-xs">Subtitle</Label>
                    <Input
                      id={`desc-${section.id}`}
                      value={section.description ?? ""}
                      onChange={(e) => { upSection({ description: e.target.value }); }}
                      placeholder="Optional subtitle (supports markdown)"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Layout</Label>
                      <Select value={section.layout} onValueChange={(v) => { upSection({ layout: v as Section["layout"] }); }}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="card">Card</SelectItem>
                          <SelectItem value="card-half">Half Card</SelectItem>
                          <SelectItem value="full-width">Full Width</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Title Alignment</Label>
                      <Select value={section.title_alignment ?? "left"} onValueChange={(v) => { upSection({ title_alignment: v as "left" | "center" | "right" }); }}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="left">Left</SelectItem>
                          <SelectItem value="center">Center</SelectItem>
                          <SelectItem value="right">Right</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <Label htmlFor={`borderless-${section.id}`} className="text-xs">Borderless card</Label>
                    <Switch
                      id={`borderless-${section.id}`}
                      checked={section.card_style === "borderless"}
                      onCheckedChange={(c) => { upSection({ card_style: c ? "borderless" : "default" }); }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Navigation</Label>
                    <NavigationModeSelector
                      section={section}
                      allSections={page.sections ?? []}
                      onUpdate={upSection}
                    />
                  </div>
                </div>

                <SectionEditorRegistry
                  sectionType={section.type}
                  sectionId={section.id}
                  pageId={pageId}
                  content={content}
                  onContentChange={handleContentChange}
                  sections={page.sections?.map((s) => ({ id: s.id, label: s.label }))}
                />
                <SectionBackgroundEditor
                  backgroundType={bgType}
                  backgroundColor={section.background_color}
                  gradientStart={section.gradient_start}
                  gradientEnd={section.gradient_end}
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
            </CollapsibleContent>
          </Collapsible>

          {/* Visibility toggle */}
          <Switch
            checked={section.show}
            onCheckedChange={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
            className="flex-shrink-0"
            aria-label={section.show ? "Hide section" : "Show section"}
          />

          {/* Delete button (with confirmation) */}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive flex-shrink-0"
                aria-label="Delete section"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </AlertDialogTrigger>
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
      </Card>
    </div>
  );
}

// ── Add Section Dialog ─────────────────────────────────────────────────────

function AddSectionDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAdd: (type: SectionType) => void;
}) {
  const categories = Object.entries(SECTION_TYPES_BY_CATEGORY);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Section</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          {categories.map(([category, types]) => (
            <div key={category}>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {category}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {types.map((st) => (
                  <button
                    key={st.value}
                    onClick={() => {
                      onAdd(st.value as SectionType);
                      onOpenChange(false);
                    }}
                    className="flex flex-col items-start gap-1 p-3 rounded-lg border bg-card hover:bg-accent hover:text-accent-foreground text-left transition-colors"
                  >
                    <span className="text-sm font-medium">{st.label}</span>
                    <span className="text-xs text-muted-foreground">{st.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main SectionsPanel ─────────────────────────────────────────────────────

export function SectionsPanel({ storeApi, pageId }: SectionsPanelProps) {
  const [page, setPage] = useState<Page | null>(() => storeApi.getState().page);
  const [sections, setSections] = useState<Section[]>(
    () => storeApi.getState().page?.sections ?? [],
  );
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const ids = sections.map((s) => s.id);
      const oldIndex = ids.indexOf(active.id as string);
      const newIndex = ids.indexOf(over.id as string);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = [...ids];
      reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, active.id as string);
      storeApi.getState().reorderSections(reordered);
    },
    [sections, storeApi],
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
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{sections.length} section{sections.length !== 1 ? "s" : ""}</p>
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

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {page && sections.map((section) => (
              <SortableSectionCard
                key={section.id}
                section={section}
                page={page}
                storeApi={storeApi}
                pageId={pageId}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <AddSectionDialog open={addDialogOpen} onOpenChange={setAddDialogOpen} onAdd={handleAdd} />
    </div>
  );
}
