/**
 * @file TypographyEditor.tsx
 * @description Font selectors for heading and body fonts.
 */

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
}

export function TypographyEditor({ page, storeApi }: TypographyEditorProps) {
  const headingFont = page.font_heading ?? "Outfit";
  const bodyFont = page.font_body ?? "Inter";

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="font_heading">Heading Font</Label>
        <Select
          value={headingFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_heading: v }); }}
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
        <p className="text-xs text-muted-foreground">Used for titles and section headers</p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="font_body">Body Font</Label>
        <Select
          value={bodyFont}
          onValueChange={(v) => { storeApi.getState().updatePage({ font_body: v }); }}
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
        <p className="text-xs text-muted-foreground">Used for paragraphs and general text</p>
      </div>

      <div className="p-3 rounded-lg border bg-muted/30 space-y-2">
        <p className="text-xs font-medium">Preview</p>
        <h3 className="text-xl font-bold" style={{ fontFamily: headingFont }}>Heading Example</h3>
        <p className="text-sm" style={{ fontFamily: bodyFont }}>
          Body text in {bodyFont}. Good typography creates hierarchy and improves readability.
        </p>
      </div>
    </div>
  );
}
