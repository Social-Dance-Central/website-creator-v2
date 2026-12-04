import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/editor/shared/RichTextEditor";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { LinkTargetField, type LinkTargetOption } from "@/components/editor/shared/LinkTargetField";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { toStr } from "@/lib/public/coerce";

interface ImageSectionEditorProps {
  sectionId: string;
  pageId?: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  sections?: LinkTargetOption[];
}

export default function ImageSectionEditor({ pageId, content, onContentChange, sections }: ImageSectionEditorProps) {
  const { t } = useTranslation("editor");
  const str = (key: string): string => toStr(content[key]);

  return (
    <div className="space-y-4">
      <ImageUpload
        label={t("Image")}
        value={str("image")}
        onChange={(url) => { onContentChange({ image: url }); }}
        pageId={pageId}
      />

      <FieldRow label={t("Caption (optional)")}>
        {/* Rich text so a caption can mix styles (bold / italic / colour / size / links). */}
        <RichTextEditor
          content={str("caption")}
          onChange={(html) => { onContentChange({ caption: html }); }}
          placeholder={t("Add a caption...")}
          minHeight="80px"
          pageId={pageId}
          ariaLabel={t("Caption (optional)")}
        />
      </FieldRow>

      <ChromeSwitchRow
        label={t("Faded caption")}
        help={t("Turn off to show caption colours at full strength.")}
        checked={content.captionFaded !== false}
        onChange={(checked) => { onContentChange({ captionFaded: checked }); }}
      />

      <FieldRow label={t("Alt Text")}>
        <Input
          value={str("altText")}
          onChange={(e) => { onContentChange({ altText: e.target.value }); }}
          placeholder={t("Describe the image for accessibility...")}
        />
      </FieldRow>

      <FieldRow label={t("Link on Click (optional)")}>
        <LinkTargetField
          type={str("linkType")}
          target={str("linkTarget")}
          sections={sections ?? []}
          allowNone
          idPrefix="imageLink"
          onChange={({ type, target }) => {
            onContentChange({
              linkType: type === "" ? undefined : type,
              linkTarget: target === "" ? undefined : target,
            });
          }}
        />
      </FieldRow>
    </div>
  );
}
