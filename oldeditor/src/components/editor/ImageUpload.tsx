import { useState } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { uploadToR2, isR2Enabled } from "@/lib/r2Upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, X, Link as LinkIcon } from "lucide-react";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/errorUtils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ImageUploadProps {
  label: string;
  value?: string;
  defaultValue?: string;
  onChange: (url: string) => void;
  helperText?: string;
  previewHeight?: string;
  /** Page ID for storage path organization */
  pageId?: string;
}

export const ImageUpload = ({
  label,
  value,
  defaultValue,
  onChange,
  helperText,
  previewHeight = "h-32",
  pageId,
}: ImageUploadProps) => {
  const displayImage = value || defaultValue;
  const isDefault = !value && defaultValue;
  const [isUploading, setIsUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];
    if (!validTypes.includes(file.type)) {
      toast.error("Please upload a valid image file (JPEG, PNG, WebP, GIF, or HEIC)");
      return;
    }

    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must be less than 5MB");
      return;
    }

    setIsUploading(true);

    try {
      // Try R2 first if configured
      if (isR2Enabled() && pageId) {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token) {
          const { publicUrl } = await uploadToR2(file, pageId, 'image', token);
          onChange(publicUrl);
          toast.success("Image uploaded successfully!");
          return;
        }
      }

      // Fallback: Supabase Storage
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("You must be logged in to upload images");
        return;
      }

      // Create unique file name using page_id folder structure
      const fileExt = file.name.split(".").pop();
      const folder = pageId || user.id; // Use pageId if available, fallback to user.id
      const fileName = `${folder}/${Date.now()}.${fileExt}`;

      // Upload to Supabase Storage
      const { data, error } = await supabase.storage
        .from("event-images")
        .upload(fileName, file, {
          cacheControl: "3600",
          upsert: false,
        });

      if (error) throw error;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from("event-images")
        .getPublicUrl(data.path);

      onChange(publicUrl);
      toast.success("Image uploaded successfully!");
    } catch (error: unknown) {
      console.error("Upload error:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setIsUploading(false);
      // Reset input
      event.target.value = "";
    }
  };

  const handleUrlSubmit = () => {
    if (!urlInput.trim()) {
      toast.error("Please enter a valid URL");
      return;
    }
    onChange(urlInput);
    setUrlInput("");
    toast.success("Image URL added!");
  };

  const handleRemove = () => {
    onChange("");
    toast.success("Image removed");
  };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>

      {/* Preview */}
      {displayImage && (
        <div className="relative">
          <div className={`w-full ${previewHeight} bg-muted rounded-md overflow-hidden border`}>
            <img src={displayImage} alt="Preview" className="w-full h-full object-cover" />
          </div>
          {isDefault ? (
            <div className="absolute top-2 right-2 bg-muted/80 text-muted-foreground text-xs px-2 py-1 rounded">
              Default
            </div>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="absolute top-2 right-2"
              onClick={handleRemove}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}

      {/* Upload/URL Input - show when using default OR no image */}
      {(isDefault || !displayImage) && (
        <Tabs defaultValue="upload" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="url">URL</TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif"
                onChange={handleFileUpload}
                disabled={isUploading}
                className="flex-1"
              />
              {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
            <p className="text-xs text-muted-foreground">
              Max 5MB • JPEG, PNG, WebP, GIF, or HEIC
            </p>
          </TabsContent>

          <TabsContent value="url" className="space-y-2">
            <div className="flex gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/image.jpg"
                className="flex-1"
              />
              <Button type="button" onClick={handleUrlSubmit} variant="secondary">
                <LinkIcon className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}

      {helperText && (
        <p className="text-xs text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
};
