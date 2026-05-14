import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";
import type { ReactNode } from "react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface ShortcodeEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

const ALIGNMENTS: Array<{ value: BlockAlignment; label: string; icon: ReactNode }> = [
  { value: "none", label: "Original", icon: <AlignJustify className="h-4 w-4" /> },
  { value: "left", label: "Left", icon: <AlignLeft className="h-4 w-4" /> },
  { value: "center", label: "Center", icon: <AlignCenter className="h-4 w-4" /> },
  { value: "right", label: "Right", icon: <AlignRight className="h-4 w-4" /> },
];

export default function ShortcodeEditor({ content, onContentChange }: ShortcodeEditorProps) {
  const shortcodeContent = typeof content.shortcodeContent === "string" ? content.shortcodeContent : "";
  const alignment: BlockAlignment = content.shortcodeAlignment === "none" || content.shortcodeAlignment === "left" || content.shortcodeAlignment === "right" ? content.shortcodeAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-destructive/10 border-destructive/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only paste shortcodes from trusted sources. Malicious code can compromise your site.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label htmlFor="shortcode-content">Shortcode / Embed Code</Label>
        <Textarea
          id="shortcode-content"
          value={shortcodeContent}
          onChange={(e) => { onContentChange({ shortcodeContent: e.target.value }); }}
          placeholder="Paste your shortcode or embed code here..."
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
        <p className="text-xs text-muted-foreground">
          Paste embed codes, shortcodes, or widget snippets from third-party services.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Content Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(v) => { onContentChange({ shortcodeAlignment: v }); }}
          className="flex flex-wrap gap-4"
        >
          {ALIGNMENTS.map(({ value, label, icon }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`shortcode-align-${value}`} />
              <Label htmlFor={`shortcode-align-${value}`} className="flex items-center gap-1 cursor-pointer font-normal">
                {icon} {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    </div>
  );
}
