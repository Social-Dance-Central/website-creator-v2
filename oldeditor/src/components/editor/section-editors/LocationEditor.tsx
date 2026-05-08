import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

interface LocationEditorProps {
  venueName?: string;
  address?: string;
  city?: string;
  country?: string;
  onChange: (field: string, value: string) => void;
}

export const LocationEditor = ({ venueName = "", address = "", city = "", country = "", onChange }: LocationEditorProps) => {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="venue-name">Venue Name</Label>
        <Input
          id="venue-name"
          value={venueName}
          onChange={(e) => onChange("venueName", e.target.value)}
          placeholder="e.g., Dance Studio XYZ"
        />
      </div>
      
      <div className="space-y-2">
        <Label htmlFor="address">Address</Label>
        <Input
          id="address"
          value={address}
          onChange={(e) => onChange("address", e.target.value)}
          placeholder="123 Main Street"
        />
      </div>
      
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="city">City</Label>
          <Input
            id="city"
            value={city}
            onChange={(e) => onChange("city", e.target.value)}
            placeholder="City"
          />
        </div>
        
        <div className="space-y-2">
          <Label htmlFor="country">Country</Label>
          <Input
            id="country"
            value={country}
            onChange={(e) => onChange("country", e.target.value)}
            placeholder="Country"
          />
        </div>
      </div>
    </div>
  );
};
