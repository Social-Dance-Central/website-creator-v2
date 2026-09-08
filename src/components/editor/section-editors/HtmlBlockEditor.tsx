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

const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
  { value: "none", label: "Original" },
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

export default function HtmlBlockEditor({ content, onContentChange }: HtmlBlockEditorProps) {
  const title = typeof content.title === "string" ? content.title : "";
  const htmlContent = typeof content.htmlContent === "string" ? content.htmlContent : "";
  const alignment: BlockAlignment = content.htmlBlockAlignment === "none" || content.htmlBlockAlignment === "left" || content.htmlBlockAlignment === "right" ? content.htmlBlockAlignment : "center";

  return (
    <div className="space-y-4">
      <Alert variant="destructive" className="bg-chrome-danger/10 border-chrome-danger/30">
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Only paste HTML from trusted sources. Malicious code can compromise your site.
        </AlertDescription>
      </Alert>

      <FieldRow label="Title (optional)">
        <Input
          value={title}
          onChange={(e) => { onContentChange({ title: e.target.value }); }}
          placeholder="Section title"
        />
      </FieldRow>

      <FieldRow
        label="HTML Content"
        help="Paste embed codes from Eventbrite, YouTube, Vimeo, or Google Maps. Iframes only display for these trusted providers; embeds from other sources are removed for security."
      >
        <Textarea
          value={htmlContent}
          onChange={(e) => { onContentChange({ htmlContent: e.target.value }); }}
          placeholder="<div>Your HTML here...</div>"
          className="min-h-[200px] font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label="Content Alignment">
        <ChromeSegmented
          ariaLabel="Content alignment"
          value={alignment}
          onChange={(v) => { onContentChange({ htmlBlockAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
