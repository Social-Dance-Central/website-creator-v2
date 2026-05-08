/**
 * @file ButtonEditor.tsx
 * @description Editor for configuring the Button section.
 */

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { Section } from "@/types/page";

interface ButtonEditorProps {
  buttonLabel?: string;
  buttonType?: "url" | "whatsapp" | "scroll";
  buttonTarget?: string;
  buttonAlignment?: "left" | "center" | "right";
  buttonStyle?: "primary" | "outline" | "secondary";
  buttonSubtitle?: string;
  sections?: Section[];
  onChange: (field: string, value: unknown) => void;
}

export const ButtonEditor = ({
  buttonLabel = "",
  buttonType = "url",
  buttonTarget = "",
  buttonAlignment = "center",
  buttonStyle = "primary",
  buttonSubtitle = "",
  sections = [],
  onChange,
}: ButtonEditorProps) => {
  // Filter sections that can be scrolled to (visible menu sections)
  const scrollableSections = sections.filter(
    (s) => s.show && s.navigation_mode !== "hidden" && s.navigation_mode !== "page"
  );

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="buttonLabel">Button Label</Label>
        <Input
          id="buttonLabel"
          value={buttonLabel}
          onChange={(e) => onChange("buttonLabel", e.target.value)}
          placeholder="e.g., Register Now"
          className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
        />
      </div>

      <div>
        <Label>Action Type</Label>
        <Select value={buttonType} onValueChange={(value) => onChange("buttonType", value)}>
          <SelectTrigger className="bg-white text-gray-900 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="url">Open URL</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="scroll">Scroll to Section</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {buttonType === "url" && (
        <div>
          <Label htmlFor="buttonTarget">Target URL</Label>
          <Input
            id="buttonTarget"
            value={buttonTarget}
            onChange={(e) => onChange("buttonTarget", e.target.value)}
            placeholder="https://example.com"
            className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
          />
        </div>
      )}

      {buttonType === "whatsapp" && (
        <div>
          <Label htmlFor="buttonTarget">WhatsApp Number</Label>
          <Input
            id="buttonTarget"
            value={buttonTarget}
            onChange={(e) => onChange("buttonTarget", e.target.value)}
            placeholder="+1234567890"
            className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
          />
          <p className="text-xs text-muted-foreground mt-1">Include country code</p>
        </div>
      )}

      {buttonType === "scroll" && (
        <div>
          <Label>Scroll to Section</Label>
          <Select value={buttonTarget} onValueChange={(value) => onChange("buttonTarget", value)}>
            <SelectTrigger className="bg-white text-gray-900 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors">
              <SelectValue placeholder="Select a section" />
            </SelectTrigger>
            <SelectContent>
              {scrollableSections.map((section) => (
                <SelectItem key={section.id} value={section.id.toString()}>
                  {section.label || `Section ${section.id}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div>
        <Label>Alignment</Label>
        <RadioGroup
          value={buttonAlignment}
          onValueChange={(value) => onChange("buttonAlignment", value)}
          className="flex gap-4 mt-2"
        >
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

      <div>
        <Label>Button Style</Label>
        <RadioGroup
          value={buttonStyle}
          onValueChange={(value) => onChange("buttonStyle", value)}
          className="flex gap-4 mt-2"
        >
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

      <div>
        <Label htmlFor="buttonSubtitle">Subtitle (optional)</Label>
        <Textarea
          id="buttonSubtitle"
          value={buttonSubtitle}
          onChange={(e) => onChange("buttonSubtitle", e.target.value)}
          placeholder="e.g., Ready to get started?"
          rows={2}
          className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
        />
      </div>
    </div>
  );
};
