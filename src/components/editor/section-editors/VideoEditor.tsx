import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";

interface VideoEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
}

export default function VideoEditor({ content, onContentChange, pageId }: VideoEditorProps) {
  const videoType = typeof content.videoType === "string" ? content.videoType : "youtube";
  const videoUrl = typeof content.videoUrl === "string" ? content.videoUrl : "";
  const caption = typeof content.caption === "string" ? content.caption : "";

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Video Source</Label>
        <Select value={videoType} onValueChange={(v) => { onContentChange({ videoType: v }); }}>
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
          value={videoUrl}
          onChange={(url) => { onContentChange({ videoUrl: url }); }}
          label="Video File"
          pageId={pageId}
        />
      ) : (
        <div className="space-y-2">
          <Label>{videoType === "youtube" ? "YouTube URL" : "Vimeo URL"}</Label>
          <Input
            value={videoUrl}
            onChange={(e) => { onContentChange({ videoUrl: e.target.value }); }}
            placeholder={
              videoType === "youtube"
                ? "https://youtube.com/watch?v=..."
                : "https://vimeo.com/..."
            }
          />
          <p className="text-xs text-muted-foreground">
            {`Paste the full ${videoType} video URL`}
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label>Caption (optional)</Label>
        <Textarea
          value={caption}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder="Add a caption or description for the video..."
          rows={2}
        />
      </div>
    </div>
  );
}
