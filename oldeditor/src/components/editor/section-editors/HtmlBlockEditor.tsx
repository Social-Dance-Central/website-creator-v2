import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";

interface HtmlBlockEditorProps {
  title?: string;
  htmlContent?: string;
  alignment?: "none" | "left" | "center" | "right";
  onChange: (field: string, value: string) => void;
  onAlignmentChange: (alignment: "none" | "left" | "center" | "right") => void;
}

export const HtmlBlockEditor = ({ 
  title = "", 
  htmlContent = "", 
  alignment = "center",
  onChange,
  onAlignmentChange,
}: HtmlBlockEditorProps) => {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="html-title">Title (Optional)</Label>
        <Input
          id="html-title"
          value={title}
          onChange={(e) => onChange("title", e.target.value)}
          placeholder="Section title"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="html-content">HTML Content</Label>
        <Textarea
          id="html-content"
          value={htmlContent}
          onChange={(e) => onChange("htmlContent", e.target.value)}
          placeholder="<div>Your HTML here...</div>"
          className="min-h-[300px] font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">
          ⚠️ Paste embed codes from Eventbrite, YouTube, Google Maps, etc.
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
            <RadioGroupItem value="none" id="html-align-none" />
            <Label htmlFor="html-align-none" className="flex items-center gap-1 cursor-pointer">
              <AlignJustify className="h-4 w-4" /> Original
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="html-align-left" />
            <Label htmlFor="html-align-left" className="flex items-center gap-1 cursor-pointer">
              <AlignLeft className="h-4 w-4" /> Left
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="html-align-center" />
            <Label htmlFor="html-align-center" className="flex items-center gap-1 cursor-pointer">
              <AlignCenter className="h-4 w-4" /> Center
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="html-align-right" />
            <Label htmlFor="html-align-right" className="flex items-center gap-1 cursor-pointer">
              <AlignRight className="h-4 w-4" /> Right
            </Label>
          </div>
        </RadioGroup>
      </div>
    </div>
  );
};
