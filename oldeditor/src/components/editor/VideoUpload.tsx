import { useState } from "react";
import { supabase } from "@/lib/supabase/externalClient";
import { uploadToR2, isR2Enabled } from "@/lib/r2Upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, X, Link as LinkIcon } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { getErrorMessage } from "@/lib/errorUtils";

interface VideoUploadProps {
  label: string;
  value?: string;
  onChange: (url: string) => void;
  helperText?: string;
  /** Page ID for storage path organization */
  pageId?: string;
}

export const VideoUpload = ({
  label,
  value,
  onChange,
  helperText,
  pageId,
}: VideoUploadProps) => {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [urlInput, setUrlInput] = useState("");

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    const validTypes = ["video/mp4", "video/webm", "video/quicktime"];
    if (!validTypes.includes(file.type)) {
      toast.error("Please upload a valid video file (MP4, WebM, or MOV)");
      return;
    }

    // Validate file size (8MB - ensures full embedding during export)
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Video size must be less than 8MB");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);

    try {
      // Try R2 first if configured
      if (isR2Enabled() && pageId) {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token) {
          // Simulate progress for R2 upload UX
          const progressInterval = setInterval(() => {
            setUploadProgress(prev => Math.min(prev + 10, 90));
          }, 200);
          const { publicUrl } = await uploadToR2(file, pageId, 'video', token);
          clearInterval(progressInterval);
          setUploadProgress(100);
          onChange(publicUrl);
          toast.success("Video uploaded successfully!");
          return;
        }
      }

      // Fallback: Supabase Storage
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("You must be logged in to upload videos");
        return;
      }

      // Create unique file name using page_id folder structure
      const fileExt = file.name.split(".").pop();
      const folder = pageId || user.id; // Use pageId if available, fallback to user.id
      const fileName = `${folder}/${Date.now()}.${fileExt}`;

      // Simulate progress for better UX (Supabase doesn't support real progress)
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => Math.min(prev + 10, 90));
      }, 200);

      // Upload to Supabase Storage
      const { data, error } = await supabase.storage
        .from("event-videos")
        .upload(fileName, file, {
          cacheControl: "3600",
          upsert: false,
        });

      clearInterval(progressInterval);

      if (error) throw error;

      setUploadProgress(100);

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from("event-videos")
        .getPublicUrl(data.path);

      onChange(publicUrl);
      toast.success("Video uploaded successfully!");
    } catch (error: unknown) {
      console.error("Upload error:", error);
      toast.error(getErrorMessage(error));
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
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
    toast.success("Video URL added!");
  };

  const handleRemove = () => {
    onChange("");
    toast.success("Video removed");
  };

  return (
    <div className="space-y-3">
      <Label>{label}</Label>

      {/* Video Preview */}
      {value && (
        <div className="relative">
          <div className="w-full h-40 bg-muted rounded-md overflow-hidden border">
            <video
              src={value}
              className="w-full h-full object-cover"
              controls
              muted
              playsInline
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
      )}

      {/* Upload/URL Input */}
      {!value && (
        <Tabs defaultValue="upload" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="url">URL</TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="space-y-2">
            <div className="flex items-center gap-2">
              <Input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleFileUpload}
                disabled={isUploading}
                className="flex-1"
              />
              {isUploading && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>
            {isUploading && (
              <Progress value={uploadProgress} className="h-2" />
            )}
            <p className="text-xs text-muted-foreground">
              Max 8MB • MP4, WebM, or MOV
            </p>
          </TabsContent>

          <TabsContent value="url" className="space-y-2">
            <div className="flex gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://example.com/video.mp4"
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
