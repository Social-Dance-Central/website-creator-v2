import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";

interface LocationEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function LocationEditor({ content, onContentChange }: LocationEditorProps) {
  const str = (key: string): string => {
    const val = content[key];
    return typeof val === "string" ? val : "";
  };

  return (
    <div className="space-y-4">
      <FieldRow label="Venue Name">
        <Input
          value={str("venueName")}
          onChange={(e) => { onContentChange({ venueName: e.target.value }); }}
          placeholder="e.g., Dance Studio XYZ"
        />
      </FieldRow>

      <FieldRow label="Address">
        <Input
          value={str("address")}
          onChange={(e) => { onContentChange({ address: e.target.value }); }}
          placeholder="123 Main Street"
        />
      </FieldRow>

      <div className="grid grid-cols-2 gap-4">
        <FieldRow label="City">
          <Input
            value={str("city")}
            onChange={(e) => { onContentChange({ city: e.target.value }); }}
            placeholder="City"
          />
        </FieldRow>

        <FieldRow label="Country">
          <Input
            value={str("country")}
            onChange={(e) => { onContentChange({ country: e.target.value }); }}
            placeholder="Country"
          />
        </FieldRow>
      </div>
    </div>
  );
}
