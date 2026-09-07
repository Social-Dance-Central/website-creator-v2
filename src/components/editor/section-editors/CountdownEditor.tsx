import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FieldRow } from "@/components/editor/shared/FieldRow";

interface CountdownEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

type CountdownStyle = "cards" | "simple" | "flip" | "minimal" | "circles" | "underline";
type Alignment = "left" | "center" | "right";

const STYLES: Array<{ value: CountdownStyle; label: string }> = [
  { value: "cards", label: "Cards" },
  { value: "simple", label: "Simple" },
  { value: "flip", label: "Flip" },
  { value: "minimal", label: "Minimal" },
  { value: "circles", label: "Circles" },
  { value: "underline", label: "Underline" },
];

const ALIGNMENTS: Array<{ value: Alignment; label: string }> = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

export default function CountdownEditor({ content, onContentChange }: CountdownEditorProps) {
  const targetDate = typeof content.countdownTargetDate === "string" ? content.countdownTargetDate : "";
  const targetTime = typeof content.countdownTargetTime === "string" ? content.countdownTargetTime : "00:00";
  const expiredText = typeof content.countdownExpiredText === "string" ? content.countdownExpiredText : "Event Started!";
  const style: CountdownStyle = content.countdownStyle === "cards" || content.countdownStyle === "simple" || content.countdownStyle === "flip" || content.countdownStyle === "minimal" || content.countdownStyle === "circles" || content.countdownStyle === "underline" ? content.countdownStyle : "cards";
  const alignment: Alignment = content.countdownAlignment === "left" || content.countdownAlignment === "right" ? content.countdownAlignment : "center";

  return (
    <div className="space-y-4">
      <FieldRow label="Target Date">
        <Input
          type="date"
          value={targetDate}
          onChange={(e) => {
            onContentChange({ countdownTargetDate: e.target.value });
          }}
        />
      </FieldRow>

      <FieldRow label="Target Time" help="Optional — defaults to midnight (00:00)">
        <Input
          type="time"
          value={targetTime}
          onChange={(e) => {
            onContentChange({ countdownTargetTime: e.target.value });
          }}
        />
      </FieldRow>

      <FieldRow label="Expired Message" help="Shown when the countdown reaches zero">
        <Textarea
          value={expiredText}
          onChange={(e) => {
            onContentChange({ countdownExpiredText: e.target.value });
          }}
          placeholder="Event Started!"
          rows={2}
        />
      </FieldRow>

      <FieldRow label="Display Style">
        <RadioGroup
          value={style}
          onValueChange={(v) => {
            onContentChange({ countdownStyle: v });
          }}
          className="grid grid-cols-2 gap-2"
        >
          {STYLES.map(({ value, label }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`style-${value}`} />
              <Label htmlFor={`style-${value}`} className="font-normal cursor-pointer">
                {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </FieldRow>

      <FieldRow label="Alignment">
        <RadioGroup
          value={alignment}
          onValueChange={(v) => {
            onContentChange({ countdownAlignment: v });
          }}
          className="flex gap-4"
        >
          {ALIGNMENTS.map(({ value, label }) => (
            <div key={value} className="flex items-center space-x-2">
              <RadioGroupItem value={value} id={`align-${value}`} />
              <Label htmlFor={`align-${value}`} className="font-normal cursor-pointer">
                {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </FieldRow>
    </div>
  );
}
