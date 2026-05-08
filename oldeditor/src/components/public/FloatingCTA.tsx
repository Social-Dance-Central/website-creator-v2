import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

interface FloatingCTAProps {
  ctaLabel: string;
  onCTAClick: () => void;
  primaryColor: string;
  buttonTextColor?: string;
  animationType?: string;
  buttonStyle?: string;
  gradientEnd?: string;
}

export const FloatingCTA = ({ 
  ctaLabel, 
  onCTAClick, 
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientEnd,
}: FloatingCTAProps) => {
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

  return (
    <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-40">
      <Button
        size="lg"
        onClick={onCTAClick}
        className={`shadow-2xl gap-2 text-sm md:text-base max-w-[calc(100vw-2rem)] whitespace-normal ${getAnimationClass()}`}
        style={getButtonStyle()}
      >
        {ctaLabel}
        <ArrowRight className="h-4 w-4 md:h-5 md:w-5" />
      </Button>
    </div>
  );
};
