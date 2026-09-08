import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { AlertTriangle } from "lucide-react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface ShortcodeEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
  { value: "none", label: "Original" },
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

export default function ShortcodeEditor({ content, onContentChange }: ShortcodeEditorProps) {
  const shortcodeContent = typeof content.shortcodeContent === "string" ? content.shortcodeContent : "";
  const alignment: BlockAlignment = content.shortcodeAlignment === "none" || content.shortcodeAlignment === "left" || content.shortcodeAlignment === "right" ? content.shortcodeAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only paste shortcodes from trusted sources. Malicious code can compromise your site.
        </AlertDescription>
      </Alert>

      <FieldRow
        label="Shortcode / Embed Code"
        help="Paste embed codes, shortcodes, or widget snippets from third-party services."
      >
        <Textarea
          value={shortcodeContent}
          onChange={(e) => { onContentChange({ shortcodeContent: e.target.value }); }}
          placeholder="Paste your shortcode or embed code here..."
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label="Content Alignment">
        <ChromeSegmented
          ariaLabel="Content alignment"
          value={alignment}
          onChange={(v) => { onContentChange({ shortcodeAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
