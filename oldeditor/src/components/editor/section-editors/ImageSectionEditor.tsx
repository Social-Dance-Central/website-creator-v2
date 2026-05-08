import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUpload } from "../ImageUpload";

interface ImageSectionEditorProps {
  image?: string;
  caption?: string;
  altText?: string;
  onChange: (field: string, value: string) => void;
  /** Page ID for storage path organization */
  pageId?: string;
}

export const ImageSectionEditor = ({ image, caption, altText, onChange, pageId }: ImageSectionEditorProps) => {
  return (
    <div className="space-y-4">
      <ImageUpload
        label="Image"
        value={image}
        onChange={(value) => onChange("image", value)}
        pageId={pageId}
      />

      <div className="space-y-2">
        <Label>Caption (optional)</Label>
        <Input
          value={caption || ""}
          onChange={(e) => onChange("caption", e.target.value)}
          placeholder="Add a caption..."
        />
      </div>

      <div className="space-y-2">
        <Label>Alt Text</Label>
        <Input
          value={altText || ""}
          onChange={(e) => onChange("altText", e.target.value)}
          placeholder="Describe the image for accessibility..."
        />
      </div>
    </div>
  );
};
