import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";

interface ImageSectionEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function ImageSectionEditor({ sectionId, content, onContentChange }: ImageSectionEditorProps) {
  const str = (key: string): string => {
    const val = content[key];
    return typeof val === "string" ? val : "";
  };

  return (
    <div className="space-y-4">
      <ImageUpload
        label="Image"
        value={str("image")}
        onChange={(url) => { onContentChange({ image: url }); }}
        pageId={sectionId}
      />

      <div className="space-y-2">
        <Label>Caption (optional)</Label>
        <Input
          value={str("caption")}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder="Add a caption..."
        />
      </div>

      <div className="space-y-2">
        <Label>Alt Text</Label>
        <Input
          value={str("altText")}
          onChange={(e) => { onContentChange({ altText: e.target.value }); }}
          placeholder="Describe the image for accessibility..."
        />
      </div>
    </div>
  );
}
