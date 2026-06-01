/**
 * @file BottomCTA.tsx
 * @description Full-width call-to-action section rendered below the main content.
 */

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { usePreviewNav } from "@/components/public/PreviewNavContext";

interface BottomCTAProps {
  label: string;
  ctaType?: string;
  ctaTarget?: string;
  heading?: string;
  description?: string;
  bgType?: string;
  bgColor?: string;
  bgGradientStart?: string;
  bgGradientEnd?: string;
  bgImage?: string;
  /** Resolved primary color string */
  primaryColor: string;
  /** Resolved button text color */
  buttonTextColor?: string;
  animationType?: string;
  buttonStyle?: string;
  gradientEnd?: string;
  onCTAClick?: () => void;
}

function getAnimationClass(animationType?: string): string {
  switch (animationType) {
    case "none":      return "";
    case "pulse":     return "animate-pulse";
    case "bounce":    return "animate-bounce";
    case "shake":     return "animate-shake";
    case "heartbeat": return "animate-heartbeat";
    case "pulse-glow":
    default:          return "animate-pulse-glow";
  }
}

function getButtonStyle(
  buttonStyle: string | undefined,
  primaryColor: string,
  buttonTextColor: string,
  gradientEnd?: string,
): React.CSSProperties {
  if (buttonStyle === "outline") {
    return { backgroundColor: "transparent", border: `2px solid ${primaryColor}`, color: primaryColor };
  }
  if (buttonStyle === "gradient" && gradientEnd) {
    return { background: `linear-gradient(135deg, ${primaryColor}, ${gradientEnd})`, color: buttonTextColor };
  }
  return { backgroundColor: primaryColor, color: buttonTextColor };
}

function getBackgroundStyle(
  bgType?: string,
  bgColor?: string,
  bgGradientStart?: string,
  bgGradientEnd?: string,
  bgImage?: string,
): React.CSSProperties {
  switch (bgType) {
    case "solid":
      return { backgroundColor: bgColor };
    case "gradient":
      return { background: `linear-gradient(135deg, ${bgGradientStart ?? "var(--primary)"}, ${bgGradientEnd ?? "var(--accent)"})` };
    case "image":
      return bgImage
        ? { backgroundImage: `url(${bgImage})`, backgroundSize: "cover", backgroundPosition: "center" }
        : {};
    default:
      return {};
  }
}

export function BottomCTA({
  label,
  ctaType,
  ctaTarget,
  heading = "Ready to Join?",
  description = "Don't miss out on this amazing experience. Secure your spot now!",
  bgType = "default",
  bgColor = "#1F2937",
  bgGradientStart = "var(--primary)",
  bgGradientEnd = "var(--accent)",
  bgImage,
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientEnd,
  onCTAClick,
}: BottomCTAProps) {
  const previewNavigate = usePreviewNav();
  const needsLightText = bgType === "solid" || bgType === "gradient" || bgType === "image";
  const bgStyle = getBackgroundStyle(bgType, bgColor, bgGradientStart, bgGradientEnd, bgImage);
  const btnStyle = getButtonStyle(buttonStyle, primaryColor, buttonTextColor, gradientEnd);
  const animClass = getAnimationClass(animationType);

  const href = ctaTarget ? normalizeUrl(ctaTarget) : undefined;
  const isExternal = href?.startsWith("http") || href?.startsWith("//");
  // In the editor preview, internal-page targets switch the preview pane.
  const previewSlug = internalPathSlug(ctaTarget);
  const previewIntercept = previewNavigate !== null && previewSlug !== null;

  return (
    <section
      className={`py-20 px-6 text-center relative ${needsLightText ? "text-white" : ""}`}
      style={bgStyle}
    >
      {bgType === "image" && bgImage && (
        <div className="absolute inset-0 bg-black/50" />
      )}
      <div className="container mx-auto max-w-2xl relative z-10">
        <h2 className="text-3xl md:text-4xl font-bold mb-6">{heading}</h2>
        <p className={`text-lg mb-8 ${needsLightText ? "text-white/80" : "text-muted-foreground"}`}>
          {description}
        </p>
        {ctaType === "url" && href ? (
          <Button
            size="lg"
            className={`text-lg px-6 sm:px-10 py-6 shadow-elegant gap-2 max-w-full whitespace-normal text-center ${animClass}`}
            style={btnStyle}
            render={
              <a
                href={href}
                {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                {...(previewIntercept
                  ? { onClick: (e: React.MouseEvent) => { e.preventDefault(); previewNavigate(previewSlug || null); } }
                  : {})}
              />
            }
          >
            {label}
            <ArrowRight className="h-5 w-5" />
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={onCTAClick}
            className={`text-lg px-6 sm:px-10 py-6 shadow-elegant gap-2 max-w-full whitespace-normal text-center ${animClass}`}
            style={btnStyle}
          >
            {label}
            <ArrowRight className="h-5 w-5" />
          </Button>
        )}
      </div>
    </section>
  );
}
