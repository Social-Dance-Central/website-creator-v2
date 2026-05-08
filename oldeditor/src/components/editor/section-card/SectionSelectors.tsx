/**
 * @file SectionSelectors.tsx
 * @description Type and Layout dropdown selectors for sections
 * 
 * Layout options are filtered based on section type using the layout matrix.
 * This ensures users can only select valid layout combinations.
 */

import { Label } from "@/components/ui/label";
import { 
  Select, 
  SelectContent, 
  SelectGroup, 
  SelectItem, 
  SelectLabel, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import { Square, Columns, LayoutGrid } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { SECTION_TYPES, getSectionIcon, getSectionLabel, getLayoutIcon } from "@/lib/sectionTypes";
import { getAllowedLayouts } from "@/lib/sectionLayoutMatrix";
import type { Section } from "@/types/page";

interface SectionSelectorsProps {
  section: Section;
  index: number;
  updateSection: (index: number, field: string, value: unknown) => void;
}

export const SectionSelectors = ({
  section,
  index,
  updateSection,
}: SectionSelectorsProps) => {
  const SectionIcon = getSectionIcon(section.type);
  const LayoutIcon = getLayoutIcon(section.layout);

  return (
    <div className="grid grid-cols-2 gap-2 max-w-full">
      {/* Type Selector */}
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Type</Label>
        <Select value={section.type} onValueChange={(value) => updateSection(index, "type", value)}>
          <SelectTrigger className="h-9">
            <SelectValue>
              <div className="flex items-center gap-2">
                <SectionIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{getSectionLabel(section.type)}</span>
              </div>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold text-primary">Content</SelectLabel>
              {SECTION_TYPES.content.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  <div className="flex items-center gap-2">
                    <type.icon className="h-4 w-4 shrink-0" />
                    <span>{type.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold text-primary">Media</SelectLabel>
              {SECTION_TYPES.media.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  <div className="flex items-center gap-2">
                    <type.icon className="h-4 w-4 shrink-0" />
                    <span>{type.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold text-primary">Venue</SelectLabel>
              {SECTION_TYPES.venue.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  <div className="flex items-center gap-2">
                    <type.icon className="h-4 w-4 shrink-0" />
                    <span>{type.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold text-primary">Commerce</SelectLabel>
              {SECTION_TYPES.commerce.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  <div className="flex items-center gap-2">
                    <type.icon className="h-4 w-4 shrink-0" />
                    <span>{type.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold text-primary">Embed</SelectLabel>
              {SECTION_TYPES.embed.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  <div className="flex items-center gap-2">
                    <type.icon className="h-4 w-4 shrink-0" />
                    <span>{type.label}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      
      {/* Layout Selector - filtered by section type */}
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Layout</Label>
        <Select value={section.layout} onValueChange={(value) => updateSection(index, "layout", value)}>
          <SelectTrigger className="h-9">
            <SelectValue>
              <div className="flex items-center gap-2">
                <LayoutIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {section.layout === "card-half" ? "Half Card" : section.layout === "full-width" ? "Full Width" : "Card"}
                </span>
              </div>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {getAllowedLayouts(section.type).includes("card") && (
              <SelectItem value="card">
                <div className="flex items-center gap-2">
                  <Square className="h-4 w-4" />
                  <span>Card</span>
                </div>
              </SelectItem>
            )}
            {getAllowedLayouts(section.type).includes("card-half") && (
              <SelectItem value="card-half">
                <div className="flex items-center gap-2">
                  <Columns className="h-4 w-4" />
                  <span>Half Card</span>
                </div>
              </SelectItem>
            )}
            {getAllowedLayouts(section.type).includes("full-width") && (
              <SelectItem value="full-width">
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-4 w-4" />
                  <span>Full Width</span>
                </div>
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>

      {/* Card Style Toggle - only for card layouts */}
      {(section.layout === "card" || section.layout === "card-half") && (
        <div className="col-span-2 flex items-center justify-between">
          <Label className="text-xs text-muted-foreground">Borderless</Label>
          <Switch
            checked={section.card_style === "borderless"}
            onCheckedChange={(checked) =>
              updateSection(index, "card_style", checked ? "borderless" : "default")
            }
          />
        </div>
      )}
    </div>
  );
};
