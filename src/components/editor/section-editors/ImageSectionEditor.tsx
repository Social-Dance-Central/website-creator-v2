import { Input } from "@/components/ui/input";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { LinkTargetField, type LinkTargetOption } from "@/components/editor/shared/LinkTargetField";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { toStr } from "@/lib/public/coerce";

interface ImageSectionEditorProps {
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  /** Owning page — media is stored and authorized per page, never per section. */
  pageId?: string;
  sections?: LinkTargetOption[];
}

export default function ImageSectionEditor({ content, onContentChange, pageId, sections }: ImageSectionEditorProps) {
  const str = (key: string): string => toStr(content[key]);

  return (
    <div className="space-y-4">
      <ImageUpload
        label="Image"
        value={str("image")}
        onChange={(url) => { onContentChange({ image: url }); }}
        pageId={pageId}
      />

      <FieldRow label="Caption (optional)">
        <Input
          value={str("caption")}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder="Add a caption..."
        />
      </FieldRow>

      <FieldRow label="Alt Text">
        <Input
          value={str("altText")}
          onChange={(e) => { onContentChange({ altText: e.target.value }); }}
          placeholder="Describe the image for accessibility..."
        />
      </FieldRow>

      <FieldRow label="Link on Click (optional)">
        <LinkTargetField
          type={str("linkType")}
          target={str("linkTarget")}
          sections={sections ?? []}
          scrollType="scroll-to-section"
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
