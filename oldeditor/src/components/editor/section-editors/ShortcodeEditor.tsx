import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";

interface ShortcodeEditorProps {
  shortcodeContent?: string;
  alignment?: "none" | "left" | "center" | "right";
  onChange: (content: string) => void;
  onAlignmentChange: (alignment: "none" | "left" | "center" | "right") => void;
}

export const ShortcodeEditor = ({ 
  shortcodeContent = "", 
  alignment = "center",
  onChange,
  onAlignmentChange,
}: ShortcodeEditorProps) => {
  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-destructive/10 border-destructive/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only add shortcodes from trusted sources. Malicious code can compromise your site.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label htmlFor="shortcode-content">Shortcode / Embed Code</Label>
        <Textarea
          id="shortcode-content"
          value={shortcodeContent}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Paste your shortcode or embed code here..."
          className="min-h-[200px] font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Paste embed codes, shortcodes, or widget snippets from third-party services.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Content Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(value) => onAlignmentChange(value as "none" | "left" | "center" | "right")}
          className="flex flex-wrap gap-4"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="none" id="shortcode-align-none" />
            <Label htmlFor="shortcode-align-none" className="flex items-center gap-1 cursor-pointer">
              <AlignJustify className="h-4 w-4" /> Original
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="shortcode-align-left" />
            <Label htmlFor="shortcode-align-left" className="flex items-center gap-1 cursor-pointer">
              <AlignLeft className="h-4 w-4" /> Left
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="shortcode-align-center" />
            <Label htmlFor="shortcode-align-center" className="flex items-center gap-1 cursor-pointer">
              <AlignCenter className="h-4 w-4" /> Center
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="shortcode-align-right" />
            <Label htmlFor="shortcode-align-right" className="flex items-center gap-1 cursor-pointer">
              <AlignRight className="h-4 w-4" /> Right
            </Label>
          </div>
        </RadioGroup>
      </div>
    </div>
  );
};
