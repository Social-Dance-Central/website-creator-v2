import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, X, Link as LinkIcon } from "lucide-react";
import { uploadImage, enqueueImageVariants, UploadError } from "@/lib/media-upload";
import { logger } from "@/lib/logger";

interface ImageUploadProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

export function ImageUpload({ value, onChange, label = "Image", pageId }: ImageUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadError(null);
    try {
      const path = pageId ? `pages/${pageId}` : "uploads";
      const result = await uploadImage(file, path);
      onChange(result.url);
      // Fire-and-forget: precompute resized variants for the new upload.
      void enqueueImageVariants([result.url]);
    } catch (error) {
      // Keep the technical detail (HTTP status / network cause) in the console
      // for diagnosis; show the user only the friendly message.
      logger.error("Image upload failed", { error });
      setUploadError(
        error instanceof UploadError
          ? error.userMessage
          : "We couldn't upload your image. Please try again.",
      );
    } finally {
      setIsUploading(false);
      event.target.value = "";
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFileUpload(e);
  };

  const handleUrlSubmit = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onChange(trimmed);
    setUrlInput("");
  };

  const handleRemove = () => { onChange(""); };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>

      {value ? (
        <div className="relative">
          <div className="w-full h-32 bg-muted rounded-md overflow-hidden border">
            <img src={value} alt="Preview" className="w-full h-full object-cover" />
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="absolute top-2 right-2"
            onClick={handleRemove}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <Tabs defaultValue="upload" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="url">URL</TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
                onChange={onFileChange}
                disabled={isUploading}
                className="flex-1"
              />
              {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
            <p className="text-xs text-muted-foreground">JPEG, PNG, WebP, GIF, SVG</p>
            {uploadError && (
              <p role="alert" className="text-xs text-destructive">
                {uploadError}
              </p>
            )}
          </TabsContent>

          <TabsContent value="url" className="space-y-2">
            <div className="flex gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); }}
                placeholder="https://example.com/image.jpg"
                className="flex-1"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleUrlSubmit(); } }}
              />
              <Button type="button" onClick={handleUrlSubmit} variant="secondary" size="icon">
                <LinkIcon className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
