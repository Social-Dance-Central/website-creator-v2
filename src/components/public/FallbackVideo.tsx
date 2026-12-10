import { useEffect, useRef, useState } from "react";

interface FallbackVideoProps {
  /** MP4 (or other) source URL. */
  src: string;
  /**
   * Still image URL painted by the browser until the first video frame is ready —
   * covers the buffering gap on a slow connection so the hero never flashes empty.
   */
  poster?: string;
  className?: string;
  /**
   * Called once per URL when the video fails to load/decode (e.g. an unsupported
   * codec such as HEVC on Android) or never reaches a playable state. Lets the
   * parent degrade gracefully (gradient / image) instead of showing a black box.
   * See `useVideoFallback` (src/hooks/public/use-video-fallback.ts) for the
   * matching per-URL failure latch.
   */
  onFail?: () => void;
  /**
   * Called with the video's intrinsic width / height once its metadata loads —
   * lets a card size itself to the clip so it never collapses to a thin strip.
   */
  onAspectRatio?: (ratio: number) => void;
  /** What the video shows, for screen readers and assistants; a background video without one stays unnamed. */
  label?: string | undefined;
}

/**
 * Autoplaying, muted, inline background video that reports failure so callers can
 * fall back to a gradient or image. Two failure signals:
 *  - the native `error` event — the URL is set via the `src` ATTRIBUTE, not
 *    `<source>` children, because per the resource-selection algorithm a failing
 *    `<source>` fires `error` on the source element and never sets `video.error`,
 *    which would leave the element's error handler blind; and
 *  - a watchdog that trips if no metadata loads at all within the timeout
 *    (covers silent stalls where `error` never fires).
 * Failure is latched per URL: the component renders `null` for a failed URL but
 * retries automatically when `src` changes.
 */
export function FallbackVideo({ src, poster, className, onFail, onAspectRatio, label }: FallbackVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  // Parents pass inline closures for `onFail`; route calls through a ref so the
  // changing identity can't re-arm the watchdog effect on every parent render.
  const onFailRef = useRef(onFail);
  useEffect(() => {
    onFailRef.current = onFail;
  }, [onFail]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let done = false;
    const fail = () => {
      if (done) return;
      done = true;
      setFailedSrc(src);
      onFailRef.current?.();
    };
    const clear = () => {
      done = true;
    };

    // If the source is already known-bad (decode failed before mount), surface it.
    if (video.error) {
      fail();
      return;
    }

    // Watchdog: a working video — even on a slow connection — loads at least its
    // metadata (readyState >= HAVE_METADATA) well within this window. Still at
    // HAVE_NOTHING means nothing decoded, so treat it as a failure.
    const timer = setTimeout(() => {
      if (video.readyState === 0 /* HAVE_NOTHING */) fail();
    }, 8000);

    video.addEventListener("loadeddata", clear, { once: true });
    return () => {
      clearTimeout(timer);
      video.removeEventListener("loadeddata", clear);
    };
    // `src` is the only dependency: a changed URL re-arms the watchdog exactly
    // once; nothing else may restart the countdown.
  }, [src]);

  if (failedSrc === src) return null;

  return (
    <video
      ref={videoRef}
      src={src}
      {...(poster ? { poster } : {})}
      {...(label?.trim() ? { "aria-label": label.trim() } : {})}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      onLoadedMetadata={(e) => {
        const { videoWidth, videoHeight } = e.currentTarget;
        if (videoWidth > 0 && videoHeight > 0) onAspectRatio?.(videoWidth / videoHeight);
      }}
      onError={() => {
        setFailedSrc(src);
        onFailRef.current?.();
      }}
      className={className}
    />
  );
}
