import { Label } from "@/components/ui/label";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface AboutEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function AboutEditor({ content, onContentChange }: AboutEditorProps) {
  const text = typeof content.text === "string" ? content.text : "";

  return (
    <div className="space-y-2">
      <Label>About Content</Label>
      <RichTextEditor
        content={text}
        onChange={(html) => { onContentChange({ text: html }); }}
        placeholder="Tell your story..."
      />
    </div>
  );
}
