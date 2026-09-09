/**
 * @file NavigationModeSelector.tsx
 * @description Shared control for a section's navigation mode (menu item / page /
 * submenu child / hidden) plus the page-slug and parent wiring, with reserved-slug
 * validation. The single place a section's nav placement is edited — reuse it rather
 * than re-deriving nav_mode logic. See docs/editor-chrome-design-system.md.
 */
import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { Navigation, ChevronRight, FileText, EyeOff, AlertCircle } from "lucide-react";
import { isReservedSlug } from "@/lib/slug";
import { getParentCandidates } from "@/lib/page-nodes";
import type { Section } from "@/types";

export interface NavigationModeSelectorProps {
  section: Section;
  allSections: Section[];
  onUpdate: (updates: Partial<Section>) => void;
}

// ── Page slug input with reserved-slug validation ─────────────────────────

function PageSlugInput({
  value,
  placeholder = "page-url",
  onChange,
}: {
  value: string;
  placeholder?: string;
  onChange: (slug: string) => void;
}) {
  const [slugError, setSlugError] = useState<string | null>(null);

  useEffect(() => {
    if (value && isReservedSlug(value)) {
      setSlugError(`"${value}" is reserved for system use`);
    } else {
      setSlugError(null);
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sanitized = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    onChange(sanitized);
  };

  return (
    <FieldRow label="Page URL slug" htmlFor="page-slug">
      <div className="flex items-center gap-1">
        <span className="text-xs text-chrome-ink-3">/</span>
        <Input
          id="page-slug"
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          className={`h-9 ${slugError ? "border-destructive focus-visible:ring-destructive" : ""}`}
        />
      </div>
      {slugError && (
        <div className="flex items-center gap-1 text-xs text-destructive">
          <AlertCircle className="h-3 w-3" />
          <span>{slugError}</span>
        </div>
      )}
    </FieldRow>
  );
}

// ── NavigationModeSelector ─────────────────────────────────────────────────

export function NavigationModeSelector({
  section,
  allSections,
  onUpdate,
}: NavigationModeSelectorProps) {
  const navigationMode = section.navigation_mode ?? "menu";

  // Sections that can act as parents: not the current section, not a submenu, and
  // not any descendant of this section (prevents cycles at every nesting depth).
  const parentCandidates = getParentCandidates(section, allSections);

  // Sections that can serve as a hidden-parent page (must have a page_slug).
  const hiddenParentCandidates = allSections.filter(
    (s) =>
      s.id !== section.id &&
      s.page_slug &&
      (s.navigation_mode === "page" ||
        (s.navigation_mode === "hidden" && s.hidden_location === "page")),
  );

  const handleModeChange = (value: string | null) => {
    if (value === null) return;
    onUpdate({
      navigation_mode: value as Section["navigation_mode"],
      // Clear parent_section_id when leaving submenu/page
      ...((value !== "submenu" && value !== "page") && { parent_section_id: undefined }),
      // Clear page_slug when leaving page / hidden-page
      ...(value !== "page" && { page_slug: undefined }),
      // Clear hidden fields when leaving hidden
      ...(value !== "hidden" && { hidden_location: undefined, hidden_parent_id: undefined }),
    });
  };

  return (
    <div className="space-y-2">
      {/* Main mode select */}
      <FieldRow label="Navigation" htmlFor="nav-mode">
        <Select value={navigationMode} onValueChange={handleModeChange}>
          <SelectTrigger id="nav-mode" className="h-9">
            <SelectValue>
              <div className="flex items-center gap-2">
                {navigationMode === "menu" && <Navigation className="h-3.5 w-3.5" />}
                {navigationMode === "submenu" && <ChevronRight className="h-3.5 w-3.5" />}
                {navigationMode === "page" && <FileText className="h-3.5 w-3.5" />}
                {navigationMode === "hidden" && <EyeOff className="h-3.5 w-3.5" />}
                <span>
                  {navigationMode === "menu" && "Menu Item"}
                  {navigationMode === "submenu" && "Submenu"}
                  {navigationMode === "page" && "Separate Page"}
                  {navigationMode === "hidden" && "Hidden"}
                </span>
              </div>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="menu">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4" />
                <span>Menu Item</span>
                <span className="text-xs text-muted-foreground">- Scroll to section</span>
              </div>
            </SelectItem>
            <SelectItem value="submenu">
              <div className="flex items-center gap-2">
                <ChevronRight className="h-4 w-4" />
                <span>Submenu</span>
                <span className="text-xs text-muted-foreground">- Under parent</span>
              </div>
            </SelectItem>
            <SelectItem value="page">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                <span>Separate Page</span>
                <span className="text-xs text-muted-foreground">- Own URL</span>
              </div>
            </SelectItem>
            <SelectItem value="hidden">
              <div className="flex items-center gap-2">
                <EyeOff className="h-4 w-4" />
                <span>Hidden</span>
                <span className="text-xs text-muted-foreground">- Not in nav</span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Parent section — shown for submenu + page modes */}
      {(navigationMode === "submenu" || navigationMode === "page") && (
        <FieldRow
          label={navigationMode === "page" ? "Nest under (optional)" : "Parent section"}
          htmlFor="nav-parent-section"
        >
          <Select
            value={section.parent_section_id ?? "__none__"}
            onValueChange={(value) => {
              onUpdate({ parent_section_id: value === "__none__" ? undefined : (value ?? undefined) });
            }}
          >
            <SelectTrigger id="nav-parent-section" className="h-9">
              <SelectValue
                placeholder={navigationMode === "page" ? "Top level (none)" : "Select parent..."}
              >
                {(value) => {
                  // base-ui renders the raw value by default; resolve it to the
                  // parent section's name so the trigger shows a label, not a UUID.
                  const parent = parentCandidates.find((s) => s.id === value);
                  if (!parent) {
                    return navigationMode === "page" ? "Top level (none)" : "Select parent...";
                  }
                  return parent.label;
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {navigationMode === "page" && (
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">Top level (no parent)</span>
                </SelectItem>
              )}
              {parentCandidates.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex items-center gap-1.5">
                    {s.navigation_mode === "hidden" && (
                      <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />
                    )}
                    {s.label}
                    {s.navigation_mode === "hidden" && s.page_slug && (
                      <span className="text-xs text-muted-foreground">(/{s.page_slug})</span>
                    )}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      )}

      {/* Page slug — shown for page mode */}
      {navigationMode === "page" && (
        <PageSlugInput
          value={section.page_slug ?? ""}
          onChange={(slug) => { onUpdate({ page_slug: slug }); }}
        />
      )}

      {/* Hidden mode controls */}
      {navigationMode === "hidden" && (
        <div className="space-y-2">
          <FieldRow label="Display location" htmlFor="nav-hidden-location">
            <Select
              value={section.hidden_location ?? "main"}
              onValueChange={(value) => {
                onUpdate({
                  hidden_location: value as Section["hidden_location"],
                  ...(value !== "parent" && { hidden_parent_id: undefined }),
                  ...(value !== "page" && { page_slug: undefined }),
                });
              }}
            >
              <SelectTrigger id="nav-hidden-location" className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="main">
                  <div className="flex items-center gap-2">
                    <Navigation className="h-4 w-4" />
                    <span>On Main Page</span>
                    <span className="text-xs text-muted-foreground">- Without nav link</span>
                  </div>
                </SelectItem>
                <SelectItem value="page">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    <span>On Separate URL</span>
                    <span className="text-xs text-muted-foreground">- Direct link only</span>
                  </div>
                </SelectItem>
                <SelectItem value="parent">
                  <div className="flex items-center gap-2">
                    <ChevronRight className="h-4 w-4" />
                    <span>On Another Page</span>
                    <span className="text-xs text-muted-foreground">- Below parent</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </FieldRow>

          {section.hidden_location === "page" && (
            <PageSlugInput
              value={section.page_slug ?? ""}
              placeholder="hidden-page-url"
              onChange={(slug) => { onUpdate({ page_slug: slug }); }}
            />
          )}

          {section.hidden_location === "parent" && (
            <FieldRow label="Parent page" htmlFor="nav-hidden-parent">
              <Select
                value={section.hidden_parent_id ?? ""}
                onValueChange={(value) => {
                  onUpdate({ hidden_parent_id: value || undefined });
                }}
              >
                <SelectTrigger id="nav-hidden-parent" className="h-9">
                  <SelectValue placeholder="Select parent page...">
                    {(value) => {
                      // Resolve the stored UUID to the parent page's name + slug
                      // (base-ui would otherwise show the raw value/UUID).
                      const parent = hiddenParentCandidates.find((s) => s.id === value);
                      if (!parent) return "Select parent page...";
                      return `${parent.label} (/${parent.page_slug ?? ""})`;
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {hiddenParentCandidates.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      <span className="flex items-center gap-1.5">
                        {s.navigation_mode === "hidden" && (
                          <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />
                        )}
                        {s.label} (/{s.page_slug})
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldRow>
          )}
        </div>
      )}
    </div>
  );
}
