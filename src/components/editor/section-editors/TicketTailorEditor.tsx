import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";

type BlockAlignment = "none" | "left" | "center" | "right";

interface TicketTailorEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function TicketTailorEditor({ content, onContentChange }: TicketTailorEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
    { value: "none", label: t("Original") },
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
  const shortcodeFromContent = typeof content.ticketTailorShortcode === "string" ? content.ticketTailorShortcode : "";
  const alignment: BlockAlignment = content.ticketTailorAlignment === "none" || content.ticketTailorAlignment === "left" || content.ticketTailorAlignment === "center" || content.ticketTailorAlignment === "right" ? content.ticketTailorAlignment : "none";

  const [localShortcode, setLocalShortcode] = useState(shortcodeFromContent);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mirrors localShortcode so the unmount cleanup (a stale closure over the render
  // that scheduled the timeout) can still flush the LATEST typed value instead of
  // whatever was current when the timeout was set up.
  const pendingValueRef = useRef<string | null>(null);
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;

  useEffect(() => {
    setLocalShortcode(shortcodeFromContent);
  }, [shortcodeFromContent]);

  useEffect(() => {
    return () => {
      // Unmounting (e.g. switching sections) mid-debounce would otherwise drop the
      // pending edit entirely — clearTimeout cancels the write with nothing to
      // replace it. Flush the latest value once instead.
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        if (pendingValueRef.current !== null) {
          onContentChangeRef.current({ ticketTailorShortcode: pendingValueRef.current });
          pendingValueRef.current = null;
        }
      }
    };
  }, []);

  const handleChange = (value: string) => {
    setLocalShortcode(value);
    pendingValueRef.current = value;
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onContentChange({ ticketTailorShortcode: value });
      pendingValueRef.current = null;
      debounceRef.current = null;
    }, 500);
  };

  // Flush immediately on blur so a quick tab-away (not just an unmount) doesn't
  // sit on an unsaved edit for the rest of the 500ms window.
  const handleBlur = () => {
    if (debounceRef.current === null) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = null;
    if (pendingValueRef.current !== null) {
      onContentChange({ ticketTailorShortcode: pendingValueRef.current });
      pendingValueRef.current = null;
    }
  };

  return (
    <div className="space-y-4">
      <Alert className="bg-chrome-surface-2">
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          {t("Paste your TicketTailor embed code. Get it from your TicketTailor dashboard → Event → Embed.")}
        </AlertDescription>
      </Alert>

      <FieldRow
        label={t("TicketTailor embed code")}
        htmlFor="tt-shortcode"
        help={t("Supports shortcodes like [tt-event url='...'] or full HTML embeds.")}
      >
        <Textarea
          id="tt-shortcode"
          value={localShortcode}
          onChange={(e) => { handleChange(e.target.value); }}
          onBlur={handleBlur}
          placeholder={t("Paste your TicketTailor shortcode or HTML embed here")}
          className="font-mono text-sm min-h-[120px]"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label={t("Widget Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Widget alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ ticketTailorAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
