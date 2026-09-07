import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { buttonConfigFromButtonSection, buttonConfigToButtonSection } from "@/schemas/button";

interface ButtonEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: { id: string; label: string }[];
}

export default function ButtonEditor({ content, onContentChange, sections }: ButtonEditorProps) {
  const str = (key: string, fallback = "") => {
    const val = content[key];
    return typeof val === "string" ? val : fallback;
  };

  const buttonAlignment = str("buttonAlignment", "center");

  return (
    <div className="space-y-4">
      <ButtonConfigEditor
        value={buttonConfigFromButtonSection(content)}
        onChange={(patch) => { onContentChange(buttonConfigToButtonSection(patch)); }}
        sections={sections}
        showAnimate
      />

      {/* Alignment stays section-level (not part of the shared per-button config). */}
      <FieldRow label="Alignment">
        <RadioGroup value={buttonAlignment} onValueChange={(v) => { onContentChange({ buttonAlignment: v }); }} className="flex gap-4">
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="align-left" />
            <Label htmlFor="align-left" className="cursor-pointer">Left</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="align-center" />
            <Label htmlFor="align-center" className="cursor-pointer">Center</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="align-right" />
            <Label htmlFor="align-right" className="cursor-pointer">Right</Label>
          </div>
        </RadioGroup>
      </FieldRow>
    </div>
  );
}
