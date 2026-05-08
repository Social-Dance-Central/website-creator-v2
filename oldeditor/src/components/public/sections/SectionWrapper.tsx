import { ReactNode } from "react";
import { Pencil } from "lucide-react";
import { toCSS } from "@/lib/public/colorUtils";
import { SectionDivider } from "../SectionDivider";
import { useScrollReveal } from "@/hooks/public/useScrollReveal";

interface SectionWrapperProps {
  id: string;
  layout: "card" | "card-half" | "full-width";
  backgroundType: "default" | "solid" | "gradient" | "image" | "video";
  backgroundColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  backgroundImage?: string;
  backgroundVideo?: string;
  overlayOpacity?: number;
  primaryColor?: string;
  glowColor?: string;
  cardColor?: string;
  textColor?: string;
  index?: number;
  borderRadius?: string;
  boxShadow?: string;
  borderColor?: string;
  isInHalfRow?: boolean;
  dividerType?: "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow";
  dividerColor?: string;
  dividerIntensity?: "subtle" | "normal" | "strong";
  /** @deprecated Use cardEffectStyle instead */
  glowEnabled?: boolean;
  /** Unified card effect style */
  cardEffectStyle?: string;
  /** Card chrome style: default or borderless */
  cardStyle?: "default" | "borderless";
  /** Preview mode - shows edit button on hover */
  isPreview?: boolean;
  /** Callback when edit button is clicked in preview mode */
  onEditSection?: (sectionId: string) => void;
  onClick?: () => void;
  children: ReactNode;
}

