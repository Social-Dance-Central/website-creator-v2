import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ColorField } from "@/components/editor/shared/ColorField";
import { Progress } from "@/components/ui/progress";
import { Plus, Trash2, ChevronUp, ChevronDown, ChevronRight, Upload, Loader2 } from "lucide-react";
import { uploadImage, enqueueImageVariants } from "@/lib/media-upload";
import { logger } from "@/lib/logger";
import { toast } from "sonner";

interface GalleryImage {
  url: string;
  altText?: string;
  caption?: string;
  width?: number;
  height?: number;
}

interface EnhancedGalleryEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
}

const normalizeImages = (raw: unknown): GalleryImage[] => {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) =>
    typeof item === "string" ? { url: item, altText: "", caption: "" } : (item as GalleryImage),
  );
};

export default function EnhancedGalleryEditor({ content, onContentChange, pageId }: EnhancedGalleryEditorProps) {
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [imagesOpen, setImagesOpen] = useState(true);
  const [urlInput, setUrlInput] = useState("");
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const isUploading = upload !== null;

  const images = normalizeImages(content.enhancedGalleryImages);
  const layout = typeof content.enhancedGalleryLayout === "string" ? content.enhancedGalleryLayout : "strip";
  const columns = typeof content.enhancedGalleryColumns === "number" ? content.enhancedGalleryColumns : 3;
  const gap = typeof content.enhancedGalleryGap === "string" ? content.enhancedGalleryGap : "normal";
  const hoverEffect = typeof content.enhancedGalleryHoverEffect === "string" ? content.enhancedGalleryHoverEffect : "zoom";
  const roundness = typeof content.enhancedGalleryRoundness === "string" ? content.enhancedGalleryRoundness : "md";
  const imageFit = typeof content.enhancedGalleryImageFit === "string" ? content.enhancedGalleryImageFit : "cover";
  const showCaptions = typeof content.enhancedGalleryShowCaptions === "boolean" ? content.enhancedGalleryShowCaptions : false;
  const borderEnabled = typeof content.enhancedGalleryBorderEnabled === "boolean" ? content.enhancedGalleryBorderEnabled : false;
  const borderColor = typeof content.enhancedGalleryBorderColor === "string" ? content.enhancedGalleryBorderColor : "#000000";
  const glowEnabled = typeof content.enhancedGalleryGlowEnabled === "boolean" ? content.enhancedGalleryGlowEnabled : false;
  const glowColor = typeof content.enhancedGalleryGlowColor === "string" ? content.enhancedGalleryGlowColor : "#6366f1";
  const overlayText = typeof content.enhancedGalleryOverlayText === "string" ? content.enhancedGalleryOverlayText : "";

  const showColumns = layout === "grid" || layout === "masonry";

  const handleAddUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onContentChange({ enhancedGalleryImages: [...images, { url: trimmed, altText: "", caption: "" }] });
    setUrlInput("");
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    setUpload({ done: 0, total: arr.length });
    const path = pageId ? `pages/${pageId}` : "uploads";
    const newImages: GalleryImage[] = [];
    let failure: string | null = null;
    try {
      for (let i = 0; i < arr.length; i++) {
        const file = arr[i];
        if (!file) continue;
        try {
          const result = await uploadImage(file, path);
          newImages.push({ url: result.url, altText: "", caption: "" });
          setUpload({ done: i + 1, total: arr.length });
        } catch (error) {
          failure = error instanceof Error ? error.message : "Upload failed";
          logger.error("Enhanced gallery image upload failed", { error });
          break;
        }
      }
    } finally {
      // Keep any images that did upload, even if a later one failed (e.g. a
      // rate limit partway through a large batch).
      if (newImages.length > 0) {
        onContentChange({ enhancedGalleryImages: [...images, ...newImages] });
        // Fire-and-forget: precompute resized variants for the new uploads.
        // Does not block or alter the upload progress bar.
        void enqueueImageVariants(newImages.map((img) => img.url));
      }
      if (failure) {
        toast.error(failure);
      } else if (newImages.length > 0) {
        toast.success(`Uploaded ${String(newImages.length)} image${newImages.length !== 1 ? "s" : ""}`);
      }
      setUpload(null);
      event.target.value = "";
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFileUpload(e);
  };

  const handleRemove = (index: number) => {
    onContentChange({ enhancedGalleryImages: images.filter((_, i) => i !== index) });
  };

  const handleUpdateImage = (index: number, field: keyof GalleryImage, value: string) => {
    const updated = images.map((img, i) => (i === index ? { ...img, [field]: value } : img));
    onContentChange({ enhancedGalleryImages: updated });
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
    onContentChange({ enhancedGalleryImages: updated });
  };

  return (
    <div className="space-y-3">
      {/* Gallery Settings */}
      <div className="border border-border rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => { setSettingsOpen((v) => !v); }}
          className="w-full flex items-center justify-between px-3 py-2 bg-muted/50 hover:bg-muted transition-colors text-sm font-medium"
        >
          <span>Gallery Settings</span>
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${settingsOpen ? "rotate-90" : ""}`} />
        </button>

        {settingsOpen && (
          <div className="p-3 space-y-4">
            <div className="space-y-2">
              <Label>Layout</Label>
              <Select value={layout} onValueChange={(v) => { onContentChange({ enhancedGalleryLayout: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="strip">Strip</SelectItem>
                  <SelectItem value="masonry">Masonry</SelectItem>
                  <SelectItem value="grid">Grid</SelectItem>
                  <SelectItem value="justified">Justified</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {showColumns && (
              <div className="space-y-2">
                <Label>Columns</Label>
                <Select value={String(columns)} onValueChange={(v) => { onContentChange({ enhancedGalleryColumns: Number(v) }); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2</SelectItem>
                    <SelectItem value="3">3</SelectItem>
                    <SelectItem value="4">4</SelectItem>
                    <SelectItem value="5">5</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Gap</Label>
              <Select value={gap} onValueChange={(v) => { onContentChange({ enhancedGalleryGap: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="tight">Tight</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="wide">Wide</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Image Fit</Label>
              <Select value={imageFit} onValueChange={(v) => { onContentChange({ enhancedGalleryImageFit: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cover">Cover</SelectItem>
                  <SelectItem value="contain">Contain</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Hover Effect</Label>
              <Select value={hoverEffect} onValueChange={(v) => { onContentChange({ enhancedGalleryHoverEffect: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="zoom">Zoom</SelectItem>
                  <SelectItem value="lift">Lift</SelectItem>
                  <SelectItem value="glow">Glow</SelectItem>
                  <SelectItem value="overlay">Overlay</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {hoverEffect === "overlay" && (
              <div className="space-y-2">
                <Label>Overlay Text</Label>
                <Input
                  value={overlayText}
                  onChange={(e) => { onContentChange({ enhancedGalleryOverlayText: e.target.value }); }}
                  placeholder="View Photo"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>Roundness</Label>
              <Select value={roundness} onValueChange={(v) => { onContentChange({ enhancedGalleryRoundness: v }); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                  <SelectItem value="full">Extra Large</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <Label>Show Captions</Label>
              <Switch checked={showCaptions} onCheckedChange={(v) => { onContentChange({ enhancedGalleryShowCaptions: v }); }} />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Border</Label>
                <Switch checked={borderEnabled} onCheckedChange={(v) => { onContentChange({ enhancedGalleryBorderEnabled: v }); }} />
              </div>
              {borderEnabled && (
                <ColorField
                  value={borderColor}
                  defaultValue="#000000"
                  onChange={(v) => { onContentChange({ enhancedGalleryBorderColor: v }); }}
                  size="md"
                />
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Glow</Label>
                <Switch checked={glowEnabled} onCheckedChange={(v) => { onContentChange({ enhancedGalleryGlowEnabled: v }); }} />
              </div>
              {glowEnabled && (
                <ColorField
                  value={glowColor}
                  defaultValue="#6366f1"
                  onChange={(v) => { onContentChange({ enhancedGalleryGlowColor: v }); }}
                  size="md"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* Images */}
      <div className="border border-border rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => { setImagesOpen((v) => !v); }}
          className="w-full flex items-center justify-between px-3 py-2 bg-muted/50 hover:bg-muted transition-colors text-sm font-medium"
        >
          <span>Images {images.length > 0 ? `(${String(images.length)})` : ""}</span>
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${imagesOpen ? "rotate-90" : ""}`} />
        </button>

        {imagesOpen && (
          <div className="p-3 space-y-3">
            {images.map((image, index) => (
              <div key={`${image.url}-${String(index)}`} className="border border-border rounded-lg p-3 space-y-2 bg-card">
                <div className="flex items-start gap-2">
                  {image.url && (
                    <img src={image.url} alt={image.altText ?? `Gallery ${String(index + 1)}`} className="w-14 h-14 object-cover rounded flex-shrink-0" />
                  )}
                  <div className="flex flex-col gap-1 flex-shrink-0">
                    <Button variant="ghost" size="icon" onClick={() => { handleMove(index, "up"); }} disabled={index === 0} className="h-6 w-6">
                      <ChevronUp className="h-3 w-3" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => { handleMove(index, "down"); }} disabled={index === images.length - 1} className="h-6 w-6">
                      <ChevronDown className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="flex-1 space-y-1 min-w-0">
                    <Input value={image.url} onChange={(e) => { handleUpdateImage(index, "url", e.target.value); }} placeholder="Image URL" className="text-sm h-7" />
                    <Input value={image.altText ?? ""} onChange={(e) => { handleUpdateImage(index, "altText", e.target.value); }} placeholder="Alt text" className="text-sm h-7" />
                    <Input value={image.caption ?? ""} onChange={(e) => { handleUpdateImage(index, "caption", e.target.value); }} placeholder="Caption" className="text-sm h-7" />
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => { handleRemove(index); }} className="text-destructive hover:text-destructive flex-shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}

            <div className="flex gap-2">
              <Input
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); }}
                onKeyDown={(e) => { if (e.key === "Enter") handleAddUrl(); }}
                placeholder="https://example.com/image.jpg"
                className="text-sm"
              />
              <Button onClick={handleAddUrl} size="sm" variant="outline">
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            <label className="cursor-pointer">
              <div className="flex items-center gap-2 px-3 py-2 border border-border rounded-md text-sm hover:bg-muted/50 transition-colors">
                {upload ? (
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Uploading {String(Math.min(upload.done + 1, upload.total))} of {String(upload.total)}…</span>
                    </div>
                    <Progress value={(upload.done / upload.total) * 100} />
                  </div>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>Upload images</span>
                  </>
                )}
              </div>
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
                multiple
                onChange={onFileChange}
                disabled={isUploading}
                className="sr-only"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
