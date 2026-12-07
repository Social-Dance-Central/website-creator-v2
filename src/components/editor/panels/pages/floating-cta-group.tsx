/**
 * @file floating-cta-group.tsx
 * @description Builds PageDetail's "Floating button" PanelGroup — a per-sub-page
 * override for the site-wide floating CTA. Returned as a plain `<PanelGroup>` element
 * for the same reason as `advanced-seo-group.tsx` (see its header comment). Only
 * rendered by the caller when `hasUrl` is true (page / hidden kinds own a URL).
 *
 * The override lives in the page-node section's `content` bag (metadataContentSchema):
 * the master toggle → `floating_cta_override`, visibility → `floating_cta_show`, and
 * label / type / target / style / social icon → the `floating_cta_*` content keys. Label
 * + target are translatable (written via `setContentField`); type, style and the icon
 * switch are page-node-only (`updateContent`). At render, SectionPagePreview reads these
 * and threads them into buildFloatingCtaProps. Mirrors the site-level control in
 * editor/panels/CTAPanel.tsx.
 */
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { FloatingCtaIconSwitch } from "@/components/editor/panels/FloatingCtaIconSwitch";
import { normalizeActionType, normalizeButtonStyle } from "@/schemas/button";
import { floatingCtaOverrideSummary } from "@/lib/editor/panel-summaries";
import { i18nextEditor } from "@/i18n/i18n";
import type { LinkTargetOption } from "@/components/editor/shared/LinkTargetField";

export function buildFloatingCtaGroup({
  enabled,
  updateContent,
  content,
  label,
  target,
  setContentField,
  sections,
  siteSocialIcon,
  action,
}: {
  enabled: boolean;
  updateContent: (patch: Record<string, unknown>) => void;
  content: Record<string, unknown>;
  /** Translated label / target (default language reads content directly). */
  label: string;
  target: string;
  /** Translation-aware writer for the translatable content fields (label/target). */
  setContentField: (field: "floating_cta_label" | "floating_cta_target", value: string) => void;
  /** Visible sections, for the target picker's "scroll to section" options. */
  sections: LinkTargetOption[];
  /** The site-wide "show as a social network icon" switch: this page's default until it sets its own. */
  siteSocialIcon: boolean;
  /** The link this page's button ends up with: its own, else the site button's, else the main button's. */
  action: { type: string | undefined; target: string | undefined };
}) {
  return (
    <PanelGroup id="floating-cta-group"
      key="floating-cta"
      title={i18nextEditor.t("Floating button")}
      summary={floatingCtaOverrideSummary(enabled)}
      toggle={{
        checked: enabled,
        onChange: (v) => { updateContent({ floating_cta_override: v }); },
        label: i18nextEditor.t("Custom floating button for this page"),
      }}
    >
      {/* Per-page visibility. Defaults to shown once the override is on; turn off to
          suppress the floating button on this page only (site default is ignored). */}
      <ChromeSwitchRow
        label={i18nextEditor.t("Show floating button on this page")}
        help={i18nextEditor.t("This page uses its own floating button, independent of the site setting.")}
        checked={content.floating_cta_show !== false}
        onChange={(v) => { updateContent({ floating_cta_show: v }); }}
      />

      {/* Label + target are translatable (setContentField); type + style are
          page-node-only (updateContent). Mirrors CTAPanel's Floating CTA editor. */}
      <ButtonConfigEditor
        value={{
          label,
          type: normalizeActionType(content.floating_cta_type),
          target,
          style: normalizeButtonStyle(content.floating_cta_style),
        }}
        onChange={(patch) => {
          if (patch.label !== undefined) setContentField("floating_cta_label", patch.label);
          if (patch.target !== undefined) setContentField("floating_cta_target", patch.target);
          if (patch.type !== undefined) updateContent({ floating_cta_type: patch.type });
          // Presence check: style: undefined means "clear → site/page default".
          if ("style" in patch) updateContent({ floating_cta_style: patch.style });
        }}
        sections={sections}
        showSubtitle={false}
        idPrefix="page-floating_cta"
      />

      <FloatingCtaIconSwitch
        checked={typeof content.floating_cta_social_icon === "boolean" ? content.floating_cta_social_icon : siteSocialIcon}
        onChange={(v) => { updateContent({ floating_cta_social_icon: v }); }}
        type={action.type}
        target={action.target}
      />
    </PanelGroup>
  );
}
