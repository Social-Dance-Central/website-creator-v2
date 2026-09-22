import { useTranslation } from "react-i18next";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";

interface AboutEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function AboutEditor({ content, onContentChange, pageId }: AboutEditorProps) {
  const { t } = useTranslation("editor");
  const text = typeof content.text === "string" ? content.text : "";

  return (
    <FieldRow label={t("About content")}>
      <RichTextEditor
        content={text}
        onChange={(html) => { onContentChange({ text: html }); }}
        placeholder={t("Tell your story...")}
        pageId={pageId}
      />
    </FieldRow>
  );
}
