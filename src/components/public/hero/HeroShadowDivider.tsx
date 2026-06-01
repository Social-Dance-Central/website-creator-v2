import { toCSS } from "@/lib/colors";

interface HeroShadowDividerProps {
  effectiveColorBackground: string;
  enabled?: boolean;
  intensity?: "subtle" | "normal" | "strong";
}

const intensityConfig: Record<"subtle" | "normal" | "strong", string> = {
  subtle: "h-16",
  normal: "h-32",
  strong: "h-48",
};

export function HeroShadowDivider({
  effectiveColorBackground,
  enabled = true,
  intensity = "normal",
}: HeroShadowDividerProps) {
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
}
