import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Plus,
  Trash2,
  Upload,
  Link,
  Loader2,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  GalleryHorizontal,
  LayoutDashboard,
  LayoutGrid,
  AlignJustify,
} from "lucide-react";
import { supabase } from "@/lib/supabase/externalClient";
import { uploadToR2, isR2Enabled } from "@/lib/r2Upload";
import { toast } from "sonner";
import { GalleryImage } from "@/types/page";

interface EnhancedGalleryEditorProps {
  images?: string[] | GalleryImage[];
  layout?: "strip" | "masonry" | "grid" | "justified";
  columns?: 2 | 3 | 4 | 5;
  gap?: "tight" | "normal" | "wide";
  hoverEffect?: "zoom" | "lift" | "glow" | "overlay";
  overlayText?: string;
  borderEnabled?: boolean;
  borderColor?: string;
  glowEnabled?: boolean;
  glowColor?: string;
  roundness?: "none" | "sm" | "md" | "lg" | "full";
  showCaptions?: boolean;
  imageFit?: "cover" | "contain";
  onChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
}

const getImageDimensions = (file: File): Promise<{ width: number; height: number }> => {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to read image dimensions"));
    };
    img.src = url;
  });
};

const normalizeImages = (images: string[] | GalleryImage[]): GalleryImage[] => {
  return images.map((img) => {
    if (typeof img === "string") {
      return { url: img, altText: "", caption: "" };
    }
    return img;
  });
};

