/**
 * @file NavigationModeSelector.tsx
 * @description Shared control for a section's navigation mode (menu item / page /
 * submenu child / hidden) plus the page-slug and parent wiring, with reserved-slug
 * validation. The single place a section's nav placement is edited — reuse it rather
 * than re-deriving nav_mode logic. See docs/editor-chrome-design-system.md.
 */
import { useTranslation } from "react-i18next";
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
import { getPageSlugError, getPageSlugHint, normalizePageSlug } from "@/lib/slug";
import { getParentCandidates, routeSlugsOf } from "@/lib/page-nodes";
import type { Section } from "@/types";

export interface NavigationModeSelectorProps {
  section: Section;
  allSections: Section[];
  onUpdate: (updates: Partial<Section>) => void;
}

// ── Page slug input with reserved-slug validation ─────────────────────────

function PageSlugInput({
  value,
  otherSlugs,
  placeholder = "page-url",
  onChange,
}: {
  value: string;
  /** Slugs of every other route-owning section on the page (uniqueness). */
  otherSlugs: string[];
  placeholder?: string;
  onChange: (slug: string) => void;
}) {
  const { t } = useTranslation("editor");
  // Same rules as the DB trigger (src/lib/slug.ts is the single source of truth).
  // An empty slug is allowed (draft page) and only gets a neutral hint.
  const slugError = getPageSlugError(value, otherSlugs);
  const slugHint = slugError ? null : getPageSlugHint(value);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sanitized = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    onChange(sanitized);
  };
  const handleBlur = () => {
    // Tidy what was typed (collapse/trim hyphens). Never blank a slug the user
    // typed: an all-punctuation value keeps showing the format error instead.
    const normalized = normalizePageSlug(value);
    if (normalized && normalized !== value) onChange(normalized);
  };

  return (
    <FieldRow label={t("Page URL slug")} htmlFor="page-slug">
      <div className="flex items-center gap-1">
        <span className="text-xs text-chrome-ink-3">/</span>
        <Input
          id="page-slug"
          value={value}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={t(placeholder)}
          className={`h-9 ${slugError ? "border-destructive focus-visible:ring-destructive" : ""}`}
        />
      </div>
      {slugError && (
        <div className="flex items-center gap-1 text-xs text-destructive">
          <AlertCircle className="h-3 w-3" />
          <span>{slugError}</span>
        </div>
      )}
      {slugHint && <p className="text-xs text-muted-foreground">{slugHint}</p>}
    </FieldRow>
  );
}

// ── NavigationModeSelector ─────────────────────────────────────────────────

