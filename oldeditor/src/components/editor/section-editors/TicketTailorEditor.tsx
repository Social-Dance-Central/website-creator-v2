import { useEffect, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Ticket, Info, AlignLeft, AlignCenter, AlignRight, AlignJustify } from "lucide-react";

interface TicketTailorEditorProps {
  ticketTailorShortcode?: string;
  alignment?: "none" | "left" | "center" | "right";
  onChange: (shortcode: string) => void;
  onAlignmentChange: (alignment: "none" | "left" | "center" | "right") => void;
}

export const TicketTailorEditor = ({
  ticketTailorShortcode = "",
  alignment = "none",
  onChange,
  onAlignmentChange,
}: TicketTailorEditorProps) => {
  const [localShortcode, setLocalShortcode] = useState(ticketTailorShortcode);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync local state when the prop changes from outside (e.g. undo/redo)
  useEffect(() => {
    setLocalShortcode(ticketTailorShortcode);
  }, [ticketTailorShortcode]);

  const handleShortcodeChange = (value: string) => {
    setLocalShortcode(value);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      onChange(value);
      debounceTimerRef.current = null;
    }, 500);
  };

  // Clean up the timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  return (
    <div className="space-y-4">
      <Alert className="bg-muted/50">
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Paste your TicketTailor embed code. Get it from your TicketTailor 
          dashboard → Event → Embed.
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
          onChange={(e) => handleShortcodeChange(e.target.value)}
          placeholder="Paste your TicketTailor shortcode or HTML embed here"
          className="font-mono text-sm min-h-[100px]"
        />
        <p className="text-xs text-muted-foreground">
          Paste the embed code from TicketTailor Dashboard → Event → Embed.
          Supports shortcodes like [tt-event url='...'] or full HTML embeds.
        </p>
      </div>

      <div className="space-y-2">
        <Label>Widget Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(value) => onAlignmentChange(value as "none" | "left" | "center" | "right")}
          className="flex flex-wrap gap-4"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="none" id="tt-align-none" />
            <Label htmlFor="tt-align-none" className="flex items-center gap-1 cursor-pointer">
              <AlignJustify className="h-4 w-4" /> Original
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="tt-align-left" />
            <Label htmlFor="tt-align-left" className="flex items-center gap-1 cursor-pointer">
              <AlignLeft className="h-4 w-4" /> Left
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="tt-align-center" />
            <Label htmlFor="tt-align-center" className="flex items-center gap-1 cursor-pointer">
              <AlignCenter className="h-4 w-4" /> Center
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="tt-align-right" />
            <Label htmlFor="tt-align-right" className="flex items-center gap-1 cursor-pointer">
              <AlignRight className="h-4 w-4" /> Right
            </Label>
          </div>
        </RadioGroup>
      </div>
    </div>
  );
};
