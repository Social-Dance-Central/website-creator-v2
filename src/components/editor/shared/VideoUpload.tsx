import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, X, Link as LinkIcon } from "lucide-react";
import { uploadVideo, uploadErrorMessage } from "@/lib/media-upload";
import { logger } from "@/lib/logger";

interface VideoUploadProps {
  value?: string;
  onChange: (url: string) => void;
  label?: string;
  pageId?: string;
}

export function VideoUpload({ value, onChange, label = "Video", pageId }: VideoUploadProps) {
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
      const result = await uploadVideo(file, path);
      onChange(result.url);
    } catch (error) {
      // Technical detail stays in the console; the user sees the friendly text.
      logger.error("Video upload failed", { error });
      setUploadError(uploadErrorMessage(error, "We couldn't upload your video. Please try again."));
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
          <div className="w-full bg-muted rounded-md overflow-hidden border">
            <video
              src={value}
              controls
              className="w-full max-h-48 object-contain"
            />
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
                accept="video/mp4,video/webm"
                onChange={onFileChange}
                disabled={isUploading}
                className="flex-1"
              />
              {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
            <p className="text-xs text-muted-foreground">MP4, WebM — max 50 MB</p>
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
                placeholder="https://example.com/video.mp4"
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