export function NavigationModeSelector({
  section,
  allSections,
  onUpdate,
}: NavigationModeSelectorProps) {
  const { t } = useTranslation("editor");
  const navigationMode = section.navigation_mode ?? "menu";

  // Sections that can act as parents: not the current section, not a submenu, and
  // not any descendant of this section (prevents cycles at every nesting depth).
  const parentCandidates = getParentCandidates(section, allSections);
  const otherSlugs = routeSlugsOf(allSections, section.id);

  // Sections that can serve as a hidden-parent page: any route-owning page node,
  // including a draft page with no URL yet (its content renders once it gets one).
  const hiddenParentCandidates = allSections.filter(
    (s) =>
      s.id !== section.id &&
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
      <FieldRow label={t("Navigation")} htmlFor="nav-mode">
        <Select value={navigationMode} onValueChange={handleModeChange}>
          <SelectTrigger id="nav-mode" className="h-9">
            <SelectValue>
              <div className="flex items-center gap-2">
                {navigationMode === "menu" && <Navigation className="h-3.5 w-3.5" />}
                {navigationMode === "submenu" && <ChevronRight className="h-3.5 w-3.5" />}
                {navigationMode === "page" && <FileText className="h-3.5 w-3.5" />}
                {navigationMode === "hidden" && <EyeOff className="h-3.5 w-3.5" />}
                <span>
                  {navigationMode === "menu" && t("Menu Item")}
                  {navigationMode === "submenu" && t("Submenu")}
                  {navigationMode === "page" && t("Separate Page")}
                  {navigationMode === "hidden" && t("Hidden")}
                </span>
              </div>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="menu">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4" />
                <span>{t("Menu Item")}</span>
                <span className="text-xs text-muted-foreground">{t("- Scroll to section")}</span>
              </div>
            </SelectItem>
            <SelectItem value="submenu">
              <div className="flex items-center gap-2">
                <ChevronRight className="h-4 w-4" />
                <span>{t("Submenu")}</span>
                <span className="text-xs text-muted-foreground">{t("- Under parent")}</span>
              </div>
            </SelectItem>
            <SelectItem value="page">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                <span>{t("Separate Page")}</span>
                <span className="text-xs text-muted-foreground">{t("- Own URL")}</span>
              </div>
            </SelectItem>
            <SelectItem value="hidden">
              <div className="flex items-center gap-2">
                <EyeOff className="h-4 w-4" />
                <span>{t("Hidden")}</span>
                <span className="text-xs text-muted-foreground">{t("- Not in nav")}</span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Parent section — shown for submenu + page modes */}
      {(navigationMode === "submenu" || navigationMode === "page") && (
        <FieldRow
          label={navigationMode === "page" ? t("Nest under (optional)") : t("Parent section")}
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
                placeholder={navigationMode === "page" ? t("Top level (none)") : t("Select parent...")}
              >
                {(value) => {
                  // base-ui renders the raw value by default; resolve it to the
                  // parent section's name so the trigger shows a label, not a UUID.
                  const parent = parentCandidates.find((s) => s.id === value);
                  if (!parent) {
                    return navigationMode === "page" ? t("Top level (none)") : t("Select parent...");
                  }
                  return parent.label;
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {navigationMode === "page" && (
                <SelectItem value="__none__">
                  <span className="text-muted-foreground">{t("Top level (no parent)")}</span>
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
          otherSlugs={otherSlugs}
          onChange={(slug) => { onUpdate({ page_slug: slug }); }}
        />
      )}

      {/* Hidden mode controls */}
      {navigationMode === "hidden" && (
        <div className="space-y-2">
          <FieldRow label={t("Display location")} htmlFor="nav-hidden-location">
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
                    <span>{t("On Main Page")}</span>
                    <span className="text-xs text-muted-foreground">{t("- Without nav link")}</span>
                  </div>
                </SelectItem>
                <SelectItem value="page">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    <span>{t("On Separate URL")}</span>
                    <span className="text-xs text-muted-foreground">{t("- Direct link only")}</span>
                  </div>
                </SelectItem>
                <SelectItem value="parent">
                  <div className="flex items-center gap-2">
                    <ChevronRight className="h-4 w-4" />
                    <span>{t("On Another Page")}</span>
                    <span className="text-xs text-muted-foreground">{t("- Below parent")}</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </FieldRow>

          {section.hidden_location === "page" && (
            <PageSlugInput
              value={section.page_slug ?? ""}
              otherSlugs={otherSlugs}
              placeholder="hidden-page-url"
              onChange={(slug) => { onUpdate({ page_slug: slug }); }}
            />
          )}

          {section.hidden_location === "parent" && (
            <FieldRow label={t("Parent page")} htmlFor="nav-hidden-parent">
              <Select
                value={section.hidden_parent_id ?? ""}
                onValueChange={(value) => {
                  onUpdate({ hidden_parent_id: value || undefined });
                }}
              >
                <SelectTrigger id="nav-hidden-parent" className="h-9">
                  <SelectValue placeholder={t("Select parent page...")}>
                    {(value) => {
                      // Resolve the stored UUID to the parent page's name + slug
                      // (base-ui would otherwise show the raw value/UUID).
                      const parent = hiddenParentCandidates.find((s) => s.id === value);
                      if (!parent) return t("Select parent page...");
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
