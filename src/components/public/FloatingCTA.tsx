/**
 * @file FloatingCTA.tsx
 * @description Fixed floating call-to-action button at the bottom-right corner.
 */

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { normalizeUrl, internalPathSlug } from "@/lib/public/url-utils";
import { usePreviewNav } from "@/components/public/PreviewNavContext";

interface FloatingCTAProps {
  label: string;
  ctaType?: string;
  ctaTarget?: string;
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

export function FloatingCTA({
  label,
  ctaType,
  ctaTarget,
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientEnd,
  onCTAClick,
}: FloatingCTAProps) {
  const previewNavigate = usePreviewNav();
  const btnStyle = getButtonStyle(buttonStyle, primaryColor, buttonTextColor, gradientEnd);
  const animClass = getAnimationClass(animationType);
  const href = ctaTarget ? normalizeUrl(ctaTarget) : undefined;
  const isExternal = href?.startsWith("http") || href?.startsWith("//");
  // In the editor preview, internal-page targets switch the preview pane.
  const previewSlug = internalPathSlug(ctaTarget);
  const previewIntercept = previewNavigate !== null && previewSlug !== null;

  return (
    <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-40">
      {ctaType === "url" && href ? (
        <Button
          size="lg"
          className={`shadow-2xl gap-2 text-sm md:text-base max-w-[calc(100vw-2rem)] whitespace-normal ${animClass}`}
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
          <ArrowRight className="h-4 w-4 md:h-5 md:w-5" />
        </Button>
      ) : (
        <Button
          size="lg"
          onClick={onCTAClick}
          className={`shadow-2xl gap-2 text-sm md:text-base max-w-[calc(100vw-2rem)] whitespace-normal ${animClass}`}
          style={btnStyle}
        >
          {label}
          <ArrowRight className="h-4 w-4 md:h-5 md:w-5" />
        </Button>
      )}
    </div>
  );
}