export const SectionWrapper = ({
  id,
  layout,
  backgroundType,
  backgroundColor,
  gradientStart,
  gradientEnd,
  backgroundImage,
  backgroundVideo,
  overlayOpacity = 50,
  primaryColor,
  glowColor,
  cardColor,
  textColor,
  index: _index = 0,
  borderRadius,
  boxShadow,
  borderColor,
  isInHalfRow: _isInHalfRow = false,
  dividerType,
  dividerColor,
  dividerIntensity,
  glowEnabled = true,
  cardEffectStyle,
  cardStyle = "default",
  isPreview = false,
  onEditSection,
  onClick,
  children,
}: SectionWrapperProps) => {
  const { ref: scrollRef, className: scrollClass } = useScrollReveal({ disabled: isPreview });

  const isBorderless = cardStyle === "borderless";

  // Determine effect type from new unified prop or legacy fallback
  const effectStyle = cardEffectStyle || (glowEnabled ? 'glow-medium' : 'shadow-medium');
  const isGlow = effectStyle.startsWith('glow-');
  const glowIntensity = isGlow ? effectStyle.replace('glow-', '') : '';
  const effectClass = isGlow ? `card-glow-${glowIntensity}` : '';
  
  // Get shadow value for non-glow effects
  const getEffectShadow = () => {
    if (isGlow) return undefined; // CSS class handles glow
    switch (effectStyle) {
      case 'none': return 'none';
      case 'shadow-subtle': return '0 2px 8px rgba(0,0,0,0.08)';
      case 'shadow-medium': return '0 4px 16px rgba(0,0,0,0.12)';
      case 'shadow-strong': return '0 8px 32px rgba(0,0,0,0.2)';
      default: return boxShadow || '0 4px 16px rgba(0,0,0,0.12)';
    }
  };
  const effectShadow = getEffectShadow();
  const getBackgroundStyle = () => {
    switch (backgroundType) {
      case "solid":
        return { backgroundColor: toCSS(backgroundColor) || "transparent" };
      case "gradient":
        return {
          background: `linear-gradient(135deg, ${toCSS(gradientStart) || "#3B82F6"}, ${toCSS(gradientEnd) || "#EC4899"})`,
        };
      case "image": {
        const imageOpacity = (overlayOpacity ?? 50) / 100;
        return backgroundImage ? {
          backgroundImage: `linear-gradient(rgba(0, 0, 0, ${imageOpacity}), rgba(0, 0, 0, ${imageOpacity})), url(${backgroundImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        } : {};
      }
      case "video":
        return {};
      default:
        return {};
    }
  };

  const renderVideoBackground = () => {
    if (backgroundType !== "video" || !backgroundVideo) return null;
    const videoOpacity = (overlayOpacity ?? 50) / 100;
    
    return (
      <>
        <video
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover z-0"
        >
          <source src={backgroundVideo} type="video/mp4" />
          <source src={backgroundVideo} type="video/webm" />
        </video>
        <div 
          className="absolute inset-0 bg-black z-[1]"
          style={{ opacity: videoOpacity }}
        />
      </>
    );
  };

  // Half-width card renders differently
  // Only clip overflow for video backgrounds when not using glow effect
  const _shouldClipOverflow = backgroundType === "video";
  void _shouldClipOverflow;

  // Floating edit button for preview mode
  const renderEditButton = () => {
    if (!isPreview || !onEditSection) return null;
    return (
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
    );
  };
  
  if (layout === "card-half") {
    return (
      <div
        ref={scrollRef}
        id={`section-${id}`}
        className={`w-full sm:w-[calc(50%-12px)] scroll-mt-16 ${scrollClass} ${isPreview && onEditSection ? 'group' : ''} ${onClick ? 'cursor-pointer' : ''}`}
        onClick={onClick}
      >
        <div
          className={`h-full ${isBorderless ? 'p-4 md:p-6' : 'backdrop-blur-sm border p-4 md:p-6 hover-lift-effect'} animate-fade-in-up ${isBorderless ? '' : effectClass} relative overflow-hidden`}
          style={{
            ...{
              backgroundColor: isBorderless
                ? 'transparent'
                : backgroundType === "video" ? 'transparent' : (cardColor ? `${toCSS(cardColor)}f0` : 'hsl(var(--card) / 0.95)'),
              color: backgroundType === "video" || (backgroundType === "image" && backgroundImage) ? "white" : toCSS(textColor),
              '--glow-color': glowColor || primaryColor,
              animationDelay: '0s',
              borderRadius: isBorderless ? '0' : (borderRadius || '16px'),
              ...(isBorderless ? {} : { borderColor: borderColor || 'rgba(255,255,255,0.1)' }),
              ...(isBorderless ? {} : effectShadow ? { boxShadow: effectShadow } : {}),
            } as React.CSSProperties,
            ...(!isBorderless && backgroundType !== "video" ? getBackgroundStyle() : {}),
          }}
        >
          {renderEditButton()}
          {!isBorderless && renderVideoBackground()}
          <div className="relative z-[2]">
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <section
        ref={scrollRef}
        id={`section-${id}`}
        className={`py-8 sm:py-12 md:py-16 scroll-mt-16 ${scrollClass} ${backgroundType === "video" ? "relative overflow-hidden" : ""} ${onClick ? 'cursor-pointer' : ''}`}
        onClick={onClick}
        style={backgroundType !== "video" ? getBackgroundStyle() : {}}
      >
        {renderVideoBackground()}
        <div className={`${layout === "card" ? "container mx-auto px-4" : "w-full"} ${backgroundType === "video" ? "relative z-[2]" : ""}`}>
          {layout === "card" ? (
          <div
              className={`max-w-4xl mx-auto ${isBorderless ? 'p-4 sm:p-6 md:p-8' : 'backdrop-blur-sm border p-4 sm:p-6 md:p-8 hover-lift-effect'} animate-fade-in-up scroll-mt-24 ${isBorderless ? '' : effectClass} relative overflow-hidden ${isPreview && onEditSection ? 'group' : ''}`}
              style={{
                backgroundColor: isBorderless ? 'transparent' : (cardColor ? `${toCSS(cardColor)}f0` : 'hsl(var(--card) / 0.95)'),
                color: toCSS(textColor),
                '--glow-color': glowColor || primaryColor,
                animationDelay: '0s',
                borderRadius: isBorderless ? '0' : (borderRadius || '16px'),
                ...(isBorderless ? {} : { borderColor: borderColor || 'rgba(255,255,255,0.1)' }),
                ...(isBorderless ? {} : effectShadow ? { boxShadow: effectShadow } : {}),
              } as React.CSSProperties}
            >
              {renderEditButton()}
              {children}
            </div>
          ) : (
          <div 
              className={`container mx-auto px-4 relative ${isPreview && onEditSection ? 'group' : ''}`}
              style={{ color: (backgroundType === "image" && backgroundImage) || backgroundType === "video" ? "white" : toCSS(textColor) }}
            >
              {renderEditButton()}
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
};
