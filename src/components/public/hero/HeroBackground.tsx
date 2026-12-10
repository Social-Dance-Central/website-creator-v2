import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { useMinWidth } from "@/hooks/public/use-min-width";
import { BackgroundMedia } from "@/components/public/BackgroundMedia";

/** Matches Tailwind's `md` breakpoint — the width at and above which the hero
 *  plays the video; below it the poster still is the backdrop. */
const MD_BREAKPOINT_PX = 768;

/** Candidate widths for the full-bleed hero, snapped onto the variant ladder. */
const HERO_WIDTHS = [1200, 1600, 2048, 2560];

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below the `md` breakpoint. */
  effectiveHeroImageMobile?: string;
  effectiveColorHeroOverlay: string;
  effectiveColorPrimary: string;
  effectiveColorGradientEnd: string;
  getGradientStyle: (start: string, end: string) => string;
}

export function HeroBackground({
  page,
  effectiveHeroImage,
  effectiveHeroImageMobile,
  effectiveColorHeroOverlay,
  effectiveColorPrimary,
  effectiveColorGradientEnd,
  getGradientStyle,
}: HeroBackgroundProps) {
  const bgType = page.hero_background_type ?? "image";
  // When a hero video can't decode/autoplay (e.g. HEVC on Android, or a stalled
  // non-faststart file on iOS), fall back to the poster still if one is set, else
  // the gradient. The latch is per-URL, so replacing the video retries without a reload.
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);

  const overlayOpacity = page.hero_overlay_opacity ?? 50;
  const heroBlur = page.hero_blur ?? 0;
  const fixed = page.hero_background_fixed ?? false;
  // `fixed` pins the backdrop to the viewport so it stays put while the page scrolls
  // over it; it drops behind content (-z-10) so the hero's z-10 body and the opaque
  // sections below still paint on top. Default stays `absolute` (scrolls with the hero).
  const posClass = fixed ? "fixed -z-10" : "absolute";

  const posterUrl = page.hero_video_poster;
  // Real viewport gate (not CSS): starts false on the server + first client render, so
  // the prerendered HTML and hydration both show the poster, then flips true on desktop.
  const isDesktop = useMinWidth(MD_BREAKPOINT_PX);
  const videoUsable = bgType === "video" && !!page.hero_video && !videoFailed;
  // The video is MOUNTED (its <video src> downloaded) only when it should actually play:
  // at every width when there is no poster, but desktop-only when a poster exists — so a
  // phone genuinely never fetches the clip (spares mobile data/battery + dodges iOS
  // low-power autoplay blocks), which CSS `display:none` could not guarantee.
  const showVideo = videoUsable && (!posterUrl || isDesktop);
  // Poster still: the backdrop whenever the live video is NOT mounted — the mobile
  // backdrop, the first-paint/slow-connection fallback on desktop, and the failure fallback.
  const showPoster = bgType === "video" && !!posterUrl && !showVideo;
  // Gradient shows only when neither an image backdrop nor a video backdrop (live video
  // OR poster still) is available.
  const hasVideoBackdrop = showVideo || showPoster;
  const videoOverlayVisible = bgType === "video" && overlayOpacity > 0 && hasVideoBackdrop;

  return (
    <>
      {/* Image background — the shared cover-image layer. Its crop is anchored by
          the stored focal point (object-position), so the editor preview and the
          published site frame the same feature at any viewport width. The ~1.1×
          zoom is applied only when the image is blurred (it exists solely to hide
          the blurred edges). */}
      {bgType === "image" && effectiveHeroImage && (
        <BackgroundMedia
          image={effectiveHeroImage}
          imageMobile={effectiveHeroImageMobile}
          alt={page.hero_image_alt}
          focal={page.hero_image_focal}
          focalMobile={page.hero_image_mobile_focal}
          overlayOpacity={overlayOpacity}
          overlayColor={effectiveColorHeroOverlay}
          blur={heroBlur}
          zoom={heroBlur > 0}
          widths={HERO_WIDTHS}
          displayWidth={2560}
          sizes="100vw"
          eager
          placeholderColor="#1a0a2e"
          fixed={fixed}
        />
      )}

      {/* Gradient fallback (no image, and no usable video backdrop). */}
      {!(bgType === "image" && effectiveHeroImage) && !hasVideoBackdrop && (
        <div
          className={`${posClass} inset-0`}
          style={{
            background: getGradientStyle(
              toCSS(effectiveColorPrimary),
              toCSS(effectiveColorGradientEnd),
            ),
          }}
        />
      )}

      {/* Video poster still — the backdrop whenever the live video isn't mounted: the
          mobile backdrop, the desktop first-paint/slow-connection fallback, and the
          failure fallback. No own overlay (one is drawn below). */}
      {bgType === "video" && posterUrl && showPoster && (
        <BackgroundMedia
          image={posterUrl}
          alt={page.hero_video_description}
          focal={page.hero_video_poster_focal}
          blur={heroBlur}
          zoom={heroBlur > 0}
          widths={HERO_WIDTHS}
          displayWidth={2560}
          sizes="100vw"
          eager
          placeholderColor="#1a0a2e"
          fixed={fixed}
        />
      )}

      {/* Video background — mounted (and so downloaded) only when showVideo: all widths
          with no poster, desktop-only when a poster exists. */}
      {bgType === "video" && page.hero_video && showVideo && (
        <div
          className={`${posClass} inset-0 overflow-hidden`}
          style={{
            ...(heroBlur > 0 ? { transform: "scale(1.1)" } : {}),
            ...(heroBlur > 0 ? { filter: `blur(${String(heroBlur)}px)` } : {}),
          }}
        >
          <FallbackVideo
            src={page.hero_video}
            label={page.hero_video_description}
            poster={posterUrl}
            onFail={onVideoFail}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      {/* Dark overlay — one layer over whichever video/poster backdrop is showing. */}
      {videoOverlayVisible && (
        <div
          className={`${posClass} inset-0`}
          style={{
            backgroundColor: effectiveColorHeroOverlay,
            opacity: overlayOpacity / 100,
          }}
        />
      )}
    </>
  );
}
