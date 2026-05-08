import { Music, Users, Disc, Shirt, Info } from "lucide-react";

interface DetailItem {
  title: string;
  description: string;
}

interface DetailsSectionProps {
  danceStyles?: string[];
  instructors?: string[];
  djs?: string[];
  dressCode?: string;
  customDetails?: DetailItem[];
}

export const DetailsSection = ({
  danceStyles = [],
  instructors = [],
  djs = [],
  dressCode,
  customDetails = [],
}: DetailsSectionProps) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
      {danceStyles.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Music className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Dance Styles</h3>
          </div>
          <ul className="space-y-2">
            {danceStyles.map((style, idx) => (
              <li key={idx} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {style}
              </li>
            ))}
          </ul>
        </div>
      )}

      {instructors.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Users className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Instructors</h3>
          </div>
          <ul className="space-y-2">
            {instructors.map((instructor, idx) => (
              <li key={idx} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {instructor}
              </li>
            ))}
          </ul>
        </div>
      )}

      {djs.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Disc className="h-5 w-5" />
            <h3 className="font-semibold text-lg">DJs</h3>
          </div>
          <ul className="space-y-2">
            {djs.map((dj, idx) => (
              <li key={idx} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                {dj}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dressCode && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Shirt className="h-5 w-5" />
            <h3 className="font-semibold text-lg">Dress Code</h3>
          </div>
          <p>{dressCode}</p>
        </div>
      )}

      {customDetails.map((detail, idx) => (
        <div key={idx} className="space-y-3">
          <div className="flex items-center gap-2 text-primary">
            <Info className="h-5 w-5" />
            <h3 className="font-semibold text-lg">{detail.title}</h3>
          </div>
          <p>{detail.description}</p>
        </div>
      ))}
    </div>
  );
};
