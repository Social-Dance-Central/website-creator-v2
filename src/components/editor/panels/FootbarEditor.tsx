/**
 * @file FootbarEditor.tsx
 * @description "Footbar" — deep footer personalization: background, spacing &
 * width, layout & alignment, and text & borders. Every control defaults to
 * today's hardcoded footer look (see src/lib/public/footer-style.ts), so an
 * untouched page keeps rendering exactly as before. The two footer colors
 * (`color_footer` / `color_footer_text`) are MIRRORED here from the Colours
 * panel, not new fields — same page keys, same `ColorField`.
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
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { ColorField } from "@/components/editor/shared/ColorField";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { FocalPointPicker } from "@/components/editor/shared/FocalPointPicker";
import { PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { DEFAULT_FOCAL } from "@/lib/public/focal-point";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store";

interface FootbarEditorProps {
  page: Page;
  storeApi: EditorStoreApi;
}

export function FootbarEditor({ page, storeApi }: FootbarEditorProps) {
  const { t } = useTranslation("editor");

  const up = (patch: Partial<Page>) => {
    storeApi.getState().updatePage(patch);
  };

  const bgType = page.footer_bg_type ?? "solid";

  const ALIGN_OPTIONS: { value: "left" | "center" | "right"; label: string }[] = [
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];

  return (
    <div className="space-y-4">
      {/* Background */}
      <PanelEyebrow>{t("Background")}</PanelEyebrow>

      <FieldRow label={t("Background type")} htmlFor="footer_bg_type">
        <Select
          value={bgType}
          onValueChange={(v) => { up({ footer_bg_type: v as Page["footer_bg_type"] }); }}
        >
          <SelectTrigger id="footer_bg_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">{t("Solid color")}</SelectItem>
            <SelectItem value="gradient">{t("Gradient")}</SelectItem>
            <SelectItem value="image">{t("Image")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Footer colours — mirror the Colours panel (same page fields, no new schema). */}
      <div className="grid grid-cols-2 gap-2">
        <ColorField
          id="footbar_color_footer"
          label={t("Footer Background")}
          value={page.color_footer}
          defaultValue="#1f2937"
          onChange={(v) => { up({ color_footer: v }); }}
        />
        <ColorField
          id="footbar_color_footer_text"
          label={t("Footer Text")}
          value={page.color_footer_text}
          defaultValue="#ffffff"
          onChange={(v) => { up({ color_footer_text: v }); }}
        />
      </div>

      {bgType === "gradient" && (
        <div className="grid grid-cols-2 gap-2">
          <ColorField
            label={t("Gradient start")}
            value={page.footer_gradient_start}
            defaultValue={page.color_primary ?? "#3b82f6"}
            onChange={(v) => { up({ footer_gradient_start: v }); }}
          />
          <ColorField
            label={t("Gradient end")}
            value={page.footer_gradient_end}
            defaultValue={page.color_gradient_end ?? "#8b5cf6"}
            onChange={(v) => { up({ footer_gradient_end: v }); }}
          />
        </div>
      )}

      {bgType === "image" && (
        <div className="space-y-3">
          <ImageUpload
            label={t("Background image")}
            value={page.footer_bg_image ?? ""}
            onChange={(url) => {
              up(
                url
                  ? { footer_bg_image: url, footer_bg_focal: page.footer_bg_focal ?? DEFAULT_FOCAL }
                  : { footer_bg_image: url },
              );
            }}
            pageId={page.id}
          />
          {page.footer_bg_image && (
            <FocalPointPicker
              image={page.footer_bg_image}
              value={page.footer_bg_focal}
              onChange={(f) => { up({ footer_bg_focal: f }); }}
            />
          )}
          <ImageUpload
            label={t("Background image (mobile)")}
            value={page.footer_bg_image_mobile ?? ""}
            onChange={(url) => { up({ footer_bg_image_mobile: url }); }}
            pageId={page.id}
          />
          <ChromeSlider
            label={t("Overlay darkness")}
            help={t("Adjust the dark overlay to improve text readability over the image")}
            value={Math.round((page.footer_overlay_opacity ?? 0) * 100)}
            onChange={(v) => { up({ footer_overlay_opacity: v / 100 }); }}
            min={0}
            max={100}
            step={5}
            unit="%"
          />
        </div>
      )}

      {/* Spacing & width */}
      <PanelEyebrow>{t("Spacing & width")}</PanelEyebrow>

      <FieldRow label={t("Vertical padding")} htmlFor="footer_padding_y">
        <Select
          value={page.footer_padding_y ?? "large"}
          onValueChange={(v) => { up({ footer_padding_y: v as Page["footer_padding_y"] }); }}
        >
          <SelectTrigger id="footer_padding_y">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("None")}</SelectItem>
            <SelectItem value="small">{t("Small")}</SelectItem>
            <SelectItem value="medium">{t("Medium")}</SelectItem>
            <SelectItem value="large">{t("Large")}</SelectItem>
            <SelectItem value="xlarge">{t("Extra large")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Max width")} htmlFor="footer_max_width">
        <Select
          value={page.footer_max_width ?? "normal"}
          onValueChange={(v) => { up({ footer_max_width: v as Page["footer_max_width"] }); }}
        >
          <SelectTrigger id="footer_max_width">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="narrow">{t("Narrow")}</SelectItem>
            <SelectItem value="normal">{t("Normal")}</SelectItem>
            <SelectItem value="wide">{t("Wide")}</SelectItem>
            <SelectItem value="full">{t("Full width")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Block spacing")} htmlFor="footer_block_gap">
        <Select
          value={page.footer_block_gap ?? "normal"}
          onValueChange={(v) => { up({ footer_block_gap: v as Page["footer_block_gap"] }); }}
        >
          <SelectTrigger id="footer_block_gap">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="tight">{t("Tight")}</SelectItem>
            <SelectItem value="normal">{t("Normal")}</SelectItem>
            <SelectItem value="loose">{t("Loose")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Layout & alignment */}
      <PanelEyebrow>{t("Layout & alignment")}</PanelEyebrow>

      <FieldRow label={t("Business info columns")} htmlFor="footer_columns">
        <ChromeSegmented
          ariaLabel={t("Business info columns")}
          options={[
            { value: "1", label: t("1 column") },
            { value: "2", label: t("2 columns") },
          ]}
          value={page.footer_columns ?? "2"}
          onChange={(v) => { up({ footer_columns: v }); }}
        />
      </FieldRow>

      <FieldRow label={t("Business info alignment")} htmlFor="footer_business_align">
        <ChromeSegmented
          ariaLabel={t("Business info alignment")}
          options={ALIGN_OPTIONS}
          value={page.footer_business_align ?? "left"}
          onChange={(v) => { up({ footer_business_align: v }); }}
        />
      </FieldRow>

      <FieldRow label={t("Social links alignment")} htmlFor="footer_social_align">
        <ChromeSegmented
          ariaLabel={t("Social links alignment")}
          options={ALIGN_OPTIONS}
          value={page.footer_social_align ?? "center"}
          onChange={(v) => { up({ footer_social_align: v }); }}
        />
      </FieldRow>

      <FieldRow label={t("Footer links alignment")} htmlFor="footer_links_align">
        <ChromeSegmented
          ariaLabel={t("Footer links alignment")}
          options={ALIGN_OPTIONS}
          value={page.footer_links_align ?? "center"}
          onChange={(v) => { up({ footer_links_align: v }); }}
        />
      </FieldRow>

      <FieldRow label={t("Bottom bar alignment")} htmlFor="footer_bottom_align">
        <ChromeSegmented
          ariaLabel={t("Bottom bar alignment")}
          options={[
            { value: "split", label: t("Split") },
            { value: "center", label: t("Center") },
            { value: "left", label: t("Left") },
          ]}
          value={page.footer_bottom_align ?? "split"}
          onChange={(v) => { up({ footer_bottom_align: v }); }}
        />
      </FieldRow>

      {/* Text & borders */}
      <PanelEyebrow>{t("Text & borders")}</PanelEyebrow>

      <FieldRow label={t("Heading size")} htmlFor="footer_heading_size">
        <Select
          value={page.footer_heading_size ?? "lg"}
          onValueChange={(v) => { up({ footer_heading_size: v as Page["footer_heading_size"] }); }}
        >
          <SelectTrigger id="footer_heading_size">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sm">{t("Small")}</SelectItem>
            <SelectItem value="md">{t("Medium")}</SelectItem>
            <SelectItem value="lg">{t("Large")}</SelectItem>
            <SelectItem value="xl">{t("Extra large")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Body text size")} htmlFor="footer_body_size">
        <ChromeSegmented
          ariaLabel={t("Body text size")}
          options={[
            { value: "sm", label: t("Small") },
            { value: "base", label: t("Base") },
          ]}
          value={page.footer_body_size ?? "base"}
          onChange={(v) => { up({ footer_body_size: v }); }}
        />
      </FieldRow>

      <FieldRow label={t("Link style")} htmlFor="footer_link_style">
        <Select
          value={page.footer_link_style ?? "hover-underline"}
          onValueChange={(v) => { up({ footer_link_style: v as Page["footer_link_style"] }); }}
        >
          <SelectTrigger id="footer_link_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="underline">{t("Always underlined")}</SelectItem>
            <SelectItem value="hover-underline">{t("Underline on hover")}</SelectItem>
            <SelectItem value="plain">{t("Plain (no underline)")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label={t("Social icon shape")} htmlFor="footer_social_icon_shape">
        <ChromeSegmented
          ariaLabel={t("Social icon shape")}
          options={[
            { value: "circle", label: t("Circle") },
            { value: "square", label: t("Square") },
            { value: "rounded", label: t("Rounded") },
          ]}
          value={page.footer_social_icon_shape ?? "circle"}
          onChange={(v) => { up({ footer_social_icon_shape: v }); }}
        />
      </FieldRow>

      <ChromeSwitchRow
        label={t("Top border")}
        help={t("Border along the top edge of the footer")}
        checked={page.footer_show_top_border !== false}
        onChange={(v) => { up({ footer_show_top_border: v }); }}
      />

      <ChromeSwitchRow
        label={t("Bottom divider")}
        help={t("Divider line above the copyright row")}
        checked={page.footer_show_bottom_divider !== false}
        onChange={(v) => { up({ footer_show_bottom_divider: v }); }}
      />
    </div>
  );
}
