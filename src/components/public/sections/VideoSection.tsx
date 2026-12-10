import { decodeEntities } from "@/lib/public/decode-entities";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

interface VideoSectionProps {
  videoType?: string;
  videoUrl?: string;
  caption?: string;
  /** What the video shows, for screen readers and assistants; never drawn. */
  description?: string;
}

function getYouTubeEmbedUrl(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
  );
  const id = match?.[1];
  // youtube-nocookie + referrerPolicy on the iframe avoids YouTube "Error 153"
  // (player configuration error) when the embed can't get a usable Referer.
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}

function getVimeoEmbedUrl(url: string): string | null {
  const match = url.match(/vimeo\.com\/(\d+)/);
  const id = match?.[1];
  return id ? `https://player.vimeo.com/video/${id}` : null;
}

export default function VideoSection({
  videoType = "youtube",
  videoUrl = "",
  caption,
  description,
}: VideoSectionProps) {
  const lang = usePublicLanguageCode();
  const name = description?.trim() || t("chromeVideo", lang);
  if (!videoUrl) {
    return <p className="text-muted-foreground">{t("chromeVideoMissing", lang)}</p>;
  }

  function renderVideo() {
    if (videoType === "upload") {
      return (
        <video controls aria-label={name} className="w-full rounded-lg" style={{ maxHeight: "70vh" }}>
          <source src={videoUrl} type="video/mp4" />
          {t("chromeVideoUnsupported", lang)}
        </video>
      );
    }

    let embedUrl: string | null = null;
    if (videoType === "youtube") {
      embedUrl = getYouTubeEmbedUrl(videoUrl);
    } else if (videoType === "vimeo") {
      embedUrl = getVimeoEmbedUrl(videoUrl);
    }

    if (!embedUrl) {
      return <p className="text-muted-foreground">{t("chromeVideoInvalid", lang)}</p>;
    }

    return (
      <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
        <iframe
          src={embedUrl}
          className="absolute inset-0 w-full h-full rounded-lg"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          title={name}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {renderVideo()}
      {caption && (
        <p className="text-sm text-muted-foreground text-center italic">{decodeEntities(caption)}</p>
      )}
    </div>
  );
}
