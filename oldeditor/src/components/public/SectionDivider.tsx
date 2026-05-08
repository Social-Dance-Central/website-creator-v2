import { toCSS } from "@/lib/public/colorUtils";

interface SectionDividerProps {
  type: "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow";
  color?: string;
  flip?: boolean;
  intensity?: "subtle" | "normal" | "strong";
  layout?: "card" | "card-half" | "full-width";
}

export const SectionDivider = ({ 
  type, 
  color, 
  flip = false,
  intensity = "normal",
  layout,
}: SectionDividerProps) => {
  const validTypes = ["none", "wave", "slant", "curve", "triangle", "glow", "shadow"] as const;
  const safeType: SectionDividerProps["type"] =
    typeof type === "string" && (validTypes as readonly string[]).includes(type)
      ? (type as SectionDividerProps["type"])
      : "none";

  if (safeType !== type) {
    console.error("[SectionDivider] Invalid divider type received; falling back to none", { type });
  }

  if (safeType === "none") return null;

  const fillColor = toCSS(color) || "hsl(var(--background))";
  const transform = flip ? "rotate(180deg)" : undefined;

  // Intensity values for glow and shadow
  const intensityValues = {
    subtle: { blur: 8, opacity: 0.3, spread: 4 },
    normal: { blur: 15, opacity: 0.5, spread: 8 },
    strong: { blur: 25, opacity: 0.7, spread: 12 },
  };

  const safeIntensity: keyof typeof intensityValues =
    typeof intensity === "string" && intensity in intensityValues
      ? (intensity as keyof typeof intensityValues)
      : "normal";

  if (safeIntensity !== intensity) {
    console.error("[SectionDivider] Invalid divider intensity received; falling back to normal", { intensity });
  }

  const { blur, opacity, spread } = intensityValues[safeIntensity];

  // Glow divider - zero-height overlay (no gap between sections)
  if (safeType === "glow") {
    // For card-half, keep the intense contained glow
    const isContained = layout === "card-half";
    
    // Reduce intensity for full-width and card layouts
    const adjustedBlur = isContained ? blur : blur * 0.6;
    const adjustedSpread = isContained ? spread : spread * 0.5;
    const adjustedOpacity = isContained ? opacity + 0.3 : opacity;

    return (
      <div className="w-full h-0 relative overflow-visible z-10 pointer-events-none">
        {/* Primary glow line */}
        <div 
          className="absolute inset-x-0 top-0 -translate-y-1/2 h-px"
          style={{
            background: isContained 
              ? fillColor 
              : `linear-gradient(90deg, transparent 0%, ${fillColor} 20%, ${fillColor} 80%, transparent 100%)`,
            boxShadow: `0 0 ${adjustedBlur}px ${adjustedSpread}px ${fillColor}`,
            opacity: adjustedOpacity,
          }}
        />
        {/* Secondary glow for accent */}
        <div 
          className="absolute inset-x-0 top-0 -translate-y-1/2 h-0.5"
          style={{
            background: `linear-gradient(90deg, transparent, ${fillColor}, transparent)`,
            boxShadow: `0 0 ${adjustedBlur / 2}px ${fillColor}`,
            opacity: isContained ? 1 : 0.7,
          }}
        />
      </div>
    );
  }

  // Shadow divider - zero-height overlay for depth
  if (safeType === "shadow") {
    return (
      <div className="w-full h-0 relative overflow-visible z-10 pointer-events-none">
        <div 
          className="absolute inset-x-0 top-0 h-6 md:h-8"
          style={{
            background: `linear-gradient(to bottom, rgba(0, 0, 0, ${opacity}), transparent)`,
            filter: `blur(${blur / 3}px)`,
          }}
        />
        {/* Sharp edge line */}
        <div 
          className="absolute inset-x-0 top-0 h-px"
          style={{
            background: `rgba(0, 0, 0, ${opacity + 0.2})`,
          }}
        />
      </div>
    );
  }

  // SVG shape dividers
  const dividers = {
    wave: (
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="w-full h-12 md:h-16" style={{ transform }}>
        <path
          d="M0,0V46.29c47.79,22.2,103.59,32.17,158,28,70.36-5.37,136.33-33.31,206.8-37.5C438.64,32.43,512.34,53.67,583,72.05c69.27,18,138.3,24.88,209.4,13.08,36.15-6,69.85-17.84,104.45-29.34C989.49,25,1113-14.29,1200,52.47V0Z"
          fill={fillColor}
          opacity=".25"
        />
        <path
          d="M0,0V15.81C13,36.92,27.64,56.86,47.69,72.05,99.41,111.27,165,111,224.58,91.58c31.15-10.15,60.09-26.07,89.67-39.8,40.92-19,84.73-46,130.83-49.67,36.26-2.85,70.9,9.42,98.6,31.56,31.77,25.39,62.32,62,103.63,73,40.44,10.79,81.35-6.69,119.13-24.28s75.16-39,116.92-43.05c59.73-5.85,113.28,22.88,168.9,38.84,30.2,8.66,59,6.17,87.09-7.5,22.43-10.89,48-26.93,60.65-49.24V0Z"
          fill={fillColor}
          opacity=".5"
        />
        <path
          d="M0,0V5.63C149.93,59,314.09,71.32,475.83,42.57c43-7.64,84.23-20.12,127.61-26.46,59-8.63,112.48,12.24,165.56,35.4C827.93,77.22,886,95.24,951.2,90c86.53-7,172.46-45.71,248.8-84.81V0Z"
          fill={fillColor}
        />
      </svg>
    ),
    slant: (
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="w-full h-12 md:h-16" style={{ transform }}>
        <path d="M1200 120L0 16.48V0h1200v120z" fill={fillColor} />
      </svg>
    ),
    curve: (
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="w-full h-12 md:h-16" style={{ transform }}>
        <path
          d="M600,112.77C268.63,112.77,0,65.52,0,7.23V120H1200V7.23C1200,65.52,931.37,112.77,600,112.77Z"
          fill={fillColor}
        />
      </svg>
    ),
    triangle: (
      <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className="w-full h-12 md:h-16" style={{ transform }}>
        <path d="M598.97 114.72L0 0v120h1200V0L598.97 114.72z" fill={fillColor} />
      </svg>
    ),
  };

  const divider = dividers[safeType as keyof typeof dividers];
  if (!divider) return null;

  return (
    <div className="w-full overflow-hidden leading-none -mt-px">
      {divider}
    </div>
  );
};
