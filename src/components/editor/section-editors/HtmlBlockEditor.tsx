import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { AlertTriangle } from "lucide-react";

type BlockAlignment = "none" | "left" | "center" | "right";

interface HtmlBlockEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function HtmlBlockEditor({ content, onContentChange }: HtmlBlockEditorProps) {
  const { t } = useTranslation("editor");
  const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
    { value: "none", label: t("Original") },
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];
  const title = typeof content.title === "string" ? content.title : "";
  const htmlContent = typeof content.htmlContent === "string" ? content.htmlContent : "";
  const alignment: BlockAlignment = content.htmlBlockAlignment === "none" || content.htmlBlockAlignment === "left" || content.htmlBlockAlignment === "right" ? content.htmlBlockAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          {t("Only paste HTML from trusted sources. Malicious code can compromise your site.")}
        </AlertDescription>
      </Alert>

      <FieldRow label={t("Title (optional)")}>
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder={t("Section title")}
        />
      </FieldRow>

      <FieldRow
        label={t("HTML Content")}
        help={t("Paste embed codes from Eventbrite, YouTube, Vimeo, or Google Maps. Iframes only display for these trusted providers; embeds from other sources are removed for security.")}
      >
        <Textarea
          value={htmlContent}
          onChange={(e) => { onContentChange({ htmlContent: e.target.value }); }}
          placeholder={t("<div>Your HTML here...</div>")}
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label={t("Content Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Content alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ htmlBlockAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
