import { MapPin, Navigation } from "lucide-react";

interface LocationSectionProps {
  venueName?: string;
  address?: string;
  city?: string;
  country?: string;
}

export default function LocationSection({ venueName, address, city, country }: LocationSectionProps) {
  return (
    <div className="space-y-4">
      {venueName && (
        <div className="flex items-start gap-3">
          <Navigation className="h-6 w-6 mt-1 flex-shrink-0" style={{ color: "var(--primary-color)" }} />
          <div>
            <h3 className="font-semibold text-xl">{venueName}</h3>
          </div>
        </div>
      )}

      {(address ?? city ?? country) && (
        <div className="flex items-start gap-3">
          <MapPin className="h-6 w-6 mt-1 flex-shrink-0" style={{ color: "var(--primary-color)" }} />
          <div className="opacity-80">
            {address && <p>{address}</p>}
            {[city, country].filter(Boolean).length > 0 && (
              <p>{[city, country].filter(Boolean).join(", ")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
