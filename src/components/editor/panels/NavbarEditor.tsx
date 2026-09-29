/**
 * @file NavbarEditor.tsx
 * @description The "Navbar" sub-section of the Branding panel — full navbar
 * personalisation: layout & sizing, an optional navbar CTA button, nav-specific
 * link typography, and extra colours/states. All controls write flat `nav_*`
 * fields on the page; the runtime resolves + defaults them via
 * `buildNavbarProps` (src/lib/public/navbar-config.ts) and `NavigationHeader`.
 *
 * Nav Background / Text COLOURS live in the Colours section (color_nav /
 * color_nav_text) and the site fonts in Typography — this section only ADDS the
 * navbar-specific knobs, it doesn't relocate those.
 */
import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ColorField } from "@/components/editor/shared/ColorField";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { LinkTargetField } from "@/components/editor/shared/LinkTargetField";
import { Input } from "@/components/ui/input";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface NavbarEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function NavbarEditor({ page, storeApi }: NavbarEditorProps) {
  const { t } = useTranslation("editor");

  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  const ctaEnabled = page.nav_show_cta === true;

  return (
    <div className="space-y-4">
      {/* ── Layout & sizing ─────────────────────────────────────────────── */}
      <PanelEyebrow>{t("Layout & sizing")}</PanelEyebrow>

      <FieldRow label={t("Layout")} htmlFor="nav_layout">
        <Select
          value={page.nav_layout ?? "left"}
          onValueChange={(v) => { up({ nav_layout: v as Page["nav_layout"] }); }}
        >
          <SelectTrigger id="nav_layout">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="left">{t("Logo left, links right")}</SelectItem>
            <SelectItem value="centered">{t("Logo left, links centered")}</SelectItem>
            <SelectItem value="split">{t("Logo centered, links split")}</SelectItem>
            <SelectItem value="stacked">{t("Logo stacked on top of links")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <ChromeSwitchRow
        label={t("Sticky navbar")}
        checked={page.nav_sticky !== false}
        onChange={(on) => { up({ nav_sticky: on }); }}
        help={t("Keep the navbar pinned to the top as the visitor scrolls.")}
      />

      <ChromeSwitchRow
        label={t("Bottom border")}
        checked={page.nav_show_border !== false}
        onChange={(on) => { up({ nav_show_border: on }); }}
        help={t("A subtle hairline separating the navbar from the page.")}
      />

      <FieldRow label={t("Bar height")} htmlFor="nav_height">
        <ChromeSegmented
          ariaLabel={t("Bar height")}
          value={page.nav_height ?? "normal"}
          onChange={(v) => { up({ nav_height: v }); }}
          options={[
            { value: "compact", label: t("Compact") },
            { value: "normal", label: t("Normal") },
            { value: "tall", label: t("Tall") },
          ]}
        />
      </FieldRow>

      <FieldRow label={t("Width")} htmlFor="nav_width">
        <ChromeSegmented
          ariaLabel={t("Navbar width")}
          value={page.nav_width ?? "contained"}
          onChange={(v) => { up({ nav_width: v }); }}
          options={[
            { value: "contained", label: t("Contained") },
            { value: "full", label: t("Full width") },
          ]}
        />
      </FieldRow>

      <ChromeSlider
        label={t("Logo height")}
        value={page.nav_logo_height ?? 40}
        onChange={(v) => { up({ nav_logo_height: v }); }}
        min={16}
        max={96}
        step={2}
        unit="px"
      />

      <ChromeSlider
        label={t("Background opacity")}
        value={page.nav_background_opacity ?? 90}
        onChange={(v) => { up({ nav_background_opacity: v }); }}
        min={0}
        max={100}
        step={5}
        unit="%"
        help={t("Lower it for a see-through navbar over the hero.")}
      />

      {/* ── CTA button ──────────────────────────────────────────────────── */}
      <PanelEyebrow>{t("CTA button")}</PanelEyebrow>

      <ChromeSwitchRow
        label={t("Show CTA button")}
        checked={ctaEnabled}
        onChange={(on) => { up({ nav_show_cta: on }); }}
        help={t("Adds a call-to-action button on the right of the navbar.")}
      />

      {ctaEnabled && (
        <>
          <FieldRow label={t("CTA label")} htmlFor="nav_cta_label">
            <Input
              id="nav_cta_label"
              value={page.nav_cta_label ?? ""}
              onChange={(e) => { up({ nav_cta_label: e.target.value }); }}
              placeholder={t("Get tickets")}
            />
          </FieldRow>

          <FieldRow label={t("CTA link")} htmlFor="nav_cta_target">
            <LinkTargetField
              idPrefix="nav_cta"
              type={page.nav_cta_type ?? "url"}
              target={page.nav_cta_target ?? ""}
              sections={page.sections ?? []}
              onChange={({ type, target }) => { up({ nav_cta_type: type, nav_cta_target: target }); }}
            />
          </FieldRow>

          <FieldRow label={t("CTA style")} htmlFor="nav_cta_style">
            <ChromeSegmented
              ariaLabel={t("CTA style")}
              value={page.nav_cta_style ?? "solid"}
              onChange={(v) => { up({ nav_cta_style: v }); }}
              options={[
                { value: "solid", label: t("Solid") },
                { value: "outline", label: t("Outline") },
              ]}
            />
          </FieldRow>

          <div className="grid grid-cols-2 gap-2">
            <ColorField
              id="color_nav_cta"
              label={page.nav_cta_style === "outline" ? t("CTA colour") : t("CTA background")}
              value={page.color_nav_cta}
              defaultValue={page.color_primary ?? "#1B62F3"}
              onChange={(v) => { up({ color_nav_cta: v }); }}
              allowUnset
              placeholder={t("Auto (primary)")}
            />
            {page.nav_cta_style !== "outline" && (
              <ColorField
                id="color_nav_cta_text"
                label={t("CTA text")}
                value={page.color_nav_cta_text}
                defaultValue={page.color_nav ?? "#0F172A"}
                onChange={(v) => { up({ color_nav_cta_text: v }); }}
                allowUnset
                placeholder={t("Auto (nav bg)")}
              />
            )}
          </div>
        </>
      )}

      {/* ── Typography ──────────────────────────────────────────────────── */}
      <PanelEyebrow>{t("Link typography")}</PanelEyebrow>

      <FieldRow
        label={t("Link font")}
        htmlFor="nav_font"
        help={t("Optional. Leave blank to inherit the site body font (Typography).")}
      >
        <Input
          id="nav_font"
          value={page.nav_font ?? ""}
          onChange={(e) => { up({ nav_font: e.target.value }); }}
          placeholder={t("Inherit body font")}
        />
      </FieldRow>

      <FieldRow label={t("Link weight")} htmlFor="nav_link_weight">
        <ChromeSegmented
          ariaLabel={t("Link weight")}
          value={page.nav_link_weight ?? "medium"}
          onChange={(v) => { up({ nav_link_weight: v }); }}
          options={[
            { value: "normal", label: t("Regular") },
            { value: "medium", label: t("Medium") },
            { value: "semibold", label: t("Semibold") },
            { value: "bold", label: t("Bold") },
          ]}
        />
      </FieldRow>

      <ChromeSlider
        label={t("Link size")}
        value={page.nav_link_size ?? 16}
        onChange={(v) => { up({ nav_link_size: v }); }}
        min={11}
        max={24}
        step={1}
        unit="px"
      />

      <ChromeSlider
        label={t("Letter spacing")}
        value={page.nav_link_letter_spacing ?? 0}
        onChange={(v) => { up({ nav_link_letter_spacing: v }); }}
        min={0}
        max={4}
        step={0.5}
        unit="px"
      />

      <ChromeSwitchRow
        label={t("Uppercase links")}
        checked={page.nav_link_uppercase === true}
        onChange={(on) => { up({ nav_link_uppercase: on }); }}
      />

      {/* ── Colours & states ────────────────────────────────────────────── */}
      <PanelEyebrow>{t("Colours & states")}</PanelEyebrow>

      <ColorField
        id="color_nav_hover"
        label={t("Link hover colour")}
        value={page.color_nav_hover}
        defaultValue={page.color_nav_text ?? "#FFFFFF"}
        onChange={(v) => { up({ color_nav_hover: v }); }}
        allowUnset
        placeholder={t("Auto (dim on hover)")}
      />

      <ChromeSwitchRow
        label={t("Scroll progress bar")}
        checked={page.nav_show_progress !== false}
        onChange={(on) => { up({ nav_show_progress: on }); }}
        help={t("The thin reading-progress line along the bottom of the navbar.")}
      />

      {page.nav_show_progress !== false && (
        <ColorField
          id="color_nav_progress"
          label={t("Progress bar colour")}
          value={page.color_nav_progress}
          defaultValue={page.color_primary ?? "#1B62F3"}
          onChange={(v) => { up({ color_nav_progress: v }); }}
          allowUnset
          placeholder={t("Auto (primary)")}
        />
      )}
    </div>
  );
}
