import { useState } from "react";
import { GalleryUploadTile } from "./GalleryUploadTile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { Plus, Trash2, ChevronUp, ChevronDown, Link } from "lucide-react";

interface GalleryImage {
  url: string;
  altText?: string;
  caption?: string;
}

interface GalleryEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
}

const normalizeImages = (raw: unknown): GalleryImage[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (typeof item === "string") return { url: item, altText: "", caption: "" };
    return item as GalleryImage;
  });
};

export default function GalleryEditor({ content, onContentChange, pageId }: GalleryEditorProps) {
  const [urlInput, setUrlInput] = useState("");
  const [addMode, setAddMode] = useState<"upload" | "url">("upload");

  const images = normalizeImages(content.images);


  const handleUrlSubmit = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onContentChange({ images: [...images, { url: trimmed, altText: "", caption: "" }] });
    setUrlInput("");
  };

  const handleRemove = (index: number) => {
    onContentChange({ images: images.filter((_, i) => i !== index) });
  };

  const handleUpdate = (index: number, field: keyof GalleryImage, value: string) => {
    const updated = images.map((img, i) => (i === index ? { ...img, [field]: value } : img));
    onContentChange({ images: updated });
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= images.length) return;
    const updated = [...images];
    const current = updated[index];
    const swap = updated[newIndex];
    if (!current || !swap) return;
    updated[index] = swap;
    updated[newIndex] = current;
    onContentChange({ images: updated });
  };

  return (
    <div className="space-y-4">
      <PanelFieldLabel>Gallery images</PanelFieldLabel>

      {images.length > 0 && (
        <div className="space-y-3">
          {images.map((image, index) => (
            <div key={`${image.url}-${String(index)}`} className="border border-chrome-line rounded-lg p-3 space-y-2 bg-chrome-surface">
              <div className="flex items-start gap-2">
                {image.url && (
                  <img
                    src={image.url}
                    alt={image.altText ?? `Gallery ${String(index + 1)}`}
                    className="w-16 h-16 object-cover rounded-md flex-shrink-0"
                  />
                )}
                <div className="flex flex-col gap-1 flex-shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { handleMove(index, "up"); }}
                    disabled={index === 0}
                    className="h-6 w-6"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => { handleMove(index, "down"); }}
                    disabled={index === images.length - 1}
                    className="h-6 w-6"
                  >
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </div>
                <div className="flex-1 space-y-2 min-w-0">
                  <Input
                    value={image.url}
                    onChange={(e) => { handleUpdate(index, "url", e.target.value); }}
                    placeholder="Image URL"
                    className="text-sm h-8"
                  />
                  <Input
                    value={image.altText ?? ""}
                    onChange={(e) => { handleUpdate(index, "altText", e.target.value); }}
                    placeholder="Alt text (SEO)"
                    className="text-sm h-8"
                  />
                  <Input
                    value={image.caption ?? ""}
                    onChange={(e) => { handleUpdate(index, "caption", e.target.value); }}
                    placeholder="Caption (optional)"
                    className="text-sm h-8"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => { handleRemove(index); }}
                  className="text-chrome-danger hover:text-chrome-danger flex-shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <FieldRow
        label="Add images"
        help={addMode === "upload" ? "JPEG, PNG, GIF, WebP, SVG" : undefined}
        action={
          <ChromeSegmented
            ariaLabel="Add image source"
            variant="pill"
            value={addMode}
            onChange={setAddMode}
            options={[
              { value: "upload", label: "Upload" },
              { value: "url", label: "URL" },
            ]}
          />
        }
      >
        {addMode === "upload" ? (
          <GalleryUploadTile
            pageId={pageId}
            existing={images}
            apply={(next) => { onContentChange({ images: next }); }}
            logLabel="Gallery image upload failed"
            idleLabel="Choose files"
          />
        ) : (
          <div className="flex gap-2">
            <Input
              value={urlInput}
              onChange={(e) => { setUrlInput(e.target.value); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleUrlSubmit(); }}
              placeholder="https://example.com/image.jpg"
            />
            <Button onClick={handleUrlSubmit} size="sm" variant="outline">
              <Link className="h-4 w-4 mr-1" />
              Add
            </Button>
          </div>
        )}
      </FieldRow>

      <Button
        variant="secondary"
        size="sm"
        onClick={() => { onContentChange({ images: [...images, { url: "", altText: "", caption: "" }] }); }}
      >
        <Plus className="h-4 w-4 mr-2" />
        Add Image Slot
      </Button>
    </div>
  );
}
