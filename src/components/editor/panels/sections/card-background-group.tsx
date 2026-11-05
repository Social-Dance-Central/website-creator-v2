/**
 * @file card-background-group.tsx
 * @description Builds DetailView's "Card background" PanelGroup. Returned as a
 * plain `<PanelGroup>` element for the same reason as `content-group.tsx` (see
 * its header comment). Only rendered by the caller when `!isEmpty && layoutHasCard`.
 */
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { CardBackgroundEditor } from "@/components/editor/shared/CardBackgroundEditor";
import { cardBackgroundSummary } from "@/lib/editor/panel-summaries";
import { i18nextEditor } from "@/i18n/i18n";
import type { EffectiveColors, Section } from "@/types";

export function buildCardBackgroundGroup({
  section,
  effectiveColors,
  toHexDefault,
  pageId,
  upSection,
}: {
  section: Section;
  effectiveColors: EffectiveColors;
  toHexDefault: (c: string) => string;
  pageId: string;
  upSection: (updates: Partial<Omit<Section, "type" | "id">>) => void;
}) {
  return (
    <PanelGroup id="card-background-group" key="card-background" title={i18nextEditor.t("Card background")} summary={cardBackgroundSummary(section)}>
      <CardBackgroundEditor
        hideHeading
        backgroundType={section.card_background_type ?? "default"}
        backgroundColor={section.card_background_color}
        gradientStart={section.card_gradient_start}
        gradientEnd={section.card_gradient_end}
        gradientStartDefault={toHexDefault(effectiveColors.primary)}
        gradientEndDefault={toHexDefault(effectiveColors.gradientEnd)}
        backgroundImage={section.card_background_image}
        backgroundImageFocal={section.card_background_image_focal}
        backgroundVideo={section.card_background_video}
        overlayOpacity={section.card_overlay_opacity}
        hideBorder={section.card_hide_border}
        pageId={pageId}
        onChange={(updates) => { upSection(updates); }}
      />
    </PanelGroup>
  );
}
