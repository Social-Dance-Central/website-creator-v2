/**
 * @file ButtonConfigEditor.tsx
 * @description Shared editor for a button/CTA config — label, action type + target
 * (via LinkTargetField), style, optional subtitle, and optional animate tri-state.
 * The one control for editing a `ButtonConfig`; reused by the Button section editor
 * and the hero / Bottom / Floating CTAs so their button UIs can't drift. Reuse this
 * before hand-rolling button fields — see docs/editor-chrome-design-system.md.
 */
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { LinkTargetField, type LinkTargetOption } from "@/components/editor/shared/LinkTargetField";
import { normalizeActionType, normalizeButtonStyle, normalizeAnimate, type ButtonConfig, type ButtonStyle, type ButtonAnimate } from "@/schemas/button";

interface ButtonConfigEditorProps {
  value: ButtonConfig;
  onChange: (patch: Partial<ButtonConfig>) => void;
  sections?: LinkTargetOption[];
  /** Show the subtitle textarea. Defaults to true (Button section); hero hides it. */
  showSubtitle?: boolean;
  /** Show the per-button animation tri-state (Off / Default / On). Only section
   *  buttons expose it — the hero/Bottom/Floating CTAs disable via effect style. */
  showAnimate?: boolean;
  /** Prefix to keep input ids unique when several editors render on one panel. */
  idPrefix?: string;
}

/** Sentinel radio value for "follow the page default" animation state. */
const DEFAULT_ANIMATE = "page-default";

const ANIMATE_OPTIONS: { value: ButtonAnimate | typeof DEFAULT_ANIMATE; label: string }[] = [
  { value: "off", label: "Off" },
  { value: DEFAULT_ANIMATE, label: "Default" },
  { value: "on", label: "On" },
];

/** Sentinel radio value for "no per-button style" (button follows the page's
 *  global button style). Maps to `style: undefined` in the emitted patch. */
const PAGE_DEFAULT_STYLE = "page-default";

const STYLE_OPTIONS: { value: ButtonStyle | typeof PAGE_DEFAULT_STYLE; label: string }[] = [
  { value: PAGE_DEFAULT_STYLE, label: "Page default" },
  { value: "solid", label: "Solid" },
  { value: "outline", label: "Outline" },
  { value: "secondary", label: "Secondary" },
  { value: "gradient", label: "Gradient" },
];

/**
 * Standalone Button Style radio (the 4 canonical styles + a "Page default"
 * sentinel). Used inside {@link ButtonConfigEditor} and directly by surfaces
 * that keep their own label/type/target controls (Bottom + Floating CTA).
 * Selecting "Page default" calls onChange(undefined) — clear the stored field
 * so the button follows the page's global button_style.
 */
export function ButtonStyleField({
  value,
  onChange,
  idPrefix = "btn",
}: {
  value: ButtonStyle | undefined;
  onChange: (style: ButtonStyle | undefined) => void;
  idPrefix?: string;
}) {
  const { t } = useTranslation("editor");
  return (
    <FieldRow label={t("Button style")}>
      <RadioGroup
        value={value ?? PAGE_DEFAULT_STYLE}
        // "Page default" (or any non-canonical value) normalizes to undefined.
        onValueChange={(v) => { onChange(normalizeButtonStyle(v)); }}
        className="flex flex-wrap gap-4"
      >
        {STYLE_OPTIONS.map((opt) => (
          <div key={opt.value} className="flex items-center space-x-2">
            <RadioGroupItem value={opt.value} id={`${idPrefix}-style-${opt.value}`} />
            <Label htmlFor={`${idPrefix}-style-${opt.value}`} className="cursor-pointer">{t(opt.label)}</Label>
          </div>
        ))}
      </RadioGroup>
    </FieldRow>
  );
}

/**
 * Shared per-button editor controls (Label / Action Type / Target / Style /
 * Subtitle) used by the Button section editor, the Hero section editor, and the
 * CTA panel. Alignment is intentionally NOT here — it stays section-level.
 */
export function ButtonConfigEditor({
  value,
  onChange,
  sections,
  showSubtitle = true,
  showAnimate = false,
  idPrefix = "btn",
}: ButtonConfigEditorProps) {
  const { t } = useTranslation("editor");
  const type = value.type ?? "url";
  const target = value.target ?? "";

  return (
    <div className="space-y-4">
      <FieldRow label={t("Button label")} htmlFor={`${idPrefix}-label`}>
        <Input
          id={`${idPrefix}-label`}
          value={value.label ?? ""}
          onChange={(e) => { onChange({ label: e.target.value }); }}
          placeholder={t("e.g., Register Now")}
        />
      </FieldRow>

      <FieldRow label={t("Action")}>
        <LinkTargetField
          type={type}
          target={target}
          sections={sections ?? []}
          scrollType="scroll-to-section"
          idPrefix={idPrefix}
          onChange={({ type: nextType, target: nextTarget }) => {
            onChange({ type: normalizeActionType(nextType), target: nextTarget });
          }}
        />
      </FieldRow>

      {/* style: undefined ("Page default") is emitted as a PRESENT key — the
          write adapters treat it as an explicit clear → follow the page style. */}
      <ButtonStyleField
        value={value.style}
        onChange={(style) => { onChange({ style }); }}
        idPrefix={idPrefix}
      />

      {showAnimate && (
        <FieldRow label={t("Button animation")}>
          <ChromeSegmented
            // "Default" (or any non on/off value) normalizes to undefined = follow
            // the page "Animate by default" setting.
            options={ANIMATE_OPTIONS.map((opt) => ({ ...opt, label: t(opt.label) }))}
            value={value.animate ?? DEFAULT_ANIMATE}
            onChange={(v) => { onChange({ animate: normalizeAnimate(v) }); }}
            ariaLabel={t("Button animation")}
          />
        </FieldRow>
      )}

      {showSubtitle && (
        <FieldRow label={t("Subtitle (optional)")} htmlFor={`${idPrefix}-subtitle`}>
          <Textarea
            id={`${idPrefix}-subtitle`}
            value={value.subtitle ?? ""}
            onChange={(e) => { onChange({ subtitle: e.target.value }); }}
            placeholder={t("e.g., Ready to get started?")}
            rows={2}
          />
        </FieldRow>
      )}
    </div>
  );
}