export const EnhancedGalleryEditor = ({
  images = [],
  layout = "strip",
  columns = 3,
  gap = "normal",
  hoverEffect = "zoom",
  overlayText = "",
  borderEnabled = false,
  borderColor = "#000000",
  glowEnabled = false,
  glowColor = "#6366f1",
  roundness = "md",
  showCaptions = false,
  imageFit = "cover",
  onChange,
  pageId,
}: EnhancedGalleryEditorProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [imagesOpen, setImagesOpen] = useState(true);

  const normalizedImages = normalizeImages(images);

  // Auto-migrate: backfill dimensions for existing images that lack them
  const migrationRanRef = useRef(false);
  useEffect(() => {
    if (migrationRanRef.current || normalizedImages.length === 0) return;
    const missing = normalizedImages.filter((img) => !img.width || !img.height);
    if (missing.length === 0) return;
    migrationRanRef.current = true;

    const backfill = async () => {
      const updated = await Promise.all(
        normalizedImages.map(async (img) => {
          if (img.width && img.height) return img;
          try {
            const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve({ width: el.naturalWidth, height: el.naturalHeight });
              el.onerror = () => reject();
              el.src = img.url;
            });
            return { ...img, width: dims.width, height: dims.height };
          } catch {
            return img;
          }
        })
      );
      if (updated.some((img, i) => img !== normalizedImages[i])) {
        onChange({ enhancedGalleryImages: updated });
      }
    };
    backfill();
  }, [normalizedImages, onChange]);

  // --- Image management (mirrored from GalleryEditor) ---

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        toast.error("You must be logged in to upload images");
        setIsUploading(false);
        return;
      }

      const newImages: GalleryImage[] = [];
      const useR2 = isR2Enabled() && pageId;
      const token = useR2 ? (await supabase.auth.getSession()).data.session?.access_token : null;

      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) {
          toast.error(`Skipped ${file.name}: not an image`);
          continue;
        }

        if (file.size > 5 * 1024 * 1024) {
          toast.error(`Skipped ${file.name}: exceeds 5MB`);
          continue;
        }

        let publicUrl: string;

        if (useR2 && token) {
          // R2 path: upload via presigned URL
          try {
            const result = await uploadToR2(file, pageId!, 'gallery', token);
            publicUrl = result.publicUrl;
          } catch (err) {
            console.error("R2 upload error:", err);
            toast.error(`Failed to upload ${file.name}`);
            continue;
          }
        } else {
          // Supabase fallback
          const fileExt = file.name.split(".").pop();
          const folder = pageId || user!.id;
          const fileName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from("event-images")
            .upload(fileName, file);

          if (uploadError) {
            console.error("Upload error:", uploadError);
            toast.error(`Failed to upload ${file.name}`);
            continue;
          }

          const { data: { publicUrl: sbUrl } } = supabase.storage.from("event-images").getPublicUrl(fileName);
          publicUrl = sbUrl;
        }

        try {
          const dims = await getImageDimensions(file);
          newImages.push({ url: publicUrl, altText: "", caption: "", width: dims.width, height: dims.height });
        } catch {
          newImages.push({ url: publicUrl, altText: "", caption: "" });
        }
      }

      if (newImages.length > 0) {
        onChange({ enhancedGalleryImages: [...normalizedImages, ...newImages] });
        toast.success(`${newImages.length} image(s) uploaded`);
      }
    } catch (error) {
      console.error("Upload error:", error);
      toast.error("Failed to upload images");
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const handleUrlSubmit = () => {
    if (!urlInput.trim()) return;
    const newImage: GalleryImage = { url: urlInput.trim(), altText: "", caption: "" };
    onChange({ enhancedGalleryImages: [...normalizedImages, newImage] });
    setUrlInput("");
    toast.success("Image added");
  };

  const handleRemove = (index: number) => {
    const updated = normalizedImages.filter((_, i) => i !== index);
    onChange({ enhancedGalleryImages: updated });
  };

  const handleUpdateImage = (index: number, field: keyof GalleryImage, value: string) => {
    const updated = normalizedImages.map((img, i) =>
      i === index ? { ...img, [field]: value } : img
    );
    onChange({ enhancedGalleryImages: updated });
  };

  const handleMove = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= normalizedImages.length) return;
    const updated = [...normalizedImages];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    onChange({ enhancedGalleryImages: updated });
  };

  const showColumns = layout === "grid" || layout === "masonry";

  return (
    <div className="space-y-3">
      {/* Gallery Settings Section */}
      <div className="border border-border rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 bg-muted/50 hover:bg-muted transition-colors text-sm font-medium"
        >
          <span>Gallery Settings</span>
          <ChevronRight
            className={`h-4 w-4 text-muted-foreground transition-transform ${settingsOpen ? "rotate-90" : ""}`}
          />
        </button>

        {settingsOpen && (
          <div className="p-3 space-y-4">
            {/* Layout Mode */}
            <div className="space-y-2">
              <Label>Layout Mode</Label>
              <ToggleGroup
                type="single"
                value={layout}
                onValueChange={(value) =>
                  value && onChange({ enhancedGalleryLayout: value })
                }
                className="w-full justify-start flex-wrap"
              >
                <ToggleGroupItem value="strip" aria-label="Strip layout" className="gap-1.5">
                  <GalleryHorizontal className="h-4 w-4" />
                  Strip
                </ToggleGroupItem>
                <ToggleGroupItem value="masonry" aria-label="Masonry layout" className="gap-1.5">
                  <LayoutDashboard className="h-4 w-4" />
                  Masonry
                </ToggleGroupItem>
                <ToggleGroupItem value="grid" aria-label="Grid layout" className="gap-1.5">
                  <LayoutGrid className="h-4 w-4" />
                  Grid
                </ToggleGroupItem>
                <ToggleGroupItem value="justified" aria-label="Justified layout" className="gap-1.5">
                  <AlignJustify className="h-4 w-4" />
                  Justified
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            {/* Columns (grid/masonry only) */}
            {showColumns && (
              <div className="space-y-2">
                <Label>Columns</Label>
                <Select
                  value={String(columns)}
                  onValueChange={(value) =>
                    onChange({ enhancedGalleryColumns: Number(value) })
                  }
                >
                  <SelectTrigger className="bg-white text-gray-900 border-gray-300">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2">2</SelectItem>
                    <SelectItem value="3">3</SelectItem>
                    <SelectItem value="4">4</SelectItem>
                    <SelectItem value="5">5</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Gap */}
            <div className="space-y-2">
              <Label>Gap</Label>
              <ToggleGroup
                type="single"
                value={gap}
                onValueChange={(value) =>
                  value && onChange({ enhancedGalleryGap: value })
                }
                className="w-full justify-start flex-wrap"
              >
                <ToggleGroupItem value="tight" aria-label="Tight gap">Tight</ToggleGroupItem>
                <ToggleGroupItem value="normal" aria-label="Normal gap">Normal</ToggleGroupItem>
                <ToggleGroupItem value="wide" aria-label="Wide gap">Wide</ToggleGroupItem>
              </ToggleGroup>
            </div>

            {/* Image Fit */}
            <div className="space-y-2">
              <Label>Image Fit</Label>
              <ToggleGroup
                type="single"
                value={imageFit}
                onValueChange={(value) =>
                  value && onChange({ enhancedGalleryImageFit: value })
                }
                className="w-full justify-start flex-wrap"
              >
                <ToggleGroupItem value="cover" aria-label="Cover fit">Cover</ToggleGroupItem>
                <ToggleGroupItem value="contain" aria-label="Contain fit">Contain</ToggleGroupItem>
              </ToggleGroup>
            </div>

            {/* Hover Effect */}
            <div className="space-y-2">
              <Label>Hover Effect</Label>
              <Select
                value={hoverEffect}
                onValueChange={(value) =>
                  onChange({ enhancedGalleryHoverEffect: value })
                }
              >
                <SelectTrigger className="bg-white text-gray-900 border-gray-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="zoom">Zoom</SelectItem>
                  <SelectItem value="lift">Lift</SelectItem>
                  <SelectItem value="glow">Glow</SelectItem>
                  <SelectItem value="overlay">Overlay</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Overlay Text (only when hoverEffect is "overlay") */}
            {hoverEffect === "overlay" && (
              <div className="space-y-2">
                <Label>Overlay Text</Label>
                <Input
                  value={overlayText}
                  onChange={(e) => onChange({ enhancedGalleryOverlayText: e.target.value })}
                  placeholder="View Photo"
                  className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                />
              </div>
            )}

            {/* Roundness */}
            <div className="space-y-2">
              <Label>Roundness</Label>
              <Select
                value={roundness}
                onValueChange={(value) =>
                  onChange({ enhancedGalleryRoundness: value })
                }
              >
                <SelectTrigger className="bg-white text-gray-900 border-gray-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                  <SelectItem value="full">Extra Large</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Show Captions */}
            <div className="flex items-center justify-between">
              <Label>Show Captions</Label>
              <Switch
                checked={showCaptions}
                onCheckedChange={(value) =>
                  onChange({ enhancedGalleryShowCaptions: value })
                }
              />
            </div>

            {/* Border */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Border</Label>
                <Switch
                  checked={borderEnabled}
                  onCheckedChange={(value) =>
                    onChange({ enhancedGalleryBorderEnabled: value })
                  }
                />
              </div>
              {borderEnabled && (
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={borderColor}
                    onChange={(e) => onChange({ enhancedGalleryBorderColor: e.target.value })}
                    className="h-9 w-12 p-1 cursor-pointer border-gray-300"
                  />
                  <Input
                    value={borderColor}
                    onChange={(e) => onChange({ enhancedGalleryBorderColor: e.target.value })}
                    placeholder="#000000"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors font-mono"
                  />
                </div>
              )}
            </div>

            {/* Glow */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Glow</Label>
                <Switch
                  checked={glowEnabled}
                  onCheckedChange={(value) =>
                    onChange({ enhancedGalleryGlowEnabled: value })
                  }
                />
              </div>
              {glowEnabled && (
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={glowColor}
                    onChange={(e) => onChange({ enhancedGalleryGlowColor: e.target.value })}
                    className="h-9 w-12 p-1 cursor-pointer border-gray-300"
                  />
                  <Input
                    value={glowColor}
                    onChange={(e) => onChange({ enhancedGalleryGlowColor: e.target.value })}
                    placeholder="#6366f1"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors font-mono"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Images Section */}
      <div className="border border-border rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setImagesOpen((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 bg-muted/50 hover:bg-muted transition-colors text-sm font-medium"
        >
          <span>Images {normalizedImages.length > 0 ? `(${normalizedImages.length})` : ""}</span>
          <ChevronRight
            className={`h-4 w-4 text-muted-foreground transition-transform ${imagesOpen ? "rotate-90" : ""}`}
          />
        </button>

        {imagesOpen && (
          <div className="p-3 space-y-4">
            {/* Image List */}
            {normalizedImages.length > 0 && (
              <div className="space-y-4">
                {normalizedImages.map((image, index) => (
                  <div
                    key={image.url || index}
                    className="border border-border rounded-lg p-3 space-y-3 bg-card"
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={image.url}
                        alt={image.altText || `Gallery ${index + 1}`}
                        className="w-20 h-20 object-cover rounded-md flex-shrink-0"
                      />
                      <div className="flex flex-col gap-1 flex-shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleMove(index, "up")}
                          disabled={index === 0}
                          className="h-7 w-7"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleMove(index, "down")}
                          disabled={index === normalizedImages.length - 1}
                          className="h-7 w-7"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex-1 space-y-2">
                        <div>
                          <Label className="text-xs text-muted-foreground">Alt Text (SEO)</Label>
                          <Input
                            value={image.altText || ""}
                            onChange={(e) => handleUpdateImage(index, "altText", e.target.value)}
                            placeholder="Describe this image for search engines"
                            className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors h-8 text-sm"
                          />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground">Caption (optional)</Label>
                          <Input
                            value={image.caption || ""}
                            onChange={(e) => handleUpdateImage(index, "caption", e.target.value)}
                            placeholder="Caption shown below image"
                            className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors h-8 text-sm"
                          />
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemove(index)}
                        className="text-destructive hover:text-destructive/90 flex-shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Add Image */}
            <Tabs defaultValue="upload" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="upload">
                  <Upload className="h-4 w-4 mr-2" />
                  Upload
                </TabsTrigger>
                <TabsTrigger value="url">
                  <Link className="h-4 w-4 mr-2" />
                  URL
                </TabsTrigger>
              </TabsList>
              <TabsContent value="upload" className="space-y-2">
                <div className="flex items-center gap-2">
                  <Input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileUpload}
                    disabled={isUploading}
                    className="bg-white text-gray-900 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                  />
                  {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
                </div>
              </TabsContent>
              <TabsContent value="url" className="space-y-2">
                <div className="flex items-center gap-2">
                  <Input
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com/image.jpg"
                    className="bg-white text-gray-900 placeholder:text-gray-500 border-gray-300 hover:border-gray-400 focus:border-primary focus:ring-2 focus:ring-primary/20 transition-colors"
                  />
                  <Button onClick={handleUrlSubmit} size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </div>
  );
};