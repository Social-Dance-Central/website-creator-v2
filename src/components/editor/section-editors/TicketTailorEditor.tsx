import { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Info, Ticket, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";
import type { ReactNode } from "react";
import { FieldRow } from "@/components/editor/shared/FieldRow";

type BlockAlignment = "none" | "left" | "center" | "right";

interface TicketTailorEditorProps {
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

export default function TicketTailorEditor({ content, onContentChange }: TicketTailorEditorProps) {
  const shortcodeFromContent = typeof content.ticketTailorShortcode === "string" ? content.ticketTailorShortcode : "";
  const alignment: BlockAlignment = content.ticketTailorAlignment === "none" || content.ticketTailorAlignment === "left" || content.ticketTailorAlignment === "right" ? content.ticketTailorAlignment : "none";

  const [localShortcode, setLocalShortcode] = useState(shortcodeFromContent);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalShortcode(shortcodeFromContent);
  }, [shortcodeFromContent]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleChange = (value: string) => {
    setLocalShortcode(value);
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onContentChange({ ticketTailorShortcode: value });
      debounceRef.current = null;
    }, 500);
  };

  return (
    <div className="space-y-4">
      <Alert className="bg-chrome-surface-2">
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Paste your TicketTailor embed code. Get it from your TicketTailor dashboard &rarr; Event &rarr; Embed.
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <Label htmlFor="tt-shortcode" className="flex items-center gap-2">
          <Ticket className="h-4 w-4" />
          TicketTailor Embed Code
        </Label>
        <Textarea
          id="tt-shortcode"
          value={localShortcode}
          onChange={(e) => { handleChange(e.target.value); }}
          placeholder="Paste your TicketTailor shortcode or HTML embed here"
          className="font-mono text-sm min-h-[120px]"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
        <p className="text-xs text-chrome-ink-3">
          Supports shortcodes like <code className="font-mono">[tt-event url='...']</code> or full HTML embeds.
        </p>
      </div>

      <FieldRow label="Widget Alignment">
        <RadioGroup
          value={alignment}
          onValueChange={(v) => { onContentChange({ ticketTailorAlignment: v }); }}
          className="flex flex-wrap gap-4"
        >
          {ALIGNMENTS.map(({ value, label, icon }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`tt-align-${value}`} />
              <Label htmlFor={`tt-align-${value}`} className="flex items-center gap-1 cursor-pointer font-normal">
                {icon} {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </FieldRow>
    </div>
  );
}
