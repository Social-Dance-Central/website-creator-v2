/**
 * @file CTAPanel.tsx
 * @description The Call-to-action body for the Personalise tab's <PanelGroup>.
 * A single FLAT body sub-divided by <PanelEyebrow> into Main / Bottom / Floating
 * CTA blocks, each carrying an on/off indicator. Chrome-only tokens.
 */

import { MousePointerClick } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { FocalPointPicker } from "@/components/editor/shared/FocalPointPicker";
import { ColorField } from "@/components/editor/shared/ColorField";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeItemList, type ChromeItemRenderResult } from "@/components/editor/shared/ChromeItemList";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { ButtonConfigEditor } from "@/components/editor/shared/ButtonConfigEditor";
import { FloatingCtaIconSwitch } from "@/components/editor/panels/FloatingCtaIconSwitch";
import { resolveInheritedCta } from "@/lib/public/cta-link";
import { normalizeActionType, normalizeButtonStyle } from "@/schemas/button";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import { useTranslation } from "react-i18next";
import { DEFAULT_FOCAL } from "@/lib/public/focal-point";
import type { Page, Section, Translation } from "@/types";
import type { EditorStoreApi, UpdatePage } from "@/store";

interface CTAPanelProps {
  page: Page;
  storeApi: EditorStoreApi;
}

/** The optional hero CTA slots beyond the always-present main button. The hero
 *  supports up to 4 buttons total (main + these three). `label`/`target` are
 *  translatable (Translation keys); `type` is page-only. */
type ExtraCtaSlot = {
  ordinal: string;
  label: keyof Translation;
  type: keyof Page;
  target: keyof Translation;
  /** Per-button style (page-only, not translatable). */
  style: keyof Page;
};

const EXTRA_CTA_SLOTS: ExtraCtaSlot[] = [
  { ordinal: "Second", label: "secondary_cta_label", type: "secondary_cta_type", target: "secondary_cta_target", style: "secondary_cta_style" },
  { ordinal: "Third", label: "cta3_label", type: "cta3_type", target: "cta3_target", style: "cta3_style" },
  { ordinal: "Fourth", label: "cta4_label", type: "cta4_type", target: "cta4_target", style: "cta4_style" },
];

