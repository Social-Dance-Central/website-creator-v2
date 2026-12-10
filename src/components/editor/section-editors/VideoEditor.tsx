import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation("editor");
  const videoType = typeof content.videoType === "string" ? content.videoType : "youtube";
  const videoUrl = typeof content.videoUrl === "string" ? content.videoUrl : "";
  const description = typeof content.videoDescription === "string" ? content.videoDescription : "";
  const caption = typeof content.caption === "string" ? content.caption : "";

  return (
    <div className="space-y-4">
      <FieldRow label={t("Video Source")}>
        <Select value={videoType} onValueChange={(v) => { onContentChange({ videoType: v }); }}>
          <SelectTrigger>
            <SelectValue placeholder={t("Select video source")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="youtube">YouTube</SelectItem>
            <SelectItem value="vimeo">Vimeo</SelectItem>
            <SelectItem value="upload">{t("Upload Video")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {videoType === "upload" ? (
        <VideoUpload
          value={videoUrl}
          onChange={(url) => { onContentChange({ videoUrl: url }); }}
          label={t("Video File")}
          pageId={pageId}
        />
      ) : (
        <FieldRow
          label={videoType === "youtube" ? t("YouTube URL") : t("Vimeo URL")}
          help={t("Paste the full {{type}} video URL", { type: videoType })}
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

      <FieldRow label={t("Video description")} htmlFor="video-description" help={t("What the video shows, for screen readers and AI assistants. It is not shown on the page.")}>
        <Textarea
          id="video-description"
          value={description}
          onChange={(e) => { onContentChange({ videoDescription: e.target.value }); }}
          maxLength={300}
          rows={2}
        />
      </FieldRow>

      <FieldRow label={t("Caption (optional)")}>
        <Textarea
          value={caption}
          onChange={(e) => { onContentChange({ caption: e.target.value }); }}
          placeholder={t("Text shown under the video...")}
          rows={2}
        />
      </FieldRow>
    </div>
  );
}
