import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";
import type { ReactNode } from "react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface HtmlBlockEditorProps {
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

export default function HtmlBlockEditor({ content, onContentChange }: HtmlBlockEditorProps) {
  const title = typeof content.title === "string" ? content.title : "";
  const htmlContent = typeof content.htmlContent === "string" ? content.htmlContent : "";
  const alignment: BlockAlignment = content.htmlBlockAlignment === "none" || content.htmlBlockAlignment === "left" || content.htmlBlockAlignment === "right" ? content.htmlBlockAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-destructive/10 border-destructive/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only paste HTML from trusted sources. Malicious code can compromise your site.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label htmlFor="html-title">Title (optional)</Label>
        <Input
          id="html-title"
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="Section title"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="html-content">HTML Content</Label>
        <Textarea
          id="html-content"
          value={htmlContent}
          onChange={(e) => { onContentChange({ htmlContent: e.target.value }); }}
          placeholder="<div>Your HTML here...</div>"
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
        <p className="text-xs text-muted-foreground">
          Paste embed codes from Eventbrite, YouTube, Vimeo, or Google Maps. Iframes only display for these trusted providers; embeds from other sources are removed for security.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Content Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(v) => { onContentChange({ htmlBlockAlignment: v }); }}
          className="flex flex-wrap gap-4"
        >
          {ALIGNMENTS.map(({ value, label, icon }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`html-align-${value}`} />
              <Label htmlFor={`html-align-${value}`} className="flex items-center gap-1 cursor-pointer font-normal">
                {icon} {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    </div>
  );
}
