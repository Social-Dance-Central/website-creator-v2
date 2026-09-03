import { useState, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Navigation, ChevronRight, FileText, EyeOff, AlertCircle } from "lucide-react";
import { isReservedSlug } from "@/lib/slug";
import type { Section } from "@/types";

/**
 * The subset of fields the selector reads from *other* sections (parent /
 * hidden-parent candidates). Kept narrow so callers can pass an
 * identity-stable projection instead of the full sections array — the
 * SectionsPanel cards rely on this for their React.memo prop stability.
 */
export type SectionNavMeta = Pick<
  Section,
  "id" | "label" | "navigation_mode" | "parent_section_id" | "page_slug" | "hidden_location"
>;

export interface NavigationModeSelectorProps {
  section: Section;
  allSections: SectionNavMeta[];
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
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">Page URL Slug</Label>
      <div className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">/</span>
        <Input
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
    </div>
  );
}

// ── NavigationModeSelector ─────────────────────────────────────────────────

export function NavigationModeSelector({
  section,
  allSections,
  onUpdate,
}: NavigationModeSelectorProps) {
  const navigationMode = section.navigation_mode ?? "menu";

  // Sections that can act as parents: not the current section, not a submenu,
  // and not a section whose parent is this section (prevents trivial cycles).
  const parentCandidates = allSections.filter((s) => {
    if (s.id === section.id) return false;
    if ((s.navigation_mode ?? "menu") === "submenu") return false;
    if (s.parent_section_id === section.id) return false;
    return true;
  });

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
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Navigation</Label>
        <Select value={navigationMode} onValueChange={handleModeChange}>
          <SelectTrigger className="h-9">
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
      </div>

      {/* Parent section — shown for submenu + page modes */}
      {(navigationMode === "submenu" || navigationMode === "page") && (
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">
            {navigationMode === "page" ? "Nest Under (Optional)" : "Parent Section"}
          </Label>
          <Select
            value={section.parent_section_id ?? "__none__"}
            onValueChange={(value) => {
              onUpdate({ parent_section_id: value === "__none__" ? undefined : (value ?? undefined) });
            }}
          >
            <SelectTrigger className="h-9">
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
        </div>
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
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Display Location</Label>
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
              <SelectTrigger className="h-9">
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
          </div>

          {section.hidden_location === "page" && (
            <PageSlugInput
              value={section.page_slug ?? ""}
              placeholder="hidden-page-url"
              onChange={(slug) => { onUpdate({ page_slug: slug }); }}
            />
          )}

          {section.hidden_location === "parent" && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Parent Page</Label>
              <Select
                value={section.hidden_parent_id ?? ""}
                onValueChange={(value) => {
                  onUpdate({ hidden_parent_id: value || undefined });
                }}
              >
                <SelectTrigger className="h-9">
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
