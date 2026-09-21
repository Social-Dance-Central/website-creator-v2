import { FieldRow } from "@/components/editor/shared/FieldRow";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import type { EditorProps } from "@/components/editor/section-editors/section-editor-props";

// Tier 4 (sections type-safety hardening): typed per section type so onContentChange
// is checked against SectionContentPatch<"about"> instead of a loose Record — a
// typo'd/unknown key here is now a compile error.
type AboutEditorProps = EditorProps<"about">;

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
