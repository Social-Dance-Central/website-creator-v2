import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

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

  const buttonType = str("buttonType", "url");
  const buttonAlignment = str("buttonAlignment", "center");
  const buttonStyle = str("buttonStyle", "primary");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="buttonLabel">Button Label</Label>
        <Input
          id="buttonLabel"
          value={str("buttonLabel")}
          onChange={(e) => { onContentChange({ buttonLabel: e.target.value }); }}
          placeholder="e.g., Register Now"
        />
      </div>

      <div className="space-y-2">
        <Label>Action Type</Label>
        <Select value={buttonType} onValueChange={(v) => { onContentChange({ buttonType: v }); }}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="url">Open URL</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="scroll">Scroll to Section</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="buttonTarget">
          {buttonType === "url" ? "Target URL" : buttonType === "whatsapp" ? "WhatsApp Number" : "Section"}
        </Label>
        {buttonType === "scroll" && sections && sections.length > 0 ? (
          <Select
            value={str("buttonTarget")}
            onValueChange={(v) => { onContentChange({ buttonTarget: v }); }}
          >
            <SelectTrigger id="buttonTarget">
              <SelectValue placeholder="Select a section">
                {(v) => {
                  // base-ui renders the raw value (the section UUID) by default;
                  // resolve it to the section's label instead.
                  const target = sections.find((s) => s.id === v);
                  return target ? target.label : "Select a section";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sections.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <>
            <Input
              id="buttonTarget"
              value={str("buttonTarget")}
              onChange={(e) => { onContentChange({ buttonTarget: e.target.value }); }}
              placeholder={buttonType === "url" ? "https://example.com" : buttonType === "whatsapp" ? "+1234567890" : "section-id"}
            />
            {buttonType === "whatsapp" && (
              <p className="text-xs text-muted-foreground">Include country code</p>
            )}
          </>
        )}
      </div>

      <div className="space-y-2">
        <Label>Alignment</Label>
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
      </div>

      <div className="space-y-2">
        <Label>Button Style</Label>
        <RadioGroup value={buttonStyle} onValueChange={(v) => { onContentChange({ buttonStyle: v }); }} className="flex gap-4">
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="primary" id="style-primary" />
            <Label htmlFor="style-primary" className="cursor-pointer">Primary</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="outline" id="style-outline" />
            <Label htmlFor="style-outline" className="cursor-pointer">Outline</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="secondary" id="style-secondary" />
            <Label htmlFor="style-secondary" className="cursor-pointer">Secondary</Label>
          </div>
        </RadioGroup>
      </div>

      <div className="space-y-2">
        <Label htmlFor="buttonSubtitle">Subtitle (optional)</Label>
        <Textarea
          id="buttonSubtitle"
          value={str("buttonSubtitle")}
          onChange={(e) => { onContentChange({ buttonSubtitle: e.target.value }); }}
          placeholder="e.g., Ready to get started?"
          rows={2}
        />
      </div>
    </div>
  );
}
