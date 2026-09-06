/**
 * @file TypographyEditor.tsx
 * @description Font selectors for heading and body fonts.
 */

import { Type } from "lucide-react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

const POPULAR_PAIRINGS = [
  { heading: "Outfit", body: "Inter", label: "Modern & Clean" },
  { heading: "Playfair Display", body: "Lato", label: "Elegant" },
  { heading: "Montserrat", body: "Open Sans", label: "Professional" },
  { heading: "Bebas Neue", body: "Roboto", label: "Bold Impact" },
];

const HEADING_FONTS = [
  { value: "Outfit", label: "Outfit", style: "Modern & Clean" },
  { value: "Poppins", label: "Poppins", style: "Geometric" },
  { value: "Montserrat", label: "Montserrat", style: "Professional" },
  { value: "Playfair Display", label: "Playfair Display", style: "Elegant Serif" },
  { value: "Raleway", label: "Raleway", style: "Stylish" },
  { value: "Oswald", label: "Oswald", style: "Bold Condensed" },
  { value: "Dancing Script", label: "Dancing Script", style: "Script/Cursive" },
  { value: "Bebas Neue", label: "Bebas Neue", style: "Impact" },
];

const BODY_FONTS = [
  { value: "Inter", label: "Inter", style: "Highly Readable" },
  { value: "Open Sans", label: "Open Sans", style: "Friendly" },
  { value: "Roboto", label: "Roboto", style: "Versatile" },
  { value: "Lato", label: "Lato", style: "Warm & Stable" },
  { value: "Source Sans Pro", label: "Source Sans Pro", style: "Clean" },
  { value: "Nunito", label: "Nunito", style: "Rounded & Soft" },
  { value: "Work Sans", label: "Work Sans", style: "Modern" },
  { value: "DM Sans", label: "DM Sans", style: "Geometric" },
];

interface TypographyEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
  /** Hide the internal "Typography Settings" heading (used when embedded in a
   * PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

export function TypographyEditor({ page, storeApi, hideHeading = false }: TypographyEditorProps) {
  const headingFont = page.font_heading ?? "Outfit";
  const bodyFont = page.font_body ?? "Inter";

  return (
    <div className="space-y-4">
      {!hideHeading && (
        <div className="flex items-center gap-2">
          <Type className="h-5 w-5 text-muted-foreground" />
          <h3 className="text-base font-semibold">Typography Settings</h3>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="font_heading" className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          Heading Font
        </Label>
        <Select
          value={headingFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_heading: v ?? undefined }); }}
        >
          <SelectTrigger id="font_heading">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HEADING_FONTS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                <span style={{ fontFamily: f.value }}>{f.label}</span>
                <span className="text-muted-foreground ml-2 text-xs">— {f.style}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Used for titles, section headers, and important text</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="font_body" className="flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5" />
          Body Font
        </Label>
        <Select
          value={bodyFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_body: v ?? undefined }); }}
        >
          <SelectTrigger id="font_body">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BODY_FONTS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                <span style={{ fontFamily: f.value }}>{f.label}</span>
                <span className="text-muted-foreground ml-2 text-xs">— {f.style}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Used for paragraphs, descriptions, and general text</p>
      </div>

      <div className="p-3 rounded-lg border bg-muted/30 space-y-2">
        <p className="text-xs font-medium">Typography Preview</p>
        <h2 className="text-2xl font-bold" style={{ fontFamily: headingFont }}>Heading Example</h2>
        <h3 className="text-lg font-semibold" style={{ fontFamily: headingFont }}>Section Header</h3>
        <p className="text-sm" style={{ fontFamily: bodyFont }}>
          Body text in {bodyFont}. Good typography creates hierarchy and improves readability.
        </p>
        <p className="text-xs text-muted-foreground" style={{ fontFamily: bodyFont }}>
          Secondary text — captions, helper text, and supporting copy.
        </p>
      </div>

      {/* Popular Pairings */}
      <div className="p-3 bg-muted/50 rounded-lg">
        <p className="text-xs font-medium mb-2">Popular Pairings</p>
        <ul className="space-y-1">
          {POPULAR_PAIRINGS.map((pair) => (
            <li key={`${pair.heading}+${pair.body}`}>
              <button
                type="button"
                className="w-full text-left text-xs text-muted-foreground hover:text-foreground transition-colors py-0.5"
                onClick={() => {
                  storeApi.getState().updatePage({ font_heading: pair.heading, font_body: pair.body });
                }}
              >
                • {pair.heading} + {pair.body} ({pair.label})
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
