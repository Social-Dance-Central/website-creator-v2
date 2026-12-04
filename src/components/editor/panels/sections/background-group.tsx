/**
 * @file background-group.tsx
 * @description Builds DetailView's "Background" / "Background (line)" PanelGroup
 * (the section/line background editor, including divider fields). Returned as a
 * plain `<PanelGroup>` element for the same reason as `content-group.tsx` (see
 * its header comment). Only rendered by the caller when `!isEmpty`.
 */
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { SectionBackgroundEditor } from "@/components/editor/shared/SectionBackgroundEditor";
import { i18nextEditor } from "@/i18n/i18n";
import type { EffectiveColors, Section } from "@/types";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export function buildBackgroundGroup({
  section,
  isGridLine,
  lineBgSummary,
  lineFirst,
  effectiveColors,
  toHexDefault,
  pageId,
  onLineBackgroundChange,
}: {
  section: Section;
  isGridLine: boolean;
  lineBgSummary: string;
  lineFirst: Section;
  effectiveColors: EffectiveColors;
  toHexDefault: (c: string) => string;
  pageId: string;
  onLineBackgroundChange: (updates: Record<string, unknown>) => void;
}) {
  return (
    <PanelGroup
      key="background"
      id="background-group"
      title={isGridLine ? i18nextEditor.t("Background (line)") : i18nextEditor.t("Background")}
      summary={lineBgSummary}
    >
      {isGridLine && (
        <PanelNote>
          {i18nextEditor.t("Shared by every card in this row.")}
        </PanelNote>
      )}
      <SectionBackgroundEditor
        hideHeading
        backgroundType={lineFirst.background_type ?? "default"}
        backgroundColor={lineFirst.background_color}
        gradientStart={lineFirst.gradient_start}
        gradientEnd={lineFirst.gradient_end}
        gradientStartDefault={toHexDefault(effectiveColors.primary)}
        gradientEndDefault={toHexDefault(effectiveColors.gradientEnd)}
        backgroundImage={lineFirst.background_image}
        backgroundImageFocal={lineFirst.background_image_focal}
        backgroundImageMobile={lineFirst.background_image_mobile}
        backgroundImageMobileFocal={lineFirst.background_image_mobile_focal}
        backgroundImageWhole={lineFirst.background_image_whole}
        backgroundVideo={lineFirst.background_video}
        overlayOpacity={lineFirst.overlay_opacity}
        pageId={pageId}
        dividerType={section.divider_type as "none" | "wave" | "slant" | "curve" | "triangle" | "glow" | "shadow" | undefined}
        dividerColor={section.divider_color}
        dividerIntensity={section.divider_intensity}
        onChange={onLineBackgroundChange}
      />
    </PanelGroup>
  );
}
