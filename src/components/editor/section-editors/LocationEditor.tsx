import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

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
      <div className="space-y-2">
        <Label htmlFor="venue-name">Venue Name</Label>
        <Input
          id="venue-name"
          value={str("venueName")}
          onChange={(e) => { onContentChange({ venueName: e.target.value }); }}
          placeholder="e.g., Dance Studio XYZ"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="address">Address</Label>
        <Input
          id="address"
          value={str("address")}
          onChange={(e) => { onContentChange({ address: e.target.value }); }}
          placeholder="123 Main Street"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="city">City</Label>
          <Input
            id="city"
            value={str("city")}
            onChange={(e) => { onContentChange({ city: e.target.value }); }}
            placeholder="City"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="country">Country</Label>
          <Input
            id="country"
            value={str("country")}
            onChange={(e) => { onContentChange({ country: e.target.value }); }}
            placeholder="Country"
          />
        </div>
      </div>
    </div>
  );
}
