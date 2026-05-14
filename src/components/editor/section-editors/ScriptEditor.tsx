import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";
import type { ReactNode } from "react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface ScriptEditorProps {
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

export default function ScriptEditor({ content, onContentChange }: ScriptEditorProps) {
  const scriptContent = typeof content.scriptContent === "string" ? content.scriptContent : "";
  const alignment: BlockAlignment = content.scriptAlignment === "none" || content.scriptAlignment === "left" || content.scriptAlignment === "right" ? content.scriptAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-destructive/10 border-destructive/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only add scripts from trusted sources. Malicious scripts can compromise your site.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label htmlFor="script-content">Script Code</Label>
        <Textarea
          id="script-content"
          value={scriptContent}
          onChange={(e) => { onContentChange({ scriptContent: e.target.value }); }}
          placeholder="<script>...</script>"
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
        <p className="text-xs text-muted-foreground">
          Paste tracking codes, chat widgets, or other third-party scripts here.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Content Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(v) => { onContentChange({ scriptAlignment: v }); }}
          className="flex flex-wrap gap-4"
        >
          {ALIGNMENTS.map(({ value, label, icon }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`script-align-${value}`} />
              <Label htmlFor={`script-align-${value}`} className="flex items-center gap-1 cursor-pointer font-normal">
                {icon} {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    </div>
  );
}
