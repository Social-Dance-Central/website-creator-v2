import { useTranslation } from "react-i18next";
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

export default function ScriptEditor({ content, onContentChange }: ScriptEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
    { value: "none", label: t("Original") },
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
  const scriptContent = typeof content.scriptContent === "string" ? content.scriptContent : "";
  const alignment: BlockAlignment = content.scriptAlignment === "none" || content.scriptAlignment === "left" || content.scriptAlignment === "right" ? content.scriptAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          {t("Only add scripts from trusted sources. Malicious scripts can compromise your site.")}
        </AlertDescription>
      </Alert>

      <FieldRow
        label={t("Script Code")}
        help={t("Paste tracking codes, chat widgets, or other third-party scripts here.")}
      >
        <Textarea
          value={scriptContent}
          onChange={(e) => { onContentChange({ scriptContent: e.target.value }); }}
          placeholder="<script>...</script>"
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label={t("Content Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Content alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ scriptAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
