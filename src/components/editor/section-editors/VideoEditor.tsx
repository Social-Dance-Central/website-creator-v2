import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { VideoUpload } from "@/components/editor/shared/VideoUpload";
import { FieldRow } from "@/components/editor/shared/FieldRow";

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
      <FieldRow label="Video Source">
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
      </FieldRow>

      {videoType === "upload" ? (
        <VideoUpload
          value={videoUrl}
          onChange={(url) => { onContentChange({ videoUrl: url }); }}
          label="Video File"
          pageId={pageId}
        />
      ) : (
        <FieldRow
          label={videoType === "youtube" ? "YouTube URL" : "Vimeo URL"}
          help={`Paste the full ${videoType} video URL`}
        >
          <Input
            value={videoUrl}
            onChange={(e) => { onContentChange({ videoUrl: e.target.value }); }}
            placeholder={
              videoType === "youtube"
                ? "https://youtube.com/watch?v=..."
                : "https://vimeo.com/..."
            }
          />
        </FieldRow>
      )}

      <FieldRow label="Caption (optional)">
        <Textarea
          value={caption}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder="Add a caption or description for the video..."
          rows={2}
        />
      </FieldRow>
    </div>
  );
}