export function CTAPanel({ page, storeApi }: CTAPanelProps) {
  const { t } = useTranslation("editor");
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const up: UpdatePage = (updates) => {
    storeApi.getState().updatePage(updates);
  };

  // Translatable text fields (labels, headings, descriptions, targets).
  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      up({ [field]: value });
    } else {
      // Derive the whole `translations` object from the LIVE page, not this
      // render's snapshot — otherwise a concurrent edit to another language (or
      // another field) is reverted by this write (C8).
      up((live) => ({
        translations: updateTranslation(live, field, value).translations,
      }));
    }
  };

  const visibleSections = (page.sections ?? []).filter((s: Section) => s.show);

  // The link the floating button ends up with (its own, else the main button's) in the
  // language being edited: the icon switch says which network it leads to.
  const floatingAction = resolveInheritedCta(
    page.floating_cta_type, tv("floating_cta_target"), page.main_cta_type, tv("main_cta_target"),
  );

  const isSlotPresent = (s: ExtraCtaSlot) =>
    page[s.label] !== undefined || page[s.type] !== undefined || page[s.target] !== undefined;
  const presentSlots = EXTRA_CTA_SLOTS.filter(isSlotPresent);
  const nextSlot = EXTRA_CTA_SLOTS.find((s) => !isSlotPresent(s));
  const addSlot = (s: ExtraCtaSlot) => { up({ [s.type]: "url", [s.label]: "" } as Partial<Page>); };
  const removeSlot = (s: ExtraCtaSlot) => {
    up({ [s.label]: undefined, [s.target]: undefined, [s.type]: undefined, [s.style]: undefined } as Partial<Page>);
  };

  // The Main CTA renders its buttons (main + up to 3 extras) as a fixed-order list
  // reusing the shared ChromeItemList — same rows/framing as the link lists, but
  // no drag handle (slots have a semantic order) and the main button can't be
  // removed. Each row's line-2 control is the canonical ButtonConfigEditor.
  type CtaButtonItem = { kind: "main" } | { kind: "slot"; slot: ExtraCtaSlot };
  const buttonItems: CtaButtonItem[] = [
    { kind: "main" },
    ...presentSlots.map((slot) => ({ kind: "slot" as const, slot })),
  ];
  const buttonEditor = (f: {
    labelKey: keyof Translation;
    typeKey: keyof Page;
    targetKey: keyof Translation;
    styleKey: keyof Page;
    idPrefix: string;
  }) => (
    <ButtonConfigEditor
      value={{
        label: tv(f.labelKey),
        type: normalizeActionType(page[f.typeKey]),
        target: tv(f.targetKey),
        style: normalizeButtonStyle(page[f.styleKey]),
      }}
      onChange={(patch) => {
        if (patch.label !== undefined) setT(f.labelKey, patch.label);
        if (patch.target !== undefined) setT(f.targetKey, patch.target);
        if (patch.type !== undefined) up({ [f.typeKey]: patch.type } as Partial<Page>);
        // Presence check: style: undefined means "clear → page default".
        if ("style" in patch) up({ [f.styleKey]: patch.style } as Partial<Page>);
      }}
      sections={visibleSections}
      showSubtitle={false}
      idPrefix={f.idPrefix}
    />
  );
  const renderButtonItem = (it: CtaButtonItem): ChromeItemRenderResult => {
    if (it.kind === "slot") {
      const slot = it.slot;
      const prefix = slot.label.replace(/_label$/, "");
      return {
        icon: <MousePointerClick />,
        name: t("{{ordinal}} Button", { ordinal: t(slot.ordinal) }),
        label: t("{{ordinal}} button", { ordinal: t(slot.ordinal).toLowerCase() }),
        onDelete: () => { removeSlot(slot); },
        control: buttonEditor({
          labelKey: slot.label,
          typeKey: slot.type,
          targetKey: slot.target,
          styleKey: slot.style,
          idPrefix: `cta-${prefix}`,
        }),
      };
    }
    // The main button is always present and can't be removed (deletable: false).
    return {
      icon: <MousePointerClick />,
      name: t("Main Button"),
      label: t("main button"),
      deletable: false,
      onDelete: () => { /* main button is fixed */ },
      control: buttonEditor({
        labelKey: "main_cta_label",
        typeKey: "main_cta_type",
        targetKey: "main_cta_target",
        styleKey: "main_cta_style",
        idPrefix: "cta-main_cta",
      }),
    };
  };

  return (
    <>
      {/* Main CTA */}
      <div data-testid="cta-main" className="space-y-3">
        <PanelEyebrow>{t("Main CTA Button")}</PanelEyebrow>

        <ChromeSwitchRow
          label={t("Show hero buttons")}
          checked={page.show_hero_buttons ?? true}
          onChange={(v) => { up({ show_hero_buttons: v }); }}
          help={t("Hide both hero buttons at once")}
        />

        {page.show_hero_buttons !== false && (
          <ChromeItemList
            items={buttonItems}
            getKey={(it) => (it.kind === "main" ? "main" : (it.slot.label as string))}
            renderItem={renderButtonItem}
            onAdd={() => { if (nextSlot) addSlot(nextSlot); }}
            addLabel={t("Add button")}
            emptyLabel={t("No buttons")}
            reorderable={false}
            canAdd={nextSlot !== undefined}
          />
        )}
      </div>

      {/* Bottom CTA — a stronger rule + top padding separates the three CTA
          blocks (Main / Bottom / Floating) at a glance. */}
      <div data-testid="cta-bottom" className="space-y-3 border-t border-chrome-line-strong pt-5">
        <PanelEyebrow>{t("Bottom CTA Section")}</PanelEyebrow>

        <ChromeSwitchRow
          label={t("Show bottom CTA")}
          checked={page.show_bottom_cta ?? true}
          onChange={(v) => { up({ show_bottom_cta: v }); }}
        />

        {page.show_bottom_cta !== false && (
          <div className="space-y-3">
            {/* Only relevant once the CTA is on. */}
            <ChromeSwitchRow
              label={t("Show on all pages")}
              checked={page.bottom_cta_all_pages ?? false}
              onChange={(v) => { up({ bottom_cta_all_pages: v }); }}
            />

            <FieldRow label={t("Heading")} htmlFor="bottom_cta_heading">
              <Input
                id="bottom_cta_heading"
                value={tv("bottom_cta_heading")}
                onChange={(e) => { setT("bottom_cta_heading", e.target.value); }}
                placeholder={t("Ready to Join?")}
              />
            </FieldRow>

            <FieldRow label={t("Description")} htmlFor="bottom_cta_description">
              <Textarea
                id="bottom_cta_description"
                value={tv("bottom_cta_description")}
                onChange={(e) => { setT("bottom_cta_description", e.target.value); }}
                placeholder={t("Don't miss out on this amazing experience.")}
                rows={2}
              />
            </FieldRow>

            {/* Label + target are translatable (setT); type + style are page-only (up). */}
            <ButtonConfigEditor
              value={{
                label: tv("bottom_cta_label"),
                type: normalizeActionType(page.bottom_cta_type),
                target: tv("bottom_cta_target"),
                style: normalizeButtonStyle(page.bottom_cta_style),
              }}
              onChange={(patch) => {
                if (patch.label !== undefined) setT("bottom_cta_label", patch.label);
                if (patch.target !== undefined) setT("bottom_cta_target", patch.target);
                if (patch.type !== undefined) up({ bottom_cta_type: patch.type });
                // Presence check: style: undefined means "clear → page default".
                if ("style" in patch) up({ bottom_cta_style: patch.style });
              }}
              sections={visibleSections}
              showSubtitle={false}
              idPrefix="cta-bottom_cta"
            />

            <div className="space-y-2 border-t border-chrome-line pt-2">
              <FieldRow label={t("Background style")} htmlFor="bottom_cta_bg_type">
                <Select
                  value={page.bottom_cta_bg_type ?? "default"}
                  onValueChange={(v) => { up({ bottom_cta_bg_type: v ?? undefined }); }}
                >
                  <SelectTrigger id="bottom_cta_bg_type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">{t("Default (Inherit)")}</SelectItem>
                    <SelectItem value="solid">{t("Solid Color")}</SelectItem>
                    <SelectItem value="gradient">{t("Gradient")}</SelectItem>
                    <SelectItem value="image">{t("Image")}</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>

              {page.bottom_cta_bg_type === "solid" && (
                <ColorField
                  value={page.bottom_cta_bg_color}
                  defaultValue="#1f2937"
                  onChange={(v) => { up({ bottom_cta_bg_color: v }); }}
                  size="md"
                  className="mt-2"
                />
              )}

              {page.bottom_cta_bg_type === "gradient" && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <ColorField
                    label={t("Start")}
                    value={page.bottom_cta_bg_gradient_start}
                    defaultValue={page.color_primary ?? "#3b82f6"}
                    onChange={(v) => { up({ bottom_cta_bg_gradient_start: v }); }}
                  />
                  <ColorField
                    label={t("End")}
                    value={page.bottom_cta_bg_gradient_end}
                    defaultValue={page.color_gradient_end ?? "#8b5cf6"}
                    onChange={(v) => { up({ bottom_cta_bg_gradient_end: v }); }}
                  />
                </div>
              )}

              {page.bottom_cta_bg_type === "image" && (
                <div className="mt-2 space-y-3">
                  <ImageUpload
                    label={t("Background image")}
                    value={page.bottom_cta_bg_image ?? ""}
                    onChange={(url) => {
                      up(url ? { bottom_cta_bg_image: url, bottom_cta_bg_focal: page.bottom_cta_bg_focal ?? DEFAULT_FOCAL } : { bottom_cta_bg_image: url });
                    }}
                    pageId={page.id}
                  />
                  {page.bottom_cta_bg_image && (
                    <FocalPointPicker
                      image={page.bottom_cta_bg_image}
                      value={page.bottom_cta_bg_focal}
                      onChange={(f) => { up({ bottom_cta_bg_focal: f }); }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating CTA */}
      <div data-testid="cta-floating" className="space-y-3 border-t border-chrome-line-strong pt-5">
        <PanelEyebrow>{t("Floating CTA Button")}</PanelEyebrow>

        <ChromeSwitchRow
          label={t("Show floating CTA")}
          checked={page.show_floating_cta ?? false}
          onChange={(v) => { up({ show_floating_cta: v }); }}
          help={t("Fixed button in bottom-right corner")}
        />

        {page.show_floating_cta && (
          <div className="space-y-3">
            {/* Only relevant once the CTA is on. */}
            <ChromeSwitchRow
              label={t("Show on all pages")}
              checked={page.floating_cta_all_pages ?? false}
              onChange={(v) => { up({ floating_cta_all_pages: v }); }}
            />

            {/* Label + target are translatable (setT); type + style are page-only (up). */}
            <ButtonConfigEditor
              value={{
                label: tv("floating_cta_label"),
                type: normalizeActionType(page.floating_cta_type),
                target: tv("floating_cta_target"),
                style: normalizeButtonStyle(page.floating_cta_style),
              }}
              onChange={(patch) => {
                if (patch.label !== undefined) setT("floating_cta_label", patch.label);
                if (patch.target !== undefined) setT("floating_cta_target", patch.target);
                if (patch.type !== undefined) up({ floating_cta_type: patch.type });
                // Presence check: style: undefined means "clear → page default".
                if ("style" in patch) up({ floating_cta_style: patch.style });
              }}
              sections={visibleSections}
              showSubtitle={false}
              idPrefix="cta-floating_cta"
            />

            <FloatingCtaIconSwitch
              checked={page.floating_cta_social_icon ?? false}
              onChange={(v) => { up({ floating_cta_social_icon: v }); }}
              type={floatingAction.type}
              target={floatingAction.target}
            />
          </div>
        )}
      </div>
    </>
  );
}
