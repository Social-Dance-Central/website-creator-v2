interface VideoSectionProps {
  videoType?: string;
  videoUrl?: string;
  caption?: string;
}

const getYouTubeEmbedUrl = (url: string): string | null => {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
  ];
  
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) {
      return `https://www.youtube.com/embed/${match[1]}`;
    }
  }
  return null;
};

const getVimeoEmbedUrl = (url: string): string | null => {
  const match = url.match(/vimeo\.com\/(\d+)/);
  if (match) {
    return `https://player.vimeo.com/video/${match[1]}`;
  }
  return null;
};

export const VideoSection = ({ videoType = "youtube", videoUrl = "", caption }: VideoSectionProps) => {
  if (!videoUrl) {
    return <p className="text-muted-foreground">No video added yet</p>;
  }

  const renderVideo = () => {
    if (videoType === "upload") {
      return (
        <video
          controls
          className="w-full rounded-lg"
          style={{ maxHeight: "70vh" }}
        >
          <source src={videoUrl} type="video/mp4" />
          Your browser does not support the video tag.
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
      return <p className="text-muted-foreground">Invalid video URL</p>;
    }

    return (
      <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
        <iframe
          src={embedUrl}
          className="absolute inset-0 w-full h-full rounded-lg"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          title="Video"
        />
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {renderVideo()}
      {caption && (
        <p className="text-sm text-muted-foreground text-center italic">{caption}</p>
      )}
    </div>
  );
};
