/**
 * @file HeroShadowDivider.tsx
 * @description Renders hero bottom shadow/gradient divider
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { toCSS } from "@/lib/public/colorUtils";

interface HeroShadowDividerProps {
  effectiveColorBackground: string;
  enabled?: boolean;
  intensity?: "subtle" | "normal" | "strong";
}

const intensityConfig = {
  subtle: "h-16",
  normal: "h-32",
  strong: "h-48",
};

export const HeroShadowDivider = ({ 
  effectiveColorBackground,
  enabled = true,
  intensity = "normal"
}: HeroShadowDividerProps) => {
  if (!enabled) return null;
  
  const height = intensityConfig[intensity];
  
  return (
    <div
      className={`absolute bottom-0 left-0 right-0 ${height}`}
      style={{
        background: `linear-gradient(to top, ${toCSS(effectiveColorBackground)}, transparent)`,
      }}
    />
  );
};
