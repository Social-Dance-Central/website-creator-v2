import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

interface BottomCTAProps {
  ctaLabel: string;
  onCTAClick: () => void;
  primaryColor: string;
  buttonTextColor?: string;
  animationType?: string;
  buttonStyle?: string;
  gradientEnd?: string;
  heading?: string;
  description?: string;
  bgType?: string;
  bgColor?: string;
  bgGradientStart?: string;
  bgGradientEnd?: string;
  bgImage?: string;
}

export const BottomCTA = ({ 
  ctaLabel, 
  onCTAClick, 
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientEnd,
  heading = "Ready to Join?",
  description = "Don't miss out on this amazing experience. Secure your spot now!",
  bgType = "default",
  bgColor = "#1F2937",
  bgGradientStart = "#3B82F6",
  bgGradientEnd = "#8B5CF6",
  bgImage,
}: BottomCTAProps) => {
  const getAnimationClass = () => {
    switch (animationType) {
      case "none": return "";
      case "pulse": return "animate-pulse";
      case "bounce": return "animate-bounce";
      case "shake": return "animate-shake";
      case "heartbeat": return "animate-heartbeat";
      case "pulse-glow":
      default: return "animate-pulse-glow";
    }
  };

  const getButtonStyle = () => {
    if (buttonStyle === "outline") {
      return {
        backgroundColor: "transparent",
        border: `2px solid ${primaryColor}`,
        color: primaryColor,
      };
    }
    if (buttonStyle === "gradient" && gradientEnd) {
      return {
        background: `linear-gradient(135deg, ${primaryColor}, ${gradientEnd})`,
        color: buttonTextColor,
      };
    }
    return {
      backgroundColor: primaryColor,
      color: buttonTextColor,
    };
  };

  const getBackgroundStyle = (): React.CSSProperties => {
    switch (bgType) {
      case "solid":
        return { backgroundColor: bgColor };
      case "gradient":
        return { background: `linear-gradient(135deg, ${bgGradientStart}, ${bgGradientEnd})` };
      case "image":
        return {
          backgroundImage: bgImage ? `url(${bgImage})` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
        };
      default:
        return {};
    }
  };

  const needsLightText = bgType === "solid" || bgType === "gradient" || bgType === "image";

  return (
    <section 
      className={`py-20 px-6 text-center relative ${needsLightText ? "text-white" : ""}`}
      style={getBackgroundStyle()}
    >
      {/* Overlay for image backgrounds */}
      {bgType === "image" && bgImage && (
        <div className="absolute inset-0 bg-black/50" />
      )}
      
      <div className="container mx-auto max-w-2xl relative z-10">
        <h2 className="text-3xl md:text-4xl font-bold mb-6">
          {heading}
        </h2>
        <p className={`text-lg mb-8 ${needsLightText ? "text-white/80" : "text-muted-foreground"}`}>
          {description}
        </p>
        <Button
          size="lg"
          onClick={onCTAClick}
          className={`text-lg px-6 sm:px-10 py-6 shadow-elegant gap-2 max-w-full whitespace-normal text-center ${getAnimationClass()}`}
          style={getButtonStyle()}
        >
          {ctaLabel}
          <ArrowRight className="h-5 w-5" />
        </Button>
      </div>
    </section>
  );
};
