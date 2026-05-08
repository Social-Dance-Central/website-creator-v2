import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VideoUpload } from "../VideoUpload";

interface VideoEditorProps {
  videoType?: string;
  videoUrl?: string;
  caption?: string;
  onChange: (field: string, value: string) => void;
  /** Page ID for storage path organization */
  pageId?: string;
}

export const VideoEditor = ({ videoType = "youtube", videoUrl = "", caption = "", onChange, pageId }: VideoEditorProps) => {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Video Source</Label>
        <Select value={videoType} onValueChange={(value) => onChange("videoType", value)}>
          <SelectTrigger>
            <SelectValue placeholder="Select video source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="youtube">YouTube</SelectItem>
            <SelectItem value="vimeo">Vimeo</SelectItem>
            <SelectItem value="upload">Upload Video</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {videoType === "upload" ? (
        <VideoUpload
          label="Video File"
          value={videoUrl}
          onChange={(url) => onChange("videoUrl", url)}
          helperText="Upload MP4, WebM, or MOV (max 50MB)"
          pageId={pageId}
        />
      ) : (
        <div className="space-y-2">
          <Label>{videoType === "youtube" ? "YouTube URL" : "Vimeo URL"}</Label>
          <Input
            value={videoUrl}
            onChange={(e) => onChange("videoUrl", e.target.value)}
            placeholder={videoType === "youtube" ? "https://youtube.com/watch?v=..." : "https://vimeo.com/..."}
          />
          <p className="text-xs text-muted-foreground">
            Paste the full {videoType === "youtube" ? "YouTube" : "Vimeo"} video URL
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label>Caption (optional)</Label>
        <Textarea
          value={caption}
          onChange={(e) => onChange("caption", e.target.value)}
          placeholder="Add a caption or description for the video..."
          rows={2}
        />
      </div>
    </div>
  );
};
