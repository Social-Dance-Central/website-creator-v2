import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Trash2, Upload, Link, Loader2, ChevronUp, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase/externalClient";
import { uploadToR2, isR2Enabled } from "@/lib/r2Upload";
import { toast } from "sonner";
import { GalleryImage } from "@/types/page";

interface GalleryEditorProps {
  images?: string[] | GalleryImage[];
  onChange: (images: GalleryImage[]) => void;
  /** Page ID for storage path organization */
  pageId?: string;
}

// Normalize to GalleryImage[] for editing
const normalizeImages = (images: string[] | GalleryImage[]): GalleryImage[] => {
  return images.map((img) => {
    if (typeof img === "string") {
      return { url: img, altText: "", caption: "" };
    }
    return img;
  });
};

export const GalleryEditor = ({ images = [], onChange, pageId }: GalleryEditorProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  
  const normalizedImages = normalizeImages(images);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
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
          try {
            const result = await uploadToR2(file, pageId!, 'gallery', token);
            publicUrl = result.publicUrl;
          } catch (err) {
            console.error("R2 upload error:", err);
            toast.error(`Failed to upload ${file.name}`);
            continue;
          }
        } else {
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

        newImages.push({ url: publicUrl, altText: "", caption: "" });
      }

      if (newImages.length > 0) {
        onChange([...normalizedImages, ...newImages]);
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
    onChange([...normalizedImages, newImage]);
    setUrlInput("");
    toast.success("Image added");
  };

  const handleRemove = (index: number) => {
    const updated = normalizedImages.filter((_, i) => i !== index);
    onChange(updated);
  };

  const handleUpdateImage = (index: number, field: keyof GalleryImage, value: string) => {
    const updated = normalizedImages.map((img, i) => 
      i === index ? { ...img, [field]: value } : img
    );
    onChange(updated);
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= normalizedImages.length) return;
    const updated = [...normalizedImages];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    onChange(updated);
  };

  return (
    <div className="space-y-4">
      <Label>Gallery Images</Label>
      
      {/* Image List with Metadata */}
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
                    onClick={() => handleMove(index, 'up')}
                    disabled={index === 0}
                    className="h-7 w-7"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleMove(index, 'down')}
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
                      placeholder="Caption shown in lightbox"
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
  );
};
