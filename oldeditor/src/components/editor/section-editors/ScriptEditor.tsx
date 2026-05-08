import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertTriangle, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";

interface ScriptEditorProps {
  scriptContent?: string;
  alignment?: "none" | "left" | "center" | "right";
  onChange: (content: string) => void;
  onAlignmentChange: (alignment: "none" | "left" | "center" | "right") => void;
}

export const ScriptEditor = ({ 
  scriptContent = "", 
  alignment = "center",
  onChange,
  onAlignmentChange,
}: ScriptEditorProps) => {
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
          onChange={(e) => onChange(e.target.value)}
          placeholder="<script>...</script>"
          className="min-h-[200px] font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">
          Paste tracking codes, chat widgets, or other third-party scripts here.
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
            <RadioGroupItem value="none" id="script-align-none" />
            <Label htmlFor="script-align-none" className="flex items-center gap-1 cursor-pointer">
              <AlignJustify className="h-4 w-4" /> Original
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="script-align-left" />
            <Label htmlFor="script-align-left" className="flex items-center gap-1 cursor-pointer">
              <AlignLeft className="h-4 w-4" /> Left
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="script-align-center" />
            <Label htmlFor="script-align-center" className="flex items-center gap-1 cursor-pointer">
              <AlignCenter className="h-4 w-4" /> Center
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="script-align-right" />
            <Label htmlFor="script-align-right" className="flex items-center gap-1 cursor-pointer">
              <AlignRight className="h-4 w-4" /> Right
            </Label>
          </div>
        </RadioGroup>
      </div>
    </div>
  );
};
