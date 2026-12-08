import { useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { toCSS, withAlpha } from "@/lib/colors";
import { useScrollReveal } from "@/hooks/public/use-scroll-reveal";
import { isCardGridLayout } from "@/lib/section-layout-matrix";
import {
  bottomPadClass,
  topPadClass,
  fullWidthInsetClass,
  selfPaddedBottomPadClass,
  isSvgDivider,
  type SpacingToNext,
  type FullWidthInset,
} from "@/lib/public/section-spacing";
import type { SectionLayout } from "@/types";
import { SectionDivider } from "./SectionDivider";
import { FallbackVideo } from "./FallbackVideo";
import { BackgroundImageSizer, BackgroundMedia, WHOLE_IMAGE_CONTENT } from "./BackgroundMedia";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";

// Per-layout card width as full literal class strings — Tailwind only generates
// classes it can see verbatim, so these can't be computed at runtime.
// Responsive: mobile 1-up → sm 2-up → lg full N-up. The calc() subtracts a share
// of the flex gap (sm:gap-4 / md:gap-6) so cards don't overflow the row.
const CARD_GRID_WIDTH_CLASS: Record<string, string> = {
  "card-half": "w-full sm:w-[calc(50%-12px)]",
  "card-third": "w-full sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)]",
  "card-quarter": "w-full sm:w-[calc(50%-12px)] lg:w-[calc(25%-18px)]",
};

interface SectionWrapperProps {
  id: string;
  layout: SectionLayout;
  backgroundType: "default" | "solid" | "gradient" | "image" | "video";
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  backgroundImage?: string;
  /** Optional mobile line-background image — swaps in below the `md` breakpoint
   *  via a second stacked <img> (only applies to the `full-width` `<section>` path). */
  backgroundImageMobile?: string;
  /** Focal point for the section line-background image (object-position anchor). */
  backgroundImageFocal?: unknown;
  /** Focal point for the mobile line-background image. */
  backgroundImageMobileFocal?: unknown;
  /** Show the whole line-background image: the band is at least the image's height
   *  (at its width) instead of cover-cropping it to the content (full-width/card path). */
  backgroundImageWhole?: boolean;
  backgroundVideo?: string;
  overlayOpacity?: number;
  /** Card box background (independent of the section/line background above).
   *  "default" (or unset) = theme card color; "transparent" = see-through. */
  cardBackgroundType?: "default" | "transparent" | "solid" | "gradient" | "image" | "video";
  cardBackgroundColor?: string;
  cardGradientStart?: string;
  cardGradientEnd?: string;
  cardBackgroundImage?: string;
  /** Focal point for the card box background image (object-position anchor). */
  cardBackgroundImageFocal?: unknown;
  cardBackgroundVideo?: string;
  cardOverlayOpacity?: number;
  /** When true, the card is "transparent": no border AND no shadow/glow effect
   *  (keeps the fill + padding). */
  cardHideBorder?: boolean;
  primaryColor?: string;
  glowColor?: string;
  cardColor?: string;
  textColor?: string;
  borderRadius?: string;
  boxShadow?: string;
  borderColor?: string;
  dividerType?: "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow";
  dividerColor?: string;
  dividerIntensity?: "subtle" | "normal" | "strong";
  /** Unified card effect style (e.g. "glow-medium", "shadow-strong", "none") */
  cardEffectStyle?: string;
  /** Card chrome style: default (bordered) or borderless */
  cardStyle?: "default" | "borderless";
  /** True when this card hosts a live third-party embed (cross-origin iframe /
   *  injected script). Suppresses the GPU-compositing card chrome
   *  (`backdrop-blur`, transform "lift") that flickers over a constantly-
   *  repainting iframe on some GPUs, while keeping border/fill/glow/radius. */
  hostsEmbed?: boolean;
  /** Max-width class for the `card` layout's inner container (default "max-w-4xl").
   *  Widened for content that needs more room, e.g. 4-up pricing on wide screens. */
  cardMaxWidthClass?: string;
  /** Grid-item span class for card-grid layouts (e.g. "sm:col-span-2"). When set,
   *  the parent CSS Grid owns track sizing so this replaces the fixed width class. */
  gridSpanClass?: string;
  /** Editor-only overlay anchored to the card's outer box (e.g. a resize handle);
   *  card-grid layouts only. */
  gridOverlay?: ReactNode;
  /** Preview mode — shows edit button on hover */
  isPreview?: boolean;
  /** Callback when edit button is clicked in preview mode */
  onEditSection?: (sectionId: string) => void;
  onClick?: () => void;
  /** Entrance animation class for the card (e.g. "animate-zoom-in"); "" = no entrance. */
  entranceClass?: string;
  /** Animation speed modifier class (e.g. "animation-slow" / "animation-fast"). */
  speedClass?: string;
  /** Vertical spacing AFTER this section — drives its bottom padding. */
  spacingToNext?: SpacingToNext;
  fullWidthInset?: FullWidthInset;
  /** True when the PREVIOUS section chose "minimal" spacing → collapse this
   *  section's top padding so the two sit flush. */
  collapseTop?: boolean;
  /** First boxed block under the navbar (no hero above): a compact top inset
   *  instead of `pt-0`, so the card doesn't touch the navbar. */
  compactTop?: boolean;
  /** First block with the main hero hidden → render full-bleed & flush under the
   *  navbar: edge-to-edge (no container inset / max-width), no card padding,
   *  border, or radius, so this section acts as the hero replacement. Implies
   *  `collapseTop` (top padding is already zeroed). */
  flushToNav?: boolean;
  /** The content owns its vertical padding (a full-width in-page hero): the
   *  wrapper adds no top/bottom padding (bar an explicit "large" trailing gap) and
   *  no side inset — the hero carries its own symmetric padding and container. */
  selfPadded?: boolean;
  children: ReactNode;
}

export function getBackgroundStyle(
  backgroundType: SectionWrapperProps["backgroundType"],
  backgroundColor?: string,
  gradientStart?: string,
  gradientEnd?: string,
): React.CSSProperties {
  switch (backgroundType) {
    case "solid":
      return { backgroundColor: toCSS(backgroundColor) || "transparent" };
    case "gradient": {
      // Fall back to the theme gradient colors when a stop is unset. Test the raw
      // value, NOT toCSS(...) — toCSS returns the truthy string "transparent" for
      // empty input, so `toCSS(x) || fallback` never fires and the gradient renders
      // black. The fallbacks mirror SectionBackgroundEditor's preselected defaults
      // (primary → gradientEnd) so the editor preview and the render agree.
      const start = gradientStart ? toCSS(gradientStart) : "var(--primary)";
      const end = gradientEnd ? toCSS(gradientEnd) : "var(--gradient-end)";
      return { background: `linear-gradient(135deg, ${start}, ${end})` };
    }
    case "image":
      // The image background is now painted by a shared <BackgroundMedia> cover
      // layer (an <img object-cover> anchored by the stored focal point), not an
      // inline CSS background-image — so this returns no inline style.
      return {};
    case "video":
    case "default":
    default:
      return {};
  }
}

/**
 * Resolve the card box's background CSS from its own card-background config,
 * independent of the section/line background. Mirrors the old inline logic:
 *   - borderless / transparent / video → transparent (video is drawn behind content)
 *   - solid / gradient / image → the corresponding background style
 *   - default / unset → the theme card fill (`withAlpha(cardColor, 94)`,
 *     i.e. ≈ 94% opaque via `color-mix`; else a color-mix of `--card`),
 *     preserving the historical look exactly.
 */
export function getCardFillStyle(opts: {
  cardStyle?: "default" | "borderless";
  cardBackgroundType?: SectionWrapperProps["cardBackgroundType"];
  cardBackgroundColor?: string;
  cardGradientStart?: string;
  cardGradientEnd?: string;
  cardBackgroundImage?: string;
  cardOverlayOpacity?: number;
  cardColor?: string;
}): React.CSSProperties {
  if (opts.cardStyle === "borderless") return { backgroundColor: "transparent" };
  switch (opts.cardBackgroundType) {
    case "transparent":
    case "video":
      return { backgroundColor: "transparent" };
    case "solid":
    case "gradient":
    case "image":
      return getBackgroundStyle(
        opts.cardBackgroundType,
        opts.cardBackgroundColor,
        opts.cardGradientStart,
        opts.cardGradientEnd,
      );
    case "default":
    default:
      return {
        backgroundColor: opts.cardColor
          ? withAlpha(opts.cardColor, 94)
          : "color-mix(in srgb, var(--card) 95%, transparent)",
      };
  }
}

/** "Neon panel" card effect (app-mode neon look): deep soft shadow + a faint diagonal
 *  tint of the theme glow colour layered over the normal card fill. */
export const NEON_PANEL_SHADOW = "0 6px 20px rgba(2,4,12,0.5)";
export const NEON_PANEL_TINT =
  "linear-gradient(135deg, transparent 0%, color-mix(in srgb, var(--glow-color) 14%, transparent) 100%)";

function resolveEffectShadow(cardEffectStyle: string, boxShadow?: string): string | undefined {
  if (cardEffectStyle.startsWith("glow-")) return undefined; // handled by CSS class
  switch (cardEffectStyle) {
    case "none":
      return "none";
    case "shadow-subtle":
      return "0 2px 8px rgba(0,0,0,0.08)";
    case "shadow-medium":
      return "0 4px 16px rgba(0,0,0,0.12)";
    case "shadow-strong":
      return "0 8px 32px rgba(0,0,0,0.2)";
    case "neon-panel":
      return NEON_PANEL_SHADOW;
    default:
      return boxShadow ?? "0 4px 16px rgba(0,0,0,0.12)";
  }
}

export function SectionWrapper({
  id,
  layout,
  backgroundType,
  backgroundColor,
  gradientStart,
  gradientEnd,
  backgroundImage,
  backgroundImageMobile,
  backgroundImageFocal,
  backgroundImageMobileFocal,
  backgroundImageWhole = false,
  backgroundVideo,
  overlayOpacity = 50,
  cardBackgroundType,
  cardBackgroundColor,
  cardGradientStart,
  cardGradientEnd,
  cardBackgroundImage,
  cardBackgroundImageFocal,
  cardBackgroundVideo,
  cardOverlayOpacity = 50,
  cardHideBorder = false,
  primaryColor,
  glowColor,
  cardColor,
  textColor,
  borderRadius,
  boxShadow,
  borderColor,
  dividerType,
  dividerColor,
  dividerIntensity,
  cardEffectStyle,
  cardStyle = "default",
  cardMaxWidthClass = "max-w-4xl",
  hostsEmbed = false,
  gridSpanClass,
  gridOverlay,
  isPreview = false,
  onEditSection,
  onClick,
  entranceClass = "animate-fade-in-up",
  speedClass = "",
  spacingToNext,
  fullWidthInset,
  collapseTop = false,
  compactTop = false,
  flushToNav = false,
  selfPadded = false,
  children,
}: SectionWrapperProps) {
  const { ref: scrollRef, className: scrollClass } = useScrollReveal({ disabled: isPreview });
  const { failed: bgVideoFailed, onFail: onBgVideoFail } = useVideoFallback(backgroundVideo);
  const { failed: cardVideoFailed, onFail: onCardVideoFail } = useVideoFallback(cardBackgroundVideo);
  // Intrinsic width/height of the card-background video (16:9 until its metadata
  // loads). A card's height otherwise comes only from its content, so a video card
  // with little or no text collapsed to a thin strip once the row stacked on phones
  // (on desktop it is stretched to its row-mates' height and looked fine).
  const [cardVideoRatio, setCardVideoRatio] = useState(16 / 9);

  // Entrance animation for the card itself — honors the page's chosen section
  // entrance type + speed (empty when the page disables section animations).
  const entranceAnim = `${entranceClass} ${speedClass}`.trim();

  const isBorderless = cardStyle === "borderless";
  // Embed-hosting cards keep their frame (border/fill/glow/radius) but drop the
  // GPU-compositing chrome (backdrop-blur + transform "lift") that flickers when
  // layered over a live, constantly-repainting cross-origin iframe on some GPUs.
  const embedSafe = hostsEmbed && !isBorderless;
  const effectStyle = cardEffectStyle ?? "shadow-medium";
  const isGlow = effectStyle.startsWith("glow-");
  const glowIntensity = isGlow ? effectStyle.replace("glow-", "") : "";
  const effectClass = isGlow ? `card-glow-${glowIntensity}` : "";
  const effectShadow = resolveEffectShadow(effectStyle, boxShadow);

  const bgStyle = getBackgroundStyle(
    backgroundType,
    backgroundColor,
    gradientStart,
    gradientEnd,
  );

  // Card box background — independent of the section/line background.
  const cardFillStyle = getCardFillStyle({
    cardStyle,
    cardBackgroundType,
    cardBackgroundColor,
    cardGradientStart,
    cardGradientEnd,
    cardBackgroundImage,
    cardOverlayOpacity,
    cardColor,
  });
  // Neon panel: tint the theme card fill (only the default fill — a custom card
  // background keeps exactly what the owner chose).
  if (effectStyle === "neon-panel" && !isBorderless && (cardBackgroundType ?? "default") === "default") {
    cardFillStyle.backgroundImage = NEON_PANEL_TINT;
  }
  const cardHasImageBg =
    (cardBackgroundType === "image" && !!cardBackgroundImage) || cardBackgroundType === "video";

  // "Transparent" card (via the cardHideBorder toggle) OR a transparent card fill:
  // remove the border, the shadow/glow design effect AND the `backdrop-blur-sm`
  // frost (keeps fill + padding). The blur used to be invisible — the opaque page
  // background sat right behind the card — but now a fixed hero shows through
  // transparent sections, so a see-through card would otherwise frost the hero.
  const isCardTransparentFill = cardBackgroundType === "transparent";
  const showCardBorder = !isBorderless && !cardHideBorder;
  const suppressCardEffect = isBorderless || cardHideBorder || isCardTransparentFill;

  const videoEl =
    backgroundType === "video" && backgroundVideo && !bgVideoFailed ? (
      <>
        <FallbackVideo
          src={backgroundVideo}
          onFail={onBgVideoFail}
          className="absolute inset-0 w-full h-full object-cover z-0"
        />
        <div
          className="absolute inset-0 bg-black z-[1]"
          style={{ opacity: overlayOpacity / 100 }}
        />
      </>
    ) : null;

  // Section line-background image — the shared cover-image layer (anchored by the
  // stored focal point), drawn behind the section's content.
  const hasSectionImageLayer = backgroundType === "image" && !!backgroundImage;
  const sectionBgMediaEl = hasSectionImageLayer ? (
    <BackgroundMedia
      image={backgroundImage}
      imageMobile={backgroundImageMobile}
      focal={backgroundImageFocal}
      focalMobile={backgroundImageMobileFocal}
      overlayOpacity={overlayOpacity}
    />
  ) : null;
  // "Show the whole image": the <section> becomes a one-column grid whose first cell
  // stacks an invisible in-flow copy of the image under the content, so the band is
  // at least as tall as the image (see BackgroundImageSizer); the in-band divider
  // takes row 2.
  const wholeImage = hasSectionImageLayer && backgroundImageWhole;
  const wholeImageSizer = wholeImage ? (
    <BackgroundImageSizer image={backgroundImage} imageMobile={backgroundImageMobile} />
  ) : null;

  // Card-background video (drawn behind the card's content, inside the card box).
  const cardVideoEl =
    cardBackgroundType === "video" && cardBackgroundVideo && !cardVideoFailed ? (
      <>
        <FallbackVideo
          src={cardBackgroundVideo}
          onFail={onCardVideoFail}
          onAspectRatio={setCardVideoRatio}
          className="absolute inset-0 w-full h-full object-cover z-0"
        />
        <div
          className="absolute inset-0 bg-black z-[1]"
          style={{ opacity: cardOverlayOpacity / 100 }}
        />
      </>
    ) : null;

  // Grid video cards stack an invisible sizer at the clip's aspect ratio in the same
  // grid cell as the content, so the card is at least as tall as the video but still
  // grows with longer content (aspect-ratio on the overflow-hidden box would clip it).
  // Only card-grid rows: a single wide card keeps its content-driven height.
  const hasCardVideo = isCardGridLayout(layout) && !isBorderless && !!cardVideoEl;
  const cardContent = hasCardVideo ? (
    <>
      <div
        aria-hidden="true"
        data-card-video-sizer
        className="[grid-area:1/1] self-start w-full"
        style={{ aspectRatio: String(cardVideoRatio) }}
      />
      <div className="relative z-[2] [grid-area:1/1] min-w-0">{children}</div>
    </>
  ) : (
    <div className="relative z-[2]">{children}</div>
  );

  // Card-background image — the shared cover-image layer, drawn behind the card's
  // content inside the card box (no mobile variant on cards).
  const cardBgMediaEl =
    cardBackgroundType === "image" && cardBackgroundImage ? (
      <BackgroundMedia
        image={cardBackgroundImage}
        focal={cardBackgroundImageFocal}
        overlayOpacity={cardOverlayOpacity}
      />
    ) : null;

  const editButton =
    isPreview && onEditSection ? (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onEditSection(id);
        }}
        className="absolute top-2 right-2 z-20 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity bg-primary text-primary-foreground px-2 py-1 rounded-md text-xs font-medium shadow-lg hover:bg-primary/90 flex items-center gap-1"
        aria-label="Edit section"
      >
        <Pencil className="h-3 w-3" />
        Edit
      </button>
    ) : null;
  // Full-width sections: the button rides in a zero-height STICKY rail pinned just
  // below the site's sticky navbar (`--nav-offset`, published by NavigationHeader
  // inside the preview document). A tall sticky header used to cover the
  // top-right corner of any section scrolled under it — the only place the Edit
  // control lived — and swallow the clicks. Sticky needs a scrolling ancestor, so
  // the rail is only used where no `overflow-hidden` box sits between it and the
  // preview scrollport; card boxes keep the plain absolute button.
  const stickyEditButton = editButton ? (
    <div
      data-section-edit-rail
      className="pointer-events-none sticky top-[var(--nav-offset,4rem)] z-20 h-0 w-full"
    >
      <div className="pointer-events-auto absolute inset-x-0 top-0 h-0">{editButton}</div>
    </div>
  ) : null;

  const hasImageBg =
    (backgroundType === "image" && !!backgroundImage) || backgroundType === "video";

  const hasDivider = !!dividerType && dividerType !== "none";
  const dividerEl = hasDivider ? (
    <SectionDivider
      type={dividerType}
      color={dividerColor}
      intensity={dividerIntensity}
      layout={layout}
    />
  ) : null;
  // SVG dividers sit INSIDE the band, flush with its bottom edge (see isSvgDivider),
  // so the bottom padding lives on the inner container (above the divider) rather
  // than on the <section>. Without a divider the two are visually identical.
  const svgDividerInBand = hasDivider && isSvgDivider(dividerType);
  const topPad = selfPadded ? "pt-0" : topPadClass(collapseTop, "standard", compactTop);
  const bottomPad = selfPadded
    ? selfPaddedBottomPadClass(spacingToNext)
    : bottomPadClass(spacingToNext, "standard", layout === "card" && !flushToNav);
  const groupClass = isPreview && onEditSection ? "group" : "";

  if (isCardGridLayout(layout)) {
    // In a CSS-grid row the parent owns column sizing, so a `col-span` class
    // positions the card; otherwise fall back to the legacy fixed-width class.
    const widthClass =
      gridSpanClass ?? CARD_GRID_WIDTH_CLASS[layout] ?? "w-full sm:w-[calc(50%-12px)]";
    return (
      <div
        ref={scrollRef}
        id={`section-${id}`}
        className={`relative ${widthClass} scroll-mt-[var(--nav-offset,4rem)] ${scrollClass} ${groupClass} ${onClick ? "cursor-pointer" : ""}`}
        onClick={onClick}
      >
        <div
          className={`h-full ${
            isBorderless
              ? "p-4 md:p-6"
              : `${embedSafe || suppressCardEffect ? "" : "backdrop-blur-sm "}${showCardBorder ? "border" : ""} p-4 md:p-6${embedSafe ? "" : " hover-lift-effect"}`
          } ${entranceAnim} ${suppressCardEffect ? "" : effectClass} relative overflow-hidden${hasCardVideo ? " grid" : ""}`}
          style={
            {
              color: cardHasImageBg ? "white" : toCSS(textColor),
              "--glow-color": glowColor ?? primaryColor,
              animationDelay: "0s",
              borderRadius: isBorderless ? "0" : (borderRadius ?? "16px"),
              ...(showCardBorder ? { borderColor: borderColor ?? "rgba(255,255,255,0.1)" } : {}),
              ...(suppressCardEffect || !effectShadow ? {} : { boxShadow: effectShadow }),
              // Card box fill only — the section/line background is drawn behind
              // the whole row by CardGridRow, never on the card itself.
              ...cardFillStyle,
            } as React.CSSProperties
          }
        >
          {editButton}
          {!isBorderless && cardVideoEl}
          {!isBorderless && cardBgMediaEl}
          {cardContent}
        </div>
        {gridOverlay}
      </div>
    );
  }

  return (
    <>
      <section
        ref={scrollRef}
        id={`section-${id}`}
        className={`${topPad} scroll-mt-[var(--nav-offset,4rem)] ${scrollClass} ${
          backgroundType === "video" || hasSectionImageLayer ? "relative overflow-hidden" : ""
        }${wholeImage ? " grid" : ""} ${onClick ? "cursor-pointer" : ""}`}
        onClick={onClick}
        style={backgroundType !== "video" ? bgStyle : {}}
      >
        {videoEl}
        {sectionBgMediaEl}
        {wholeImageSizer}
        <div
          className={`${flushToNav || selfPadded ? "w-full" : layout === "card" ? "container mx-auto px-4" : `w-full ${fullWidthInsetClass(fullWidthInset)}`} ${bottomPad} ${
            backgroundType === "video" || hasSectionImageLayer ? "relative z-[2]" : ""
          }${wholeImage ? ` ${WHOLE_IMAGE_CONTENT}` : ""}`}
        >
          {layout === "card" ? (
            <div
              className={`${
                flushToNav
                  ? "w-full"
                  : `${cardMaxWidthClass} mx-auto ${
                      isBorderless
                        ? "p-4 sm:p-6 md:p-8"
                        : `${embedSafe || suppressCardEffect ? "" : "backdrop-blur-sm "}${showCardBorder ? "border" : ""} p-4 sm:p-6 md:p-8${embedSafe ? "" : " hover-lift-effect"}`
                    }`
              } ${entranceAnim} scroll-mt-24 ${suppressCardEffect || flushToNav ? "" : effectClass} relative overflow-hidden ${groupClass}`}
              style={
                {
                  color: cardHasImageBg ? "white" : toCSS(textColor),
                  "--glow-color": glowColor ?? primaryColor,
                  animationDelay: "0s",
                  borderRadius: flushToNav || isBorderless ? "0" : (borderRadius ?? "16px"),
                  ...(showCardBorder && !flushToNav ? { borderColor: borderColor ?? "rgba(255,255,255,0.1)" } : {}),
                  ...(suppressCardEffect || !effectShadow || flushToNav ? {} : { boxShadow: effectShadow }),
                  // Card box fill only; the section background sits on the <section>.
                  ...cardFillStyle,
                } as React.CSSProperties
              }
            >
              {editButton}
              {!isBorderless && cardVideoEl}
              {!isBorderless && cardBgMediaEl}
              <div className="relative z-[2]">{children}</div>
            </div>
          ) : (
            <div
              className={`w-full relative ${groupClass}`}
              style={{
                color: hasImageBg ? "white" : toCSS(textColor),
              }}
            >
              {stickyEditButton}
              {children}
            </div>
          )}
        </div>
        {svgDividerInBand && <div className="relative z-[2]">{dividerEl}</div>}
      </section>
      {!svgDividerInBand && dividerEl}
    </>
  );
}
