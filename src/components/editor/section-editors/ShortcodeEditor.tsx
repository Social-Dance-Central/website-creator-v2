import { useTranslation } from "react-i18next";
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

export default function ShortcodeEditor({ content, onContentChange }: ShortcodeEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
    { value: "none", label: t("Original") },
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
  const shortcodeContent = typeof content.shortcodeContent === "string" ? content.shortcodeContent : "";
  const alignment: BlockAlignment = content.shortcodeAlignment === "none" || content.shortcodeAlignment === "left" || content.shortcodeAlignment === "right" ? content.shortcodeAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          {t("Only paste shortcodes from trusted sources. Malicious code can compromise your site.")}
        </AlertDescription>
      </Alert>

      <FieldRow
        label={t("Shortcode / Embed Code")}
        help={t("Paste embed codes, shortcodes, or widget snippets from third-party services.")}
      >
        <Textarea
          value={shortcodeContent}
          onChange={(e) => { onContentChange({ shortcodeContent: e.target.value }); }}
          placeholder={t("Paste your shortcode or embed code here...")}
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label={t("Content Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Content alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ shortcodeAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
