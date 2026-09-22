/**
 * @file FootbarEditor.tsx
 * @description "Footbar" — deep footer personalization: background, spacing &
 * width, layout & alignment, and text & borders. Every control defaults to
 * today's hardcoded footer look (see src/lib/public/footer-style.ts), so an
 * untouched page keeps rendering exactly as before. The two footer colors
 * (`color_footer` / `color_footer_text`) are MIRRORED here from the Colours
 * panel, not new fields — same page keys, same `ColorField`.
 */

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

const ALIGN_OPTIONS: { value: "left" | "center" | "right"; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

export function FootbarEditor({ page, storeApi }: FootbarEditorProps) {
  const up = (patch: Partial<Page>) => {
    storeApi.getState().updatePage(patch);
  };

  const bgType = page.footer_bg_type ?? "solid";

  return (
    <div className="space-y-4">
      {/* Background */}
      <PanelEyebrow>Background</PanelEyebrow>

      <FieldRow label="Background type" htmlFor="footer_bg_type">
        <Select
          value={bgType}
          onValueChange={(v) => { up({ footer_bg_type: v as Page["footer_bg_type"] }); }}
        >
          <SelectTrigger id="footer_bg_type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="solid">Solid color</SelectItem>
            <SelectItem value="gradient">Gradient</SelectItem>
            <SelectItem value="image">Image</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {bgType === "gradient" && (
        <div className="grid grid-cols-2 gap-2">
          <ColorField
            label="Gradient start"
            value={page.footer_gradient_start}
            defaultValue={page.color_primary ?? "#3b82f6"}
            onChange={(v) => { up({ footer_gradient_start: v }); }}
          />
          <ColorField
            label="Gradient end"
            value={page.footer_gradient_end}
            defaultValue={page.color_gradient_end ?? "#8b5cf6"}
            onChange={(v) => { up({ footer_gradient_end: v }); }}
          />
        </div>
      )}

      {bgType === "image" && (
        <div className="space-y-3">
          <ImageUpload
            label="Background image"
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
            label="Background image (mobile)"
            value={page.footer_bg_image_mobile ?? ""}
            onChange={(url) => { up({ footer_bg_image_mobile: url }); }}
            pageId={page.id}
          />
          <ChromeSlider
            label="Overlay darkness"
            help="Adjust the dark overlay to improve text readability over the image"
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
      <PanelEyebrow>Spacing & width</PanelEyebrow>

      <FieldRow label="Vertical padding" htmlFor="footer_padding_y">
        <Select
          value={page.footer_padding_y ?? "large"}
          onValueChange={(v) => { up({ footer_padding_y: v as Page["footer_padding_y"] }); }}
        >
          <SelectTrigger id="footer_padding_y">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">None</SelectItem>
            <SelectItem value="small">Small</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="large">Large</SelectItem>
            <SelectItem value="xlarge">Extra large</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label="Max width" htmlFor="footer_max_width">
        <Select
          value={page.footer_max_width ?? "normal"}
          onValueChange={(v) => { up({ footer_max_width: v as Page["footer_max_width"] }); }}
        >
          <SelectTrigger id="footer_max_width">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="narrow">Narrow</SelectItem>
            <SelectItem value="normal">Normal</SelectItem>
            <SelectItem value="wide">Wide</SelectItem>
            <SelectItem value="full">Full width</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label="Block spacing" htmlFor="footer_block_gap">
        <Select
          value={page.footer_block_gap ?? "normal"}
          onValueChange={(v) => { up({ footer_block_gap: v as Page["footer_block_gap"] }); }}
        >
          <SelectTrigger id="footer_block_gap">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="tight">Tight</SelectItem>
            <SelectItem value="normal">Normal</SelectItem>
            <SelectItem value="loose">Loose</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      {/* Layout & alignment */}
      <PanelEyebrow>Layout & alignment</PanelEyebrow>

      <FieldRow label="Business info columns" htmlFor="footer_columns">
        <ChromeSegmented
          ariaLabel="Business info columns"
          options={[
            { value: "1", label: "1 column" },
            { value: "2", label: "2 columns" },
          ]}
          value={page.footer_columns ?? "2"}
          onChange={(v) => { up({ footer_columns: v }); }}
        />
      </FieldRow>

      <FieldRow label="Business info alignment" htmlFor="footer_business_align">
        <ChromeSegmented
          ariaLabel="Business info alignment"
          options={ALIGN_OPTIONS}
          value={page.footer_business_align ?? "left"}
          onChange={(v) => { up({ footer_business_align: v }); }}
        />
      </FieldRow>

      <FieldRow label="Social links alignment" htmlFor="footer_social_align">
        <ChromeSegmented
          ariaLabel="Social links alignment"
          options={ALIGN_OPTIONS}
          value={page.footer_social_align ?? "center"}
          onChange={(v) => { up({ footer_social_align: v }); }}
        />
      </FieldRow>

      <FieldRow label="Footer links alignment" htmlFor="footer_links_align">
        <ChromeSegmented
          ariaLabel="Footer links alignment"
          options={ALIGN_OPTIONS}
          value={page.footer_links_align ?? "center"}
          onChange={(v) => { up({ footer_links_align: v }); }}
        />
      </FieldRow>

      <FieldRow label="Bottom bar alignment" htmlFor="footer_bottom_align">
        <ChromeSegmented
          ariaLabel="Bottom bar alignment"
          options={[
            { value: "split", label: "Split" },
            { value: "center", label: "Center" },
            { value: "left", label: "Left" },
          ]}
          value={page.footer_bottom_align ?? "split"}
          onChange={(v) => { up({ footer_bottom_align: v }); }}
        />
      </FieldRow>

      {/* Text & borders */}
      <PanelEyebrow>Text & borders</PanelEyebrow>

      <FieldRow label="Heading size" htmlFor="footer_heading_size">
        <Select
          value={page.footer_heading_size ?? "lg"}
          onValueChange={(v) => { up({ footer_heading_size: v as Page["footer_heading_size"] }); }}
        >
          <SelectTrigger id="footer_heading_size">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="sm">Small</SelectItem>
            <SelectItem value="md">Medium</SelectItem>
            <SelectItem value="lg">Large</SelectItem>
            <SelectItem value="xl">Extra large</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label="Body text size" htmlFor="footer_body_size">
        <ChromeSegmented
          ariaLabel="Body text size"
          options={[
            { value: "sm", label: "Small" },
            { value: "base", label: "Base" },
          ]}
          value={page.footer_body_size ?? "base"}
          onChange={(v) => { up({ footer_body_size: v }); }}
        />
      </FieldRow>

      <FieldRow label="Link style" htmlFor="footer_link_style">
        <Select
          value={page.footer_link_style ?? "hover-underline"}
          onValueChange={(v) => { up({ footer_link_style: v as Page["footer_link_style"] }); }}
        >
          <SelectTrigger id="footer_link_style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="underline">Always underlined</SelectItem>
            <SelectItem value="hover-underline">Underline on hover</SelectItem>
            <SelectItem value="plain">Plain (no underline)</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>

      <FieldRow label="Social icon shape" htmlFor="footer_social_icon_shape">
        <ChromeSegmented
          ariaLabel="Social icon shape"
          options={[
            { value: "circle", label: "Circle" },
            { value: "square", label: "Square" },
            { value: "rounded", label: "Rounded" },
          ]}
          value={page.footer_social_icon_shape ?? "circle"}
          onChange={(v) => { up({ footer_social_icon_shape: v }); }}
        />
      </FieldRow>

      <ChromeSwitchRow
        label="Top border"
        help="Border along the top edge of the footer"
        checked={page.footer_show_top_border !== false}
        onChange={(v) => { up({ footer_show_top_border: v }); }}
      />

      <ChromeSwitchRow
        label="Bottom divider"
        help="Divider line above the copyright row"
        checked={page.footer_show_bottom_divider !== false}
        onChange={(v) => { up({ footer_show_bottom_divider: v }); }}
      />

      {/* Colours — mirrors the Colours panel; same page fields, no new schema. */}
      <PanelEyebrow>Colours</PanelEyebrow>

      <div className="grid grid-cols-2 gap-2">
        <ColorField
          id="footbar_color_footer"
          label="Footer Background"
          value={page.color_footer}
          defaultValue="#1f2937"
          onChange={(v) => { up({ color_footer: v }); }}
        />
        <ColorField
          id="footbar_color_footer_text"
          label="Footer Text"
          value={page.color_footer_text}
          defaultValue="#ffffff"
          onChange={(v) => { up({ color_footer_text: v }); }}
        />
      </div>
    </div>
  );
}
