import type { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { toCSS } from "@/lib/colors";
import { useScrollReveal } from "@/hooks/public/use-scroll-reveal";
import { isCardGridLayout } from "@/lib/section-layout-matrix";
import type { SectionLayout } from "@/types";
import { SectionDivider } from "./SectionDivider";
import { FallbackVideo } from "./FallbackVideo";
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
  backgroundVideo?: string;
  overlayOpacity?: number;
  /** Card box background (independent of the section/line background above).
   *  "default" (or unset) = theme card color; "transparent" = see-through. */
  cardBackgroundType?: "default" | "transparent" | "solid" | "gradient" | "image" | "video";
  cardBackgroundColor?: string;
  cardGradientStart?: string;
  cardGradientEnd?: string;
  cardBackgroundImage?: string;
  cardBackgroundVideo?: string;
  cardOverlayOpacity?: number;
  /** Card border style — "default" theme border, "transparent" (none),
   *  "solid"/"gradient" using the card border colors below. */
  cardBorderType?: "default" | "transparent" | "solid" | "gradient";
  cardBorderColor?: string;
  cardBorderGradientStart?: string;
  cardBorderGradientEnd?: string;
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
  children: ReactNode;
}

export function getBackgroundStyle(
  backgroundType: SectionWrapperProps["backgroundType"],
  backgroundColor?: string,
  gradientStart?: string,
  gradientEnd?: string,
  backgroundImage?: string,
  overlayOpacity?: number,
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
    case "image": {
      const imgOpacity = String((overlayOpacity ?? 50) / 100);
      return backgroundImage
        ? {
            backgroundImage: `linear-gradient(rgba(0, 0, 0, ${imgOpacity}), rgba(0, 0, 0, ${imgOpacity})), url(${backgroundImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }
        : {};
    }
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
 *   - default / unset → the theme card fill (`${cardColor}f0` ≈ 94%, else a
 *     color-mix of `--card`), preserving the historical look exactly.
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
        opts.cardBackgroundImage,
        opts.cardOverlayOpacity,
      );
    case "default":
    default:
      return {
        backgroundColor: opts.cardColor
          ? `${toCSS(opts.cardColor)}f0`
          : "color-mix(in srgb, var(--card) 95%, transparent)",
      };
  }
}

/**
 * The card fill expressed as `background` layer(s) already clipped to `padding-box`,
 * for composing with a gradient border (which lives on `border-box`). Mirrors
 * getCardFillStyle but as a background-shorthand string so both the fill and the
 * gradient-border ring can coexist in one `background` value with rounded corners.
 */
function getCardFillLayer(opts: {
  cardStyle?: "default" | "borderless";
  cardBackgroundType?: SectionWrapperProps["cardBackgroundType"];
  cardBackgroundColor?: string;
  cardGradientStart?: string;
  cardGradientEnd?: string;
  cardBackgroundImage?: string;
  cardOverlayOpacity?: number;
  cardColor?: string;
}): string {
  const flat = (c: string) => `linear-gradient(${c}, ${c}) padding-box`;
  if (opts.cardStyle === "borderless") return flat("transparent");
  switch (opts.cardBackgroundType) {
    case "transparent":
    case "video":
      return flat("transparent");
    case "solid":
      return flat(toCSS(opts.cardBackgroundColor) || "transparent");
    case "gradient": {
      const start = opts.cardGradientStart ? toCSS(opts.cardGradientStart) : "var(--primary)";
      const end = opts.cardGradientEnd ? toCSS(opts.cardGradientEnd) : "var(--gradient-end)";
      return `linear-gradient(135deg, ${start}, ${end}) padding-box`;
    }
    case "image": {
      const o = String((opts.cardOverlayOpacity ?? 50) / 100);
      return opts.cardBackgroundImage
        ? `linear-gradient(rgba(0,0,0,${o}), rgba(0,0,0,${o})) padding-box, url(${opts.cardBackgroundImage}) center/cover padding-box`
        : flat("transparent");
    }
    case "default":
    default:
      return flat(
        opts.cardColor
          ? `${toCSS(opts.cardColor)}f0`
          : "color-mix(in srgb, var(--card) 95%, transparent)",
      );
  }
}

/**
 * Resolve the card box's border + fill together. Returns whether the 1px border
 * box class should be applied, plus the inline style (border color and/or
 * background). Border types:
 *   - "default": theme border color + the plain fill
 *   - "transparent": no border box + the plain fill
 *   - "solid": card_border_color (or theme default) + the plain fill
 *   - "gradient": transparent border whose ring shows a gradient via the
 *     padding-box/border-box double-background trick (respects border-radius +
 *     any card fill). Image/video are intentionally not offered for the border.
 */
function resolveCardBorderFill(opts: {
  isBorderless: boolean;
  cardBorderType: "default" | "transparent" | "solid" | "gradient";
  themeBorderColor?: string;
  cardBorderColor?: string;
  cardBorderGradientStart?: string;
  cardBorderGradientEnd?: string;
  cardFillStyle: React.CSSProperties;
  fillLayer: string;
}): { showBorder: boolean; style: React.CSSProperties } {
  const themeDefault = opts.themeBorderColor ?? "rgba(255,255,255,0.1)";
  if (opts.isBorderless) return { showBorder: false, style: {} };
  switch (opts.cardBorderType) {
    case "transparent":
      return { showBorder: false, style: { ...opts.cardFillStyle } };
    case "solid":
      return {
        showBorder: true,
        style: {
          borderColor: opts.cardBorderColor ? toCSS(opts.cardBorderColor) : themeDefault,
          ...opts.cardFillStyle,
        },
      };
    case "gradient": {
      const gs = opts.cardBorderGradientStart ? toCSS(opts.cardBorderGradientStart) : "var(--primary)";
      const ge = opts.cardBorderGradientEnd ? toCSS(opts.cardBorderGradientEnd) : "var(--gradient-end)";
      return {
        showBorder: true,
        style: {
          borderColor: "transparent",
          background: `${opts.fillLayer}, linear-gradient(135deg, ${gs}, ${ge}) border-box`,
        },
      };
    }
    case "default":
    default:
      return { showBorder: true, style: { borderColor: themeDefault, ...opts.cardFillStyle } };
  }
}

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
  backgroundVideo,
  overlayOpacity = 50,
  cardBackgroundType,
  cardBackgroundColor,
  cardGradientStart,
  cardGradientEnd,
  cardBackgroundImage,
  cardBackgroundVideo,
  cardOverlayOpacity = 50,
  cardBorderType = "default",
  cardBorderColor,
  cardBorderGradientStart,
  cardBorderGradientEnd,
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
  gridSpanClass,
  gridOverlay,
  isPreview = false,
  onEditSection,
  onClick,
  entranceClass = "animate-fade-in-up",
  speedClass = "",
  children,
}: SectionWrapperProps) {
  const { ref: scrollRef, className: scrollClass } = useScrollReveal({ disabled: isPreview });
  const { failed: bgVideoFailed, onFail: onBgVideoFail } = useVideoFallback(backgroundVideo);
  const { failed: cardVideoFailed, onFail: onCardVideoFail } = useVideoFallback(cardBackgroundVideo);

  // Entrance animation for the card itself — honors the page's chosen section
  // entrance type + speed (empty when the page disables section animations).
  const entranceAnim = `${entranceClass} ${speedClass}`.trim();

  const isBorderless = cardStyle === "borderless";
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
    backgroundImage,
    overlayOpacity,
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
  const cardHasImageBg =
    (cardBackgroundType === "image" && !!cardBackgroundImage) || cardBackgroundType === "video";

  // Border + fill are resolved together so a gradient border can compose with the
  // fill via the padding-box/border-box background trick (both card branches use it).
  const cardBorderFill = resolveCardBorderFill({
    isBorderless,
    cardBorderType,
    themeBorderColor: borderColor,
    cardBorderColor,
    cardBorderGradientStart,
    cardBorderGradientEnd,
    cardFillStyle,
    fillLayer: getCardFillLayer({
      cardStyle,
      cardBackgroundType,
      cardBackgroundColor,
      cardGradientStart,
      cardGradientEnd,
      cardBackgroundImage,
      cardOverlayOpacity,
      cardColor,
    }),
  });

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

  // Card-background video (drawn behind the card's content, inside the card box).
  const cardVideoEl =
    cardBackgroundType === "video" && cardBackgroundVideo && !cardVideoFailed ? (
      <>
        <FallbackVideo
          src={cardBackgroundVideo}
          onFail={onCardVideoFail}
          className="absolute inset-0 w-full h-full object-cover z-0"
        />
        <div
          className="absolute inset-0 bg-black z-[1]"
          style={{ opacity: cardOverlayOpacity / 100 }}
        />
      </>
    ) : null;

  const editButton =
    isPreview && onEditSection ? (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onEditSection(id);
        }}
        className="absolute top-2 right-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity bg-primary text-primary-foreground px-2 py-1 rounded-md text-xs font-medium shadow-lg hover:bg-primary/90 flex items-center gap-1"
        aria-label="Edit section"
      >
        <Pencil className="h-3 w-3" />
        Edit
      </button>
    ) : null;

  const hasImageBg =
    (backgroundType === "image" && !!backgroundImage) || backgroundType === "video";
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
        className={`relative ${widthClass} scroll-mt-16 ${scrollClass} ${groupClass} ${onClick ? "cursor-pointer" : ""}`}
        onClick={onClick}
      >
        <div
          className={`h-full ${
            isBorderless
              ? "p-4 md:p-6"
              : `backdrop-blur-sm ${cardBorderFill.showBorder ? "border" : ""} p-4 md:p-6 hover-lift-effect`
          } ${entranceAnim} ${isBorderless ? "" : effectClass} relative overflow-hidden`}
          style={
            {
              color: cardHasImageBg ? "white" : toCSS(textColor),
              "--glow-color": glowColor ?? primaryColor,
              animationDelay: "0s",
              borderRadius: isBorderless ? "0" : (borderRadius ?? "16px"),
              ...(isBorderless || !effectShadow ? {} : { boxShadow: effectShadow }),
              // Card box border + fill only — the section/line background is drawn
              // behind the whole row by CardGridRow, never on the card itself.
              ...cardBorderFill.style,
            } as React.CSSProperties
          }
        >
          {editButton}
          {!isBorderless && cardVideoEl}
          <div className="relative z-[2]">{children}</div>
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
        className={`py-8 sm:py-12 md:py-16 scroll-mt-16 ${scrollClass} ${
          backgroundType === "video" ? "relative overflow-hidden" : ""
        } ${onClick ? "cursor-pointer" : ""}`}
        onClick={onClick}
        style={backgroundType !== "video" ? bgStyle : {}}
      >
        {videoEl}
        <div
          className={`${layout === "card" ? "container mx-auto px-4" : "w-full"} ${
            backgroundType === "video" ? "relative z-[2]" : ""
          }`}
        >
          {layout === "card" ? (
            <div
              className={`${cardMaxWidthClass} mx-auto ${
                isBorderless
                  ? "p-4 sm:p-6 md:p-8"
                  : `backdrop-blur-sm ${cardBorderFill.showBorder ? "border" : ""} p-4 sm:p-6 md:p-8 hover-lift-effect`
              } ${entranceAnim} scroll-mt-24 ${isBorderless ? "" : effectClass} relative overflow-hidden ${groupClass}`}
              style={
                {
                  color: cardHasImageBg ? "white" : toCSS(textColor),
                  "--glow-color": glowColor ?? primaryColor,
                  animationDelay: "0s",
                  borderRadius: isBorderless ? "0" : (borderRadius ?? "16px"),
                  ...(isBorderless || !effectShadow ? {} : { boxShadow: effectShadow }),
                  // Card box border + fill only; the section background sits on the <section>.
                  ...cardBorderFill.style,
                } as React.CSSProperties
              }
            >
              {editButton}
              {!isBorderless && cardVideoEl}
              <div className="relative z-[2]">{children}</div>
            </div>
          ) : (
            <div
              className={`w-full relative ${groupClass}`}
              style={{
                color: hasImageBg ? "white" : toCSS(textColor),
              }}
            >
              {editButton}
              {children}
            </div>
          )}
        </div>
      </section>
      {dividerType && dividerType !== "none" && (
        <SectionDivider
          type={dividerType}
          color={dividerColor}
          intensity={dividerIntensity}
          layout={layout}
        />
      )}
    </>
  );
}
