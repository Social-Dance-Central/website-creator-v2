import { FieldRow } from "@/components/editor/shared/FieldRow";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface AboutEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function AboutEditor({ content, onContentChange, pageId }: AboutEditorProps) {
  const text = typeof content.text === "string" ? content.text : "";

  return (
    <FieldRow label="About content">
      <RichTextEditor
        content={text}
        onChange={(html) => { onContentChange({ text: html }); }}
        placeholder="Tell your story..."
        pageId={pageId}
      />
    </FieldRow>
  );
}
