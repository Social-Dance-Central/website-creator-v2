import { useCallback, useState } from "react";

/**
 * Failure latch for parents that render their own fallback around
 * `FallbackVideo`. `failed` is true only for the URL that actually failed, so
 * swapping in a different video automatically gets a fresh playback attempt
 * (no stale latch until reload). The returned `onFail` is identity-stable per
 * URL — safe to pass straight to `FallbackVideo`.
 */
export function useVideoFallback(src: string | null | undefined): {
  failed: boolean;
  onFail: () => void;
} {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const onFail = useCallback(() => {
    setFailedSrc(src ?? null);
  }, [src]);
  return { failed: !!src && failedSrc === src, onFail };
}
