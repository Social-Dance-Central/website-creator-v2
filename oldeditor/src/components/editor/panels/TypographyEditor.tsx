import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Type, Heading, AlignLeft } from "lucide-react";
import { Page } from "@/types/page";

interface TypographyEditorProps {
  page: Page;
  setPage: (page: Page) => void;
}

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

export const TypographyEditor = ({ page, setPage }: TypographyEditorProps) => {
  const updateField = (field: string, value: string) => {
    setPage({ ...page, [field]: value });
  };

  const headingFont = page.font_heading || "Outfit";
  const bodyFont = page.font_body || "Inter";

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
          <Type className="h-5 w-5" />
          Typography Settings
        </h3>
      </div>

      {/* Heading Font */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <Heading className="h-4 w-4" />
          Heading Font
        </Label>
        <Select
          value={headingFont}
          onValueChange={(value) => updateField("font_heading", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select heading font" />
          </SelectTrigger>
          <SelectContent>
            {HEADING_FONTS.map((font) => (
              <SelectItem key={font.value} value={font.value}>
                <span style={{ fontFamily: font.value }}>{font.label}</span>
                <span className="text-muted-foreground ml-2 text-xs">
                  - {font.style}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Used for titles, section headers, and important text
        </p>
      </div>

      {/* Body Font */}
      <div className="space-y-3">
        <Label className="flex items-center gap-2">
          <AlignLeft className="h-4 w-4" />
          Body Font
        </Label>
        <Select
          value={bodyFont}
          onValueChange={(value) => updateField("font_body", value)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select body font" />
          </SelectTrigger>
          <SelectContent>
            {BODY_FONTS.map((font) => (
              <SelectItem key={font.value} value={font.value}>
                <span style={{ fontFamily: font.value }}>{font.label}</span>
                <span className="text-muted-foreground ml-2 text-xs">
                  - {font.style}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Used for paragraphs, descriptions, and general text
        </p>
      </div>

      {/* Typography Preview */}
      <div className="mt-6 p-4 border rounded-lg bg-muted/30">
        <p className="text-sm font-medium mb-3">Typography Preview</p>
        <div className="space-y-3 p-4 bg-background rounded-lg">
          <h2 
            className="text-2xl font-bold"
            style={{ fontFamily: headingFont }}
          >
            Heading Example
          </h2>
          <h3 
            className="text-lg font-semibold"
            style={{ fontFamily: headingFont }}
          >
            Subheading Example
          </h3>
          <p 
            className="text-sm"
            style={{ fontFamily: bodyFont }}
          >
            This is how your body text will appear throughout the landing page. 
            Good typography creates visual hierarchy and improves readability.
          </p>
          <p 
            className="text-xs text-muted-foreground"
            style={{ fontFamily: bodyFont }}
          >
            Secondary text uses the same font with muted styling.
          </p>
        </div>
      </div>

      {/* Font Pairing Suggestions */}
      <div className="p-3 bg-muted/50 rounded-lg">
        <p className="text-xs font-medium mb-2">Popular Pairings</p>
        <ul className="text-xs text-muted-foreground space-y-1">
          <li>• Outfit + Inter (Modern & Clean)</li>
          <li>• Playfair Display + Lato (Elegant)</li>
          <li>• Montserrat + Open Sans (Professional)</li>
          <li>• Bebas Neue + Roboto (Bold Impact)</li>
        </ul>
      </div>
    </div>
  );
};
