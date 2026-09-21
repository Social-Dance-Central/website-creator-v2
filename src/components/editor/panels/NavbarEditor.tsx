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
  const up = (updates: Partial<Page>) => {
    storeApi.getState().updatePage(updates);
  };

  const ctaEnabled = page.nav_show_cta === true;

  return (
    <div className="space-y-4">
      {/* ── Layout & sizing ─────────────────────────────────────────────── */}
      <PanelEyebrow>Layout & sizing</PanelEyebrow>

      <ChromeSwitchRow
        label="Sticky navbar"
        checked={page.nav_sticky !== false}
        onChange={(on) => { up({ nav_sticky: on }); }}
        help="Keep the navbar pinned to the top as the visitor scrolls."
      />

      <ChromeSwitchRow
        label="Bottom border"
        checked={page.nav_show_border !== false}
        onChange={(on) => { up({ nav_show_border: on }); }}
        help="A subtle hairline separating the navbar from the page."
      />

      <FieldRow label="Bar height" htmlFor="nav_height">
        <ChromeSegmented
          ariaLabel="Bar height"
          value={page.nav_height ?? "normal"}
          onChange={(v) => { up({ nav_height: v }); }}
          options={[
            { value: "compact", label: "Compact" },
            { value: "normal", label: "Normal" },
            { value: "tall", label: "Tall" },
          ]}
        />
      </FieldRow>

      <FieldRow label="Width" htmlFor="nav_width">
        <ChromeSegmented
          ariaLabel="Navbar width"
          value={page.nav_width ?? "contained"}
          onChange={(v) => { up({ nav_width: v }); }}
          options={[
            { value: "contained", label: "Contained" },
            { value: "full", label: "Full width" },
          ]}
        />
      </FieldRow>

      <ChromeSlider
        label="Logo height"
        value={page.nav_logo_height ?? 40}
        onChange={(v) => { up({ nav_logo_height: v }); }}
        min={16}
        max={96}
        step={2}
        unit="px"
      />

      <ChromeSlider
        label="Background opacity"
        value={page.nav_background_opacity ?? 90}
        onChange={(v) => { up({ nav_background_opacity: v }); }}
        min={0}
        max={100}
        step={5}
        unit="%"
        help="Lower it for a see-through navbar over the hero."
      />

      {/* ── CTA button ──────────────────────────────────────────────────── */}
      <PanelEyebrow>CTA button</PanelEyebrow>

      <ChromeSwitchRow
        label="Show CTA button"
        checked={ctaEnabled}
        onChange={(on) => { up({ nav_show_cta: on }); }}
        help="Adds a call-to-action button on the right of the navbar."
      />

      {ctaEnabled && (
        <>
          <FieldRow label="CTA label" htmlFor="nav_cta_label">
            <Input
              id="nav_cta_label"
              value={page.nav_cta_label ?? ""}
              onChange={(e) => { up({ nav_cta_label: e.target.value }); }}
              placeholder="Get tickets"
            />
          </FieldRow>

          <FieldRow label="CTA link" htmlFor="nav_cta_target">
            <LinkTargetField
              idPrefix="nav_cta"
              type={page.nav_cta_type ?? "url"}
              target={page.nav_cta_target ?? ""}
              sections={page.sections ?? []}
              scrollType="scroll-to-section"
              onChange={({ type, target }) => { up({ nav_cta_type: type, nav_cta_target: target }); }}
            />
          </FieldRow>

          <FieldRow label="CTA style" htmlFor="nav_cta_style">
            <ChromeSegmented
              ariaLabel="CTA style"
              value={page.nav_cta_style ?? "solid"}
              onChange={(v) => { up({ nav_cta_style: v }); }}
              options={[
                { value: "solid", label: "Solid" },
                { value: "outline", label: "Outline" },
              ]}
            />
          </FieldRow>

          <div className="grid grid-cols-2 gap-2">
            <ColorField
              id="nav_cta_bg_color"
              label={page.nav_cta_style === "outline" ? "CTA colour" : "CTA background"}
              value={page.nav_cta_bg_color}
              defaultValue={page.color_primary ?? "#1B62F3"}
              onChange={(v) => { up({ nav_cta_bg_color: v }); }}
              allowUnset
              placeholder="Auto (primary)"
            />
            {page.nav_cta_style !== "outline" && (
              <ColorField
                id="nav_cta_text_color"
                label="CTA text"
                value={page.nav_cta_text_color}
                defaultValue={page.color_nav ?? "#0F172A"}
                onChange={(v) => { up({ nav_cta_text_color: v }); }}
                allowUnset
                placeholder="Auto (nav bg)"
              />
            )}
          </div>
        </>
      )}

      {/* ── Typography ──────────────────────────────────────────────────── */}
      <PanelEyebrow>Link typography</PanelEyebrow>

      <FieldRow
        label="Link font"
        htmlFor="nav_font"
        help="Optional. Leave blank to inherit the site body font (Typography)."
      >
        <Input
          id="nav_font"
          value={page.nav_font ?? ""}
          onChange={(e) => { up({ nav_font: e.target.value }); }}
          placeholder="Inherit body font"
        />
      </FieldRow>

      <FieldRow label="Link weight" htmlFor="nav_link_weight">
        <ChromeSegmented
          ariaLabel="Link weight"
          value={page.nav_link_weight ?? "medium"}
          onChange={(v) => { up({ nav_link_weight: v }); }}
          options={[
            { value: "normal", label: "Regular" },
            { value: "medium", label: "Medium" },
            { value: "semibold", label: "Semibold" },
            { value: "bold", label: "Bold" },
          ]}
        />
      </FieldRow>

      <ChromeSlider
        label="Link size"
        value={page.nav_link_size ?? 16}
        onChange={(v) => { up({ nav_link_size: v }); }}
        min={11}
        max={24}
        step={1}
        unit="px"
      />

      <ChromeSlider
        label="Letter spacing"
        value={page.nav_link_letter_spacing ?? 0}
        onChange={(v) => { up({ nav_link_letter_spacing: v }); }}
        min={0}
        max={4}
        step={0.5}
        unit="px"
      />

      <ChromeSwitchRow
        label="Uppercase links"
        checked={page.nav_link_uppercase === true}
        onChange={(on) => { up({ nav_link_uppercase: on }); }}
      />

      {/* ── Colours & states ────────────────────────────────────────────── */}
      <PanelEyebrow>Colours & states</PanelEyebrow>

      <ColorField
        id="nav_link_hover_color"
        label="Link hover colour"
        value={page.nav_link_hover_color}
        defaultValue={page.color_nav_text ?? "#FFFFFF"}
        onChange={(v) => { up({ nav_link_hover_color: v }); }}
        allowUnset
        placeholder="Auto (dim on hover)"
      />

      <ChromeSwitchRow
        label="Scroll progress bar"
        checked={page.nav_show_progress !== false}
        onChange={(on) => { up({ nav_show_progress: on }); }}
        help="The thin reading-progress line along the bottom of the navbar."
      />

      {page.nav_show_progress !== false && (
        <ColorField
          id="nav_progress_color"
          label="Progress bar colour"
          value={page.nav_progress_color}
          defaultValue={page.color_primary ?? "#1B62F3"}
          onChange={(v) => { up({ nav_progress_color: v }); }}
          allowUnset
          placeholder="Auto (primary)"
        />
      )}
    </div>
  );
}
