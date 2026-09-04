import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { LinkTargetField, type LinkTargetOption } from "@/components/editor/shared/LinkTargetField";
import { normalizeActionType, normalizeButtonStyle, type ButtonConfig, type ButtonStyle } from "@/schemas/button";

interface ButtonConfigEditorProps {
  value: ButtonConfig;
  onChange: (patch: Partial<ButtonConfig>) => void;
  sections?: LinkTargetOption[];
  /** Show the subtitle textarea. Defaults to true (Button section); hero hides it. */
  showSubtitle?: boolean;
  /** Prefix to keep input ids unique when several editors render on one panel. */
  idPrefix?: string;
}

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
 * Shared per-button editor controls (Label / Action Type / Target / Style /
 * Subtitle) used by the Button section editor, the Hero section editor, and the
 * CTA panel. Alignment is intentionally NOT here — it stays section-level.
 */
export function ButtonConfigEditor({
  value,
  onChange,
  sections,
  showSubtitle = true,
  idPrefix = "btn",
}: ButtonConfigEditorProps) {
  const type = value.type ?? "url";
  const style = value.style ?? PAGE_DEFAULT_STYLE;
  const target = value.target ?? "";

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-label`}>Button Label</Label>
        <Input
          id={`${idPrefix}-label`}
          value={value.label ?? ""}
          onChange={(e) => { onChange({ label: e.target.value }); }}
          placeholder="e.g., Register Now"
        />
      </div>

      <div className="space-y-2">
        <Label>Action</Label>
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
      </div>

      <div className="space-y-2">
        <Label>Button Style</Label>
        <RadioGroup
          value={style}
          // "Page default" (or any non-canonical value) normalizes to undefined,
          // which the write adapters emit as an explicit clear → the button goes
          // back to following the page's global button style.
          onValueChange={(v) => { onChange({ style: normalizeButtonStyle(v) }); }}
          className="flex flex-wrap gap-4"
        >
          {STYLE_OPTIONS.map((opt) => (
            <div key={opt.value} className="flex items-center space-x-2">
              <RadioGroupItem value={opt.value} id={`${idPrefix}-style-${opt.value}`} />
              <Label htmlFor={`${idPrefix}-style-${opt.value}`} className="cursor-pointer">{opt.label}</Label>
            </div>
          ))}
        </RadioGroup>
      </div>

      {showSubtitle && (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-subtitle`}>Subtitle (optional)</Label>
          <Textarea
            id={`${idPrefix}-subtitle`}
            value={value.subtitle ?? ""}
            onChange={(e) => { onChange({ subtitle: e.target.value }); }}
            placeholder="e.g., Ready to get started?"
            rows={2}
          />
        </div>
      )}
    </div>
  );
}
