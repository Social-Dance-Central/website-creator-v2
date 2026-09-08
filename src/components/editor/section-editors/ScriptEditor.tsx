import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { AlertTriangle } from "lucide-react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface ScriptEditorProps {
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

export default function ScriptEditor({ content, onContentChange }: ScriptEditorProps) {
  const scriptContent = typeof content.scriptContent === "string" ? content.scriptContent : "";
  const alignment: BlockAlignment = content.scriptAlignment === "none" || content.scriptAlignment === "left" || content.scriptAlignment === "right" ? content.scriptAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only add scripts from trusted sources. Malicious scripts can compromise your site.
        </AlertDescription>
      </Alert>

      <FieldRow
        label="Script Code"
        help="Paste tracking codes, chat widgets, or other third-party scripts here."
      >
        <Textarea
          value={scriptContent}
          onChange={(e) => { onContentChange({ scriptContent: e.target.value }); }}
          placeholder="<script>...</script>"
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label="Content Alignment">
        <ChromeSegmented
          ariaLabel="Content alignment"
          value={alignment}
          onChange={(v) => { onContentChange({ scriptAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
