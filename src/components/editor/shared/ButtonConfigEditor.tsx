import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { normalizeActionType, normalizeButtonStyle, type ButtonConfig, type ButtonStyle } from "@/schemas/button";

interface ButtonConfigEditorProps {
  value: ButtonConfig;
  onChange: (patch: Partial<ButtonConfig>) => void;
  sections?: { id: string; label: string }[];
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
        <Label htmlFor={`${idPrefix}-type`}>Action Type</Label>
        <Select value={type} onValueChange={(v) => { onChange({ type: normalizeActionType(v) }); }}>
          <SelectTrigger id={`${idPrefix}-type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="url">Open URL</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="scroll-to-section">Scroll to Section</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-target`}>
          {type === "url" ? "Target URL" : type === "whatsapp" ? "WhatsApp Number" : "Section"}
        </Label>
        {type === "scroll-to-section" && sections && sections.length > 0 ? (
          <Select
            value={target}
            onValueChange={(v) => { onChange({ target: v ?? "" }); }}
          >
            <SelectTrigger id={`${idPrefix}-target`}>
              <SelectValue placeholder="Select a section">
                {(v) => {
                  // base-ui renders the raw value (the section UUID) by default;
                  // resolve it to the section's label instead.
                  const found = sections.find((s) => s.id === v);
                  return found ? found.label : "Select a section";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sections.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <>
            <Input
              id={`${idPrefix}-target`}
              value={target}
              onChange={(e) => { onChange({ target: e.target.value }); }}
              placeholder={type === "url" ? "https://example.com" : type === "whatsapp" ? "+1234567890" : "section-id"}
            />
            {type === "whatsapp" && (
              <p className="text-xs text-muted-foreground">Include country code</p>
            )}
          </>
        )}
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
