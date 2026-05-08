import { useState, useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Navigation, ChevronRight, FileText, EyeOff, AlertCircle } from "lucide-react";
import { isReservedSlug } from "@/lib/slugUtils";
import type { Section } from "@/types/page";

/**
 * Props for the NavigationModeSelector component
 */
export interface NavigationModeSelectorProps {
  /** The section being edited */
  section: Section;
  /** Index of the section in the sections array */
  index: number;
  /** All sections for parent selection */
  allSections: Section[];
  /** Callback to update section properties - supports single field or batched updates */
  updateSection: (index: number, fieldOrUpdates: string | Record<string, unknown>, value?: unknown) => void;
}

/**
 * Helper component for page slug input with reserved slug validation
 */
const PageSlugInput = ({
  section,
  index,
  updateSection,
  placeholder = "page-url",
}: {
  section: Section;
  index: number;
  updateSection: (index: number, field: string, value: unknown) => void;
  placeholder?: string;
}) => {
  const [slugError, setSlugError] = useState<string | null>(null);
  const currentSlug = section.page_slug || "";

  // Check for reserved slugs whenever the value changes
  useEffect(() => {
    if (currentSlug && isReservedSlug(currentSlug)) {
      setSlugError(`"${currentSlug}" is reserved for system use`);
    } else {
      setSlugError(null);
    }
  }, [currentSlug]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sanitized = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    updateSection(index, "page_slug", sanitized);
  };

  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">Page URL Slug</Label>
      <div className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">/</span>
        <Input
          value={currentSlug}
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
};

/**
 * Navigation mode selector component for configuring how a section
 * appears in the site navigation. Supports menu items, submenus,
 * separate pages, and hidden sections with various display locations.
 */
export const NavigationModeSelector = ({
  section,
  index,
  allSections,
  updateSection,
}: NavigationModeSelectorProps) => {
  const navigationMode = section.navigation_mode || "menu";

  return (
    <div className="space-y-2">
      {/* Main Navigation Mode Selector */}
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Navigation</Label>
        <Select 
          value={navigationMode} 
          onValueChange={(value) => {
            // Batched update to avoid stale state issues
            // Preserve parent_section_id for both "submenu" AND "page" modes
            updateSection(index, {
              navigation_mode: value,
              ...(value !== "submenu" && value !== "page" && { parent_section_id: undefined }),
              ...(value !== "page" && { page_slug: undefined }),
            });
          }}
        >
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

      {/* Parent Section Selector - for submenu AND page modes */}
      {(navigationMode === "submenu" || navigationMode === "page") && (
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">
            {navigationMode === "page" ? "Nest Under (Optional)" : "Parent Section"}
          </Label>
          <Select 
            value={section.parent_section_id?.toString() ?? "__none__"} 
            onValueChange={(value) => {
              // Handle "None" option for page mode
              if (value === "__none__") {
                updateSection(index, "parent_section_id", undefined);
                return;
              }
              if (!value) return;
              // Handle both string and numeric IDs
              const parsedId = parseInt(value, 10);
              const finalId = isNaN(parsedId) ? value : parsedId;
              updateSection(index, "parent_section_id", finalId);
            }}
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder={navigationMode === "page" ? "Top level (none)" : "Select parent..."} />
            </SelectTrigger>
            <SelectContent>
              {/* "None" option only for page mode */}
              {navigationMode === "page" && (
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">Top level (no parent)</span>
                </SelectItem>
              )}
              {allSections
                .filter((s) => {
                  if (s.id === section.id) return false;
                  if ((s.navigation_mode || "menu") === "submenu") return false;
                  // Include hidden sections only if they have their own page URL
                  if (s.navigation_mode === "hidden") {
                    return s.hidden_location === "page" && !!s.page_slug;
                  }
                  return true;
                })
                .map((s) => (
                  <SelectItem key={s.id} value={s.id.toString()}>
                    <span className="flex items-center gap-1.5">
                      {s.navigation_mode === "hidden" && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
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

      {/* Page Slug Input - only for page mode */}
      {navigationMode === "page" && (
        <PageSlugInput
          section={section}
          index={index}
          updateSection={updateSection}
        />
      )}

      {/* Hidden Location Options - only for hidden mode */}
      {navigationMode === "hidden" && (
        <div className="space-y-2">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Display Location</Label>
            <Select 
              value={section.hidden_location || "main"} 
              onValueChange={(value) => {
                updateSection(index, {
                  hidden_location: value,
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

          {/* URL Slug for hidden page mode */}
          {section.hidden_location === "page" && (
            <PageSlugInput
              section={section}
              index={index}
              updateSection={updateSection}
              placeholder="hidden-page-url"
            />
          )}

          {/* Parent Page Selector for hidden parent mode */}
          {section.hidden_location === "parent" && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Parent Page</Label>
              <Select 
                value={section.hidden_parent_id?.toString() ?? ""} 
                onValueChange={(value) => {
                  if (!value) return;
                  // Handle both string and numeric IDs
                  const parsedId = parseInt(value, 10);
                  const finalId = isNaN(parsedId) ? value : parsedId;
                  updateSection(index, "hidden_parent_id", finalId);
                }}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select parent page..." />
                </SelectTrigger>
                <SelectContent>
                  {allSections
                    .filter((s) =>
                      s.id !== section.id && s.page_slug && (
                        s.navigation_mode === "page" ||
                        (s.navigation_mode === "hidden" && s.hidden_location === "page")
                      )
                    )
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id.toString()}>
                        <span className="flex items-center gap-1.5">
                          {s.navigation_mode === "hidden" && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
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
};
