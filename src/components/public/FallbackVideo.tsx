import { useEffect, useRef, useState } from "react";

interface FallbackVideoProps {
  /** MP4 (or other) source URL. */
  src: string;
  className?: string;
  /** Optional WebM source rendered after the primary source. */
  webmSrc?: string;
  /**
   * Called once when the video fails to load/decode (e.g. an unsupported codec
   * such as HEVC on Android) or never reaches a playable state. Lets the parent
   * degrade gracefully (gradient / image) instead of showing a black box.
   */
  onFail?: () => void;
}

/**
 * Autoplaying, muted, inline background video that reports failure so callers can
 * fall back to a gradient or image. Two failure signals:
 *  - the native `error` event (fires for unsupported codecs / 404s), and
 *  - a watchdog that trips if no metadata loads at all within the timeout
 *    (covers silent stalls where `error` never fires).
 * Returns `null` once failed, so it leaves no broken element behind.
 */
export function FallbackVideo({ src, className, webmSrc, onFail }: FallbackVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let done = false;
    const fail = () => {
      if (done) return;
      done = true;
      setFailed(true);
      onFail?.();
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
    // src is intentionally a dependency so a changed URL re-arms the watchdog.
  }, [src, onFail]);

  if (failed) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      onError={() => {
        setFailed(true);
        onFail?.();
      }}
      className={className}
    >
      <source src={src} type="video/mp4" />
      {webmSrc ? <source src={webmSrc} type="video/webm" /> : null}
    </video>
  );
}
